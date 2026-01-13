import fs from 'fs';

export interface AddonOptions {
    hass_token: string;
    scripts_directory: string;
    log_level: string;
    auto_generate_types: boolean;
    types_output_directory: string;
}

export function loadAddonConfig(): AddonOptions {
    const optionsPath = '/data/options.json';

    if (!fs.existsSync(optionsPath)) {
        throw new Error('Add-on options.json not found. Are you running in add-on mode?');
    }

    const rawData = fs.readFileSync(optionsPath, 'utf-8');
    return JSON.parse(rawData) as AddonOptions;
}
