/*
 * ---------------------------------------------------------------
 *      PixoSpritz – Editor – Unified Undo / Redo Hook
 * ---------------------------------------------------------------
 * Unifies the editor's three undo/redo scopes into a single,
 * deterministic, tab-aware precedence model surfaced to the shell
 * toolbar, History popover, and Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y:
 *
 *   1. Active tab's tool undo handler (`bus.getActiveUndoHandler()`)
 *      when it has an available undo/redo step.
 *   2. Most recent action between the global `CommandBus` stack
 *      and the cross-asset `intentTransaction` stack (New NPC,
 *      New Room, New Portal, New Quest).
 */

import { useCallback, useEffect, useState } from 'react';

/**
 * Gets active tool handler.
 * @param {*} bus - Bus.
 * @returns {*|null}
 */
function getActiveToolHandler(bus) {
  if (!bus) return null;
  if (typeof bus.getActiveUndoHandler === 'function') {
    return bus.getActiveUndoHandler() || null;
  }
  return bus.undoHandler || null;
}

/**
 * Pure precedence resolver (exported for unit tests).
 *
 * @param {object} params
 * @param {import('../../core/commands/commandBus.js').CommandBus|null} params.bus
 * @param {object|null} params.intentTx
 * @returns {Record<string, any>}
 */
