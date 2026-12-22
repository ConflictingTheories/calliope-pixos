import { debugError } from '../utils/debugLogger.js';
/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Core JS – Finite State Machine (Lite)
 * ---------------------------------------------------------------
 * Copyright (c) 2020-2026 Kyle Derby MacInnis
 *
 * A tiny, dependency-free finite state machine for the game engine
 * core.  Mirrors the editor's shared/state-machine.js API so the
 * same state-machine concepts work on both sides of the JS/C boundary.
 *
 * Designed for engine subsystems (lifecycle, audio context, WebGL
 * context loss, cutscene playback) where explicit state graphs
 * prevent "impossible state" bugs.
 *
 * Example:
 *   const machine = createMachine({
 *     initial: 'idle',
 *     states: {
 *       idle: { on: { START: { target: 'running' } } },
 *       running: { on: { STOP: { target: 'idle' } } },
 *     },
 *   });
 *   machine.send({ type: 'START' });
 *   console.log(machine.state); // 'running'
 */

/**
 * Creates machine.
 * @param {{ initial?: any, context?: any, states?: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createMachine({ initial, context = {}, states } = {}) {
  if (!initial) throw new Error('createMachine: initial state is required');
  if (!states || typeof states !== 'object') {
    throw new Error('createMachine: states object is required');
  }
  if (!(initial in states)) {
    throw new Error(`createMachine: initial state "${initial}" not declared in states`);
  }

  let current = initial;
  let ctx = { ...context };
  const listeners = new Set();

  /**
   * @param {string} eventName - Event name.
   * @returns {*|null}
   */
  function resolve(eventName) {
    const stateDef = states[current];
    if (!stateDef) return null;
    const on = stateDef.on;
    if (!on) return null;
    return on[eventName] || null;
  }

  // Call the entry action of the initial state once at construction.
  const initialEntry = states[initial] && states[initial].entry;
  if (typeof initialEntry === 'function') {
    try {
      initialEntry(ctx, undefined);
    } catch (err) {
      debugError('stateMachine', `[state-machine] entry action for "${initial}" threw:`, err);
    }
  }

  /**
   * Sends a message or event.
   * @param {Event} event - Event.
   * @param {Object} payload - Payload.
   * @returns {{ state: any, prevState: any, handled: boolean, ctx: any }}
   */
  function send(event, payload) {
    const eventName = typeof event === 'string' ? event : event.type;
    const prevState = current;
    const transition = resolve(eventName);

    if (!transition) {
      return { state: current, prevState, handled: false, ctx };
    }

    if (transition.guard && typeof transition.guard === 'function') {
      if (!transition.guard(ctx, payload)) {
        return { state: current, prevState, handled: false, ctx };
      }
    }

    const target =
      typeof transition.target === 'function' ? transition.target(ctx, payload) : transition.target;
    if (!target || !(target in states)) {
      return { state: current, prevState, handled: false, ctx };
    }

    const exit = states[prevState] && states[prevState].exit;
    if (typeof exit === 'function') {
      try {
        exit(ctx, payload);
      } catch (err) {
        debugError('stateMachine', `[state-machine] exit action for "${prevState}" threw:`, err);
      }
    }

    if (typeof transition.action === 'function') {
      try {
        transition.action(ctx, payload);
      } catch (err) {
        debugError('stateMachine', `[state-machine] transition action "${eventName}" threw:`, err);
      }
    }

    current = target;

    const entry = states[current] && states[current].entry;
    if (typeof entry === 'function') {
      try {
        entry(ctx, payload);
      } catch (err) {
        debugError('stateMachine', `[state-machine] entry action for "${current}" threw:`, err);
      }
    }

    const notification = {
      type: 'transition',
      event: eventName,
      prevState,
      state: current,
      ctx,
      payload,
    };
    for (const fn of [...listeners]) {
      try {
        fn(notification);
      } catch (err) {
        debugError('stateMachine', '[state-machine] listener threw:', err);
      }
    }

    return { state: current, prevState, handled: true, ctx };
  }

  /**
   * Checks whether send.
   * @param {string} eventName - Event name.
   * @returns {boolean}
   */
  function canSend(eventName) {
    return !!resolve(eventName);
  }

  /**
   * @param {Object} state - State.
   * @returns {boolean}
   */
  function matches(state) {
    return current === state;
  }

  /**
   * Sets context.
   * @param {*} partial - Partial.
   */
  function setContext(partial) {
    if (partial && typeof partial === 'object') {
      ctx = { ...ctx, ...partial };
    }
    return ctx;
  }

  /**
   * @param {Function} listener - Listener.
   * @returns {Function}
   */
  function on(listener) {
    if (typeof listener !== 'function') {
      throw new Error('state-machine: listener must be a function');
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /**
   * Serializes this instance to a plain JSON-compatible object.
   * @returns {{ state: any, ctx: Record<string, any> }}
   */
  function toJSON() {
    return { state: current, ctx: { ...ctx } };
  }

  return {
    get state() {
      return current;
    },
    get context() {
      return ctx;
    },
    send,
    canSend,
    matches,
    setContext,
    on,
    toJSON,
  };
}
