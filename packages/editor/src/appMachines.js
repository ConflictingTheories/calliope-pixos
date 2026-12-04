/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – App State Machines
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Explicit finite state machines for the editor shell workflow,
 * replacing scattered booleans and implicit state transitions.
 *
 * Machines:
 *  - tabsMachine: empty / one / many (tab lifecycle)
 *  - pendingCloseMachine: idle / awaiting-confirmation (dirty tab close)
 *  - supportMachine: closed / menu-open / panel-pinned / panel-open
 *  - svrnPublishMachine: idle / busy / done / error (publish to SVRN)
 *  - zipLoaderMachine: idle / loading / loaded / error (package loading)
 *
 * Each machine is a factory so multiple editor instances own
 * independent state.
 */

import { createMachine, createBooleanMachine } from './shared/state-machine.js';

// ------------------------------------------------------------------
// Tabs machine
// ------------------------------------------------------------------

const TAB_STATES = ['empty', 'one', 'many'];

/** Build a tab lifecycle machine for one editor instance. */
export function createTabsMachine() {
  return createMachine({
    initial: 'empty',
    context: { tabs: [], activeTabId: null },
    states: {
      empty: {
        entry: ctx => {
          ctx.tabs = [];
          ctx.activeTabId = null;
        },
        on: {
          OPEN_TAB: {
            target: 'one',
            action: (ctx, payload) => {
              ctx.tabs.push(payload.tab);
              ctx.activeTabId = payload.tab.id;
            },
          },
        },
      },
      one: {
        on: {
          OPEN_TAB: {
            target: 'many',
            action: (ctx, payload) => {
              ctx.tabs.push(payload.tab);
              ctx.activeTabId = payload.tab.id;
            },
          },
          CLOSE_TAB: {
            target: 'empty',
            action: (ctx, payload) => {
              ctx.tabs = ctx.tabs.filter(t => t.id !== payload.tabId);
              if (ctx.activeTabId === payload.tabId) ctx.activeTabId = null;
            },
          },
          ACTIVATE_TAB: {
            target: 'one',
            action: (ctx, payload) => {
              ctx.activeTabId = payload.tabId;
            },
          },
        },
      },
      many: {
        on: {
          OPEN_TAB: {
            target: 'many',
            action: (ctx, payload) => {
              ctx.tabs.push(payload.tab);
              ctx.activeTabId = payload.tab.id;
            },
          },
          CLOSE_TAB: {
            target: (ctx, payload) => {
              const next = ctx.tabs.filter(t => t.id !== payload.tabId);
              return next.length <= 1 ? (next.length === 0 ? 'empty' : 'one') : 'many';
            },
            action: (ctx, payload) => {
              ctx.tabs = ctx.tabs.filter(t => t.id !== payload.tabId);
              if (ctx.activeTabId === payload.tabId) {
                const remaining = ctx.tabs.filter(t => t.id !== payload.tabId);
                ctx.activeTabId = remaining.length > 0 ? remaining[remaining.length - 1].id : null;
              }
            },
          },
          ACTIVATE_TAB: {
            target: 'many',
            action: (ctx, payload) => {
              ctx.activeTabId = payload.tabId;
            },
          },
        },
      },
    },
  });
}

export function openTab(machine, tab) {
  return machine.send({ type: 'OPEN_TAB', tab });
}

export function closeTab(machine, tabId) {
  return machine.send({ type: 'CLOSE_TAB', tabId });
}

export function activateTab(machine, tabId) {
  return machine.send({ type: 'ACTIVATE_TAB', tabId });
}

export function cycleTab(machine, direction) {
  return machine.send({ type: 'CYCLE_TAB', direction });
}

// ------------------------------------------------------------------
// Pending close confirmation machine
// ------------------------------------------------------------------

/** Build a pending-close machine.  A dirty tab close routes through
 *  an in-app confirmation (never window.confirm, never silent loss). */
export function createPendingCloseMachine() {
  return createBooleanMachine({
    idleState: 'idle',
    activeState: 'awaiting-confirmation',
  });
}

export function requestClose(machine) {
  return machine.send({ type: 'ACTIVATE' });
}

export function confirmClose(machine) {
  return machine.send({ type: 'DEACTIVATE' });
}

export function cancelClose(machine) {
  return machine.send({ type: 'DEACTIVATE' });
}

// ------------------------------------------------------------------
// Support panel machine
// ------------------------------------------------------------------

/** Three coupled booleans (preference, pinned, menuOpen) with the
 *  invariant: opening the panel closes the menu; opening the menu
 *  unpins the panel.  Explicit states replace the boolean soup.
 *
 *  States:
 *    closed        - nothing open
 *    menu-open     - support menu dropdown open
 *    panel-pinned  - support panel pinned open
 *    panel-open    - support panel open (unpinned)
 */
