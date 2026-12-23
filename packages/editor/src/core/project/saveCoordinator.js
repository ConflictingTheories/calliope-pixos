/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – SaveCoordinator
 * The single save path for the editor.  One coordinator
 * owns validation, conflict detection, write status, and retry.
 * Domain code reports success/failure through events — never
 * `alert()`.  A failed write leaves the document dirty; a
 * successful write advances the revision.
 */

import { notifyPlaytestHmr } from '../../playtest/playtestHmr.js';

export const SaveStatus = Object.freeze({
  IDLE: 'idle',
  VALIDATING: 'validating',
  WRITING: 'writing',
  RETRYING: 'retrying',
  SAVED: 'saved',
  ERROR: 'error',
});

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 750;

/**
 * @param {number} ms - Ms.
 * @returns {Promise}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * @typedef {Object} SaveCoordinatorOptions
 * @property {import('./projectStore.js').ProjectStore} store
 * @property {import('./repository.js').ProjectRepository} repository
 * @property {import('../documents/registry.js').DocumentRegistry} [registry]
 * @property {(path: string) => Promise<{conflict: boolean, detail?: *}>} [detectConflict]
 * @property {number} [maxRetries]
 * @property {number} [retryDelayMs]
 */
export class SaveCoordinator {
  /**
   * @param {{ maxRetries?: any, retryDelayMs?: any }} options - Options.
   */
  constructor(options) {
    const { store, repository, registry = null, detectConflict = null } = options || {};
    if (!store) throw new Error('SaveCoordinator: ProjectStore is required');
    if (!repository) throw new Error('SaveCoordinator: ProjectRepository is required');
    this.store = store;
    this.repository = repository;
    this.registry = registry;
    this.detectConflict = detectConflict || (async () => ({ conflict: false }));
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.statusByPath = new Map();
    this.listeners = new Map();
    this.autosaveTimer = null;
  }

  /**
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
    for (const fn of [...(this.listeners.get(event) || [])]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[SaveCoordinator] listener for "${event}" threw:`, err);
      }
    }
  }

  /**
   * @param {string} path - Path.
   */
  statusOf(path) {
    return this.statusByPath.get(path) || SaveStatus.IDLE;
  }

  /**
   * Sets status.
   * @param {string} path - Path.
   * @param {string} status - Status.
   * @param {Object} [extra] - Extra.
   */
  _setStatus(path, status, extra = {}) {
    this.statusByPath.set(path, status);
    this.emit('status', { path, status, ...extra });
  }

  /**
   * Validate-then-write one document.  Returns { ok, revision?, error? }.
   * @param {string} path
   * @returns {Promise<{ ok: boolean, error: Error }|{ ok: boolean, error: any }|{ ok: boolean, revision: any }>}
   */
  async save(path) {
    const doc = this.store.getDocument(path);
    if (!doc) return { ok: false, error: new Error(`not open: ${path}`) };

    this._setStatus(path, SaveStatus.VALIDATING);
    if (this.registry) {
      const issues = this.registry.validateDocument(doc.kind, doc.data, path);
      const errors = issues.filter(i => i.severity === 'error');
      if (errors.length > 0) {
        const error = new Error(`validation failed: ${errors[0].message}`);
        error.issues = errors;
        this._setStatus(path, SaveStatus.ERROR, { error });
        this.store.markSaveError(path, error);
        this.emit('save-error', { path, error });
        return { ok: false, error };
      }
    }

    const { conflict, detail } = await this.detectConflict(path);
    if (conflict) {
      this.store.markConflict(path, detail);
      const error = new Error('save conflict: backing store changed');
      this._setStatus(path, SaveStatus.ERROR, { error });
      this.store.markSaveError(path, error);
      this.emit('save-error', { path, error });
      return { ok: false, error };
    }

    this._setStatus(path, SaveStatus.WRITING);
    let attempt = 0;
    for (;;) {
      try {
        const payload = this.registry
          ? this.registry.serializeDocument(doc.kind, doc.data, path)
          : typeof doc.data === 'string'
            ? doc.data
            : JSON.stringify(doc.data);
        await this.repository.write(path, payload);
        const revision = this.store.markSaved(path);
        this._setStatus(path, SaveStatus.SAVED, { revision });
        this.emit('saved', { path, revision });
        notifyPlaytestHmr(path, typeof payload === 'string' ? payload : null);
        return { ok: true, revision };
      } catch (error) {
        attempt += 1;
        if (attempt > this.maxRetries) {
          this._setStatus(path, SaveStatus.ERROR, { error });
          this.store.markSaveError(path, error); // stays dirty
          this.emit('save-error', { path, error });
          return { ok: false, error };
        }
        this._setStatus(path, SaveStatus.RETRYING, { attempt, error });
        this.emit('retry', { path, attempt, error });
        await sleep(this.retryDelayMs * attempt);
      }
    }
  }

