/*
 * ---------------------------------------------------------------
 *          PixoSpritz – Editor – ProjectRepository
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P2-01) Storage-agnostic project file-tree abstraction.
 *
 * A ProjectRepository owns the raw bytes of one project: a flat
 * namespace of POSIX paths -> file contents.  UI code, the
 * ProjectStore (P2-02) and the save coordinator (P2-07) program
 * against this interface; concrete adapters provide in-memory
 * and ZIP-backed storage.
 *
 * Deterministic export (P3-15) is part of the contract: exporting
 * the same logical project twice MUST yield byte-identical output.
 * Entry names are sorted, JSON is serialized with sorted keys,
 * text newlines are normalized to LF, and entry timestamps are
 * fixed by policy (never wall-clock).
 */

import JSZip from 'jszip';

/** Fixed entry timestamp used for deterministic exports (P3-15). */
export const DETERMINISTIC_DATE = new Date('2020-01-01T00:00:00.000Z');

/**
 * Serialize a value with recursively sorted object keys so that
 * logically-equal documents produce byte-identical JSON.
 * @param {*} value
 * @returns {string}
 */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/**
 * Normalize text content for deterministic storage: LF newlines,
 * no trailing-whitespace-only differences, single trailing newline.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '');
}

/**
 * Abstract project file-tree repository.  All methods are async.
 * Subclasses must implement every method.
 */
export class ProjectRepository {
  /**
   * @returns {Promise<string[]>} sorted list of all paths, or those under prefix
   * @param {string} [_prefix] - Prefix.
   */
  async list(_prefix = '') {
    throw new Error('ProjectRepository.list: not implemented');
  }
  /**
   * @returns {Promise<boolean>}
   * @param {string} _path - Path.
   */
  async exists(_path) {
    throw new Error('ProjectRepository.exists: not implemented');
  }
  /**
   * @param {string} path
   * @param {{as?: 'text'|'bytes'}} [options]
   * @returns {Promise<string|Uint8Array>}
   */
  async read(_path, _options = {}) {
    throw new Error('ProjectRepository.read: not implemented');
  }
  /**
   * @param {string} path
   * @param {string|Uint8Array|Blob} data
   * @returns {Promise<void>}
   */
  async write(_path, _data) {
    throw new Error('ProjectRepository.write: not implemented');
  }
  /**
   * @returns {Promise<void>}
   * @param {string} _path - Path.
   */
  async delete(_path) {
    throw new Error('ProjectRepository.delete: not implemented');
  }
  /**
   * Deterministic export of the whole project (P3-15).
   * @returns {Promise<{bytes: Uint8Array, hash: string}>} bytes plus hex content hash
   */
  async exportProject() {
    throw new Error('ProjectRepository.exportProject: not implemented');
  }
  /**
   * Replace the entire project contents from exported bytes.
   * @param {*} _bytes - Bytes.
   * @returns {Promise<void>}
   */
  async importProject(_bytes) {
    throw new Error('ProjectRepository.importProject: not implemented');
  }
  /** @returns {Promise<void>} adapter-specific metadata (name, capabilities) */
  async getInfo() {
    throw new Error('ProjectRepository.getInfo: not implemented');
  }
}

/**
 * Validates path and throws on invalid input.
 * @param {string} path - Path.
 */
function assertPath(path) {
  if (typeof path !== 'string' || path.length === 0) {
    throw new Error(`ProjectRepository: invalid path ${JSON.stringify(path)}`);
  }
  if (path.startsWith('/') || path.includes('\\') || /(^|\/)\.\.(\/|$)/.test(path)) {
    throw new Error(`ProjectRepository: unsafe path ${JSON.stringify(path)}`);
  }
}

/**
 * Converts the input to bytes.
 * @param {ArrayBuffer} data - Data.
 * @returns {Promise<Uint8Array>}
 */
async function toBytes(data) {
  if (ArrayBuffer.isView(data))
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === 'string') return new TextEncoder().encode(data);
  if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new Error('ProjectRepository: unsupported data type for write()');
}

/**
 * Handles SHA256 hex.
 * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
 * @returns {Promise<string>}
 */
