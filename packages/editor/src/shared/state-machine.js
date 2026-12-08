/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Shared – Finite State Machine
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * A tiny, dependency-free finite state machine for making implicit
 * state machines explicit.  Use it wherever scattered booleans,
 * status strings, and scattered `if` branches are hiding a state
 * graph.
 *
 * Design goals:
 *  - Zero dependencies (plain JS, works in Node, browser, tests)
 *  - Explicit states, events, transitions, guards, actions
 *  - Extended context (the "data" that travels with the state)
 *  - Transition events so React hooks and observers can react
 *  - Backward-compatible adoption: wrap existing state, don't replace it
 *
 * Example:
 *   const machine = createMachine({
 *     initial: 'idle',
 *     context: { attempts: 0 },
 *     states: {
 *       idle: {
 *         entry: ctx => { ctx.attempts = 0; },
 *         on: {
 *           SAVE_START: { target: 'validating' },
 *         },
 *       },
 *       validating: {
 *         on: {
 *           SAVE_OK:   { target: 'saved' },
 *           SAVE_FAIL: { target: 'error' },
 *           WRITE:     { target: 'writing' },
 *         },
 *       },
 *       saved: {
 *         entry: ctx => { ctx.attempts = 0; },
 *       },
 *       error: {
 *         on: {
 *           RETRY: { target: 'validating' },
 *         },
 *       },
 *     },
 *   });
 *
 *   machine.send({ type: 'SAVE_START' });
 *   console.log(machine.state); // 'validating'
 *   machine.on(({ state, prevState, event }) => { ... });
 */

// -----------------------------------------------------------------
// Types (documentation only, no runtime dependency)
// @typedef {string} State
// @typedef {string} Event
// @typedef {Object} TransitionConfig
// @property {State} target          state to transition into
// @property {(ctx, payload) => boolean} [guard]  transition only if true
// @property {(ctx, payload) => void} [action]    run during transition
// @typedef {Object} StateConfig
// @property {(ctx, payload) => void} [entry]   run on entering state
// @property {(ctx, payload) => void} [exit]    run on leaving state
// @property {Record<Event, TransitionConfig>} [on]   event -> transition
// @typedef {Object} MachineOptions
// @property {State} initial
// @property {Object} [context]       extended state (mutable, shared)
// @property {Record<State, StateConfig>} states

/**
 * Create a finite state machine.
 *
 * @param {MachineOptions} options
 * @returns {Object} machine with:
 *   - {State} state           current state (getter)
 *   - {Object} context        extended context (getter, mutable)
 *   - {Function} send(event, payload) -> { state, prevState, handled, ctx }
 *   - {Function} canSend(event) -> boolean
 *   - {Function} matches(state) -> boolean
 *   - {Function} setContext(partial) -> merge into context
 *   - {Function} on(event, listener) -> unsubscribe
 *   - {Function} toJSON() -> serializable snapshot
 */
export function createMachine({ initial, context = {}, states } = {}) {
  if (!initial) throw new Error('createMachine: initial state is required');
  if (!states || typeof states !== 'object') {
    throw new Error('createMachine: states object is required');
  }
  if (!(initial in states)) {
    throw new Error(`createMachine: initial state "${initial}" not declared in states`);
  }

  /** @type {State} */
  let current = initial;
  /** @type {Object} */
  let ctx = { ...context };
  /** @type {Set<Function>} */
  const listeners = new Set();

  /** Call the entry action of the initial state once at construction. */
  const initialEntry = states[initial] && states[initial].entry;
  if (typeof initialEntry === 'function') {
    try {
      initialEntry(ctx, undefined);
    } catch (err) {
      console.error(`[state-machine] entry action for "${initial}" threw:`, err);
    }
  }

  /** Resolve the transition config for an event in the current state. */
  function resolve(eventName) {
    const stateDef = states[current];
    if (!stateDef) return null;
    const on = stateDef.on;
    if (!on) return null;
    return on[eventName] || null;
  }

  /**
   * Send an event into the machine.  Accepts a string event name or an
   * event object with a `type` property (e.g. `{ type: 'START' }`).
   * @param {string|{type:string}} event
   * @param {*} [payload]
   * @returns {{state:State, prevState:State, handled:boolean, ctx:Object}}
   */
  function send(event, payload) {
    const eventName = typeof event === 'string' ? event : event.type;
    const prevState = current;
    const transition = resolve(eventName);

    if (!transition) {
      return { state: current, prevState, handled: false, ctx };
    }

    // Guard: transition only if the guard returns true.
    if (transition.guard && typeof transition.guard === 'function') {
      if (!transition.guard(ctx, payload)) {
        return { state: current, prevState, handled: false, ctx };
      }
    }

    // Resolve the target state (allows a function for dynamic targets).
    const target =
      typeof transition.target === 'function' ? transition.target(ctx, payload) : transition.target;
    if (!target || !(target in states)) {
      console.error(`[state-machine] invalid target state "${target}" for event "${eventName}"`);
      return { state: current, prevState, handled: false, ctx };
    }

    // Exit action on the state we're leaving.
    const exit = states[prevState] && states[prevState].exit;
    if (typeof exit === 'function') {
      try {
        exit(ctx, payload);
      } catch (err) {
        console.error(`[state-machine] exit action for "${prevState}" threw:`, err);
      }
    }

    // Transition action.
    if (typeof transition.action === 'function') {
      try {
        transition.action(ctx, payload);
      } catch (err) {
        console.error(`[state-machine] transition action "${eventName}" threw:`, err);
      }
    }

    // Enter action on the target state.
    current = target;
    const entry = states[current] && states[current].entry;
    if (typeof entry === 'function') {
      try {
        entry(ctx, payload);
      } catch (err) {
        console.error(`[state-machine] entry action for "${current}" threw:`, err);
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
        console.error('[state-machine] listener threw:', err);
      }
    }

    return { state: current, prevState, handled: true, ctx };
  }

  /** Whether an event would be handled in the current state. */
  function canSend(event) {
    return !!resolve(event);
  }

  /** Whether the machine is currently in `state`. */
  function matches(state) {
    return current === state;
  }

  /** Merge a partial object into the extended context. */
  function setContext(partial) {
    if (partial && typeof partial === 'object') {
      ctx = { ...ctx, ...partial };
    }
    return ctx;
  }

  /** Subscribe to transition notifications. Returns an unsubscribe function. */
  function on(listener) {
    if (typeof listener !== 'function') {
      throw new Error('state-machine: listener must be a function');
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** Serializable snapshot for debugging / persistence. */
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

/**
 * Create a state machine with a single boolean-like state (two states).
 * Convenience wrapper for the common "idle / active" pattern.
 *
 * @param {Object} [options]
 * @param {string} [options.idleState='idle']
 * @param {string} [options.activeState='active']
 * @param {Object} [options.context]
 * @returns {Object} machine plus `activate()` and `deactivate()` helpers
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
