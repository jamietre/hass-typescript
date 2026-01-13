import { getLogger, Logger } from '../logger/logger';
import RunDir from 'jsrundir';
import { Cache } from './cache';
import { error } from 'console';
import { Service } from './service';
import { Entity } from './entity';
import { HomeAssistant } from './home-assistant';
import { HaEntityEvents, HaEventMap, JsModuleConstructor } from '../types/jsmodule';
import { immutableProxy } from './immutable-proxy';
import { AnyHaEntity, HaEntity, HaEvent } from '../types/ha-types';
import { isEsModule, ModuleExport } from '../util/es-module';
import { EventBus, EventBusData } from '../util/event-bus';
import { CacheManager } from '../addon/cache-manager';
import fs from 'fs';
import path from 'path';

const match = (pattern: string, str: string) => {
    return new RegExp(
        '^' +
            pattern
                .split('*')
                .map((str) => str.replace(/([.*+?^=!:${}()|\[\]\/\\])/g, '\\$1'))
                .join('.*') +
            '$',
    ).test(str);
};

type SystemBusEvents = {
    started: void;
    stopped: void;
};

export class JSEngine {
    #dir: string | null = null;
    #rundir: any = null;
    #ha: HomeAssistant | null = null;

    #scripts: string[] = [];
    #modules: { [key: string]: any } = {};
    #queue: { [key: string]: Promise<any> } = {};

    #cached = new Cache();

    #ready = false;
    #currentUser: any = immutableProxy(this.#cached.add('currentUser'));
    #services: any = immutableProxy(this.#cached.add('services'));
    #entities: any = immutableProxy(this.#cached.add('entities'));
    #groups: any = {};

    #engine: any;
    #logger: Logger;
    #cacheManager?: CacheManager;

    topics = new Map<string, EventBus<any>>();
    topicsRegex: Array<{ regex: RegExp; topic: EventBus<any> }> = [];

    systemTopic = this.getOrCreateTopic<SystemBusEvents>('system');