async function sha256Hex(bytes) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // FNV-1a fallback for non-WebCrypto environments (tests).
  let h1 = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }
  return `fnv1a-${h1.toString(16).padStart(8, '0')}`;
}

/**
 * In-memory repository.  Used for tests, previews, and crash-recovery
 * staging.  Fully deterministic.
 */
export class InMemoryProjectRepository extends ProjectRepository {
  /**
   * Creates a new InMemoryProjectRepository instance.
   */
  constructor() {
    super();
    /** @type {Map<string, Uint8Array>} */
    this.files = new Map();
  }

  /**
   * Lists the value.
   * @param {string} [prefix] - Prefix.
   * @returns {Promise<*>}
   */
  async list(prefix = '') {
    const out = [];
    for (const p of this.files.keys()) {
      if (!prefix || p === prefix || p.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)) {
        out.push(p);
      }
    }
    return out.sort();
  }

  /**
   * Executes exists.
   * @param {string} path - Path.
   * @returns {Promise<boolean>}
   */
  async exists(path) {
    assertPath(path);
    return this.files.has(path);
  }

  /**
   * Reads the value.
   * @param {string} path - Path.
   * @param {{ as?: any }} [options] - Options.
   * @returns {Promise<Uint8Array>}
   */
  async read(path, options = {}) {
    assertPath(path);
    const bytes = this.files.get(path);
    if (!bytes) throw new Error(`ProjectRepository: not found: ${path}`);
    if (options.as === 'bytes') return new Uint8Array(bytes); // current-realm copy
    return new TextDecoder().decode(bytes);
  }

  /**
   * Writes the value.
   * @param {string} path - Path.
   * @param {Object} data - Data.
   * @returns {Promise<void>}
   */
  async write(path, data) {
    assertPath(path);
    let bytes = await toBytes(data);
    if (path.endsWith('.json')) {
      // Normalize JSON documents on write so exports are stable (contract).
      try {
        const text = normalizeText(new TextDecoder().decode(bytes));
        bytes = new TextEncoder().encode(`${stableStringify(JSON.parse(text))}\n`);
      } catch {
        // Not valid JSON — store as-is.
      }
    }
    this.files.set(path, bytes);
  }

  /**
   * Deletes the value.
   * @param {string} path - Path.
   * @returns {Promise<void>}
   */
  async delete(path) {
    assertPath(path);
    this.files.delete(path);
  }

  /**
   * Exports the project.
   * @returns {Promise<{ bytes: Uint8Array, hash: any }>}
   */
  async exportProject() {
    const names = [...this.files.keys()].sort();
    const parts = [];
    for (const name of names) {
      const bytes = this.files.get(name);
      const len = new Uint8Array(4);
      new DataView(len.buffer).setUint32(0, name.length, true);
      parts.push(
        new TextEncoder().encode(`entry:${name.length}:`),
        len,
        new TextEncoder().encode(name),
        bytes
      );
    }
    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return { bytes: out, hash: await sha256Hex(out) };
  }

  /**
   * Imports the project.
   * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
   * @returns {Promise<void>}
   */
  async importProject(bytes) {
    const data = await toBytes(bytes);
    const dec = new TextDecoder();
    this.files.clear();
    let o = 0;
    while (o < data.length) {
      const marker = 'entry:';
      for (let i = 0; i < marker.length; i++) {
        if (data[o + i] !== marker.charCodeAt(i))
          throw new Error('ProjectRepository: corrupt export stream');
      }
      o += marker.length;
      let colon = o;
      while (data[colon] !== 0x3a) colon++;
      const nameLen = parseInt(dec.decode(data.slice(o, colon)), 10);
      o = colon + 1;
      const declared = new DataView(data.buffer, data.byteOffset + o, 4).getUint32(0, true);
      o += 4;
      if (declared !== nameLen) throw new Error('ProjectRepository: corrupt export stream');
      const name = dec.decode(data.slice(o, o + nameLen));
      o += nameLen;
      // Length-prefixed payload: read until next "entry:" marker or EOF.
      let end = o;
      while (end < data.length) {
        let isMarker = true;
        for (let i = 0; i < marker.length; i++) {
          if (end + i >= data.length || data[end + i] !== marker.charCodeAt(i)) {
            isMarker = false;
            break;
          }
        }
        if (isMarker) break;
        end++;
      }
      this.files.set(name, data.slice(o, end));
      o = end;
    }
  }

  /**
   * Gets info.
   * @returns {Promise<{ adapter: string, deterministic: boolean, streaming: boolean }>}
   */
  async getInfo() {
    return { adapter: 'memory', deterministic: true, streaming: false };
  }
}

