# NPM Package Implementation Plan

## Overview

Transform hass-typescript from a Home Assistant add-on into a consumable npm package that developers can:
1. Install via `npm install hass-typescript`
2. Use for local development with full TypeScript support
3. Test locally by running the HA server programmatically
4. Deploy to Home Assistant add-on with a simple command

## User Workflow (Simple & Bundled)

```bash
# 1. Install
npm install hass-typescript

# 2. Generate types from your HA instance
npx hass-typegen --token xxx --url http://ha.local:8123

# 3. Write TypeScript scripts (use any npm packages!)
# ./scripts/my-automation.ts

# 4. Test locally
npx hass-server --scripts ./scripts --token xxx --url http://ha.local:8123

# 5. Deploy to Home Assistant (bundles automatically)
npx hass-deploy --scripts ./scripts --target /share/jsengine/scripts
```

**Key Point:** Users don't worry about bundling - it happens automatically during deployment. They can freely use npm packages in their scripts.

## Current State

### What Works
- ✅ TypeScript type generation from HA entities/services
- ✅ JSEngine core that connects to HA WebSocket
- ✅ Script loading and lifecycle management
- ✅ CLI mode for standalone operation
- ✅ Docker add-on for HA integration

### What's Missing for NPM Package
- ❌ Proper package.json exports structure
- ❌ CLI commands as bins
- ❌ TypeScript compilation workflow
- ❌ Bundling strategy for npm dependencies
- ❌ Deployment tooling
- ❌ Clear separation of concerns (library vs CLI vs add-on)

## Package Structure

```
hass-typescript/
├── src/
│   ├── index.ts                 # Main library export (JSEngine class)
│   ├── engine/                  # Core engine code (existing)
│   ├── type-generator/          # Type generation (existing)
│   ├── cli/                     # NEW: CLI commands
│   │   ├── server.ts           # hass-server command
│   │   ├── typegen.ts          # hass-typegen command
│   │   ├── deploy.ts           # hass-deploy command
│   │   └── bundle.ts           # hass-bundle command
│   ├── types/                   # Shared TS types that ship with package
│   │   ├── entities/           # Generic entity types (Light, Climate, etc.)
│   │   ├── jsmodule.ts         # Script lifecycle interface
│   │   └── ha-types.ts         # HA WebSocket types
│   └── addon/                   # Add-on specific code (service-api, etc.)
├── dist/                        # Compiled JS output
├── package.json                 # Updated with proper exports + bins
└── tsconfig.json               # TypeScript config
```

## Implementation Steps

### Phase 1: Package Structure & Exports

**Goal:** Make the package properly importable and provide CLI commands.

#### 1.1 Update package.json

```json
{
  "name": "hass-typescript",
  "version": "2.1.0",
  "description": "Run Home Assistant automations in TypeScript with full type safety",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "require": "./dist/index.js",
      "types": "./dist/index.d.ts"
    },
    "./types": {
      "types": "./dist/types/index.d.ts"
    },
    "./type-generator": {
      "import": "./dist/type-generator/index.js",
      "types": "./dist/type-generator/index.d.ts"
    }
  },
  "bin": {
    "hass-server": "./dist/cli/server.js",
    "hass-typegen": "./dist/cli/typegen.js",
    "hass-deploy": "./dist/cli/deploy.js",
    "hass-bundle": "./dist/cli/bundle.js"
  },
  "files": [
    "dist/**/*",
    "README.md",
    "LICENSE"
  ]
}
```

#### 1.2 Create Main Library Export (src/index.ts)

```typescript
// Main library exports
export { JSEngine } from './engine/js-engine';
export { TypeGenerator } from './type-generator/index';
export { HomeAssistant } from './engine/home-assistant';

// Type exports
export type { JsModule, JsModuleConstructor } from './types/jsmodule';
export type { HaEntity, AnyHaEntity } from './types/ha-types';
export type { TypeGeneratorOptions } from './type-generator/index';

// Re-export generic entity types
export * from './types/entities';
```

#### 1.3 Create Type Index (src/types/index.ts)