export function createSupportMachine() {
  return createMachine({
    initial: 'closed',
    context: { preference: false },
    states: {
      closed: {
        on: {
          OPEN_MENU: { target: 'menu-open' },
          TOGGLE_PANEL: {
            target: (ctx, payload) => {
              const on = !ctx.preference;
              ctx.preference = on;
              return on ? 'panel-pinned' : 'closed';
            },
          },
        },
      },
      'menu-open': {
        on: {
          CLOSE_MENU: { target: 'closed' },
          OPEN_PANEL_FROM_MENU: {
            target: (ctx, payload) => {
              ctx.preference = true;
              return 'panel-pinned';
            },
          },
        },
      },
      'panel-pinned': {
        on: {
          UNPIN_PANEL: {
            target: 'panel-open',
            action: ctx => {
              ctx.preference = false;
            },
          },
          PIN_PANEL: { target: 'panel-pinned' },
        },
      },
      'panel-open': {
        on: {
          PIN_PANEL: {
            target: 'panel-pinned',
            action: ctx => {
              ctx.preference = true;
            },
          },
          CLOSE_PANEL: { target: 'closed' },
        },
      },
    },
  });
}

export function supportOpenMenu(machine) {
  return machine.send({ type: 'OPEN_MENU' });
}

export function supportCloseMenu(machine) {
  return machine.send({ type: 'CLOSE_MENU' });
}

export function supportTogglePanel(machine) {
  return machine.send({ type: 'TOGGLE_PANEL' });
}

export function supportUnpinPanel(machine) {
  return machine.send({ type: 'UNPIN_PANEL' });
}

export function supportPinPanel(machine) {
  return machine.send({ type: 'PIN_PANEL' });
}

export function supportOpenPanelFromMenu(machine) {
  return machine.send({ type: 'OPEN_PANEL_FROM_MENU' });
}

export function supportClosePanel(machine) {
  return machine.send({ type: 'CLOSE_PANEL' });
}

// ------------------------------------------------------------------
// SVRN publish machine
// ------------------------------------------------------------------

/** Publish to SVRN: idle → busy → done/error.
 *  Any event accepted from any state (permissive), matching the
 *  previous try/catch/finally behaviour but explicit.
 */
export function createSvrnPublishMachine() {
  return createMachine({
    initial: 'idle',
    context: { open: false, error: null, filename: null },
    states: {
      idle: {
        on: {
          OPEN: {
            target: 'idle',
            action: ctx => {
              ctx.open = true;
              ctx.error = null;
            },
          },
          CLOSE: {
            target: 'idle',
            action: ctx => {
              ctx.open = false;
            },
          },
          PUBLISH_START: {
            target: 'busy',
            action: ctx => {
              ctx.open = true;
              ctx.error = null;
            },
          },
        },
      },
      busy: {
        on: {
          PUBLISH_OK: {
            target: 'done',
            action: (ctx, payload) => {
              ctx.open = false;
              ctx.filename = payload && payload.filename;
              ctx.error = null;
            },
          },
          PUBLISH_FAIL: {
            target: 'error',
            action: (ctx, payload) => {
              ctx.open = false;
              ctx.error = payload && payload.message;
              ctx.filename = null;
            },
          },
          CLOSE: {
            target: 'idle',
            action: ctx => {
              ctx.open = false;
            },
          },
        },
      },
      done: {
        on: {
          CLOSE: { target: 'idle' },
          PUBLISH_START: {
            target: 'busy',
            action: ctx => {
              ctx.error = null;
            },
          },
        },
      },
      error: {
        on: {
          CLOSE: {
            target: 'idle',
            action: ctx => {
              ctx.error = null;
            },
          },
          PUBLISH_START: {
            target: 'busy',
            action: ctx => {
              ctx.error = null;
            },
          },
        },
      },
    },
  });
}

export function svrnOpen(machine) {
  return machine.send({ type: 'OPEN' });
}

export function svrnClose(machine) {
  return machine.send({ type: 'CLOSE' });
}

export function svrnPublishStart(machine) {
  return machine.send({ type: 'PUBLISH_START' });
}

export function svrnPublishOk(machine, filename) {
  return machine.send({ type: 'PUBLISH_OK', filename });
}

export function svrnPublishFail(machine, message) {
  return machine.send({ type: 'PUBLISH_FAIL', message });
}

// ------------------------------------------------------------------
// Zip loader machine
// ------------------------------------------------------------------

/** Package file loading: idle → loading → loaded / error. */
export function createZipLoaderMachine() {
  return createMachine({
    initial: 'idle',
    context: { error: null },
    states: {
      idle: {
        on: {
          LOAD_START: {
            target: 'loading',
            action: ctx => {
              ctx.error = null;
            },
          },
        },
      },
      loading: {
        on: {
          LOAD_OK: { target: 'loaded' },
          LOAD_FAIL: {
            target: 'error',
            action: (ctx, payload) => {
              ctx.error = payload && payload.message;
            },
          },
        },
      },
      loaded: {
        on: {
          LOAD_START: {
            target: 'loading',
            action: ctx => {
              ctx.error = null;
            },
          },
        },
      },
      error: {
        on: {
          LOAD_START: {
            target: 'loading',
            action: ctx => {
              ctx.error = null;
            },
          },
        },
      },
    },
  });
}

export function zipLoadStart(machine) {
  return machine.send({ type: 'LOAD_START' });
}

export function zipLoadOk(machine) {
  return machine.send({ type: 'LOAD_OK' });
}

export function zipLoadFail(machine, message) {
  return machine.send({ type: 'LOAD_FAIL', message });
}
