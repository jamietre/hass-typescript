import fs from 'fs';
import path from 'path';

export class CacheManager {
    constructor(private cacheDir: string = '/data/cache') {
        // Ensure cache directory exists
        fs.mkdirSync(cacheDir, { recursive: true });
    }

    async cacheServices(services: any): Promise<void> {
        const filePath = path.join(this.cacheDir, 'services.json');
        fs.writeFileSync(filePath, JSON.stringify(services, null, 2));
    }

    async cacheEntities(entities: any): Promise<void> {
        const filePath = path.join(this.cacheDir, 'entities.json');
        fs.writeFileSync(filePath, JSON.stringify(entities, null, 2));
    }

    getServicesPath(): string {
        return path.join(this.cacheDir, 'services.json');
    }

    getEntitiesPath(): string {
        return path.join(this.cacheDir, 'entities.json');
    }
}