```typescript
// Generic entity types that ship with package
export * from './entities/light';
export * from './entities/climate';
export * from './entities/switch';
// ... etc for all domains
```

### Phase 2: CLI Commands

**Goal:** Provide executable commands for common workflows.

#### 2.1 hass-server (src/cli/server.ts)

```typescript
#!/usr/bin/env node
import { JSEngine } from '../engine/js-engine';
import { getLogger } from '../logger/logger';

// Parse CLI args
const args = parseArgs(); // --scripts, --token, --url, --watch

const logger = getLogger({ source: 'cli' });
const engine = new JSEngine({
  dir: args.scripts,
  token: args.token,
  url: args.url
}, logger);

await engine.start();

// Graceful shutdown
process.on('SIGINT', async () => {
  await engine.stop();
  process.exit(0);
});
```

#### 2.2 hass-typegen (src/cli/typegen.ts)

```typescript
#!/usr/bin/env node
import { TypeGenerator } from '../type-generator/index';
import { fetchFromHomeAssistant } from './utils';

// Parse CLI args
const args = parseArgs(); // --token, --url, --output, --force

// Option A: Generate from live HA instance
if (args.token && args.url) {
  const { services, entities } = await fetchFromHomeAssistant(args.token, args.url);
  // Write to temp files, then generate
}

// Option B: Generate from local JSON files
const generator = new TypeGenerator({
  servicesPath: args.services || './generated/services.json',
  entitiesPath: args.entities || './generated/entities.json',
  outputDir: args.output || './types',
  force: args.force
});

await generator.generate();
```

#### 2.3 hass-bundle (src/cli/bundle.ts)

```typescript
#!/usr/bin/env node
import { build } from 'esbuild';

// Bundle TypeScript scripts + dependencies into single JS files
const args = parseArgs(); // --input, --output, --watch

await build({
  entryPoints: [args.input],
  bundle: true,
  platform: 'node',
  target: 'node18',
  outdir: args.output,
  format: 'cjs',
  sourcemap: true,
  external: [] // Bundle everything
});
```

#### 2.4 hass-deploy (src/cli/deploy.ts)

```typescript
#!/usr/bin/env node
import { bundle } from './bundle';
import { copyToHass } from './utils';

// Bundle TS + deps → JS, then copy to HA
const args = parseArgs(); // --scripts, --target

// Always bundle to include dependencies
await bundle(args.scripts, './dist-bundle');
await copyToHass('./dist-bundle', args.target);

console.log('✅ Scripts bundled and deployed to Home Assistant');
```

### Phase 3: TypeScript Compilation Strategy

**Goal:** Handle TS compilation for deployment to HA add-on.

#### Decision: Bundled Deployment (Default)

**Local Development:**
- Users write TypeScript
- Types are available from generated `./types/`
- Can use any npm packages
- Test locally with `hass-server` (runs with ts-node)

**Deployment (Always Bundled):**
- Bundle TS + all npm dependencies → self-contained JS files
- HA add-on runs bundled JS (no external dependencies needed)
- Users don't worry about dependency management in production
- Simpler, more reliable deployment experience

**Why Always Bundle:**
1. **Zero dependency conflicts** - Everything is self-contained
2. **Works with npm packages** - Users can freely use any npm package locally
3. **Faster startup** - No runtime TypeScript compilation in production
4. **Smaller attack surface** - No node_modules in production environment
5. **Simpler mental model** - One command deploys everything

#### 3.1 Add Bundling Dependencies

```json
{
  "devDependencies": {
    "esbuild": "^0.20.0",
    "typescript": "^5.4.5"
  }
}
```

#### 3.2 HA Add-on Runs Bundled JS

The HA add-on will load `.js` files (bundled output from esbuild).

**No changes needed** to the existing add-on - it already supports loading JS files via jsrundir.

**Build output:**
- Each TypeScript source file → One bundled JS file
- Example: `scripts/my-automation.ts` → `scripts/my-automation.js` (with all deps bundled)
- HA add-on loads the `.js` files normally

### Phase 4: Dependency Management

**Goal:** Allow users to use npm packages in their scripts.

