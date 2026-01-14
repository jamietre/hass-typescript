'use strict';

import path = require('path');
import { JSEngine } from './engine/js-engine';
import { getLogger } from './logger/logger';
import { loadAddonConfig } from './addon/config-loader';
import { ServiceAPI } from './addon/service-api';
import { CacheManager } from './addon/cache-manager';

// Library exports for npm package users
export { JSEngine } from './engine/js-engine';
export { TypeGenerator } from './type-generator/index';
export { HomeAssistant } from './engine/home-assistant';
export { getLogger } from './logger/logger';

// Type exports
export type { JsModule, JsModuleConstructor } from './types/jsmodule';
export type { HaEntity, AnyHaEntity } from './types/ha-types';
export type { TypeGeneratorOptions } from './type-generator/index';
export type { Logger } from './logger/logger';

const logger = getLogger({ source: 'main' });
const isAddonMode = process.env.ADDON_MODE === 'true';

async function main() {
    if (isAddonMode) {
        // ========== ADD-ON MODE ==========
        logger.info('Starting in add-on mode...');

        const config = loadAddonConfig();
        const url = process.env.HOMEASSISTANT_URL || 'http://supervisor/core';

        // Create engine WITHOUT dir parameter (disables continuous file watching)
        const engine = new JSEngine(
            {
                token: config.hass_token,
                url,
            },
            logger,
        );

        // Setup cache manager for type generation
        const cacheManager = new CacheManager('/data/cache');
        engine.setCacheManager(cacheManager);

        // Start engine (connects to HA WebSocket)
        logger.info('Connecting to Home Assistant...');
        await engine.start();
        logger.info('Connected to Home Assistant');

        // Load scripts once at startup
        logger.info(`Loading scripts from ${config.scripts_directory}...`);
        await engine.loadScriptsFrom(config.scripts_directory);
        logger.info('Scripts loaded');

        // Auto-generate types if enabled
        if (config.auto_generate_types) {
            logger.info('Auto-generating types...');
            await engine.generateTypes(config.types_output_directory);
            logger.info(`Types generated to ${config.types_output_directory}`);
        }

        // Start HTTP API for service calls from Python integration
        const api = new ServiceAPI(engine, config);
        await api.start(8099);

        // Graceful shutdown handlers
        const shutdown = async () => {
            logger.info('Shutting down gracefully...');
            await engine.stop();
            process.exit(0);
        };

        process.on('SIGTERM', shutdown);
        process.on('SIGINT', shutdown);

        logger.info('JSEngine add-on is ready');
    } else {
        // ========== CLI MODE (existing behavior) ==========
        logger.info('Starting in CLI mode...');

        const parameters = process.argv.slice(2);
        const scriptsParam = parameters[0];
        const dir = scriptsParam ? path.resolve(scriptsParam) : path.resolve(__dirname, '../dist/scripts');
        const token: string | undefined = process.env.HASS_TOKEN;

        if (!token) {
            console.error('Error: HASS_TOKEN environment variable required');
            process.exit(2);
        }

        const url = process.env.HASS_URL || 'http://172.16.2.210:8123';
        const engine = new JSEngine({ dir, token, url }, logger);

        await engine.start();

        // Graceful shutdown
        const shutdown = async () => {
            logger.info('Shutting down...');
            await engine.stop();
            process.exit(0);
        };

        process.on('SIGTERM', shutdown);
        process.on('SIGINT', shutdown);
    }
}

if (require.main === module) {
    logger.info('Starting JSEngine...');

    process.on('uncaughtException', (err: any) => logger.error('Uncaught exception:', err));
    process.on('unhandledRejection', (reason: any) => logger.error('Unhandled rejection:', reason));

    main().catch((error) => {
        logger.error('Fatal error:', error);
        process.exit(1);
    });
}
