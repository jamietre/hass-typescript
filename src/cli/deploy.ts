#!/usr/bin/env node
/**
 * hass-deploy CLI command
 *
 * Bundles and deploys scripts to Home Assistant.
 *
 * Usage:
 *   hass-deploy --scripts ./scripts --target /share/jsengine/scripts
 */

import { bundleScripts } from './bundle';
import fs from 'fs';
import path from 'path';

interface DeployOptions {
    scripts: string;
    target: string;
    skipBundle: boolean;
}

function parseArgs(): DeployOptions {
    const args = process.argv.slice(2);
    const options: DeployOptions = {
        scripts: './scripts',
        target: '/share/jsengine/scripts',
        skipBundle: false
    };

    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--scripts':
                options.scripts = args[++i];
                break;
            case '--target':
                options.target = args[++i];
                break;
            case '--skip-bundle':
                options.skipBundle = true;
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
hass-deploy - Deploy scripts to Home Assistant

Usage:
  hass-deploy --scripts <dir> --target <dir>

Options:
  --scripts <dir>   Directory containing TypeScript scripts (default: ./scripts)
  --target <dir>    Target directory in Home Assistant (default: /share/jsengine/scripts)
  --skip-bundle     Skip bundling step (use if scripts are already bundled JS)
  --help, -h        Show this help message

Description:
  Automatically bundles your TypeScript scripts (including all npm dependencies)
  and deploys them to your Home Assistant instance.

  This command will:
  1. Bundle TypeScript files into JavaScript (unless --skip-bundle)
  2. Include all npm dependencies in the bundles
  3. Copy bundled files to the target directory
  4. Preserve directory structure

Examples:
  # Deploy from TypeScript sources (auto-bundles)
  hass-deploy --scripts ./scripts --target /share/jsengine/scripts

  # Deploy pre-bundled JavaScript files
  hass-deploy --scripts ./dist --target /share/jsengine/scripts --skip-bundle

After deploying, reload scripts in Home Assistant:
  Developer Tools → Actions → jsengine.reload_scripts
`);
}

async function copyDirectory(source: string, destination: string): Promise<void> {
    // Create destination directory
    if (!fs.existsSync(destination)) {
        fs.mkdirSync(destination, { recursive: true });
    }

    const entries = fs.readdirSync(source, { withFileTypes: true });

    for (const entry of entries) {
        const sourcePath = path.join(source, entry.name);
        const destPath = path.join(destination, entry.name);

        if (entry.isDirectory()) {
            await copyDirectory(sourcePath, destPath);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            fs.copyFileSync(sourcePath, destPath);
            console.log(`  Copied: ${entry.name}`);
        }
    }
}

async function main() {
    const options = parseArgs();

    const scriptsDir = path.resolve(options.scripts);
    const targetDir = path.resolve(options.target);

    if (!fs.existsSync(scriptsDir)) {
        console.error(`Error: Scripts directory not found: ${scriptsDir}`);
        process.exit(1);
    }

    console.log('Deploying to Home Assistant...');
    console.log(`Source: ${scriptsDir}`);
    console.log(`Target: ${targetDir}`);
    console.log('');

    let bundleDir = scriptsDir;

    if (!options.skipBundle) {
        // Bundle TypeScript files first
        console.log('Step 1: Bundling scripts...');
        const tempBundleDir = path.join(process.cwd(), '.hass-deploy-bundle');

        await bundleScripts(scriptsDir, tempBundleDir, true);
        bundleDir = tempBundleDir;
        console.log('');
    } else {
        console.log('Skipping bundling step (using existing files)');
        console.log('');
    }

    // Copy bundled files to target
    console.log('Step 2: Copying files to target...');
    await copyDirectory(bundleDir, targetDir);

    // Clean up temp bundle directory if we created it
    if (!options.skipBundle && bundleDir !== scriptsDir) {
        fs.rmSync(bundleDir, { recursive: true, force: true });
    }

    console.log('');
    console.log('✅ Deployment complete!');
    console.log('');
    console.log('Next steps:');
    console.log('  1. Go to Home Assistant → Developer Tools → Actions');
    console.log('  2. Call the "jsengine.reload_scripts" service');
    console.log('  3. Check the add-on logs to verify your scripts loaded');
}

// Run if executed directly
if (require.main === module) {
    main().catch((error) => {
        console.error('Error:', error);
        process.exit(1);
    });
}