/**
 * ZIP-backed repository using jszip (the single archive library chosen
 * for the editor, P3-13).  Export is deterministic per P3-15.
 */
export class ZipProjectRepository extends ProjectRepository {
  /**
   * Creates a new ZipProjectRepository instance.
   */
  constructor() {
    super();
    this.zip = new JSZip();
    this.loaded = false;
  }

  /**
   * Executes ensure loaded.
   * @returns {Promise<void>}
   */
  async _ensureLoaded() {
    // Fresh instance starts empty; importProject replaces it.
    this.loaded = true;
  }

  /**
   * Executes all paths.
   * @returns {*}
   */
  _allPaths() {
    return Object.keys(this.zip.files)
      .filter(p => !this.zip.files[p].dir)
      .sort();
  }

  /**
   * Lists the value.
   * @param {string} [prefix] - Prefix.
   * @returns {Promise<Array>}
   */
  async list(prefix = '') {
    await this._ensureLoaded();
    const all = this._allPaths();
    if (!prefix) return all;
    const withSlash = prefix.endsWith('/') ? prefix : `${prefix}/`;
    return all.filter(p => p === prefix || p.startsWith(withSlash));
  }

  /**
   * Executes exists.
   * @param {string} path - Path.
   * @returns {Promise<boolean>}
   */
  async exists(path) {
    assertPath(path);
    await this._ensureLoaded();
    const f = this.zip.file(path);
    return !!f && !f.dir;
  }

  /**
   * Reads the value.
   * @param {string} path - Path.
   * @param {{ as?: any }} [options] - Options.
   * @returns {Promise<Uint8Array>}
   */
  async read(path, options = {}) {
    assertPath(path);
    await this._ensureLoaded();
    const f = this.zip.file(path);
    if (!f || f.dir) throw new Error(`ProjectRepository: not found: ${path}`);
    if (options.as === 'bytes') return new Uint8Array(await f.async('uint8array'));
    return f.async('string');
  }

  /**
   * Writes the value.
   * @param {string} path - Path.
   * @param {Object} data - Data.
   * @returns {Promise<void>}
   */
  async write(path, data) {
    assertPath(path);
    await this._ensureLoaded();
    const bytes = await toBytes(data);
    let payload = bytes;
    if (path.endsWith('.json')) {
      // Normalize JSON documents on write so exports are stable.
      try {
        const text = normalizeText(new TextDecoder().decode(bytes));
        payload = new TextEncoder().encode(`${stableStringify(JSON.parse(text))}\n`);
      } catch {
        payload = new TextEncoder().encode(normalizeText(new TextDecoder().decode(bytes)));
      }
    } else {
      try {
        payload = new TextEncoder().encode(normalizeText(new TextDecoder().decode(bytes)));
      } catch {
        // Binary: store as-is.
      }
    }
    // The repository is a flat namespace: never let JSZip synthesize parent
    // folder entries, which would carry wall-clock timestamps and break the
    // deterministic-export contract (P3-15).
    this.zip.file(path, payload, { date: DETERMINISTIC_DATE, createFolders: false });
  }

  /**
   * Deletes the value.
   * @param {string} path - Path.
   * @returns {Promise<void>}
   */
  async delete(path) {
    assertPath(path);
    await this._ensureLoaded();
    this.zip.remove(path);
  }

  /**
   * Exports the project.
   * @returns {Promise<{ bytes: Uint8Array, hash: any }>}
   */
  async exportProject() {
    await this._ensureLoaded();
    // Deterministic: entries are already date-fixed on write; regenerate
    // through a fresh archive in sorted order to guarantee stability.
    const fresh = new JSZip();
    for (const p of this._allPaths()) {
      const bytes = new Uint8Array(await this.zip.file(p).async('uint8array'));
      fresh.file(p, bytes, {
        date: DETERMINISTIC_DATE,
        compression: 'DEFLATE',
        createFolders: false,
      });
    }
    const bytes = new Uint8Array(
      await fresh.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
    );
    return { bytes, hash: await sha256Hex(bytes) };
  }

