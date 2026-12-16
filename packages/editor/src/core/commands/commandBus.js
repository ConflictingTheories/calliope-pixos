/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – CommandBus
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P2-04) Named command execution with undo/redo and transactions.
 * Every command declares: a unique name, preconditions, the set of
 * affected document IDs, and operation-specific do/undo functions.
 * No snapshots: undo applies the recorded inverse.
 *
 * Depends on P2-02 (ProjectStore) for document bookkeeping.  The
 * P1-04 seam (cross-track precondition helpers) is represented by
 * the optional `guards` registry — see `registerGuard`.
 */

/**
 * @typedef {Object} EditorCommand
 * @property {string} name            unique command name, e.g. 'map.paint'
 * @property {string[]} documents     affected document paths (IDs)
 * @property {(ctx: CommandContext) => string|null} [canExecute]  returns reason or null
 * @property {(ctx: CommandContext) => *} do
 * @property {(ctx: CommandContext, doResult: *) => void} undo
 * @property {string} [label]         human label for UI / palette
 * @property {string} [undoLabel]
 */

/**
 * @typedef {Object} UndoHandler
 *   Delegates shell-level undo/redo to the currently focused tool (e.g. the
 *   map editor) so Ctrl+Z always targets the active document instead of the
 *   shell command stack.  The tool owns its own history; the bus only routes.
 * @property {() => boolean} undo      perform one undo step; returns true if something undid
 * @property {() => boolean} redo      perform one redo step; returns true if something redid
 * @property {() => string} [getUndoLabel]  human label for the next undo, e.g. 'Paint tiles'
 * @property {() => string} [getRedoLabel]  human label for the next redo
 * @property {() => boolean} [canUndo]      whether an undo is available
 * @property {() => boolean} [canRedo]      whether a redo is available
 */

/**
 * @typedef {Object} CommandContext
 * @property {import('../project/projectStore.js').ProjectStore} store
 * @property {Map<string, *>} services  shared services (registry, repository…)
 */

export class CommandBus {
  /**
   * @param {import('../project/projectStore.js').ProjectStore} store
   * @param {Map<string, *>} [services]
   */
  constructor(store, services = new Map()) {
    if (!store) throw new Error('CommandBus: ProjectStore is required');
    this.store = store;
    this.services = services;
    /** @type {Array<{command: EditorCommand, doResult: *, timestamp: number}>} */
    this.undoStack = [];
    /** @type {Array<{command: EditorCommand, doResult: *, timestamp: number}>} */
    this.redoStack = [];
    /** @type {UndoHandler|null} legacy single-slot undo handler (backwards-compatible) */
    this.undoHandler = null;
    /** @type {Map<string, { handler: UndoHandler, unsub: Function|null }>} tab-scoped handlers (ED-03) */
    this.undoHandlers = new Map();
    /** @type {string|null} currently active document/tab undo scope */
    this.activeUndoScope = null;
    /** @type {Map<string, Function>} named precondition guards (P1-04 seam) */
    this.guards = new Map();
    this.listeners = new Map();
    this.maxDepth = 500;
  }

  /**
   * Notify listeners that an external tool undo handler changed its stack.
   */
  notifyUndoStateChanged() {
    this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
  }

  /**
   * Resolve the currently active tool undo handler.
   * Prefers the handler registered for `activeUndoScope` (active tab),
   * falling back to the legacy `setUndoHandler` slot when no scoped handler matches.
   * @returns {UndoHandler|null}
   */
  getActiveUndoHandler() {
    if (this.activeUndoScope !== null && this.undoHandlers.has(this.activeUndoScope)) {
      return this.undoHandlers.get(this.activeUndoScope).handler;
    }
    return this.undoHandler;
  }

