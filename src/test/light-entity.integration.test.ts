/**
 * Integration test for typed Light entities using GENERATED types.
 *
 * This test demonstrates the complete type generation system working end-to-end:
 * - Uses JSEngine's imperative API (start/stop)
 * - Uses TypedEngine for type-safe entity access
 * - Uses LightEntity from generated/types/entities/light.ts
 * - Tests against real Home Assistant instance via WebSocket
 * - Verifies type-safe service calls (turn_on, turn_off, toggle)
 *
 * Prerequisites:
 * - HASS_TOKEN environment variable must be set
 * - Home Assistant must be running and accessible
 * - light.s31_id1_switch (Couch Lamp) entity must exist
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { getLogger } from '../logger/logger';
import { JSEngine } from '../engine/js-engine';
import { TypedEngine } from '../engine/typed-engine';

// Import GENERATED types (from Phase 1-5 type generation system)
import type { LightEntity } from '../../generated/types/entities/light';

const COUCH_LAMP_ID: 'light.s31_id1_switch' = 'light.s31_id1_switch';
const HA_URL = process.env.HASS_URL || 'http://172.16.2.210:8123';

/**
 * Helper function to add delay between state changes.
 * Gives Home Assistant time to process state transitions.
 */
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('Typed Light Entity Integration (Using Generated Types)', () => {
    let engine: JSEngine;
    let typed: TypedEngine;

    const logger = getLogger({ source: 'test' });

    beforeAll(async () => {
        const token = process.env.HASS_TOKEN;
        if (!token) {
            throw new Error('HASS_TOKEN environment variable required. Set it before running tests.');
        }

        // Create JSEngine without script directory (imperative mode for tests)
        engine = new JSEngine({ token, url: HA_URL }, logger);

        // Start engine - connects to HA and loads entities/services
        logger.info('Starting JSEngine...');
        await engine.start();
        logger.info('JSEngine started, entities and services loaded');

        // Create typed wrapper
        typed = new TypedEngine(engine);
    }, 30000); // 30s timeout for beforeAll

    afterAll(async () => {
        if (engine) {
            logger.info('Stopping JSEngine');
            await engine.stop();
        }
    });

    // Add delay after each test to prevent rapid light flashing
    afterEach(async () => {
        logger.info('Waiting 1 second between tests...');
        await delay(1000);
    });

    it('should get the Couch Lamp entity with typed state (using generated types)', () => {
        // Use TypedEngine to get entity with full type safety
        const couchLamp = typed.getEntity(COUCH_LAMP_ID);

        // Type assertions - these would fail at compile time if types are wrong
        expect(couchLamp.entity_id).toBe(COUCH_LAMP_ID);
        expect(couchLamp.domain).toBe('light');
        expect(['on', 'off', 'unavailable', 'unknown']).toContain(couchLamp.state);
        expect(couchLamp.attributes.friendly_name).toBe('Couch Lamp');
        expect(couchLamp.attributes.supported_color_modes).toContain('onoff');

        logger.info(`Couch Lamp state: ${couchLamp.state}`);
        logger.info(`Couch Lamp attributes: ${JSON.stringify(couchLamp.attributes)}`);
    });

    it('should have typed service methods on the proxied entity (using generated types)', () => {
        const couchLamp = typed.getEntity(COUCH_LAMP_ID);

        // These methods should exist (provided by generated LightServices)
        expect(typeof couchLamp.turn_on).toBe('function');
        expect(typeof couchLamp.turn_off).toBe('function');
        expect(typeof couchLamp.toggle).toBe('function');
    });

    it('should toggle the Couch Lamp and verify state changes (using generated types)', async () => {
        const couchLamp = typed.getEntity(COUCH_LAMP_ID);

        // Record original state
        const originalState = couchLamp.state as 'on' | 'off';
        expect(['on', 'off']).toContain(originalState);

        const expectedStateAfterToggle = originalState === 'on' ? 'off' : 'on';

        logger.info(`Couch Lamp current state: ${originalState}`);
        logger.info(`Toggling to: ${expectedStateAfterToggle}`);

        // Toggle the light (using generated service method)
        await couchLamp.toggle();
        logger.info('Toggle command sent');

        // Wait for state to update (HA updates are async)
        await delay(500);

        // Verify entity state is updated
        expect(couchLamp.state).toBe(expectedStateAfterToggle);
        logger.info(`State changed: ${originalState} -> ${couchLamp.state}`);

        // Add delay before toggling back
        await delay(1000);
        logger.info('Waiting 1 second before toggling back...');

        // Toggle back to original state
        logger.info(`Toggling back to: ${originalState}`);
        await couchLamp.toggle();

        // Wait for state to update
        await delay(500);

        expect(couchLamp.state).toBe(originalState);
        logger.info(`Restored to original state: ${couchLamp.state}`);
    }, 25000); // 25s timeout for this test

    it('should call turn_on with typed parameters (using generated types)', async () => {
        const couchLamp = typed.getEntity(COUCH_LAMP_ID);

        // If already on, turn off first
        if (couchLamp.state === 'on') {
            logger.info('Light is on, turning off first');
            await couchLamp.turn_off();
            await delay(500);
        }

        // Now turn on with typed params (empty for onoff-only light)
        logger.info('Calling turn_on()');
        await couchLamp.turn_on({}); // TypeScript validates the params shape using generated types

        // Wait for state to update
        await delay(500);

        expect(couchLamp.state).toBe('on');
        logger.info('turn_on() succeeded');
    }, 25000);

    it('should call turn_off with typed parameters (using generated types)', async () => {
        const couchLamp = typed.getEntity(COUCH_LAMP_ID);

        // Ensure light is on first
        if (couchLamp.state === 'off') {
            logger.info('Light is off, turning on first');
            await couchLamp.turn_on();
            await delay(500);
        }

        // Turn off with typed params
        logger.info('Calling turn_off()');
        await couchLamp.turn_off({}); // Could also pass { transition: 1 } etc. - validated by generated types

        // Wait for state to update
        await delay(500);

        expect(couchLamp.state).toBe('off');
        logger.info('turn_off() succeeded');
    }, 25000);
});