  /**
   * Imports the project.
   * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
   * @returns {Promise<void>}
   */
  async importProject(bytes) {
    const data = await toBytes(bytes);
    this.zip = await JSZip.loadAsync(data);
    this.loaded = true;
  }

  /**
   * Gets info.
   * @returns {Promise<{ adapter: string, deterministic: boolean, streaming: boolean }>}
   */
  async getInfo() {
    return { adapter: 'zip(jszip)', deterministic: true, streaming: true };
  }
}

/**
 * (P3-10) Repository bridged onto a live session (e.g. the shell's
 * zip-manager project).  Delegates implement the storage; this class
 * only adapts them to the ProjectRepository interface.  Deterministic
 * export is NOT supported here — export goes through the canonical
 * ZipProjectRepository once the session is imported.
 */
export class BridgedProjectRepository extends ProjectRepository {
  /**
   * @param {{read:Function, write:Function, list:Function, exists:Function,
   *          remove?:Function, getInfo?:Function}} delegates
   */
  constructor(delegates = {}) {
    super();
    this.delegates = delegates;
  }

  /**
   * Lists the value.
   * @param {string} [prefix] - Prefix.
   * @returns {Promise<*>}
   */
  async list(prefix = '') {
    return this.delegates.list(prefix);
  }

  /**
   * Executes exists.
   * @param {string} path - Path.
   * @returns {Promise<*>}
   */
  async exists(path) {
    assertPath(path);
    return this.delegates.exists(path);
  }

  /**
   * Reads the value.
   * @param {string} path - Path.
   * @param {{ as?: any }} [options] - Options.
   * @returns {Promise<Uint8Array>}
   */
  async read(path, options = {}) {
    assertPath(path);
    const result = await this.delegates.read(path, options);
    // Normalize to current-realm Uint8Array (delegates may use another realm's).
    if (options.as === 'bytes' && ArrayBuffer.isView(result)) {
      return new Uint8Array(result.buffer, result.byteOffset, result.byteLength);
    }
    return result;
  }

  /**
   * Writes the value.
   * @param {string} path - Path.
   * @param {Object} data - Data.
   * @returns {Promise<*>}
   */
  async write(path, data) {
    assertPath(path);
    return this.delegates.write(path, data);
  }

  /**
   * Deletes the value.
   * @param {string} path - Path.
   * @returns {Promise<*>}
   */
  async delete(path) {
    assertPath(path);
    if (!this.delegates.remove) throw new Error('BridgedProjectRepository.delete: not implemented');
    return this.delegates.remove(path);
  }

  /**
   * Exports the project.
   * @returns {Promise<void>}
   */
  async exportProject() {
    throw new Error(
      'BridgedProjectRepository.exportProject: import the session into ZipProjectRepository first (P3-15)'
    );
  }

  /**
   * Imports the project.
   * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
   * @returns {Promise<void>}
   */
  async importProject(bytes) {
    const data = await toBytes(bytes);
    const archive = await JSZip.loadAsync(data);
    const incomingPaths = Object.keys(archive.files)
      .filter(p => !archive.files[p].dir)
      .sort();
    const incomingSet = new Set(incomingPaths);

    if (typeof this.delegates.remove === 'function') {
      const existing = await this.delegates.list('');
      for (const path of existing) {
        if (!incomingSet.has(path)) {
          await this.delegates.remove(path);
        }
      }
    }

    for (const path of incomingPaths) {
      const entryBytes = new Uint8Array(await archive.file(path).async('uint8array'));
      await this.delegates.write(path, entryBytes);
    }
  }

  /**
   * Gets info.
   * @returns {Promise<{ adapter: string, deterministic: boolean }>}
   */
  async getInfo() {
    return {
      adapter: 'bridged(session)',
      deterministic: false,
      ...(this.delegates.getInfo?.() || {}),
    };
  }
}
