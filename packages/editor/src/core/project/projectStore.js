/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – ProjectStore
 * Framework-free project state owner.  Holds project
 * identity, the set of open documents, per-document revision IDs,
 * the dirty set, and lifecycle events — all outside React so tools
 * can share one source of truth without prop drilling.
 * Lifecycle events: 'open' | 'change' | 'save' | 'save-error' |
 * 'close' | 'conflict' | 'dirty-change'
 */

const REVISION_START = 1;

/**
 * @typedef {Object} OpenDocument
 * @property {string} path
 * @property {string} kind
 * @property {*} data            parsed document model
 * @property {number} revision   last-saved revision
 * @property {number} editCount  edits since open (monotonic)
 * @property {boolean} dirty
 */

import { SaveCoordinator } from './saveCoordinator.js';
import { RecoveryJournal } from '../recovery/journal.js';

export { SaveCoordinator, RecoveryJournal };

/**
 * ProjectStore class.
 */
export class ProjectStore {
  /**
   * @param {import('./repository.js').ProjectRepository} repository
   * @param {{ journal?: RecoveryJournal, registry?: any }} [options]
   */
  constructor(repository, options = {}) {
    if (!repository) throw new Error('ProjectStore: repository is required');
    this.repository = repository;
    this.projectId = null;
    this.projectName = '';
    /** @type {Map<string, OpenDocument>} */
    this.documents = new Map();
    /** @type {Set<string>} Dirty paths reported by direct (non-store) tools */
    this.externalDirtyPaths = new Set();
    this.revisionCounter = REVISION_START;
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
    /** @type {RecoveryJournal} Crash-recovery journal for command batches */
    this.journal = options.journal || new RecoveryJournal();
    /** @type {SaveCoordinator|null} Lazily wired save coordinator when registry is supplied */
    this.saveCoordinator = options.registry
      ? new SaveCoordinator({ store: this, repository, registry: options.registry })
      : null;
  }

  /**
   * Ensures a SaveCoordinator is attached to this store for validated writes.
   * @param {*} registry - Registry.
   * @returns {SaveCoordinator}
   */
  getSaveCoordinator(registry) {
    if (!this.saveCoordinator && registry) {
      this.saveCoordinator = new SaveCoordinator({
        store: this,
        repository: this.repository,
        registry,
      });
    }
    return this.saveCoordinator;
  }

