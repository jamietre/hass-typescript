# Home Assistant Add-on Implementation Plan

## Summary

Convert homeassistant-jsengine into a Home Assistant add-on with:
1. **Python Custom Integration** - Registers HA services, provides seamless UX
2. **Node.js Add-on** - Runs JavaScript engine, executes scripts, manages WebSocket connection
3. **HACS Support** - Installable via custom repository
4. **On-demand Actions** - Reload scripts and regenerate types via HA services
5. **User-friendly Storage** - Scripts in `/share/jsengine/` accessible via Samba/SSH

## Architecture Overview

```
┌─────────────────────────────────────────────────┐
│          Home Assistant Core (Python)           │
│                                                 │
│  ┌───────────────────────────────────────────┐ │
│  │  JSEngine Custom Integration (Python)     │ │
│  │  - Registers services                     │ │
│  │  - jsengine.reload_scripts                │ │
│  │  - jsengine.regenerate_types              │ │
│  │  - Proxies calls to add-on HTTP API       │ │
│  └───────────────┬───────────────────────────┘ │
│                  │ HTTP                          │
└──────────────────┼───────────────────────────────┘
                   │
┌──────────────────▼───────────────────────────────┐
│         JSEngine Add-on (Docker/Node.js)         │
│                                                  │
│  ┌────────────────────────────────────────────┐ │
│  │  HTTP API Server (Express)                 │ │
│  │  POST /api/reload                          │ │
│  │  POST /api/regenerate-types                │ │
│  └────────────┬───────────────────────────────┘ │
│               │                                  │
│  ┌────────────▼───────────────────────────────┐ │
│  │  JSEngine Core                             │ │
│  │  - Maintains WebSocket to HA               │ │
│  │  - Loads/executes user scripts             │ │
│  │  - Caches services/entities for type gen   │ │
│  └────────────────────────────────────────────┘ │
│                                                  │
└──────────────────────────────────────────────────┘
         │                        │
         │ Reads                  │ Writes
         ▼                        ▼
┌─────────────────────┐  ┌─────────────────────┐
│ /share/jsengine/    │  │ /share/jsengine/    │
│ scripts/            │  │ types/              │
│ - user-script.ts    │  │ - my-entities.ts    │
│ - automation.js     │  │ - services/         │
└─────────────────────┘  └─────────────────────┘
```

---

## Key Decisions

✅ **Service Method**: Python custom integration for seamless HA UX
✅ **Web UI**: Deferred to v2.1 (focus on core functionality first)
✅ **Storage**: `/share/jsengine/` for easy access via Samba/SSH/VS Code
✅ **HACS**: Custom repository initially, notes for official submission later

---

## Understanding Python Integration + Add-on Pattern

### Why Two Components?

**All Home Assistant integrations MUST be Python** - this is a core architectural requirement. The HA core is written in Python, and integrations interact with the core via Python APIs.

However, our JavaScript engine needs Node.js. Solution: **Two components working together**:

1. **Python Custom Integration** (~50 lines):
   - Registers services in HA's service registry
   - Bridges HA UI to add-on functionality
   - No heavy logic, just HTTP calls

2. **Node.js Add-on** (Docker container):
   - Runs the actual JavaScript engine
   - Executes user scripts
   - Maintains WebSocket to HA
   - Exposes HTTP API

### Communication Flow

```
User → HA UI → Service Call → Python Handler → HTTP → Add-on API → JSEngine
```

### Real-World Examples

- **ESPHome**: Python integration + C++ add-on
- **Node-RED**: Python integration + Node.js add-on
- **AppDaemon**: Python integration + Python add-on (separate process)

---

## Implementation Phases

### Phase 1: Python Custom Integration

**Directory Structure:**
```
custom_components/jsengine/
├── __init__.py           # Service registration
├── manifest.json         # Metadata
└── services.yaml         # Service UI schemas
```

**Key File: `custom_components/jsengine/__init__.py`**

```python
"""JSEngine integration for Home Assistant."""
import logging
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)
DOMAIN = "jsengine"

async def async_setup(hass: HomeAssistant, config: dict):
    addon_host = "http://addon_jsengine:8099"

    async def reload_scripts(call: ServiceCall):
        session = async_get_clientsession(hass)
        async with session.post(f"{addon_host}/api/reload") as resp:
            if resp.status == 200:
                _LOGGER.info("Scripts reloaded")
            else:
                _LOGGER.error("Failed: %s", await resp.text())

    async def regenerate_types(call: ServiceCall):
        session = async_get_clientsession(hass)
        async with session.post(f"{addon_host}/api/regenerate-types") as resp:
            if resp.status == 200:
                _LOGGER.info("Types regenerated")
            else:
                _LOGGER.error("Failed: %s", await resp.text())

    hass.services.async_register(DOMAIN, "reload_scripts", reload_scripts)
    hass.services.async_register(DOMAIN, "regenerate_types", regenerate_types)
    return True
```

---

### Phase 2: Add-on Configuration

**Directory Structure:**
```
homeassistant-jsengine/
├── custom_components/jsengine/  # Python integration
├── addon/                       # Add-on files
│   ├── config.yaml
│   ├── Dockerfile
│   ├── run.sh
│   └── icon.png
├── repository.json
├── DOCS.md
└── CHANGELOG.md
```

**`addon/config.yaml`**

