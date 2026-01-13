import { HaAttributes, HaDomain, HaEntity, HaGroups } from '../types/ha-types';

export class Entity implements HaEntity {
    id: string;
    entity_id!: string;
    domain: string;
    name!: string;
    groups!: HaGroups;
    state!: string; // on, off?
    attributes!: HaAttributes;
    last_updated!: Date;
    last_changed!: Date;

    constructor(id: string) {
        this.id = id;
        this.domain = id.substring(0, id.indexOf('.')) as HaDomain;
    }

    update(data: any) {
        Object.assign(this, data);

        for (const property in data) {
            if (data[property] === undefined) {
                delete (this as any)[property];
            }
        }
    }

    clone() {
        return Object.assign({}, this);
    }

    /**
     * Bind service methods directly to this entity.
     * Much simpler than the proxy approach.
     */
    bindServices(servicesOrGetter: any | (() => any)) {
        const getServices = typeof servicesOrGetter === 'function'
            ? servicesOrGetter
            : () => servicesOrGetter;

        const services = getServices();

        // Get all service methods for this entity's domain
        if (!services || !services[this.domain]) {
            return;
        }

        // Bind each service method to this entity
        for (const [name, handler] of Object.entries(services[this.domain]) as [string, any][]) {
            // Check if this service applies to this entity's domain
            if (handler.domain?.[this.domain]) {
                // Add the method directly to the entity
                // handler is a Handler object with an invoke method
                (this as any)[name] = (...args: any[]) => handler.invoke(this.id, ...args);
            }
        }
    }
}