  // ---------------------------------------------------------- events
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
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        // Listener errors must never break the store.
        console.error(`[ProjectStore] listener for "${event}" threw:`, err);
      }
    }
  }

  // ---------------------------------------------------------- identity
  /**
   * @param {{id?: string, name?: string}} identity
   */
  setIdentity({ id = `project-${Date.now()}`, name = 'Untitled spritz' } = {}) {
    this.projectId = id;
    this.projectName = name;
  }

  // ---------------------------------------------------------- documents
  /**
   * Open (or re-open) a document.  Unknown kinds stay inspectable —
   * the registry decides how to parse them.
   * @param {string} path
   * @param {string} [kind]
   * @param {*} [data]
   * @returns {OpenDocument}
   */
  openDocument(path, kind = 'unknown', data = null) {
    let doc = this.documents.get(path);
    if (!doc) {
      doc = { path, kind, data, revision: 0, editCount: 0, dirty: false };
      this.documents.set(path, doc);
      this.emit('open', { path, kind });
    }
    return doc;
  }

  /**
   * Gets document.
   * @param {string} path - Path.
   * @returns {*|null}
   */
  getDocument(path) {
    return this.documents.get(path) || null;
  }

  /**
   * Opens or updates a document in the store (used by atomic CommandBus commands).
   * @param {string} path - Path.
   * @param {*} data - Document payload.
   * @returns {OpenDocument}
   */
  setDocument(path, data) {
    const existing = this.documents.get(path);
    if (!existing) {
      const doc = this.openDocument(path, 'file', data);
      doc.editCount += 1;
      doc.dirty = true;
      this.emit('change', { path, editCount: doc.editCount });
      this.emit('dirty-change', { path, dirty: true });
      return doc;
    }
    this.touchDocument(path, data);
    return existing;
  }

  /**
   * Removes a document from the store (used by atomic CommandBus delete/rename commands).
   * @param {string} path - Path.
   * @returns {boolean}
   */
  deleteDocument(path) {
    this.clearExternalDirty(path);
    const doc = this.documents.get(path);
    if (!doc) return false;
    const wasDirty = doc.dirty;
    this.documents.delete(path);
    this.emit('close', { path, wasDirty });
    if (wasDirty) this.emit('dirty-change', { path, dirty: false });
    return true;
  }

  /**
   * Record an edit; marks the document dirty. Returns the new editCount.
   * @param {string} path - Path.
   * @param {Object} data - Data.
   */
  touchDocument(path, data) {
    const doc = this.documents.get(path);
    if (!doc) throw new Error(`ProjectStore: document not open: ${path}`);
    const wasDirty = doc.dirty;
    doc.data = data;
    doc.editCount += 1;
    doc.dirty = true;
    this.emit('change', { path, editCount: doc.editCount });
    if (!wasDirty) this.emit('dirty-change', { path, dirty: true });
    return doc.editCount;
  }

  /**
   * Mark a document saved at a new revision.  Failed writes must NOT
   * call this — the document stays dirty.
   * @param {string} path - Path.
   */
  markSaved(path) {
    const doc = this.documents.get(path);
    if (!doc) throw new Error(`ProjectStore: document not open: ${path}`);
    doc.revision = this.revisionCounter++;
    const wasDirty = doc.dirty;
    doc.dirty = false;
    this.emit('save', { path, revision: doc.revision });
    if (wasDirty) this.emit('dirty-change', { path, dirty: false });
    return doc.revision;
  }

  /**
   * @param {string} path - Path.
   * @param {Error} error - Error.
   */
  markSaveError(path, error) {
    this.emit('save-error', { path, error });
    // Deliberately leaves dirty === true.
  }

  /**
   * Conflict: the backing store changed under us (or a forked recovery
   * journal produced a competing revision).  The document stays open;
   * the caller decides merge/overwrite/fork.
   * @param {string} path - Path.
   * @param {*} detail - Detail.
   */
  markConflict(path, detail) {
    this.emit('conflict', { path, detail });
  }

  /**
   * Closes document.
   * @param {string} path - Path.
   * @returns {boolean}
   */
  closeDocument(path) {
    const doc = this.documents.get(path);
    if (!doc) return false;
    this.documents.delete(path);
    this.emit('close', { path, wasDirty: doc.dirty });
    return true;
  }

  /**
   * Mark or clear dirty status for a direct (non-ProjectStore) tool tab/path
   * so ProjectStore remains the single source of truth for editor dirty state.
   * @param {string} path
   * @param {boolean} dirty
   */
  setExternalDirty(path, dirty) {
    if (!path) return;
    const isDirty = Boolean(dirty);
    const had = this.externalDirtyPaths.has(path);
    if (isDirty && !had) {
      this.externalDirtyPaths.add(path);
      this.emit('dirty-change', { path, dirty: true, external: true });
    } else if (!isDirty && had) {
      this.externalDirtyPaths.delete(path);
      this.emit('dirty-change', { path, dirty: false, external: true });
    }
  }

  /**
   * Clear one external dirty path, or all external dirty paths when `path` is omitted.
   * @param {string|null} [path=null]
   */
  clearExternalDirty(path = null) {
    if (path) {
      this.setExternalDirty(path, false);
      return;
    }
    if (this.externalDirtyPaths.size === 0) return;
    const cleared = [...this.externalDirtyPaths];
    this.externalDirtyPaths.clear();
    for (const p of cleared) {
      this.emit('dirty-change', { path: p, dirty: false, external: true });
    }
  }

  /** @returns {string[]} paths of dirty external (direct-write) tools */
  externalDirtyDocuments() {
    return [...this.externalDirtyPaths];
  }

  /** @returns {string[]} paths of dirty open ProjectStore documents */
  dirtyDocuments() {
    return [...this.documents.values()].filter(d => d.dirty).map(d => d.path);
  }

  /** @returns {string[]} unified list of all dirty paths (store docs + external tools) */
  allDirtyPaths() {
    return Array.from(new Set([...this.dirtyDocuments(), ...this.externalDirtyPaths]));
  }

  /**
   * Checks whether dirty.
   * @returns {boolean}
   */
  get isDirty() {
    return this.dirtyDocuments().length > 0;
  }

  /**
   * Checks whether any dirty.
   * @returns {boolean}
   */
  get hasAnyDirty() {
    return this.isDirty || this.externalDirtyPaths.size > 0;
  }

  /** Clear all open documents and external dirty state (e.g. when loading a new package). */
  reset() {
    const hadAny = this.documents.size > 0 || this.externalDirtyPaths.size > 0;
    this.documents.clear();
    this.externalDirtyPaths.clear();
    if (hadAny) {
      this.emit('dirty-change', { path: null, dirty: false, reset: true });
    }
  }

  /**
   * @returns {{ projectId: any, projectName: any, documents: any }}
   */
  snapshot() {
    return {
      projectId: this.projectId,
      projectName: this.projectName,
      documents: [...this.documents.values()].map(d => ({
        path: d.path,
        kind: d.kind,
        revision: d.revision,
        editCount: d.editCount,
        dirty: d.dirty,
      })),
    };
  }
}
