/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Editor State Machines
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Explicit finite state machines for the map editor workflow,
 * replacing scattered booleans and string enums that were implicit
 * state machines.
 *
 * Machines:
 *  - editorModeMachine: tiles / sprites / objects / triggers /
 *                       lights / animatedTiles / attributes
 *  - toolMachine: paint / erase / pick (only valid in tiles mode)
 *  - paintingMachine: idle / painting (drag-painting across cells)
 *
 * Each machine is a factory function so multiple editor instances
 * can each own independent state.
 */

import { createMachine } from '../../shared/stateMachine.js';

// ------------------------------------------------------------------
// Editor mode machine
// ------------------------------------------------------------------

const EDITOR_MODES = [
  'tiles',
  'sprites',
  'objects',
  'animatedTiles',
  'lights',
  'portals',
  'attributes',
  'triggers',
  'skybox',
];

/**
 * Build an editor-mode machine for one map editor instance.
 * @returns {*}
 */
export function createEditorModeMachine() {
  const states = {};
  for (const mode of EDITOR_MODES) {
    states[mode] = {
      on: {},
    };
  }
  // Every mode can transition to every other mode.
  for (const from of EDITOR_MODES) {
    for (const to of EDITOR_MODES) {
      if (from !== to) {
        states[from].on[`SET_MODE_${to.toUpperCase()}`] = { target: to };
      }
    }
  }
  return createMachine({
    initial: 'tiles',
    context: { previousMode: null },
    states,
  });
}

/**
 * Convenience: send a mode-change event.
 * @param {import('../../shared/stateMachine.js').ReturnType<typeof createMachine>} machine
 * @param {string} mode
 * @returns {{ handled: boolean }}
 */
export function setEditorMode(machine, mode) {
  if (!EDITOR_MODES.includes(mode)) {
    console.warn(`[mapEditorMachines] unknown editor mode "${mode}"`);
    return { handled: false };
  }
  return machine.send({ type: `SET_MODE_${mode.toUpperCase()}` });
}

// ------------------------------------------------------------------
// Tool machine (nested within tiles mode)
// ------------------------------------------------------------------

/**
 * Build a tool machine.
 * @returns {*}
 */
export function createToolMachine() {
  const toolStates = ['select', 'paint', 'erase', 'pick', 'fill', 'rect', 'line', 'height'];
  const states = {};
  for (const from of toolStates) {
    states[from] = { on: {} };
    for (const to of toolStates) {
      if (from !== to) {
        states[from].on[`SET_TOOL_${to.toUpperCase()}`] = { target: to };
      }
    }
  }
  return createMachine({
    initial: 'paint',
    context: { previousTool: null },
    states,
  });
}

/**
 * Sets tool.
 * @param {StateMachine} machine - Machine.
 * @param {string} tool - Tool.
 * @returns {{ handled: boolean }}
 */
export function setTool(machine, tool) {
  if (!['select', 'paint', 'erase', 'pick', 'fill', 'rect', 'line', 'height'].includes(tool)) {
    console.warn(`[mapEditorMachines] unknown tool "${tool}"`);
    return { handled: false };
  }
  return machine.send({ type: `SET_TOOL_${tool.toUpperCase()}` });
}

// ------------------------------------------------------------------
// Painting machine
// ------------------------------------------------------------------

/** Build a painting machine for drag-painting across cells.
 *
 * States:
 *  - idle    : not currently painting
 *  - painting: mouse button held, painting across cells
 *
 * Events:
 *  - PAINT_START  : begin a paint stroke (idle -> painting)
 *  - PAINT_MOVE   : move to a new cell while painting (stays in painting)
 *  - PAINT_END    : end the stroke (painting -> idle)
 *  - TOOL_CHANGE  : tool changed mid-stroke -> end stroke (painting -> idle)
 *  - MODE_CHANGE  : left tiles mode -> end stroke (painting -> idle)
 * @returns {*}
 */
export function createPaintingMachine() {
  return createMachine({
    initial: 'idle',
    context: {
      lastCell: null, // { x, y } | null
      strokeCells: [], // cells painted in current stroke, in order
    },
    states: {
      idle: {
        entry: ctx => {
          ctx.lastCell = null;
          ctx.strokeCells = [];
        },
        on: {
          PAINT_START: {
            target: 'painting',
            action: (ctx, payload) => {
              ctx.lastCell = payload;
              ctx.strokeCells = [payload];
            },
          },
        },
      },
      painting: {
        on: {
          PAINT_MOVE: {
            target: 'painting',
            guard: (ctx, payload) => {
              const cell = payload;
              if (!ctx.lastCell) return true;
              return cell.x !== ctx.lastCell.x || cell.y !== ctx.lastCell.y;
            },
            action: (ctx, payload) => {
              ctx.lastCell = payload;
              ctx.strokeCells.push(payload);
            },
          },
          PAINT_END: { target: 'idle' },
          TOOL_CHANGE: { target: 'idle' },
          MODE_CHANGE: { target: 'idle' },
        },
      },
    },
  });
}

/**
 * Paints start.
 * @param {StateMachine} machine - Machine.
 * @param {*} cell - Cell.
 * @returns {*}
 */
export function paintStart(machine, cell) {
  return machine.send({ type: 'PAINT_START' }, cell);
}

/**
 * Paints move.
 * @param {StateMachine} machine - Machine.
 * @param {*} cell - Cell.
 * @returns {*}
 */
export function paintMove(machine, cell) {
  return machine.send({ type: 'PAINT_MOVE' }, cell);
}

/**
 * Paints end.
 * @param {StateMachine} machine - Machine.
 * @returns {*}
 */
export function paintEnd(machine) {
  return machine.send({ type: 'PAINT_END' });
}

/**
 * Paints tool change.
 * @param {StateMachine} machine - Machine.
 * @returns {*}
 */
export function paintToolChange(machine) {
  return machine.send({ type: 'TOOL_CHANGE' });
}

/**
 * Paints mode change.
 * @param {StateMachine} machine - Machine.
 * @returns {*}
 */
export function paintModeChange(machine) {
  return machine.send({ type: 'MODE_CHANGE' });
}