```yaml
name: "JavaScript Engine"
version: "2.0.0"
slug: jsengine
description: "Run HA automations in JavaScript/TypeScript"

options:
  hass_token: ""
  scripts_directory: "/share/jsengine/scripts"
  log_level: "info"
  auto_generate_types: true
  types_output_directory: "/share/jsengine/types"

schema:
  hass_token: password
  scripts_directory: str
  log_level: list(debug|info|warn|error)
  auto_generate_types: bool
  types_output_directory: str

homeassistant_api: true
map:
  - type: share
    read_only: false
```

**`addon/Dockerfile`** (Multi-stage build)

```dockerfile
ARG BUILD_FROM=ghcr.io/home-assistant/amd64-base:latest

FROM $BUILD_FROM AS builder
RUN apk add --no-cache nodejs npm
WORKDIR /build
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY src/ ./src/
COPY tsconfig.json ./
RUN pnpm run build

FROM $BUILD_FROM
RUN apk add --no-cache nodejs
WORKDIR /app
COPY --from=builder /build/dist ./dist
COPY --from=builder /build/node_modules ./node_modules
COPY --from=builder /build/package.json ./
COPY addon/run.sh /
RUN chmod a+x /run.sh
ENV ADDON_MODE=true
CMD ["/run.sh"]
```

**`addon/run.sh`**

```bash
#!/usr/bin/with-contenv bashio
set -e

export HASS_TOKEN=$(bashio::config 'hass_token')
export SCRIPTS_DIR=$(bashio::config 'scripts_directory')
export HOMEASSISTANT_URL="http://supervisor/core"

mkdir -p "${SCRIPTS_DIR}"
cd /app
exec node dist/index.js
```

---

### Phase 3: Engine Architecture Changes

**Files to Create:**
- `src/addon/config-loader.ts` - Parse `/data/options.json`
- `src/addon/service-api.ts` - Express HTTP server
- `src/addon/cache-manager.ts` - Cache services/entities

**Files to Modify:**
- `src/index.ts` - Add add-on mode
- `src/engine/js-engine.ts` - Add `loadScriptsFrom()`, `reloadScripts()`
- `src/type-generator/index.ts` - Export as class

**Modified `src/index.ts`:**

```typescript
const isAddonMode = process.env.ADDON_MODE === 'true';

if (isAddonMode) {
  const config = loadAddonConfig();
  const engine = new JSEngine({ token: config.hass_token, url }, logger);

  engine.setCacheManager(new CacheManager('/data/cache'));
  await engine.start();
  await engine.loadScriptsFrom(config.scripts_directory);

  if (config.auto_generate_types) {
    await engine.generateTypes(config.types_output_directory);
  }

  const api = new ServiceAPI(engine, config);
  await api.start(8099);
}
```

**New JSEngine Methods:**

```typescript
async loadScriptsFrom(dir: string): Promise<void> {
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js') || f.endsWith('.ts'));
  for (const file of files) {
    const module = require(path.join(dir, file));
    await this.#scriptLoaded(file, module);
  }
}

async reloadScripts(dir: string): Promise<void> {
  // Unload all
  for (const name of [...this.#scripts]) {
    await this.#scriptUnloaded(name, this.#modules[name]);
  }

  // Clear cache
  Object.keys(require.cache)
    .filter(key => key.startsWith(dir))
    .forEach(key => delete require.cache[key]);

  // Reload
  await this.loadScriptsFrom(dir);
}
```

---

### Phase 4: HACS Integration

**`repository.json`**

```json
{
  "name": "JavaScript Engine",
  "render_readme": true,
  "content_in_root": false,
  "homeassistant": "2024.1.0"
}
```

**User Installation:**
1. Copy `custom_components/jsengine/` to HA config
2. Restart HA
3. Add custom repo in HACS
4. Install add-on
5. Configure and start

**Future HACS Default Submission:**
- Comprehensive docs
- Multi-arch Docker builds
- Semantic versioning
- Active maintenance
- Submit PR to https://github.com/hacs/default

---

## Critical Files Reference

| File | Purpose |
|------|---------|
| `custom_components/jsengine/__init__.py` | Registers services |
| `custom_components/jsengine/manifest.json` | Integration metadata |
| `addon/config.yaml` | Add-on configuration |
| `addon/Dockerfile` | Multi-stage build |
| `addon/run.sh` | Entry script |
| `src/addon/config-loader.ts` | Parse options.json |
| `src/addon/service-api.ts` | HTTP API server |
| `src/addon/cache-manager.ts` | Cache for types |
| `src/index.ts` | Add-on mode detection |
| `src/engine/js-engine.ts` | Reload methods |

---

## Dependencies to Add

```json
{
  "dependencies": {
    "express": "^4.18.2"
  },
  "devDependencies": {
    "@types/express": "^4.17.17"
  }
}
```

---

## Testing Strategy

```bash
# Build Docker image
docker build -t test/jsengine -f addon/Dockerfile .

# Test locally
docker run --rm -e ADDON_MODE=true test/jsengine

# Test API
curl http://localhost:8099/health
curl -X POST http://localhost:8099/api/reload
```

---

## Verification Checklist

- [ ] Python integration loads in HA
- [ ] Add-on builds successfully
- [ ] Services appear in Developer Tools
- [ ] Reload service works
- [ ] Type regeneration works
- [ ] Scripts access typed entities
- [ ] VS Code IntelliSense works
- [ ] Survives restart
- [ ] HACS installation works

---

## Future Enhancements

### v2.1
- Web UI for script editing (Monaco editor)
- File browser
- Real-time validation

### v2.2
- Script marketplace
- Example library
- Performance dashboard

### v3.0
- Script sandboxing
- Multi-user editing
- Cloud sync
- AI-assisted generation