#### Decision: Automatic Bundling (Built into hass-deploy)

Since HA add-on is a separate Docker container, user's `node_modules` won't be available. **Solution:** `hass-deploy` automatically bundles everything.

**Simple Workflow:**
1. User installs packages locally: `npm install axios date-fns`
2. User imports in script: `import axios from 'axios'`
3. User deploys (bundling happens automatically):
   ```bash
   npx hass-deploy --scripts ./scripts --target /share/jsengine/scripts
   ```

**What happens:**
- `hass-deploy` internally calls `hass-bundle` to bundle TS + all npm deps
- Creates self-contained JS files with everything included
- Copies bundled files to Home Assistant
- User doesn't need to think about bundling as a separate step

**Manual bundling (optional):**
Users can still bundle separately if they want more control:
```bash
npx hass-bundle --input ./scripts --output ./dist
npx hass-deploy --scripts ./dist --target /share/jsengine/scripts
```

### Phase 5: Generated Types Location

**Goal:** Separate user-specific types from package types.

#### Package Types (ship with npm package)
```typescript
// node_modules/hass-typescript/dist/types/entities/light.d.ts
export interface LightEntity {
  state: 'on' | 'off' | 'unavailable';
  attributes: {
    brightness?: number;
    rgb_color?: [number, number, number];
    // ...
  };
  turn_on(params?: LightTurnOnParams): Promise<void>;
  turn_off(): Promise<void>;
}
```

#### User-Generated Types (local project)
```typescript
// ./types/my-entities.d.ts (generated by hass-typegen)
import { LightEntity } from 'hass-typescript/types';

export interface MyEntities {
  'light.bedroom': LightEntity;
  'light.kitchen': LightEntity;
  // ... all user's actual entity IDs
}
```

#### User's Script
```typescript
// ./scripts/my-automation.ts
import { JsModule } from 'hass-typescript';
import { LightEntity } from 'hass-typescript/types';
import type { MyEntities } from '../types/my-entities';

export default class MyAutomation implements JsModule {
  started() {
    // Generic type from package
    const light: LightEntity = this.ctx.engine.entities['light.bedroom'];

    // OR type-safe entity access (future enhancement)
    const engine = this.ctx.engine as TypedEngine<MyEntities>;
    const bedroom = engine.entities['light.bedroom']; // Type is LightEntity
  }
}
```

### Phase 6: Documentation & Examples

**Goal:** Provide clear getting started guide.

#### 6.1 Create GETTING_STARTED.md

```markdown
# Getting Started with hass-typescript

## Installation

```bash
npm install hass-typescript
```

## Step 1: Generate Types

Generate TypeScript types from your Home Assistant instance:

```bash
export HASS_TOKEN="your-long-lived-access-token"
export HASS_URL="http://homeassistant.local:8123"

npx hass-typegen --token $HASS_TOKEN --url $HASS_URL --output ./types
```

This creates:
- `./types/entities/` - Entity types (LightEntity, ClimateEntity, etc.)
- `./types/services/` - Service parameter types
- `./types/my-entities.ts` - Your actual entity IDs

## Step 2: Write Your First Script

Create `scripts/hello.ts`:

```typescript
import { JsModule } from 'hass-typescript';

export default class HelloWorld implements JsModule {
  constructor(private ctx: any) {}

  started() {
    const light = this.ctx.engine.entities['light.bedroom'];
    console.log(`Bedroom light is ${light.state}`);
  }
}
```

## Step 3: Test Locally

Run the server locally to test your scripts:

```bash
npx hass-server --scripts ./scripts --token $HASS_TOKEN --url $HASS_URL
```

Your scripts will load and execute against your live HA instance.

## Step 4: Deploy to Home Assistant

Deploy your scripts (bundling happens automatically):

```bash
npx hass-deploy --scripts ./scripts --target /share/jsengine/scripts
```

This command will:
- Bundle your TypeScript files into JavaScript
- Include all npm dependencies
- Copy the bundled files to Home Assistant

Then reload scripts in Home Assistant:
- Developer Tools → Actions
- Call `jsengine.reload_scripts`

## Development Workflow

**Simple workflow (recommended):**
```bash
# Develop and test locally
npx hass-server --scripts ./scripts --token $HASS_TOKEN --url $HASS_URL

