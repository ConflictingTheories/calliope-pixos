/*
 * ---------------------------------------------------------------
 *      PixoSpritz – Editor – Unified Undo / Redo Hook (ED-03)
 * ---------------------------------------------------------------
 * Unifies the editor's three undo/redo scopes into a single,
 * deterministic precedence model surfaced to the shell toolbar
 * and Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y shortcuts:
 *
 *   1. Focused tool undo handler (`bus.undoHandler`) when it has
 *      an available undo/redo step.
 *   2. Most recent action between the global `CommandBus` stack
 *      and the cross-asset `intentTransaction` stack (New NPC,
 *      New Room, New Portal, New Quest).
 */

import { useCallback, useEffect, useState } from 'react';

/**
 * Pure precedence resolver (exported for unit tests).
 *
 * @param {object} params
 * @param {import('../../core/commands/commandBus.js').CommandBus|null} params.bus
 * @param {object|null} params.intentTx
 */
export function resolveUnifiedHistoryState({ bus, intentTx }) {
  const toolHandler = bus?.undoHandler || null;
  const toolCanUndo = Boolean(
    toolHandler && typeof toolHandler.canUndo === 'function' && toolHandler.canUndo()
  );
  const toolCanRedo = Boolean(
    toolHandler && typeof toolHandler.canRedo === 'function' && toolHandler.canRedo()
  );

  const busStackCanUndo = Boolean(bus && bus.undoStack && bus.undoStack.length > 0);
  const busStackCanRedo = Boolean(bus && bus.redoStack && bus.redoStack.length > 0);
  const intentCanUndo = Boolean(intentTx && intentTx.canUndo());
  const intentCanRedo = Boolean(intentTx && intentTx.canRedo());

  let undoSource = null;
  let undoLabel = null;
  if (toolCanUndo) {
    undoSource = 'tool';
    undoLabel =
      (typeof toolHandler.getUndoLabel === 'function' && toolHandler.getUndoLabel()) || null;
  } else if (busStackCanUndo && intentCanUndo) {
    const busTs = typeof bus.peekUndoTimestamp === 'function' ? bus.peekUndoTimestamp() : 0;
    const intentTs = intentTx.peekUndo()?.timestamp ?? 0;
    if (intentTs >= busTs) {
      undoSource = 'intent';
      undoLabel = intentTx.peekUndo()?.label || null;
    } else {
      undoSource = 'bus';
      const top = bus.undoStack[bus.undoStack.length - 1];
      undoLabel = top?.command?.undoLabel || top?.command?.label || null;
    }
  } else if (busStackCanUndo) {
    undoSource = 'bus';
    const top = bus.undoStack[bus.undoStack.length - 1];
    undoLabel = top?.command?.undoLabel || top?.command?.label || null;
  } else if (intentCanUndo) {
    undoSource = 'intent';
    undoLabel = intentTx.peekUndo()?.label || null;
  }

  let redoSource = null;
  let redoLabel = null;
  if (toolCanRedo) {
    redoSource = 'tool';
    redoLabel =
      (typeof toolHandler.getRedoLabel === 'function' && toolHandler.getRedoLabel()) || null;
  } else if (busStackCanRedo && intentCanRedo) {
    const busTs = typeof bus.peekRedoTimestamp === 'function' ? bus.peekRedoTimestamp() : 0;
    const intentTs = intentTx.peekRedo()?.timestamp ?? 0;
    if (intentTs >= busTs) {
      redoSource = 'intent';
      redoLabel = intentTx.peekRedo()?.label || null;
    } else {
      redoSource = 'bus';
      const top = bus.redoStack[bus.redoStack.length - 1];
      redoLabel = top?.command?.undoLabel || top?.command?.label || null;
    }
  } else if (busStackCanRedo) {
    redoSource = 'bus';
    const top = bus.redoStack[bus.redoStack.length - 1];
    redoLabel = top?.command?.undoLabel || top?.command?.label || null;
  } else if (intentCanRedo) {
    redoSource = 'intent';
    redoLabel = intentTx.peekRedo()?.label || null;
  }

  return {
    canUndo: undoSource !== null,
    canRedo: redoSource !== null,
    undoLabel,
    redoLabel,
    undoSource,
    redoSource,
  };
}