export function resolveUnifiedHistoryState({ bus, intentTx }) {
  const toolHandler = getActiveToolHandler(bus);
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
 * Pure unified stack snapshot across all three scopes (Active Tool, Global
 * Commands, Creator Intents) for the unified History panel.
 * @param {{ bus: any, intentTx: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function resolveUnifiedHistoryStacks({ bus, intentTx }) {
  const top = resolveUnifiedHistoryState({ bus, intentTx });
  const toolHandler = getActiveToolHandler(bus);

  const toolScopeLabel = toolHandler?.scopeLabel || 'Active Tool';
  let toolUndo = [];
  let toolRedo = [];
  if (toolHandler) {
    if (typeof toolHandler.getUndoEntries === 'function') {
      toolUndo = toolHandler.getUndoEntries() || [];
    } else if (typeof toolHandler.canUndo === 'function' && toolHandler.canUndo()) {
      const label =
        (typeof toolHandler.getUndoLabel === 'function' && toolHandler.getUndoLabel()) ||
        'Tool edit';
      toolUndo = [{ id: 'tool_u_0', label }];
    }
    if (typeof toolHandler.getRedoEntries === 'function') {
      toolRedo = toolHandler.getRedoEntries() || [];
    } else if (typeof toolHandler.canRedo === 'function' && toolHandler.canRedo()) {
      const label =
        (typeof toolHandler.getRedoLabel === 'function' && toolHandler.getRedoLabel()) ||
        'Tool edit';
      toolRedo = [{ id: 'tool_r_0', label }];
    }
  }

  const busEntries =
    bus && typeof bus.getStackEntries === 'function'
      ? bus.getStackEntries()
      : {
          undo: [...(bus?.undoStack || [])].reverse().map((entry, idx) => ({
            id: `bus_u_${idx}`,
            label: entry.command?.undoLabel || entry.command?.label || entry.command?.name,
            timestamp: entry.timestamp,
          })),
          redo: [...(bus?.redoStack || [])].reverse().map((entry, idx) => ({
            id: `bus_r_${idx}`,
            label: entry.command?.undoLabel || entry.command?.label || entry.command?.name,
            timestamp: entry.timestamp,
          })),
        };

  const intentEntries =
    intentTx && typeof intentTx.getEntries === 'function'
      ? intentTx.getEntries()
      : { undo: [], redo: [] };

  const scopeTitle = source => {
    if (source === 'tool') return toolScopeLabel;
    if (source === 'bus') return 'Global Commands';
    if (source === 'intent') return 'Creator Intents';
    return null;
  };

  return {
    nextUndo: top.canUndo
      ? {
          source: top.undoSource,
          label: top.undoLabel || 'Undo',
          scopeLabel: scopeTitle(top.undoSource),
        }
      : null,
    nextRedo: top.canRedo
      ? {
          source: top.redoSource,
          label: top.redoLabel || 'Redo',
          scopeLabel: scopeTitle(top.redoSource),
        }
      : null,
    tool: {
      available: Boolean(toolHandler),
      scopeLabel: toolScopeLabel,
      undo: toolUndo,
      redo: toolRedo,
    },
    bus: {
      scopeLabel: 'Global Commands',
      undo: busEntries.undo,
      redo: busEntries.redo,
    },
    intent: {
      scopeLabel: 'Creator Intents',
      undo: intentEntries.undo,
      redo: intentEntries.redo,
    },
  };
}

/**
 * React hook exposing unified undo/redo state, per-scope inspection, and actions to the shell.
 *
 * @param {object} params
 * @param {import('../../core/commands/commandBus.js').CommandBus} params.bus
 * @param {object} params.intentTx
 * @param {string|null} [params.activeTabId]
 * @param {() => Promise<boolean>|boolean} params.onUndoIntent
 * @param {() => Promise<boolean>|boolean} params.onRedoIntent
 * @param {object} [params.commands]       Shell command registry for Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y
 * @param {Function} [params.toast]        Optional toast notification function
 * @returns {Record<string, any>}
 */
export function useUnifiedHistory({
  bus,
  intentTx,
  activeTabId = null,
  onUndoIntent,
  onRedoIntent,
  commands,
  toast,
}) {
  const [state, setState] = useState(() => resolveUnifiedHistoryState({ bus, intentTx }));
  const [historyStacks, setHistoryStacks] = useState(() =>
    resolveUnifiedHistoryStacks({ bus, intentTx })
  );

  const sync = useCallback(() => {
    setState(resolveUnifiedHistoryState({ bus, intentTx }));
    setHistoryStacks(resolveUnifiedHistoryStacks({ bus, intentTx }));
  }, [bus, intentTx]);

  // Keep CommandBus's active undo scope synced with the currently selected tab
  useEffect(() => {
    if (bus && typeof bus.setActiveUndoScope === 'function') {
      bus.setActiveUndoScope(activeTabId ?? null);
    }
    sync();
  }, [bus, activeTabId, sync]);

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

  const undoScope = useCallback(
    async source => {
      if (source === 'intent') {
        const ok = await onUndoIntent?.();
        sync();
        return Boolean(ok);
      }
      if (source === 'bus') {
        const top = bus?.undoStack?.[bus.undoStack.length - 1];
        const label = top?.command?.undoLabel || top?.command?.label || null;
        const did =
          typeof bus?.undoBusStack === 'function' ? bus.undoBusStack() : Boolean(bus?.undo());
        if (did && toast)
          toast.info
            ? toast.info(label ? `Undid: ${label}` : 'Undone')
            : toast(label ? `Undid: ${label}` : 'Undone');
        sync();
        return Boolean(did);
      }
      if (source === 'tool') {
        const handler = getActiveToolHandler(bus);
        if (!handler || (typeof handler.canUndo === 'function' && !handler.canUndo())) {
          return false;
        }
        const label =
          (typeof handler.getUndoLabel === 'function' && handler.getUndoLabel()) || null;
        const did = Boolean(bus?.undo());
        if (did && toast)
          toast.info
            ? toast.info(label ? `Undid: ${label}` : 'Undone')
            : toast(label ? `Undid: ${label}` : 'Undone');
        sync();
        return did;
      }
      return false;
    },
    [bus, onUndoIntent, sync, toast]
  );

  const redoScope = useCallback(
    async source => {
      if (source === 'intent') {
        const ok = await onRedoIntent?.();
        sync();
        return Boolean(ok);
      }
      if (source === 'bus') {
        const top = bus?.redoStack?.[bus.redoStack.length - 1];
        const label = top?.command?.undoLabel || top?.command?.label || null;
        const did =
          typeof bus?.redoBusStack === 'function' ? bus.redoBusStack() : Boolean(bus?.redo());
        if (did && toast)
          toast.info
            ? toast.info(label ? `Redid: ${label}` : 'Redone')
            : toast(label ? `Redid: ${label}` : 'Redone');
        sync();
        return Boolean(did);
      }
      if (source === 'tool') {
        const handler = getActiveToolHandler(bus);
        if (!handler || (typeof handler.canRedo === 'function' && !handler.canRedo())) {
          return false;
        }
        const label =
          (typeof handler.getRedoLabel === 'function' && handler.getRedoLabel()) || null;
        const did = Boolean(bus?.redo());
        if (did && toast)
          toast.info
            ? toast.info(label ? `Redid: ${label}` : 'Redone')
            : toast(label ? `Redid: ${label}` : 'Redone');
        sync();
        return did;
      }
      return false;
    },
    [bus, onRedoIntent, sync, toast]
  );

  const undo = useCallback(async () => {
    const current = resolveUnifiedHistoryState({ bus, intentTx });
    if (!current.canUndo) return false;
    return undoScope(current.undoSource);
  }, [bus, intentTx, undoScope]);

  const redo = useCallback(async () => {
    const current = resolveUnifiedHistoryState({ bus, intentTx });
    if (!current.canRedo) return false;
    return redoScope(current.redoSource);
  }, [bus, intentTx, redoScope]);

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
    historyStacks,
    undo,
    redo,
    undoScope,
    redoScope,
    sync,
  };
}