  /**
   * Coordinated direct write for tools that persist payloads outside
   * `ProjectStore.openDocument`. Routes through the exact same
   * conflict check, status lifecycle, retry/backoff, and event bus as `save()`.
   *
   * @param {string} path
   * @param {string|Uint8Array|Blob} content
   * @param {{ skipConflictCheck?: boolean }} [options]
   * @returns {Promise<{ ok: boolean, revision?: number, error?: Error }>}
   */
  async writeDirect(path, content, options = {}) {
    if (!path) {
      const error = new Error('SaveCoordinator.writeDirect: path is required');
      return { ok: false, error };
    }

    // Schema validation parity for direct tool writes when registry knows this document kind
    if (this.registry && !options.skipValidation && typeof content === 'string') {
      const kind =
        typeof this.registry.resolveKind === 'function'
          ? this.registry.resolveKind({ path })
          : null;
      if (kind && kind !== 'unknown') {
        this._setStatus(path, SaveStatus.VALIDATING);
        let parsed = content;
        if (path.endsWith('.json')) {
          try {
            parsed = JSON.parse(content);
          } catch (parseErr) {
            const error = new Error(`validation failed: invalid JSON (${parseErr.message})`);
            this._setStatus(path, SaveStatus.ERROR, { error });
            this.store.markSaveError(path, error);
            this.emit('save-error', { path, error, direct: true });
            return { ok: false, error };
          }
        } else {
          const adapter =
            typeof this.registry.adapterFor === 'function'
              ? this.registry.adapterFor(kind)
              : this.registry.adapters?.get?.(kind);
          if (adapter && typeof adapter.load === 'function') {
            try {
              parsed = adapter.load(content, path);
            } catch (parseErr) {
              const error = new Error(`validation failed: ${parseErr.message}`);
              this._setStatus(path, SaveStatus.ERROR, { error });
              this.store.markSaveError(path, error);
              this.emit('save-error', { path, error, direct: true });
              return { ok: false, error };
            }
          }
        }
        const issues = this.registry.validateDocument(kind, parsed, path) || [];
        const errors = issues.filter(i => i.severity === 'error');
        if (errors.length > 0) {
          const error = new Error(`validation failed: ${errors[0].message}`);
          error.issues = errors;
          this._setStatus(path, SaveStatus.ERROR, { error });
          this.store.markSaveError(path, error);
          this.emit('save-error', { path, error, direct: true });
          return { ok: false, error };
        }
      }
    }

    if (!options.skipConflictCheck) {
      const { conflict, detail } = await this.detectConflict(path);
      if (conflict) {
        this.store.markConflict(path, detail);
        const error = new Error('save conflict: backing store changed');
        this._setStatus(path, SaveStatus.ERROR, { error });
        this.store.markSaveError(path, error);
        this.emit('save-error', { path, error, direct: true });
        return { ok: false, error };
      }
    }

    this._setStatus(path, SaveStatus.WRITING);
    let attempt = 0;
    for (;;) {
      try {
        await this.repository.write(path, content);
        const revision = this.store.getDocument(path)
          ? this.store.markSaved(path)
          : this.store.revisionCounter++;
        this.store.setExternalDirty?.(path, false);
        this._setStatus(path, SaveStatus.SAVED, { revision });
        this.emit('saved', { path, revision, direct: true });
        notifyPlaytestHmr(path, typeof content === 'string' ? content : null);
        return { ok: true, revision };
      } catch (error) {
        attempt += 1;
        if (attempt > this.maxRetries) {
          this._setStatus(path, SaveStatus.ERROR, { error });
          this.store.markSaveError(path, error);
          this.emit('save-error', { path, error, direct: true });
          return { ok: false, error };
        }
        this._setStatus(path, SaveStatus.RETRYING, { attempt, error });
        this.emit('retry', { path, attempt, error });
        await sleep(this.retryDelayMs * attempt);
      }
    }
  }

  /**
   * Save every dirty open document.
   * @returns {Promise<Array<any>>}
   */
  async saveAll() {
    const results = [];
    for (const path of this.store.dirtyDocuments()) {
      results.push([path, await this.save(path)]);
    }
    return results;
  }

  /**
   * Autosave dirty documents on an interval.  Returns a stop function.
   * Status (not alerts) surfaces progress to the shell.
   *
   * Coordinates external tool tabs (e.g. tools writing via `px:shell-save`)
   * alongside `ProjectStore` documents so SaveCoordinator remains the single
   * autosave timer owner across the editor.
   *
   * @param {object} [options]
   * @param {number} [options.intervalMs=30000]
   * @param {() => boolean} [options.hasExternalDirty]
   * @param {() => (void|Promise<void>)} [options.onAutosaveExternal]
   * @returns {Function}
   */
  enableAutosave({ intervalMs = 30000, hasExternalDirty = null, onAutosaveExternal = null } = {}) {
    this.disableAutosave();
    this.autosaveTimer = setInterval(() => {
      const storeDirty = this.store.isDirty ? this.store.dirtyDocuments() : [];
      const externalDirty =
        typeof hasExternalDirty === 'function'
          ? Boolean(hasExternalDirty())
          : (this.store.externalDirtyDocuments?.().length || 0) > 0;
      if (storeDirty.length > 0 || externalDirty) {
        this.emit('autosave', { dirty: storeDirty, hasExternalDirty: externalDirty });
        if (storeDirty.length > 0) {
          void this.saveAll();
        }
        if (externalDirty && typeof onAutosaveExternal === 'function') {
          void Promise.resolve(onAutosaveExternal()).catch(err => {
            console.error('[SaveCoordinator] external autosave callback threw:', err);
          });
        }
      }
    }, intervalMs);
    if (typeof this.autosaveTimer.unref === 'function') this.autosaveTimer.unref();
    return () => this.disableAutosave();
  }

  /**
   * Disables autosave.
   */
  disableAutosave() {
    if (this.autosaveTimer) {
      clearInterval(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }
}
