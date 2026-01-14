#!/usr/bin/env node
/**
 * hass-bundle CLI command
 *
 * Bundles TypeScript scripts and npm dependencies into self-contained JavaScript files.
 *
 * Usage:
 *   hass-bundle --input ./scripts --output ./dist
 */

import { build, BuildOptions } from 'esbuild';
import fs from 'fs';
import path from 'path';

interface BundleOptions {
    input: string;
    output: string;
    watch: boolean;
    sourcemap: boolean;
}

function parseArgs(): BundleOptions {
    const args = process.argv.slice(2);
    const options: BundleOptions = {
        input: './scripts',
        output: './dist',
        watch: false,
        sourcemap: true
    };

    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--input':
                options.input = args[++i];
                break;
            case '--output':
                options.output = args[++i];
                break;
            case '--watch':
                options.watch = true;
                break;
            case '--no-sourcemap':
                options.sourcemap = false;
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
hass-bundle - Bundle TypeScript scripts for deployment

Usage:
  hass-bundle --input <dir> --output <dir>

Options:
  --input <dir>      Directory containing TypeScript scripts (default: ./scripts)
  --output <dir>     Output directory for bundled JavaScript (default: ./dist)
  --watch            Watch for changes and rebuild automatically
  --no-sourcemap     Disable source map generation
  --help, -h         Show this help message

Description:
  Bundles TypeScript scripts and all npm dependencies into self-contained
  JavaScript files suitable for deployment to Home Assistant.

  Each .ts file in the input directory will be bundled into a corresponding
  .js file in the output directory, with all dependencies included.

Examples:
  # Bundle once
  hass-bundle --input ./scripts --output ./dist

  # Watch mode for development
  hass-bundle --input ./scripts --output ./dist --watch
`);
}

async function findScripts(inputDir: string): Promise<string[]> {
    const files: string[] = [];

    function walk(dir: string) {
        const entries = fs.readdirSync(dir, { withFileTypes: true });

        for (const entry of entries) {
            const fullPath = path.join(dir, entry.name);

            if (entry.isDirectory() && entry.name !== 'node_modules') {
                walk(fullPath);
            } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
                files.push(fullPath);
            }
        }
    }

    walk(inputDir);
    return files;
}

async function bundleScripts(inputDir: string, outputDir: string, sourcemap: boolean): Promise<void> {
    const scripts = await findScripts(inputDir);

    if (scripts.length === 0) {
        console.warn(`No TypeScript files found in ${inputDir}`);
        return;
    }

    console.log(`Found ${scripts.length} script(s) to bundle`);

    // Create output directory
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    const buildOptions: BuildOptions = {
        entryPoints: scripts,
        bundle: true,
        platform: 'node',
        target: 'node18',
        outdir: outputDir,
        outbase: inputDir,
        format: 'cjs',
        sourcemap: sourcemap,
        external: [], // Bundle everything (no externals)
        logLevel: 'info',
    };

    await build(buildOptions);

    console.log(`✅ Bundled ${scripts.length} script(s) to ${outputDir}`);
}

async function main() {
    const options = parseArgs();

    const inputDir = path.resolve(options.input);
    const outputDir = path.resolve(options.output);

    if (!fs.existsSync(inputDir)) {
        console.error(`Error: Input directory not found: ${inputDir}`);
        process.exit(1);
    }

    console.log('Bundling scripts...');
    console.log(`Input:  ${inputDir}`);
    console.log(`Output: ${outputDir}`);
    console.log('');

    if (options.watch) {
        console.log('Watching for changes... (Press Ctrl+C to stop)');

        // TODO: Implement watch mode using esbuild's watch API
        // For now, just bundle once
        await bundleScripts(inputDir, outputDir, options.sourcemap);

        console.log('');
        console.log('Watch mode not yet fully implemented. Bundled once.');
    } else {
        await bundleScripts(inputDir, outputDir, options.sourcemap);
    }
}

// Run if executed directly
if (require.main === module) {
    main().catch((error) => {
        console.error('Error:', error);
        process.exit(1);
    });
}

export { bundleScripts };