# When ready, deploy to HA (bundles automatically)
npx hass-deploy --scripts ./scripts --target /share/jsengine/scripts
```

**Advanced workflow (with pre-bundling):**
```bash
# Terminal 1: Watch and rebuild on changes
npx hass-bundle --input ./scripts --output ./dist --watch

# Terminal 2: Run server with bundled scripts
npx hass-server --scripts ./dist --token $HASS_TOKEN --url $HASS_URL

# Terminal 3: When ready, deploy pre-bundled files
npx hass-deploy --scripts ./dist --target /share/jsengine/scripts
```
```

#### 6.2 Add Programmatic API Example

```typescript
// example-programmatic.ts
import { JSEngine, TypeGenerator } from 'hass-typescript';

async function main() {
  // Generate types programmatically
  const typegen = new TypeGenerator({
    servicesPath: './services.json',
    entitiesPath: './entities.json',
    outputDir: './types'
  });
  await typegen.generate();

  // Start engine programmatically
  const engine = new JSEngine({
    dir: './scripts',
    token: process.env.HASS_TOKEN!,
    url: 'http://homeassistant.local:8123'
  }, logger);

  await engine.start();

  // Do something with engine
  console.log('Engine started, scripts loaded');

  // Stop gracefully
  await engine.stop();
}
```

### Phase 7: Home Assistant Add-on Compatibility

**Goal:** Ensure existing add-on users aren't broken.

#### 7.1 Keep Existing Add-on Code

- Keep `src/addon/` directory intact
- Keep `addon/` Docker configuration
- Add-on Dockerfile already builds from source

#### 7.2 Update Add-on to Handle Both Modes

The add-on will:
1. Accept TypeScript files (use ts-node/register)
2. Accept JavaScript files (run normally)
3. Auto-detect based on file extension

No changes needed to add-on configuration.

## Migration Path

### For Existing Add-on Users
No changes required! Add-on continues to work as-is.

### For CLI Mode Users
Update to use new CLI commands:
```bash
# Old
node node_modules/hass-typescript/dist/index.js ./scripts

# New
npx hass-server --scripts ./scripts
```

### For New Users
Install via npm, follow GETTING_STARTED.md

## Open Questions & Decisions Needed

### 1. TypeScript in Production? ✅ DECIDED

**Decision:** Always bundle. HA add-on only runs JavaScript (bundled output).

**Rationale:**
- Simpler mental model - one deployment path
- Users develop in TypeScript locally, deploy bundled JS
- No runtime TypeScript compilation overhead in production
- Enables npm package usage without complexity
- Smaller, more secure production environment

### 2. npm Dependencies in Add-on? ✅ DECIDED

**Decision:** Always bundle dependencies with esbuild.

**Approach:**
- `hass-deploy` automatically bundles TS + all npm dependencies
- Creates self-contained JS files
- Zero configuration needed from users
- No dependency management in HA add-on

**Why not install deps in add-on:**
- Would require add-on rebuild for each new dependency
- Increases attack surface
- Slower startup time
- More complex for users to manage

### 3. Breaking Changes? ✅ DECIDED

**Decision:** v2.1.0 - No breaking changes

**Current:** v2.0.0 just released

**Approach:**
- Add new features (npm package, CLI commands, bundling)
- Keep existing add-on functionality intact
- Maintain backward compatibility
- Deprecate nothing
- Save breaking changes for v3.0.0 if needed

### 4. Package Name? ✅ DECIDED

**Decision:** `hass-typescript`

**Rationale:**
- Clearly indicates TypeScript support
- Shorter npm install command
- `hass-` prefix follows Home Assistant ecosystem conventions
- Matches current package.json

## Testing Strategy

### Unit Tests
- Test CLI argument parsing
- Test bundling logic
- Test type generation (already has tests)

