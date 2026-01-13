# Changelog

All notable changes to this project will be documented in this file.

## [2.0.0] - Unreleased

### Added

#### Home Assistant Add-on
- **Home Assistant add-on support** - Package as Docker container with full HA integration
- **Python custom integration** - Registers native HA services for seamless UX
- **HACS integration** - Installable via custom repository
- **On-demand script reloading** - `jsengine.reload_scripts` service for hot reload without restart
- **Type regeneration service** - `jsengine.regenerate_types` service to update TypeScript definitions
- **HTTP API server** - Express server (port 8099) for service communication between Python and Node.js
- **Cache manager** - Automatically cache services/entities for type generation

#### Engine Improvements
- **Add-on mode support** - Dual-mode operation (CLI + add-on) with environment detection
- **Manual script loading** - `loadScriptsFrom()` method for one-time script loading
- **Script reload capability** - `reloadScripts()` method with require cache clearing
- **Programmatic type generation** - `generateTypes()` method for on-demand type generation
- **TypeGenerator class** - Refactored type generator as exportable class for programmatic use

### Changed

#### Configuration
- **Configuration via add-on options** - UI-based configuration instead of environment variables only
- **Scripts location** - Default to `/share/jsengine/scripts/` (accessible via Samba/SSH)
- **Types output** - Default to `/share/jsengine/types/` (importable in VS Code)
- **Script loading** - On-demand instead of continuous file watching (add-on mode)
- **Version bump** - Updated to 2.0.0 to reflect major architecture changes

#### Dependencies
- **Express added** - New dependency for HTTP API server
- **@types/express added** - TypeScript types for Express

### Documentation
- **Add-on installation guide** - Comprehensive setup instructions
- **Python integration docs** - How the two-component architecture works
- **HACS submission notes** - Requirements for future official HACS listing
- **Migration guide** - How to migrate from standalone CLI to add-on

### Infrastructure
- **Multi-stage Dockerfile** - Optimized build with separate build and runtime stages
- **Bashio integration** - Add-on entry script using bashio for configuration loading
- **Custom component** - Python integration in `custom_components/jsengine/`
- **Add-on configuration** - Complete config.yaml with schema validation

### Migration from 1.x

#### For Standalone CLI Users
The CLI mode is still fully supported! No changes required if using the standalone version.

#### To Use Add-on
1. Install Python integration: Copy `custom_components/jsengine/` to your config
2. Restart Home Assistant
3. Install add-on via HACS (add custom repository)
4. Configure long-lived access token
5. Copy scripts to `/share/jsengine/scripts/`
6. Start add-on

#### Breaking Changes
- None for CLI users
- Add-on users: Scripts no longer auto-reload on file change (use `jsengine.reload_scripts` service instead)

---

## [1.0.1] - 2024-XX-XX

### Fixed
- Service binding improvements
- Type generation stability

## [1.0.0] - 2024-XX-XX

### Added
- Initial release
- Home Assistant WebSocket connection
- Script directory monitoring with RunDir
- Type generation from services and entities
- Event-based script communication
- Service binding to entities
