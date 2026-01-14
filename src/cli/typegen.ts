#!/usr/bin/env node
/**
 * hass-typegen CLI command
 *
 * Generates TypeScript types from your Home Assistant instance.
 *
 * Usage:
 *   hass-typegen --token <token> --url <url> --output ./types
 *   hass-typegen --services ./services.json --entities ./entities.json --output ./types
 */

import { TypeGenerator, TypeGeneratorOptions } from '../type-generator/index';
import { HomeAssistant } from '../engine/home-assistant';
import { getLogger } from '../logger/logger';
import fs from 'fs';
import path from 'path';

interface TypegenOptions {
    token?: string;
    url?: string;
    services?: string;
    entities?: string;
    output: string;
    force: boolean;
}

function parseArgs(): TypegenOptions {
    const args = process.argv.slice(2);
    const options: TypegenOptions = {
        token: process.env.HASS_TOKEN,
        url: process.env.HASS_URL || 'http://homeassistant.local:8123',
        output: './types',
        force: false
    };

    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--token':
                options.token = args[++i];
                break;
            case '--url':
                options.url = args[++i];
                break;
            case '--services':
                options.services = args[++i];
                break;
            case '--entities':
                options.entities = args[++i];
                break;
            case '--output':
                options.output = args[++i];
                break;
            case '--force':
                options.force = true;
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
hass-typegen - Generate TypeScript types from Home Assistant

Usage:
  # Fetch from live Home Assistant instance
  hass-typegen --token <token> --url <url> --output ./types

  # Generate from local JSON files
  hass-typegen --services ./services.json --entities ./entities.json --output ./types

Options:
  --token <token>       Home Assistant long-lived access token
  --url <url>          Home Assistant URL (default: http://homeassistant.local:8123)
  --services <path>    Path to services.json file (alternative to --token/--url)
  --entities <path>    Path to entities.json file (alternative to --token/--url)
  --output <dir>       Output directory for generated types (default: ./types)
  --force              Force regeneration even if unchanged
  --help, -h           Show this help message

Environment Variables:
  HASS_TOKEN          Home Assistant access token
  HASS_URL            Home Assistant URL

Examples:
  # Generate from live HA instance
  hass-typegen --token xxx --url http://ha.local:8123

  # Generate from existing JSON files
  hass-typegen --services ./generated/services.json --entities ./generated/entities.json

  # Force full regeneration
  hass-typegen --token xxx --force
`);
}

async function fetchFromHomeAssistant(token: string, url: string): Promise<{ servicesPath: string; entitiesPath: string }> {
    const logger = getLogger({ source: 'cli:typegen' });

    logger.info('Connecting to Home Assistant...');
    const ha = new HomeAssistant({ token, url }, logger);

    // Create temp directory for fetched data
    const tempDir = path.join(process.cwd(), '.hass-typegen-temp');
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }

    const servicesPath = path.join(tempDir, 'services.json');
    const entitiesPath = path.join(tempDir, 'entities.json');

    // TODO: Implement actual fetching from HA WebSocket
    // For now, this is a stub that will be implemented in Phase 2
    logger.warn('Live HA fetching not yet implemented - please use --services and --entities with JSON files');
    throw new Error('Live HA fetching not yet implemented. Please provide --services and --entities paths.');

    // return { servicesPath, entitiesPath };
}

async function main() {
    const options = parseArgs();

    // Determine if we're fetching from HA or using local files
    const usingLiveHA = options.token && options.url && !options.services && !options.entities;
    const usingLocalFiles = options.services && options.entities;

    if (!usingLiveHA && !usingLocalFiles) {
        console.error('Error: Must provide either (--token and --url) OR (--services and --entities)');
        console.error('Run with --help for usage information');
        process.exit(1);
    }

    let servicesPath: string;
    let entitiesPath: string;

    if (usingLiveHA) {
        // Fetch from live Home Assistant
        const fetched = await fetchFromHomeAssistant(options.token!, options.url!);
        servicesPath = fetched.servicesPath;
        entitiesPath = fetched.entitiesPath;
    } else {
        // Use provided local files
        servicesPath = path.resolve(options.services!);
        entitiesPath = path.resolve(options.entities!);

        if (!fs.existsSync(servicesPath)) {
            console.error(`Error: Services file not found: ${servicesPath}`);
            process.exit(1);
        }
        if (!fs.existsSync(entitiesPath)) {
            console.error(`Error: Entities file not found: ${entitiesPath}`);
            process.exit(1);
        }
    }

    // Generate types
    const outputDir = path.resolve(options.output);

    const generator = new TypeGenerator({
        servicesPath,
        entitiesPath,
        outputDir,
        force: options.force
    });

    await generator.generate();

    console.log('');
    console.log(`✅ Types generated successfully to ${outputDir}`);
    console.log('');
    console.log('Next steps:');
    console.log('  1. Add to your tsconfig.json:');
    console.log('     "typeRoots": ["./types", "./node_modules/@types"]');
    console.log('  2. Import types in your scripts:');
    console.log('     import { LightEntity } from "hass-typescript/types";');
}

// Run if executed directly
if (require.main === module) {
    main().catch((error) => {
        console.error('Error:', error);
        process.exit(1);
    });
}