  /**
   * Register (or unregister) a tab-scoped undo handler (ED-03).
   * Switching tabs via `setActiveUndoScope(tabId)` deterministically activates
   * that tab's handler without last-mounted-wins collisions.
   * @param {string} scopeId
   * @param {UndoHandler|null} handler
   */
  registerUndoHandler(scopeId, handler) {
    if (!scopeId) {
      this.setUndoHandler(handler);
      return;
    }
    const prev = this.undoHandlers.get(scopeId);
    if (prev?.unsub) {
      try {
        prev.unsub();
      } catch {
        /* ignore unsubscribe errors */
      }
    }
    if (handler) {
      const unsub =
        typeof handler.subscribe === 'function'
          ? handler.subscribe(() => {
              if (this.activeUndoScope === scopeId) {
                this.notifyUndoStateChanged();
              }
            })
          : null;
      this.undoHandlers.set(scopeId, { handler, unsub });
    } else {
      this.undoHandlers.delete(scopeId);
    }
    if (this.activeUndoScope === scopeId || this.activeUndoScope === null) {
      this.notifyUndoStateChanged();
    }
  }

  /**
   * Switch the active undo scope (typically synced to the active workspace tab ID).
   * @param {string|null} scopeId
   */
  setActiveUndoScope(scopeId) {
    const next = scopeId ?? null;
    if (this.activeUndoScope === next) return;
    this.activeUndoScope = next;
    this.notifyUndoStateChanged();
  }

  /**
   * Register (or replace) the legacy single-slot active undo handler.
   * Passing null clears the handler so the shell command stack resumes.
   * @param {UndoHandler|null} handler
   */
  setUndoHandler(handler) {
    this.undoHandler = handler ?? null;
    this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
  }

  /**
   * Human label for the next undoable action, or null when nothing can undo.
   * @returns {string|null}
   */
  getUndoLabel() {
    const handler = this.getActiveUndoHandler();
    if (handler && typeof handler.getUndoLabel === 'function') {
      const toolCanUndo = typeof handler.canUndo === 'function' ? handler.canUndo() : true;
      if (toolCanUndo) return handler.getUndoLabel() || null;
    }
    const top = this.undoStack[this.undoStack.length - 1];
    if (!top) return null;
    return top.command.undoLabel || top.command.label || null;
  }

  /**
   * Human label for the next redoable action, or null when nothing can redo.
   * @returns {string|null}
   */
  getRedoLabel() {
    const handler = this.getActiveUndoHandler();
    if (handler && typeof handler.getRedoLabel === 'function') {
      const toolCanRedo = typeof handler.canRedo === 'function' ? handler.canRedo() : true;
      if (toolCanRedo) return handler.getRedoLabel() || null;
    }
    const top = this.redoStack[this.redoStack.length - 1];
    if (!top) return null;
    return top.command.undoLabel || top.command.label || null;
  }

  /**
   * Return newest-first inspection entries for the global CommandBus stack (ED-03).
   * @returns {{ undo: any, redo: any }}
   */
  getStackEntries() {
    return {
      undo: [...this.undoStack].reverse().map((entry, idx) => ({
        id: `bus_u_${this.undoStack.length - idx}`,
        label: entry.command.undoLabel || entry.command.label || entry.command.name,
        timestamp: entry.timestamp,
      })),
      redo: [...this.redoStack].reverse().map((entry, idx) => ({
        id: `bus_r_${this.redoStack.length - idx}`,
        label: entry.command.undoLabel || entry.command.label || entry.command.name,
        timestamp: entry.timestamp,
      })),
    };
  }

