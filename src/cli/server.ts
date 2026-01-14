#!/usr/bin/env node
/**
 * hass-server CLI command
 *
 * Runs the Home Assistant JSEngine server locally for development/testing.
 *
 * Usage:
 *   hass-server --scripts ./scripts --token <token> --url <url>
 */

import path from 'path';
import { JSEngine } from '../engine/js-engine';
import { getLogger } from '../logger/logger';

interface ServerOptions {
    scripts: string;
    token?: string;
    url?: string;
    watch?: boolean;
}

function parseArgs(): ServerOptions {
    const args = process.argv.slice(2);
    const options: ServerOptions = {
        scripts: './scripts',
        token: process.env.HASS_TOKEN,
        url: process.env.HASS_URL || 'http://homeassistant.local:8123',
        watch: false
    };

    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--scripts':
                options.scripts = args[++i];
                break;
            case '--token':
                options.token = args[++i];
                break;
            case '--url':
                options.url = args[++i];
                break;
            case '--watch':
                options.watch = true;
                break;
            case '--help':
            case '-h':
                printHelp();
                process.exit(0);
        }
    }

    return options;
}

function printHelp(): void {
    console.log(`
hass-server - Run Home Assistant JSEngine locally

Usage:
  hass-server --scripts <dir> --token <token> --url <url>

Options:
  --scripts <dir>   Directory containing your automation scripts (default: ./scripts)
  --token <token>   Home Assistant long-lived access token (or set HASS_TOKEN env var)
  --url <url>       Home Assistant URL (default: http://homeassistant.local:8123)
  --watch           Watch for file changes and reload (default: true)
  --help, -h        Show this help message

Environment Variables:
  HASS_TOKEN        Home Assistant access token
  HASS_URL          Home Assistant URL

Examples:
  hass-server --scripts ./my-scripts --token xxx --url http://ha.local:8123
  HASS_TOKEN=xxx hass-server --scripts ./scripts
`);
}

async function main() {
    const options = parseArgs();

    if (!options.token) {
        console.error('Error: HASS_TOKEN is required (use --token or set HASS_TOKEN environment variable)');
        process.exit(1);
    }

    const logger = getLogger({ source: 'cli:server' });
    const scriptsDir = path.resolve(options.scripts);

    logger.info('Starting Home Assistant JSEngine server...');
    logger.info(`Scripts directory: ${scriptsDir}`);
    logger.info(`Home Assistant URL: ${options.url}`);

    const engine = new JSEngine({
        dir: scriptsDir,
        token: options.token,
        url: options.url!
    }, logger);

    await engine.start();

    logger.info('✅ JSEngine server started successfully');
    logger.info('Press Ctrl+C to stop');

    // Graceful shutdown
    const shutdown = async () => {
        logger.info('Shutting down...');
        await engine.stop();
        process.exit(0);
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

// Run if executed directly
if (require.main === module) {
    main().catch((error) => {
        console.error('Fatal error:', error);
        process.exit(1);
    });
}
