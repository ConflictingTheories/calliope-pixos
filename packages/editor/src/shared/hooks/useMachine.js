/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Shared Hook – useMachine
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * React hook that binds a state-machine instance to a component.
 * Forces a re-render on every transition so the UI always reflects
 * the current state and context.
 *
 * @param {import('../state-machine.js').ReturnType<typeof createMachine>} machine
 * @returns {{state:string, context:Object, send:Function, canSend:Function,
 *            matches:Function, setContext:Function, toJSON:Function}}
 */

import { useState, useEffect, useCallback } from 'react';

/**
 * React hook that manages machine.
 * @param {StateMachine} machine - Machine.
 * @returns {Record<string, any>}
 */
export function useMachine(machine) {
  const [, setTick] = useState(0);

  // Subscribe to transitions and force a re-render.
  useEffect(() => {
    const unsub = machine.on(() => setTick(t => t + 1));
    return unsub;
  }, [machine]);

  // Memoize send so downstream consumers don't get a new fn each render.
  const send = useCallback((event, payload) => machine.send(event, payload), [machine]);
  const canSend = useCallback(event => machine.canSend(event), [machine]);
  const matches = useCallback(state => machine.matches(state), [machine]);
  const setContext = useCallback(partial => machine.setContext(partial), [machine]);
  const toJSON = useCallback(() => machine.toJSON(), [machine]);

  return {
    state: machine.state,
    context: machine.context,
    send,
    canSend,
    matches,
    setContext,
    toJSON,
  };
}