  /**
   * Handles the value.
   * @param {Event} event - Event.
   * @param {Function} fn - Fn.
   * @returns {Function}
   */
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }

  /**
   * Emits an event.
   * @param {Event} event - Event.
   * @param {Object} payload - Payload.
   */
  emit(event, payload) {
    for (const fn of [...(this.listeners.get(event) || [])]) fn(payload);
  }

  /**
   * Register a named precondition guard (P1-04 seam for cross-track guards).
   * @param {string} name - Name.
   * @param {Function} fn - Fn.
   * @returns {CommandBus}
   */
  registerGuard(name, fn) {
    this.guards.set(name, fn);
    return this;
  }

  /**
   * Handles ctx.
   * @returns {{ store: any, services: any }}
   */
  ctx() {
    return { store: this.store, services: this.services };
  }

  /**
   * Checks preconditions.
   * @param {string} command - Command.
   * @returns {string|null}
   */
  checkPreconditions(command) {
    if (typeof command.canExecute === 'function') {
      const reason = command.canExecute(this.ctx());
      if (reason) return reason;
    }
    for (const name of command.guards || []) {
      const guard = this.guards.get(name);
      if (!guard) return `unknown guard: ${name}`;
      const reason = guard(this.ctx(), command);
      if (reason) return reason;
    }
    return null;
  }

  /**
   * Execute a command.  Returns { ok, reason?, result? }.
   * @param {EditorCommand} command
   * @returns {{ ok: boolean, reason: any }|{ ok: boolean, result: any }}
   */
  execute(command) {
    if (
      !command ||
      typeof command.name !== 'string' ||
      typeof command.do !== 'function' ||
      typeof command.undo !== 'function'
    ) {
      throw new Error('CommandBus: command must define name/do/undo');
    }
    const blocked = this.checkPreconditions(command);
    if (blocked) {
      this.emit('rejected', { command, reason: blocked });
      return { ok: false, reason: blocked };
    }
    const c = this.ctx();
    const result = command.do(c);
    for (const docPath of command.documents || []) {
      const doc = this.store.getDocument(docPath);
      if (doc) this.store.touchDocument(docPath, doc.data);
    }
    this.undoStack.push({ command, doResult: result, timestamp: Date.now() });
    if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
    this.redoStack.length = 0;
    this.emit('executed', { command, result });
    this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
    return { ok: true, result };
  }

  /**
   * Undo strictly on the global CommandBus stack (bypassing focused tool handler).
   * @returns {boolean}
   */
  undoBusStack() {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    entry.command.undo(this.ctx(), entry.doResult);
    for (const docPath of entry.command.documents || []) {
      const doc = this.store.getDocument(docPath);
      if (doc) this.store.touchDocument(docPath, doc.data);
    }
    this.redoStack.push(entry);
    this.emit('undone', { command: entry.command });
    this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
    return true;
  }

  /**
   * Redo strictly on the global CommandBus stack (bypassing focused tool handler).
   * @returns {boolean}
   */
  redoBusStack() {
    const entry = this.redoStack.pop();
    if (!entry) return false;
    const result = entry.command.do(this.ctx());
    entry.doResult = result;
    for (const docPath of entry.command.documents || []) {
      const doc = this.store.getDocument(docPath);
      if (doc) this.store.touchDocument(docPath, doc.data);
    }
    this.undoStack.push(entry);
    this.emit('redone', { command: entry.command });
    this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
    return true;
  }

  /** @returns {boolean} whether an undo happened */
  undo() {
    const handler = this.getActiveUndoHandler();
    if (handler && typeof handler.undo === 'function') {
      const toolCanUndo = typeof handler.canUndo === 'function' ? handler.canUndo() : true;
      if (toolCanUndo) {
        const did = handler.undo();
        this.emit('undone', { command: null });
        this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
        return did;
      }
    }
    return this.undoBusStack();
  }

  /** @returns {boolean} whether a redo happened */
  redo() {
    const handler = this.getActiveUndoHandler();
    if (handler && typeof handler.redo === 'function') {
      const toolCanRedo = typeof handler.canRedo === 'function' ? handler.canRedo() : true;
      if (toolCanRedo) {
        const did = handler.redo();
        this.emit('redone', { command: null });
        this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
        return did;
      }
    }
    return this.redoBusStack();
  }

  /**
   * Run several commands as one undoable transaction.  If any command
   * is rejected, the already-executed ones are undone in reverse order.
   * @param {string} name
   * @param {EditorCommand[]} commands
   * @returns {{ ok: boolean, reason: any }|{ ok: boolean }}
   */
  transaction(name, commands) {
    const done = [];
    for (const command of commands) {
      const r = this.execute(command);
      if (!r.ok) {
        for (const entry of done.reverse()) entry.command.undo(this.ctx(), entry.doResult);
        // Remove the partial entries from the undo stack.
        this.undoStack.splice(this.undoStack.length - done.length, done.length);
        this.emit('transaction-aborted', { name, reason: r.reason });
        return { ok: false, reason: r.reason };
      }
      done.push({ command, doResult: r.result });
    }
    // Collapse into a single undo entry.
    this.undoStack.splice(this.undoStack.length - done.length, done.length);
    const combo = {
      name: `transaction:${name}`,
      documents: [...new Set(done.flatMap(e => e.command.documents || []))],
      label: name,
      do: c => done.map(e => e.command.do(c)),
      undo: (c, results) => {
        for (let i = done.length - 1; i >= 0; i--)
          done[i].command.undo(c, results ? results[i] : done[i].doResult);
      },
    };
    this.undoStack.push({ command: combo, doResult: null, timestamp: Date.now() });
    this.redoStack.length = 0;
    this.emit('transaction', { name, count: done.length });
    this.emit('changed', { canUndo: this.canUndo, canRedo: this.canRedo });
    return { ok: true };
  }

  /**
   * Registers service.
   * @param {string} name - Name.
   * @param {*} value - Value.
   * @returns {CommandBus}
   */
  registerService(name, value) {
    if (!this.services) this.services = new Map();
    if (this.services instanceof Map) {
      this.services.set(name, value);
    } else {
      this.services[name] = value;
    }
    return this;
  }

  /**
   * Unregisters service.
   * @param {string} name - Name.
   */
  unregisterService(name) {
    if (!this.services) return;
    if (this.services instanceof Map) {
      this.services.delete(name);
    } else {
      delete this.services[name];
    }
  }

  /**
   * Gets service.
   * @param {string} name - Name.
   * @returns {undefined}
   */
  getService(name) {
    if (!this.services) return undefined;
    return this.services instanceof Map ? this.services.get(name) : this.services[name];
  }

  /**
   * Cross-tool asset navigation helper (ED-07).
   * Resolves a package path to its target tool via the registered opener
   * service or emits an `open-asset-reference` event so the EditorShell
   * routes directly to the owning editor tool.
   * @param {string} assetPath
   * @param {object} [options]
   * @returns {boolean}
   */
  openAssetReference(assetPath, options = {}) {
    if (!assetPath || typeof assetPath !== 'string') return false;
    const normalized = assetPath.replace(/^\/+/, '');
    const handler = this.getService('openAssetReference');
    if (typeof handler === 'function') {
      handler(normalized, options);
      this.emit('open-asset-reference', { path: normalized, options });
      return true;
    }
    this.emit('open-asset-reference', { path: normalized, options });
    return true;
  }

  /**
   * Handles peek undo timestamp.
   * @returns {number}
   */
  peekUndoTimestamp() {
    const top = this.undoStack[this.undoStack.length - 1];
    return top?.timestamp ?? 0;
  }

  /**
   * Handles peek redo timestamp.
   * @returns {number}
   */
  peekRedoTimestamp() {
    const top = this.redoStack[this.redoStack.length - 1];
    return top?.timestamp ?? 0;
  }

  /**
   * Checks whether undo.
   * @returns {boolean}
   */
  get canUndo() {
    const handler = this.getActiveUndoHandler();
    if (handler && typeof handler.canUndo === 'function' && handler.canUndo()) {
      return true;
    }
    return this.undoStack.length > 0;
  }
  /**
   * Checks whether redo.
   * @returns {boolean}
   */
  get canRedo() {
    const handler = this.getActiveUndoHandler();
    if (handler && typeof handler.canRedo === 'function' && handler.canRedo()) {
      return true;
    }
    return this.redoStack.length > 0;
  }
  /**
   * Clears the current state.
   */
  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.undoHandler = null;
    for (const entry of this.undoHandlers.values()) {
      try {
        entry.unsub?.();
      } catch {
        /* ignore */
      }
    }
    this.undoHandlers.clear();
    this.activeUndoScope = null;
    this.emit('changed', { canUndo: false, canRedo: false });
  }
}
