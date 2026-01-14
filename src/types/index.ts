/**
 * Type exports for hass-typescript package
 *
 * These are the base types that ship with the package.
 * User-specific types (actual entity IDs) are generated via hass-typegen.
 */

// Core types
export type { HaEntity, AnyHaEntity, HaEvent, HaAttributes } from './ha-types';
export type { JsModule, JsModuleConstructor, HaEntityEvents } from './jsmodule';

// Example entity types (more will be available after type generation)
export type { HeatPump } from './entities/heatpump';

// Domain service types (examples)
export type {
    LightState,
    LightColorMode,
    LightAttributes,
    LightTurnOnParams,
    LightTurnOffParams
} from './domains/light';
