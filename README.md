# JavaScript Engine for Home Assistant

Run Home Assistant automations in JavaScript/TypeScript with full type safety!

## Features

- 🚀 **Write automations in JavaScript/TypeScript** - Use modern JavaScript instead of YAML
- 🔒 **Full type safety** - Auto-generated TypeScript types for all entities and services
- 🔄 **Hot reload** - Reload scripts without restarting Home Assistant
- 📝 **VS Code IntelliSense** - Full autocomplete for all your entities and services
- 🎯 **Easy installation** - Install via HACS as a Home Assistant add-on
- 🐳 **Docker-based** - Runs as an isolated add-on with resource limits
- 🔌 **Native services** - Integrates seamlessly with Home Assistant's service system

## Installation

### Via HACS (Recommended)

1. **Install the Python integration:**
   - Copy `custom_components/jsengine/` to your HA config
   - Restart Home Assistant

2. **Install the add-on:**
   - Open HACS → Integrations
   - Add custom repository: `https://github.com/jamiebuilds/hass-typescript`
   - Search for "JavaScript Engine" and install

3. **Configure and start:**
   - Go to Settings → Add-ons → JavaScript Engine
   - Set your long-lived access token
   - Configure scripts directory (default: `/share/jsengine/scripts`)
   - Start the add-on

See [DOCS.md](DOCS.md) for detailed installation instructions.

## Quick Start

1. **Create your first script** at `/share/jsengine/scripts/hello.ts`:

```typescript
export default class HelloWorld {
    constructor(ctx: any) {
        console.log('Hello from JSEngine!');
    }

    started() {
        const engine = ctx.engine;

        // Access any entity
        const light = engine.entities['light.living_room'];
        console.log(`Light is ${light.state}`);

        // Call services
        light.turn_on({ brightness: 255 });
    }
}
```

2. **Reload your scripts:**
   - Go to Developer Tools → Actions
   - Call `jsengine.reload_scripts`

3. **Use generated types** for IntelliSense:

```typescript
import { LightEntity } from '../types/entities/light';

export default class TypedScript {
    started() {
        const light: LightEntity = engine.entities['light.living_room'];

        // Full autocomplete!
        light.turn_on({
            brightness: 200,
            rgb_color: [255, 0, 0],
            transition: 2
        });
    }
}
```

## Services

Once installed, you get these Home Assistant services:

### `jsengine.reload_scripts`
Reload all scripts from your configured directory without restarting.

### `jsengine.regenerate_types`
Regenerate TypeScript type definitions for all your entities and services.

## Documentation

- **[Full Documentation](DOCS.md)** - Complete installation and usage guide
- **[Changelog](CHANGELOG.md)** - Version history and migration guides
- **[Implementation Plan](plan-ha-integration.md)** - Technical architecture details

## Architecture

This project uses a two-component architecture:

1. **Python Custom Integration** (`custom_components/jsengine/`)
   - Registers native HA services
   - Bridges HA UI to the add-on
   - Minimal Python code (~50 lines)

2. **Node.js Add-on** (Docker container)
   - Runs the JavaScript engine
   - Executes your automation scripts
   - Maintains WebSocket connection to HA
   - Generates TypeScript types

Communication: `User → HA UI → Python Integration → HTTP → Node.js Add-on → JSEngine`

This pattern is used by popular add-ons like ESPHome, Node-RED, and AppDaemon.

## CLI Mode (Standalone)

The standalone CLI mode is still fully supported! No add-on required.

### Install

```bash
npm install homeassistant-jsengine
```

### Run

```bash
export HASS_TOKEN="your-long-lived-token"
export HASS_URL="http://homeassistant.local:8123"
node node_modules/homeassistant-jsengine/dist/index.js ./my-scripts
```

Scripts in `./my-scripts/` will be automatically loaded and monitored for changes.

## API Reference

### Script Lifecycle Hooks

```typescript
export default class MyAutomation {
    constructor(ctx: any) {
        // Called when script loads
    }

    started() {
        // Called when HA connection is ready
    }

    stopped() {
        // Called on disconnect
    }

    entityAdded(id: string, entity: any) {
        // New entity appeared
    }

    entityUpdated(id: string, state: string, changed: boolean, oldState: string, entity: any, oldEntity: any) {
        // Entity state or attributes changed
    }

    entityStateChanged(id: string, state: string, oldState: string, entity: any, oldEntity: any) {
        // Entity state changed (not just attributes)
    }

    entityRemoved(id: string, entity: any) {
        // Entity removed
    }
}
```

### Accessing Entities

