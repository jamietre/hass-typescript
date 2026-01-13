import express, { Express } from 'express';
import { JSEngine } from '../engine/js-engine';
import { AddonOptions } from './config-loader';
import { getLogger } from '../logger/logger';

const logger = getLogger({ source: 'service-api' });

export class ServiceAPI {
    private app: Express;

    constructor(
        private engine: JSEngine,
        private config: AddonOptions,
    ) {
        this.app = express();
        this.app.use(express.json());
        this.setupRoutes();
    }

    private setupRoutes() {
        // Health check endpoint
        this.app.get('/health', (req, res) => {
            res.json({
                status: 'healthy',
                ready: this.engine.isReady,
                scripts_loaded: this.engine.getLoadedScriptCount(),
            });
        });

        // Reload scripts endpoint
        this.app.post('/api/reload', async (req, res) => {
            try {
                logger.info('Reloading scripts...');
                await this.engine.reloadScripts(this.config.scripts_directory);
                logger.info('Scripts reloaded successfully');
                res.json({ success: true, message: 'Scripts reloaded successfully' });
            } catch (error: any) {
                logger.error('Failed to reload scripts:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });

        // Regenerate types endpoint
        this.app.post('/api/regenerate-types', async (req, res) => {
            try {
                logger.info('Regenerating types...');
                await this.engine.generateTypes(this.config.types_output_directory);
                logger.info('Types regenerated successfully');
                res.json({ success: true, message: 'Types regenerated successfully' });
            } catch (error: any) {
                logger.error('Failed to regenerate types:', error);
                res.status(500).json({ success: false, error: error.message });
            }
        });
    }

    async start(port: number): Promise<void> {
        return new Promise((resolve) => {
            this.app.listen(port, () => {
                logger.info(`Service API listening on port ${port}`);
                resolve();
            });
        });
    }
}
