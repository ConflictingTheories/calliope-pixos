/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – Save status bus
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P2-07) Domain save paths report through this bus — never
 * `alert()`.  The shell renders the latest status; the
 * SaveCoordinator (core/project/saveCoordinator.js) is the
 * programmatic counterpart for tools migrated to the new core.
 *
 * The status lifecycle is an explicit finite state machine
 * (see shared/state-machine.js).  States: idle, validating,
 * writing, retrying, saved, error.  Any event can fire from any
 * state, preserving the previous permissive behavior while making
 * the state graph explicit for UX, DX, and AX.
 *
 * All public exports keep their exact signatures so existing
 * callers (app.jsx etc.) continue to work unchanged.
 */

import { useState, useEffect } from 'react';
import { createMachine } from '../shared/state-machine.js';

const SAVE_PROGRESS = 'SAVE_PROGRESS';
const SAVE_OK = 'SAVE_OK';
const SAVE_ERROR = 'SAVE_ERROR';

/** Build the save status machine.  Each instance owns its own state. */
function createSaveStatusMachine() {
  return createMachine({
    initial: 'idle',
    context: { path: null, message: '', at: 0 },
    states: {
      idle: {
        on: {
          [SAVE_PROGRESS]: { target: (ctx, payload) => payload.stage },
          [SAVE_OK]: { target: 'saved' },
          [SAVE_ERROR]: { target: 'error' },
        },
      },
      validating: {
        on: {
          [SAVE_PROGRESS]: { target: (ctx, payload) => payload.stage },
          [SAVE_OK]: { target: 'saved' },
          [SAVE_ERROR]: { target: 'error' },
        },
      },
      writing: {
        on: {
          [SAVE_PROGRESS]: { target: (ctx, payload) => payload.stage },
          [SAVE_OK]: { target: 'saved' },
          [SAVE_ERROR]: { target: 'error' },
        },
      },
      retrying: {
        on: {
          [SAVE_PROGRESS]: { target: (ctx, payload) => payload.stage },
          [SAVE_OK]: { target: 'saved' },
          [SAVE_ERROR]: { target: 'error' },
        },
      },
      saved: {
        on: {
          [SAVE_PROGRESS]: { target: (ctx, payload) => payload.stage },
          [SAVE_OK]: { target: 'saved' },
          [SAVE_ERROR]: { target: 'error' },
        },
      },
      error: {
        on: {
          [SAVE_PROGRESS]: { target: (ctx, payload) => payload.stage },
          [SAVE_OK]: { target: 'saved' },
          [SAVE_ERROR]: { target: 'error' },
        },
      },
    },
  });
}

// Module-level singleton so all callers and hooks share one status bus.
const machine = createSaveStatusMachine();

const listeners = new Set();

function emit(status) {
  for (const fn of [...listeners]) {
    try {
      fn(status);
    } catch (err) {
      console.error('[saveStatus] listener threw:', err);
    }
  }
}

/** Build a status payload with a timestamp. */
function payload(kind, path, message) {
  const now = Date.now();
  machine.setContext({ path: path || null, message, at: now });
  return { kind, path, message, at: now };
}

/**
 * Report a successful save (replaces alert('...saved successfully!')).
 * Transitions the machine to 'saved'.
 */
export function reportSaveOk(path, message) {
  const msg = message || `Saved ${path}`;
  const status = payload('saved', path, msg);
  machine.send(SAVE_OK); // fires listeners after context is set
  emit(status);
}

/**
 * Report a failed save (replaces alert('Failed to save...')). The document stays dirty.
 * Transitions the machine to 'error'.
 */
export function reportSaveError(path, error) {
  const message = error && error.message ? error.message : String(error);
  console.error(`[saveStatus] Save failed for ${path}:`, error);
  const status = payload('error', path, `Save failed: ${message}`);
  machine.send(SAVE_ERROR);
  emit(status);
}

/**
 * Report transient save progress (validating / writing / retrying).
 * Transitions the machine to the reported stage.
 */
export function reportSaveProgress(path, stage, message) {
  const msg = message || `${stage}: ${path}`;
  const status = payload(stage, path, msg);
  machine.send(SAVE_PROGRESS, { stage });
  emit(status);
}

/** React hook: the latest save status for shell chrome. */
export function useSaveStatus() {
  const [status, setStatus] = useState(() => {
    const { path, message, at } = machine.context;
    return { kind: machine.state, path, message, at };
  });
  useEffect(() => {
    const unsub = machine.on(notification => {
      const { path, message, at } = machine.context;
      setStatus({ kind: notification.state, path, message, at });
    });
    return unsub;
  }, []);
  return status;
}

export function getLastSaveStatus() {
  const { path, message, at } = machine.context;
  return { kind: machine.state, path, message, at };
}