```typescript
// Get entity by ID
const light = engine.entities['light.bedroom'];

// Check state
console.log(light.state); // 'on' | 'off' | 'unavailable'

// Access attributes
console.log(light.attributes.brightness);

// Call services directly on entity
await light.turn_on({ brightness: 255 });
await light.turn_off();
await light.toggle();
```

### Calling Services

```typescript
// Via entity (recommended)
await engine.entities['light.kitchen'].turn_on({
    brightness: 200,
    rgb_color: [255, 0, 0]
});

// Via service domain
await engine.services.light.turn_on('light.bedroom', {
    brightness: 150
});

// Other domains
await engine.services.notify.notify({
    message: 'Hello!',
    title: 'Automation'
});
```

### Event Subscriptions

```typescript
constructor(ctx: any) {
    const topic = ctx.getTopic('light.living_room');

    // Subscribe to updates
    topic.subscribe('updated', (event) => {
        console.log(`Light updated: ${event.state}`);
    });

    // Subscribe to state changes
    topic.subscribe('state-changed', (event) => {
        console.log(`Changed from ${event.oldState} to ${event.state}`);
    });

    // Pattern matching (regex)
    const lightsTopic = ctx.getTopic(/^light\./);
    lightsTopic.subscribe('state-changed', (event) => {
        console.log(`Any light changed: ${event.id}`);
    });
}
```

## Type Generation

TypeScript types are automatically generated from your Home Assistant instance:

```typescript
// Generated entity types
import { LightEntity } from '../types/entities/light';
import { ClimateEntity } from '../types/entities/climate';
import { SensorEntity } from '../types/entities/sensor';

// Generated service parameter types
import { LightTurnOnParams } from '../types/services/light';

// Your actual entity IDs (string literal types!)
import type { MyEntities, AllEntityIds } from '../types/my-entities';

// Full type safety
const climate: ClimateEntity = engine.entities['climate.living_room'];
climate.set_temperature({ temperature: 72 }); // Autocomplete works!
```

## Example Scripts

### Motion-Activated Lights

```typescript
export default class MotionLights {
    entityStateChanged(id: string, state: string) {
        if (id === 'binary_sensor.motion_living_room' && state === 'on') {
            const light = this.ctx.engine.entities['light.living_room'];
            if (light.state === 'off') {
                light.turn_on({ brightness: 150, transition: 1 });
            }
        }
    }
}
```

### Temperature Control

```typescript
import { ClimateEntity } from '../types/entities/climate';
import { SensorEntity } from '../types/entities/sensor';

export default class ThermostatAutomation {
    entityUpdated(id: string, state: string) {
        if (id === 'sensor.outdoor_temperature') {
            const outdoor: SensorEntity = this.ctx.engine.entities[id];
            const thermostat: ClimateEntity = this.ctx.engine.entities['climate.living_room'];

            const temp = parseFloat(outdoor.state);
            if (temp < 50) {
                thermostat.set_temperature({ temperature: 72 });
            } else if (temp > 80) {
                thermostat.set_temperature({ temperature: 68 });
            }
        }
    }
}
```

### Notification on State Change

```typescript
export default class Notifications {
    async entityStateChanged(id: string, state: string, oldState: string) {
        if (id.startsWith('binary_sensor.door_') && state === 'on') {
            const doorName = id.replace('binary_sensor.door_', '').replace('_', ' ');

            await this.ctx.engine.services.notify.notify({
                message: `The ${doorName} door was opened`,
                title: 'Security Alert'
            });
        }
    }
}
```

## Contributing

Contributions are welcome! Please open an issue or PR on GitHub.

## License

ISC

## Support

- **Issues**: [GitHub Issues](https://github.com/jamiebuilds/hass-typescript/issues)
- **Discussions**: [GitHub Discussions](https://github.com/jamiebuilds/hass-typescript/discussions)
- **Documentation**: [DOCS.md](DOCS.md)

## Credits

Forked from [puzzle-star/homeassistant-jsengine](https://github.com/puzzle-star/homeassistant-jsengine) - thank you for the amazing foundation!

## What's New in 2.0

- ✅ **Home Assistant add-on** - Full Docker-based integration
- ✅ **Python integration** - Native HA services
- ✅ **HACS support** - Easy installation
- ✅ **On-demand script reloading** - No continuous file watching
- ✅ **Type generation API** - Programmatic type generation
- ✅ **Improved architecture** - Cleaner service binding without proxies
- ✅ **Better TypeScript support** - Full type safety throughout

See [CHANGELOG.md](CHANGELOG.md) for full details.
