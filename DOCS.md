# JavaScript Engine for Home Assistant - Documentation

Run Home Assistant automations in JavaScript/TypeScript with full type safety!

## Table of Contents

- [Installation](#installation)
- [Configuration](#configuration)
- [Writing Scripts](#writing-scripts)
- [Using Generated Types](#using-generated-types)
- [Services](#services)
- [Troubleshooting](#troubleshooting)
- [FAQ](#faq)

---

## Installation

### Prerequisites

- Home Assistant 2024.1.0 or later
- Long-lived access token (create in your HA profile)

### Step 1: Install Python Integration

1. Copy the `custom_components/jsengine/` folder to your Home Assistant config directory:
   ```bash
   # Via SSH or file share
   cp -r custom_components/jsengine ~/.homeassistant/custom_components/
   ```

2. Restart Home Assistant

3. The integration will automatically load (check logs for "JSEngine integration loaded")

### Step 2: Install Add-on via HACS

1. Open HACS in Home Assistant
2. Go to **Integrations** → **⋮** → **Custom repositories**
3. Add repository URL: `https://github.com/jamiebuilds/hass-typescript`
4. Category: **Integration**
5. Search for "JavaScript Engine" and install

### Step 3: Configure Add-on

1. Go to **Settings** → **Add-ons** → **JavaScript Engine**
2. Navigate to **Configuration** tab
3. Set required options:
   - **hass_token**: Your long-lived access token
   - **scripts_directory**: `/share/jsengine/scripts` (recommended)
   - **log_level**: `info` (or `debug` for troubleshooting)
   - **auto_generate_types**: `true` (enable automatic type generation)
   - **types_output_directory**: `/share/jsengine/types`

4. Click **Save**
5. Go to **Info** tab and click **Start**

### Step 4: Verify Installation

1. Go to **Developer Tools** → **Actions**
2. Search for "jsengine"
3. You should see:
   - `jsengine.reload_scripts`
   - `jsengine.regenerate_types`

---

## Configuration

### Add-on Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `hass_token` | password | (required) | Long-lived access token from your HA profile |
| `scripts_directory` | string | `/share/jsengine/scripts` | Directory where your scripts are stored |
| `log_level` | list | `info` | Log verbosity: `debug`, `info`, `warn`, `error` |
| `auto_generate_types` | boolean | `true` | Automatically generate types on startup |
| `types_output_directory` | string | `/share/jsengine/types` | Where to write generated TypeScript types |

### Storage Locations

The add-on uses these directories:

- **`/share/jsengine/scripts/`** - Your automation scripts (accessible via Samba/SSH)
- **`/share/jsengine/types/`** - Generated TypeScript types (importable in VS Code)
- **`/data/cache/`** - Cached services and entities (internal)

You can access `/share/` directory via:
- **Samba**: `\\homeassistant\share\jsengine\`
- **SSH**: `/share/jsengine/`
- **VS Code**: Remote extension + SSH

---

## Writing Scripts

### Your First Script

Create a file at `/share/jsengine/scripts/hello.ts`:

```typescript
import { JsModule } from '../types/jsmodule';

export default class HelloWorld implements JsModule {
    constructor(private ctx: any) {
        console.log('Hello from JSEngine!');
    }

    // Called when JSEngine is ready
    started() {
        const engine = this.ctx.engine;
        console.log(`Connected to Home Assistant`);
        console.log(`Total entities: ${Object.keys(engine.entities).length}`);
    }

    // Called when disconnected
    stopped() {
        console.log('Disconnected from Home Assistant');
    }
}
```

After creating the script, call the `jsengine.reload_scripts` service to load it.

### Script Lifecycle

Scripts implement the `JsModule` interface with these optional hooks:

```typescript
export default class MyScript implements JsModule {
    constructor(ctx: any) {
        // Called when script is loaded
    }

    started() {
        // Called when HA connection is ready
    }

    stopped() {
        // Called when HA disconnects
    }

    entityAdded(id: string, entity: any) {
        // Called when a new entity appears
    }

    entityUpdated(id: string, state: string, changed: boolean, oldState: string, entity: any, oldEntity: any) {
        // Called when entity state/attributes update
    }

    entityStateChanged(id: string, state: string, oldState: string, entity: any, oldEntity: any) {
        // Called when entity state changes (not just attributes)
    }

    entityRemoved(id: string, entity: any) {
        // Called when entity is removed
    }
}
```

### Accessing Entities

```typescript
started() {
    const engine = this.ctx.engine;

    // Get entity by ID
    const light = engine.entities['light.living_room'];

    // Check state
    console.log(`Light is ${light.state}`);

    // Call service
    await light.turn_on({ brightness: 255 });

    // Access attributes
    console.log(`Brightness: ${light.attributes.brightness}`);
}
```

### Calling Services

```typescript
started() {
    const engine = this.ctx.engine;

    // Via entity
    await engine.entities['light.bedroom'].turn_off();

    // Via service domain
    await engine.services.light.turn_on('light.kitchen', {
        brightness: 200,
        rgb_color: [255, 0, 0]
    });

    // Notify service
    await engine.services.notify.notify({
        message: 'Hello from JSEngine!',
        title: 'Automation'
    });
}
```

### Event Subscriptions

```typescript
constructor(ctx: any) {
    // Subscribe to entity events
    const topic = ctx.getTopic('light.living_room');

    topic.subscribe('updated', (event) => {
        console.log(`Light updated: ${event.state}`);
    });

    topic.subscribe('state-changed', (event) => {
        console.log(`Light changed from ${event.oldState} to ${event.state}`);
    });
}
```

---

## Using Generated Types

### Enable Type Generation

Ensure `auto_generate_types` is `true` in your add-on configuration. Types are generated:
- On add-on startup
- When you call `jsengine.regenerate_types` service

### Import Types in Your Scripts

```typescript
import { TypedEngine } from '../types/typed-engine';
import { LightEntity } from '../types/entities/light';
import type { MyEntities } from '../types/my-entities';

export default class TypedScript {
    constructor(ctx: any) {
        const engine = ctx.engine;

        // Type-safe entity access
        const light: LightEntity = engine.entities['light.living_room'];

        // Full IntelliSense!
        light.turn_on({
            brightness: 255,
            rgb_color: [255, 0, 0],
            transition: 2
        });
    }
}
```

### VS Code Setup

1. Open your scripts directory in VS Code:
   ```bash
   code /share/jsengine/scripts
   ```

2. Create `tsconfig.json` in scripts directory:
   ```json
   {
     "compilerOptions": {
       "target": "ES2020",
       "module": "commonjs",
       "strict": true,
       "esModuleInterop": true,
       "skipLibCheck": true,
       "forceConsistentCasingInFileNames": true,
       "resolveJsonModule": true,
       "typeRoots": ["../types", "./node_modules/@types"]
     },
     "include": ["*.ts"],
     "exclude": ["node_modules"]
   }
   ```

3. Install Node.js types:
   ```bash
   npm init -y
   npm install --save-dev @types/node
   ```

Now you have full IntelliSense for all your entities and services!

---

## Services

### jsengine.reload_scripts

Reload all scripts from the configured directory.

**Use case:** After editing a script, call this service to load changes without restarting the add-on.

**Example automation:**
```yaml
automation:
  - alias: "Reload JSEngine Scripts"
    trigger:
      - platform: state
        entity_id: input_boolean.reload_jsengine_scripts
        to: "on"
    action:
      - service: jsengine.reload_scripts
      - service: input_boolean.turn_off
        target:
          entity_id: input_boolean.reload_jsengine_scripts
```

### jsengine.regenerate_types

Regenerate TypeScript type definitions from current HA entities and services.

**Use case:** After adding new devices or integrations, regenerate types to get IntelliSense for them.

**Example button:**
```yaml
button:
  - platform: template
    name: "Regenerate JSEngine Types"
    press:
      - service: jsengine.regenerate_types
```

---

## Troubleshooting

### Add-on won't start

**Check logs:**
1. Go to **Settings** → **Add-ons** → **JavaScript Engine**
2. Click **Log** tab

**Common issues:**
- **Invalid token**: Ensure your `hass_token` is a valid long-lived access token
- **Connection refused**: Check if Home Assistant is accessible at the configured URL
- **Permission errors**: Ensure `/share/jsengine/` directory exists and is writable

### Scripts not loading

**Verify directory:**
```bash
# Via SSH
ls -la /share/jsengine/scripts/
```

Ensure:
- Directory exists
- Scripts have `.ts` or `.js` extension
- No syntax errors in scripts

**Reload scripts:**
Call `jsengine.reload_scripts` service after fixing issues.

### Types not generating

**Check configuration:**
- `auto_generate_types` must be `true`
- `types_output_directory` must be writable

**Manual regeneration:**
Call `jsengine.regenerate_types` service.

**Verify output:**
```bash
ls -la /share/jsengine/types/
```

Should contain:
- `services/` directory with domain type files
- `entities/` directory with entity type files
- `my-entities.ts`
- `entity-ids.ts`

### Services not working

**Check logs for:**
- "Failed to reload scripts" - Script syntax error
- "Service not found" - Service might not exist in your HA instance
- Connection errors - Token might be invalid

**Verify services exist:**
Go to **Developer Tools** → **Actions** and search for the service you're calling.

---

## FAQ

### Can I use JavaScript instead of TypeScript?

Yes! Just use `.js` files. You won't get type checking, but the code will work.

### Do scripts auto-reload on file change?

No, in add-on mode you must call `jsengine.reload_scripts` service. This is intentional to prevent unexpected behavior.

### Can I use npm packages?

Not directly in scripts. The add-on doesn't install npm packages. You'd need to bundle your script with a tool like webpack first.

### How do I debug scripts?

Use `console.log()` - output appears in the add-on logs. Set `log_level: debug` for more verbose output.

### Can I access Home Assistant via HTTP?

Yes, the engine has access to the full WebSocket API. You can make HTTP calls using standard Node.js `fetch` or `axios`.

### What happens if HA restarts?

The add-on automatically reconnects and reloads your scripts.

### Can multiple scripts interact?

Yes! Use the EventBus system via `ctx.getTopic()` to publish/subscribe between scripts.

### Where are error messages?

Check the add-on logs: **Settings** → **Add-ons** → **JavaScript Engine** → **Log**

---

## Support

- **GitHub Issues**: https://github.com/jamiebuilds/hass-typescript/issues
- **Discussions**: https://github.com/jamiebuilds/hass-typescript/discussions
- **Home Assistant Community**: Tag with `jsengine`

---

## Advanced Topics

### Event Bus Communication

```typescript
constructor(ctx: any) {
    // Publish events
    const topic = ctx.getTopic('my-custom-topic');
    topic.publish('my-event', { data: 'hello' });

    // Subscribe to events
    topic.subscribe('my-event', (data) => {
        console.log('Received:', data);
    });
}
```

### Entity Groups

```typescript
entityStateChanged(id: string, state: string) {
    const entity = this.ctx.engine.entities[id];

    // Check if entity is in a group
    if (entity.groups['group.living_room']) {
        console.log(`${id} is in living room group`);
    }

    // Access group members
    const group = this.ctx.engine.entities['group.living_room'];
    if (group.members) {
        for (const [memberId, member] of Object.entries(group.members)) {
            console.log(`Member: ${memberId} is ${member.state}`);
        }
    }
}
```

### Conditional Logic

```typescript
entityStateChanged(id: string, state: string, oldState: string) {
    if (id === 'binary_sensor.motion_living_room' && state === 'on') {
        // Motion detected
        const light = this.ctx.engine.entities['light.living_room'];
        if (light.state === 'off') {
            light.turn_on({ brightness: 150 });
        }
    }
}
```