    constructor(options: { dir?: string; token: string | undefined; url: string }, logger: Logger) {
        const { token, dir, url } = options;
        this.#logger = logger;
        this.#dir = dir || null;

        // Only setup script directory watcher if dir is provided
        if (this.#dir) {
            this.#logger.info(`Loading scripts from '${this.#dir}'`);
            this.#rundir = new RunDir(this.#dir);
            this.#rundir.on('load', (name: string, module: any) => this.#scriptLoaded(name, module));
            this.#rundir.on('unload', (name: string, module: any) => this.#scriptUnloaded(name, module));
        }

        if (token) {
            this.#ha = new HomeAssistant({ token, url }, this.#logger);
            this.#ha.on('connection-ready', () => this.#connectionReady());
            this.#ha.on('connection-disconnected', () => this.#connectionDisconnected());
            this.#ha.on('connection-reconnect-error', () => this.#connectionReconnectError());
            this.#ha.on('services-updated', (services: any) => this.#servicesUpdated(services));
            this.#ha.on('entities-updated', (entities: any) => this.#entitiesUpdated(entities));
        }

        const self = this;

        this.#engine = immutableProxy({
            get currentUser() {
                return self.#currentUser;
            },

            get services() {
                return self.#services;
            },

            get entities() {
                return self.#entities;
            },

            get started() {
                return self.#ready;
            },
        });

        if ((globalThis as any).JSEngine === undefined) {
            (globalThis as any).JSEngine = this.#engine;
        }
    }

    #reset() {
        this.#ready = false;
        this.#cached.reset();
    }

    async publishEvent(topic: string, event: HaEvent, data: unknown) {
        const bus = this.topics.get(topic);
        if (!bus) return;
        bus.publish(event, data);
    }
    async #notify(script: string, event: string, ...args: any[]) {
        const module = this.#modules[script];
        if (typeof module !== 'object') {
            return;
        }

        const handler = module[event];
        if (!handler) {
            return;
        }

        try {
            const queue = await this.#queue[script];
            this.#queue[script] = queue;
            return handler.apply(module, args);
        } catch (e) {
            error(e);
        }
    }

    #notifyMatch(script: string, events: string | string[], ...args: any[]) {
        let queue: Promise<any> = Promise.resolve();

        const mod = this.#modules[script];

        for (const event of Array.isArray(events) ? events : [events]) {
            if (mod[event]) {
                queue = queue.then(() => this.#notify(script, event, ...args));
                break;
            }
        }

        return queue;
    }

    #notifyAll(event: string, ...args: any[]) {
        const batch: Promise<any>[] = [];

        for (const script of this.#scripts) {
            batch.push(this.#notify(script, event, ...args));
        }

        return Promise.all(batch);
    }

    async #notifyAllMatch(events: string | string[], ...args: any[]): Promise<void> {
        const batch: Promise<any>[] = [];

        for (const script of this.#scripts) {
            batch.push(this.#notifyMatch(script, events, ...args));
        }

        await Promise.all(batch);
    }

    #updateConnection() {
        if (this.#ready || !this.#cached.ready()) return;

        this.#logger.info(`Connected to Home Assistant as ${this.#currentUser.name}`);
        this.#ready = true;

        this.systemTopic.publish(`started`, undefined);

        //return this.#notifyAll('started');
    }

    #connectionReady() {
        return this.#ha!.getCurrentUser().then((user: any) => {
            this.#cached.assign('currentUser', user);
            return this.#updateConnection();
        });
    }

    #connectionDisconnected() {
        this.#logger.info('Disconnected from Home Assistant');
        this.#reset();
        return this.#notifyAll('stopped');
    }

    #connectionReconnectError() {
        this.#logger.info('Error reconnecting to Home Assistant');
        return this.#notifyAll('error');
    }

    #servicesUpdated(services: any) {
        this.#cached.empty('services');
        for (const service in services) {
            const servicesCache = this.#cached.get('services');
            servicesCache[service] = new Service(service, services[service], this.#ha);
        }

        // Rebind services to all existing entities
        const entities = this.#cached.get<Record<string, Entity>>('entities');
        for (const id in entities) {
            entities[id].bindServices(() => this.#cached.get('services'));
        }

        // Cache services for type generation
        if (this.#cacheManager) {
            this.#cacheManager.cacheServices(services).catch((err) => {
                this.#logger.error('Failed to cache services:', err);
            });
        }

        return this.#updateConnection();
    }

    #entity(id: string, data?: any) {
        const entities = this.#cached.get<Record<string, Entity>>('entities');
        let entity = entities[id];
        if (!entity) {
            // Create entity and bind services directly
            entity = new Entity(id);
            entity.bindServices(() => this.#cached.get('services'));
            entities[id] = entity;
        }

        const merged: any = {};

        if (data) {
            Object.assign(merged, structuredClone(data));
            merged.name = data.attributes?.friendly_name;
            merged.members = data.attributes?.entity_id ? {} : undefined;

            if (entity.attributes?.entity_id) {
                const entity_ids = entity.attributes.entity_id as string[];

                for (const member_id of entity_ids) {
                    const entities = this.#cached.get<Record<string, Entity>>('entities');
                    const member_entity = entities[member_id];

                    if (member_entity?.groups?.[id]) {
                        delete member_entity.groups[id];
                    }
                }
            }

            if (data.attributes?.entity_id) {
                for (const member_id of data.attributes.entity_id) {
                    const member_entity = this.#entity(member_id);

                    merged.members[member_id] = member_entity;
                    member_entity.groups[id] = entity;
                }
            }
        }

        merged.groups = entity.groups || {};

        entity.update(merged); // TO DO: remove 'undefined' properties in entity.update()

        return entity;
    }

    #entitiesUpdated(updatedEntities: Record<string, HaEntity>) {
        this.#logger.debug('entities updated');

        if (!this.#ready) {
            this.#cached.empty('entities');
            for (const entity in updatedEntities) {
                this.#entity(entity, updatedEntities[entity]);
            }

            // Cache entities for type generation (only cache once when ready)
            if (this.#cacheManager) {
                this.#cacheManager.cacheEntities(updatedEntities).catch((err) => {
                    this.#logger.error('Failed to cache entities:', err);
                });
            }

            return this.#updateConnection();
        }

        let queue: Promise<any> = Promise.resolve();

        const entities = this.#cached.get<Record<string, Entity>>('entities');
        for (const entity of Object.values(entities)) {
            const id = entity.id;
            if (entities[id]) continue;

            queue = queue.then(() => {
                this.#logger.debug(`${id}: [removed]`);

                // TO DO: remove group from members

                delete entities[id];

                return this.#notifyAllMatch(['entityRemoved', `entity-{${id}}-removed`], id, entity);
            });
        }

        for (const entity of Object.values(updatedEntities).sort((a: any, b: any) =>
            a.last_updated == b.last_updated ? 0 : a.last_updated < b.last_updated ? -1 : 1,
        )) {
            const id = entity.entity_id;
            let current = entities[id];

            if (current && (entity as any).last_updated <= current.last_updated) {
                continue;
            }

            const previous = current ? immutableProxy(current.clone()) : undefined; // TO DO: members and groups
            const changed = !previous || (entity as any).last_changed > previous.last_changed;
            const old_state = previous?.state;

            queue = queue
                .then(() => {
                    this.#logger.debug(`entity: ${id} -> ${(entity as any).last_updated}`);

                    current = this.#entity(id, entity);

                    if (!previous) {
                        this.#logger.debug(`${id}: [added]`);

                        return this.#notifyAllMatch(['entityAdded', `entity-{${id}}-added`], id, current);
                    }
                })
                .then(() => {
                    const topic = this.getOrCreateTopic<HaEventMap>(id);
                    topic.publish('updated', {
                        id,
                        event: 'updated',
                        state: current.state,
                        changed,
                        entity: current as AnyHaEntity,
                        oldEntity: previous as AnyHaEntity,
                    });
                    this.#logger.debug(`${id}: ${current.state}${changed ? ' [changed]' : ''}`);

                    return this.#notifyAllMatch(
                        ['entityUpdated', `entity-{${id}}-updated`],
                        id,
                        current.state,
                        changed,
                        old_state,
                        current,
                        previous,
                    );
                })
                .then(() => {
                    if (changed) {
                        this.publish(id, 'state-changed', {
                            id,
                            event: 'state-changed',
                            state: current.state,
                            changed: true,
                            entity: current,
                            oldEntity: previous,
                            oldState: old_state,
                        });

                        this.#logger.debug(`${id}: ${old_state ? old_state : '()'} -> ${current.state}`);

                        return this.#notifyAllMatch(
                            [
                                'entityStateChanged',
                                `entity-{${id}}-state-changed`,
                                `entity-{${id}}-state-changed-to-{${current.state}}`,
                                `entity-{${id}}-state-changed-from-{${old_state}}-to-{${current.state}}`,
                            ],
                            id,
                            current.state,
                            old_state,
                            current,
                            previous,
                        );
                    }
                });
        }

        return queue;
    }

    publish(id: string, event: HaEntityEvents, data: unknown) {
        const topic = this.getOrCreateTopic<HaEventMap>(id);
        topic.publish(event, data as any);
        for (const item of this.topicsRegex) {
            if (item.regex.test(id)) {
                item.topic.publish(event, data as any);
            }
        }
    }
    async #scriptLoaded(name: string, jsModuleExport: ModuleExport<JsModuleConstructor>): Promise<void> {
        // TO DO: wait for pending notifications if previously unloaded (is this needed?)
        this.#logger.info(`Loaded: ${name}`);

        const Cotr = isEsModule(jsModuleExport) ? jsModuleExport.default : jsModuleExport;
        const module = new Cotr({
            engine: this.#engine,
            loggerFactory: getLogger,
            getTopic: (entity: string | RegExp) => {
                if (typeof entity === 'string') {
                    let topic = this.topics.get(entity) as unknown as EventBus<HaEventMap>;
                    if (!topic) {
                        topic = new EventBus<HaEventMap>();
                        this.topics.set(entity, topic);
                    }
                    return topic;
                }
                const topic = new EventBus<HaEventMap>();
                this.topicsRegex.push({ regex: entity, topic });
                return topic;
            },
        });

        await this.#notifyAllMatch(['moduleLoaded', `module-{${name}}-loaded`], name, module);
        this.#modules[name] = module;
        this.#scripts.push(name);
        this.#queue[name] = Promise.resolve();

        const batch: Promise<any>[] = [];

        for (const script of this.#scripts) {
            batch.push(
                this.#notifyMatch(name, ['moduleLoaded', `module-{${script}}-loaded`], script, this.#modules[script]),
            );
        }

        await Promise.all(batch);

        if (module.started) {
            this.systemTopic.subscribe('started', (evt) => {
                module.started!();
            });
        }
        if (module.stopped) {
            this.systemTopic.subscribe('stopped', (evt) => {
                module.started!();
            });
        }
    }

    private getOrCreateTopic<T extends EventBusData>(name: string) {
        let topic: EventBus | undefined = this.topics.get(name);
        if (!topic) {
            topic = new EventBus();
            this.topics.set(name, topic);
        }
        return topic as EventBus<T>;
    }

    async #scriptUnloaded(name: string, module: any) {
        // TO DO: wait for pending notifications (is this needed?)
        this.#logger.info(`Unloaded: ${name}`);

        this.systemTopic.publish('stopped', undefined);

        module.JSEngine = null;

        delete this.#modules[name];
        this.#scripts.splice(this.#scripts.indexOf(name), 1);
        delete this.#queue[name];
        return this.#notifyAllMatch(['module-unloaded', `module-{${name}}-unloaded`], name, module);
    }

    /**
     * Start the JSEngine - connects to Home Assistant and optionally starts script watcher.
     * Returns a promise that resolves when entities and services are loaded and ready.
     */
    async start(): Promise<void> {
        // Start script directory watcher if configured
        if (this.#rundir) {
            this.#rundir.run();
        }

        // Connect to Home Assistant if configured
        if (this.#ha) {
            // Wait for connection to be established and initial data loaded
            return new Promise((resolve, reject) => {
                const timeout = setTimeout(() => {
                    reject(new Error('Timeout waiting for Home Assistant connection'));
                }, 30000);

                // Listen for 'started' event which fires when entities and services are loaded
                this.systemTopic.subscribe('started', () => {
                    clearTimeout(timeout);
                    resolve();
                });

                // Start connection
                this.#ha!.connect().catch(reject);
            });
        }
    }

    /**
     * Stop the JSEngine - disconnects from Home Assistant and stops script watcher.
     */
    async stop(): Promise<void> {
        if (this.#ha) {
            await this.#ha.stop();
        }
        if (this.#rundir) {
            this.#rundir.stop();
        }
    }

    /**
     * Get all entities with services bound.
     * Returns the raw entities object (not immutable proxy) for direct access.
     */
    get entities(): any {
        return this.#cached.get('entities');
    }

    /**
     * Get all available services.
     * Returns the raw services object (not immutable proxy) for direct access.
     */
    get services(): any {
        return this.#cached.get('services');
    }

    /**
     * Check if the engine is ready (connected and data loaded).
     */
    get isReady(): boolean {
        return this.#ready;
    }

    /**
     * Set cache manager for storing services/entities for type generation.
     */
    setCacheManager(cacheManager: CacheManager): void {
        this.#cacheManager = cacheManager;
    }

    /**
     * Load scripts from directory (one-time, no watching).
     * Used in add-on mode for manual script loading.
     */
    async loadScriptsFrom(dir: string): Promise<void> {
        if (!fs.existsSync(dir)) {
            this.#logger.warn(`Scripts directory does not exist: ${dir}`);
            fs.mkdirSync(dir, { recursive: true });
            this.#logger.info(`Created scripts directory: ${dir}`);
            return;
        }

        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') || f.endsWith('.ts'));

        if (files.length === 0) {
            this.#logger.info('No scripts found in directory');
            return;
        }

        for (const file of files) {
            const fullPath = path.join(dir, file);
            try {
                this.#logger.info(`Loading script: ${file}`);
                const module = require(fullPath);
                await this.#scriptLoaded(file, module);
            } catch (error) {
                this.#logger.error(`Failed to load ${file}:`, error);
            }
        }

        this.#logger.info(`Loaded ${this.#scripts.length} script(s)`);
    }

    /**
     * Reload all scripts from directory.
     * Unloads all existing scripts, clears cache, and reloads.
     */
    async reloadScripts(dir: string): Promise<void> {
        this.#logger.info('Unloading all scripts...');

        // Unload all existing scripts
        for (const name of [...this.#scripts]) {
            const module = this.#modules[name];
            await this.#scriptUnloaded(name, module);
        }

        // Clear Node.js require cache for scripts
        for (const key of Object.keys(require.cache)) {
            if (key.startsWith(dir)) {
                delete require.cache[key];
                this.#logger.debug(`Cleared cache: ${key}`);
            }
        }

        // Reload scripts
        await this.loadScriptsFrom(dir);
    }

    /**
     * Generate TypeScript types from cached services and entities.
     * Requires CacheManager to be set.
     */
    async generateTypes(outputDir: string): Promise<void> {
        if (!this.#cacheManager) {
            throw new Error('CacheManager not configured');
        }

        // Import TypeGenerator dynamically to avoid circular dependency issues
        const { TypeGenerator } = await import('../type-generator');

        const generator = new TypeGenerator({
            servicesPath: this.#cacheManager.getServicesPath(),
            entitiesPath: this.#cacheManager.getEntitiesPath(),
            outputDir,
            force: true, // Always regenerate in add-on mode
        });

        await generator.generate();
        this.#logger.info(`Types generated to ${outputDir}`);
    }

    /**
     * Get number of loaded scripts.
     */
    getLoadedScriptCount(): number {
        return this.#scripts.length;
    }
}