### Integration Tests
- Test full workflow: generate types → write script → bundle → deploy
- Test both TS and JS scripts
- Test with and without npm dependencies

### Add-on Testing
- Test add-on still works with new changes
- Test backward compatibility
- Test TS file support

## Rollout Plan

### Phase 1: Foundation (Week 1)
- [ ] Update package.json with proper exports
- [ ] Create src/cli/ directory with command stubs
- [ ] Update tsconfig.json for proper builds
- [ ] Test local imports work

### Phase 2: CLI Commands (Week 2)
- [ ] Implement hass-server CLI
- [ ] Implement hass-typegen CLI with live HA fetch
- [ ] Add esbuild integration
- [ ] Implement hass-bundle CLI

### Phase 3: Deployment (Week 3)
- [ ] Implement hass-deploy CLI
- [ ] Test end-to-end workflow
- [ ] Update add-on to support TS files
- [ ] Create examples/ directory with sample data

### Phase 4: Documentation (Week 4)
- [ ] Write GETTING_STARTED.md
- [ ] Update README.md
- [ ] Create example projects
- [ ] Record demo video

### Phase 5: Release (Week 5)
- [ ] Publish to npm as v2.1.0
- [ ] Update GitHub releases
- [ ] Announce on Home Assistant forums
- [ ] Update HACS listing

## Success Metrics

After release, users should be able to:
- ✅ `npm install hass-typescript` and start using it
- ✅ Generate types with one command
- ✅ Test scripts locally before deploying
- ✅ Use npm packages in their scripts (with bundling)
- ✅ Deploy to HA add-on with one command
- ✅ Develop in TypeScript with full IntelliSense
- ✅ Have a clear, documented workflow from dev → production

## Notes

### On Examples and Demo Code

**Current State:** Some demo files (typed-engine.ts, typed-entity.ts) depend on generated code from the `generated/` directory, which is user-specific and not part of the repository.

**Strategy for Examples:**
1. Create `examples/` directory in the repository with:
   - Sample `services.json` with a few common services (light, switch, climate)
   - Sample `entities.json` with representative entities
   - Pre-generated types from these samples
   - Example scripts showing how to use the generated types

2. Structure:
   ```
   examples/
   ├── sample-data/
   │   ├── services.json      # Minimal HA services for examples
   │   └── entities.json      # Minimal HA entities for examples
   ├── generated-types/       # Pre-generated types from sample data
   │   ├── entities/
   │   ├── services/
   │   └── my-entities.ts
   └── scripts/               # Example automation scripts
       ├── light-automation.ts
       ├── climate-automation.ts
       └── sensor-monitoring.ts
   ```

3. Benefits:
   - Users can see working examples immediately
   - CI/CD can test type generation against known data
   - Documentation can reference concrete examples
   - Developers can test changes without connecting to real HA

**Action Items:**
- Move `typed-engine.ts` and `typed-entity.ts` to `examples/advanced/` as working examples
- Create minimal sample JSON files with 5-10 representative entities
- Pre-generate types from sample data for examples
- Update documentation to reference examples

### On TypeScript Compilation

The key insight is that **local development** and **HA deployment** are separate environments:

**Local (Development):**
- Full TypeScript support
- npm packages available
- Fast iteration with ts-node
- Type checking enabled

**HA (Production):**
- Compiled JavaScript (bundled)
- Self-contained files (no external deps)
- Optimized for runtime performance
- No TypeScript tooling needed

The **deployment command bridges the gap** by:
1. Compiling TS → JS
2. Bundling npm dependencies
3. Creating self-contained scripts
4. Copying to HA scripts directory

### On Package Design Philosophy

**Core Principle:** Provide both convenience and flexibility.

**Convenience:** CLI commands for common workflows (`hass-typegen`, `hass-deploy`)
**Flexibility:** Programmatic API for advanced use cases (CI/CD, custom tooling)

**Example:**
- Most users: `npx hass-deploy` (simple)
- Advanced users: Import `JSEngine`, build custom deployment scripts

This matches patterns from successful tools like TypeScript (`tsc` CLI + programmatic API), ESLint, Prettier, etc.