/**
 * React hook exposing unified undo/redo state and actions to the shell.
 *
 * @param {object} params
 * @param {import('../../core/commands/commandBus.js').CommandBus} params.bus
 * @param {object} params.intentTx
 * @param {() => Promise<boolean>|boolean} params.onUndoIntent
 * @param {() => Promise<boolean>|boolean} params.onRedoIntent
 * @param {object} [params.commands]       Shell command registry for Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y
 * @param {Function} [params.toast]        Optional toast notification function
 */
export function useUnifiedHistory({ bus, intentTx, onUndoIntent, onRedoIntent, commands, toast }) {
  const [state, setState] = useState(() => resolveUnifiedHistoryState({ bus, intentTx }));

  const sync = useCallback(() => {
    setState(resolveUnifiedHistoryState({ bus, intentTx }));
  }, [bus, intentTx]);

  useEffect(() => {
    sync();
    const unsubs = [];
    if (bus) {
      unsubs.push(bus.on('executed', sync));
      unsubs.push(bus.on('undone', sync));
      unsubs.push(bus.on('redone', sync));
      unsubs.push(bus.on('transaction', sync));
      unsubs.push(bus.on('changed', sync));
    }
    if (intentTx && typeof intentTx.subscribe === 'function') {
      unsubs.push(intentTx.subscribe(sync));
    }
    return () => {
      for (const off of unsubs) off();
    };
  }, [bus, intentTx, sync]);

  const undo = useCallback(async () => {
    const current = resolveUnifiedHistoryState({ bus, intentTx });
    if (!current.canUndo) return false;
    if (current.undoSource === 'intent') {
      const ok = await onUndoIntent?.();
      sync();
      return Boolean(ok);
    }
    const label = current.undoLabel;
    const did = bus.undo();
    if (did && toast) toast(label ? `Undid: ${label}` : 'Undone', 'info');
    sync();
    return Boolean(did);
  }, [bus, intentTx, onUndoIntent, sync, toast]);

  const redo = useCallback(async () => {
    const current = resolveUnifiedHistoryState({ bus, intentTx });
    if (!current.canRedo) return false;
    if (current.redoSource === 'intent') {
      const ok = await onRedoIntent?.();
      sync();
      return Boolean(ok);
    }
    const label = current.redoLabel;
    const did = bus.redo();
    if (did && toast) toast(label ? `Redid: ${label}` : 'Redone', 'info');
    sync();
    return Boolean(did);
  }, [bus, intentTx, onRedoIntent, sync, toast]);

  useEffect(() => {
    if (!commands) return undefined;
    const unregs = [
      commands.register({
        id: 'shell.undo',
        title: state.undoLabel ? `Undo: ${state.undoLabel}` : 'Undo',
        category: 'Edit',
        shortcut: 'ctrl+z',
        run: () => void undo(),
      }),
      commands.register({
        id: 'shell.redo',
        title: state.redoLabel ? `Redo: ${state.redoLabel}` : 'Redo',
        category: 'Edit',
        shortcut: 'ctrl+shift+z',
        run: () => void redo(),
      }),
      commands.register({
        id: 'shell.redo-alt',
        title: state.redoLabel ? `Redo: ${state.redoLabel}` : 'Redo',
        category: 'Edit',
        shortcut: 'ctrl+y',
        run: () => void redo(),
      }),
    ];
    return () => unregs.forEach(u => u());
  }, [commands, state.undoLabel, state.redoLabel, undo, redo]);

  return {
    ...state,
    undo,
    redo,
    sync,
  };
}
