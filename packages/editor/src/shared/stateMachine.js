/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Shared – Finite State Machine
 * Re-exports the canonical zero-dependency finite state machine
 * from `pixospritz-core` so editor and engine share a single,
 * de-duplicated state-machine core, plus `createBooleanMachine`
 * convenience wrapper for two-state UI flags.
 */

import { createMachine } from 'pixospritz-core/engine/core/stateMachine.js';

export { createMachine };

/**
 * Create a state machine with a single boolean-like state (two states).
 * Convenience wrapper for the common "idle / active" pattern.
 *
 * @param {{ idleState?: string, activeState?: string, context: any }} [options]
 * @param {string} [options.idleState='idle']
 * @param {string} [options.activeState='active']
 * @param {{ idleState?: string, activeState?: string, context: any }} [options.context]
 * @returns {Object} machine with `ACTIVATE` and `DEACTIVATE` transitions
 */
export function createBooleanMachine({ idleState = 'idle', activeState = 'active', context } = {}) {
  return createMachine({
    initial: idleState,
    context,
    states: {
      [idleState]: {
        on: {
          ACTIVATE: { target: activeState },
        },
      },
      [activeState]: {
        on: {
          DEACTIVATE: { target: idleState },
        },
      },
    },
  });
}
