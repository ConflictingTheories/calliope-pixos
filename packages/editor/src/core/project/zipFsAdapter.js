/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – JSZip-backed FS Tree Adapter
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 *
 * Replaces the deprecated `@zip.js/zip.js` FS tree API with a
 * lightweight, deterministic JSZip-backed tree adapter so all
 * editor package I/O runs on a single ZIP engine (`jszip`).
 */

import JSZip from 'jszip';

const DETERMINISTIC_DATE = new Date('2020-01-01T00:00:00.000Z');
let nextEntryId = 1;

/**
 * Executes data uri to uint8 array.
 * @param {*} dataUri - Data uri.
 * @returns {*}
 */
function dataUriToUint8Array(dataUri) {
  const str = String(dataUri || '');
  const commaIdx = str.indexOf(',');
  if (commaIdx === -1) return new TextEncoder().encode(str);
  const header = str.slice(0, commaIdx);
  const payload = str.slice(commaIdx + 1);
  if (/;base64/i.test(header)) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  return new TextEncoder().encode(decodeURIComponent(payload));
}

/**
 * Encodes a Uint8Array into a Base64 string using 32 KiB chunks to avoid
 * O(n^2) string concatenation and call-stack limits on large binary assets.
 * @param {Uint8Array|ArrayBuffer} bytes - Raw binary buffer to encode.
 * @returns {string} Base64-encoded representation.
 */
function uint8ArrayToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  const CHUNK_SIZE = 0x8000;
  const parts = [];
  for (let i = 0; i < view.length; i += CHUNK_SIZE) {
    parts.push(String.fromCharCode.apply(null, view.subarray(i, i + CHUNK_SIZE)));
  }
  return btoa(parts.join(''));
}

/**
 * ZipFileEntry class.
 */
export class ZipFileEntry {
  /**
   * Creates a new ZipFileEntry instance.
   * @param {Object} name - Name.
   * @param {*} parent - Parent.
   * @param {*} rawData - Raw data.
   * @param {string} [mimeType] - Mime type.
   */
  constructor(name, parent, rawData, mimeType = 'application/octet-stream') {
    this.id = nextEntryId++;
    this.name = name;
    this.parent = parent;
    this.directory = false;
    this.mimeType = mimeType;
    this.data = rawData;
    this._fullName = null;
  }

  /**
   * Executes full name.
   * @returns {*}
   */
  get fullName() {
    return this._fullName || this.getFullname();
  }

  /**
   * Executes full name.
   * @param {*} value - Value.
   */
  set fullName(value) {
    this._fullName = value ? String(value) : null;
  }

  /**
   * Executes fullname.
   * @returns {*}
   */
  get fullname() {
    return this.fullName;
  }

  /**
   * Executes fullname.
   * @param {*} value - Value.
   */
  set fullname(value) {
    this.fullName = value;
  }

  /**
   * Gets fullname.
   * @returns {string}
   */
  getFullname() {
    const parts = [];
    let cur = this;
    while (cur && cur.parent) {
      if (cur.name) parts.unshift(cur.name);
      cur = cur.parent;
    }
    return parts.join('/');
  }

  /**
   * Gets uint8 array.
   * @returns {Promise<Promise|Uint8Array>}
   */
  async getUint8Array() {
    if (ArrayBuffer.isView(this.data)) {
      return Uint8Array.from(
        new Uint8Array(this.data.buffer, this.data.byteOffset, this.data.byteLength)
      );
    }
    if (this.data instanceof ArrayBuffer) return Uint8Array.from(new Uint8Array(this.data));
    if (typeof this.data === 'string') {
      return Uint8Array.from(new TextEncoder().encode(this.data));
    }
    if (this.data && typeof this.data.arrayBuffer === 'function') {
      return Uint8Array.from(new Uint8Array(await this.data.arrayBuffer()));
    }
    if (
      typeof Blob !== 'undefined' &&
      this.data instanceof Blob &&
      typeof FileReader !== 'undefined'
    ) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(Uint8Array.from(new Uint8Array(reader.result || new ArrayBuffer(0))));
        reader.onerror = () => reject(reader.error || new Error('Failed to read Blob'));
        reader.readAsArrayBuffer(this.data);
      });
    }
    return new Uint8Array(0);
  }

  /**
   * Gets text.
   * @returns {Promise<*>}
   */
  async getText() {
    if (typeof this.data === 'string') return this.data;
    if (this.data && typeof this.data.text === 'function') {
      return this.data.text();
    }
    return new TextDecoder().decode(await this.getUint8Array());
  }

  /**
   * Gets blob.
   * @param {string} mimeType - Mime type.
   * @returns {Promise<Blob>}
   */
  async getBlob(mimeType) {
    const type = mimeType || this.mimeType || 'application/octet-stream';
    if (typeof Blob !== 'undefined' && this.data instanceof Blob) {
      return type && this.data.type !== type
        ? new Blob([await this.data.arrayBuffer()], { type })
        : this.data;
    }
    const bytes = await this.getUint8Array();
    return new Blob([bytes], { type });
  }

  /**
   * Gets data64 uri.
   * @param {string} mimeType - Mime type.
   * @returns {Promise<string>}
   */
  async getData64URI(mimeType) {
    const type = mimeType || this.mimeType || 'application/octet-stream';
    const bytes = await this.getUint8Array();
    return `data:${type};base64,${uint8ArrayToBase64(bytes)}`;
  }
}

/**
 * ZipDirEntry class.
 */
export class ZipDirEntry {
  /**
   * Creates a new ZipDirEntry instance.
   * @param {Object} [name] - Name.
   * @param {*} [parent] - Parent.
   */
  constructor(name = '', parent = null) {
    this.id = nextEntryId++;
    this.name = name;
    this.parent = parent;
    this.directory = true;
    this.children = [];
    this._fullName = null;
  }

  /**
   * Executes full name.
   * @returns {*}
   */
  get fullName() {
    return this._fullName || this.getFullname();
  }

  /**
   * Executes full name.
   * @param {*} value - Value.
   */
  set fullName(value) {
    this._fullName = value ? String(value) : null;
  }

  /**
   * Executes fullname.
   * @returns {*}
   */
  get fullname() {
    return this.fullName;
  }

  /**
   * Executes fullname.
   * @param {*} value - Value.
   */
  set fullname(value) {
    this.fullName = value;
  }

  /**
   * Gets fullname.
   * @returns {string}
   */
  getFullname() {
    const parts = [];
    let cur = this;
    while (cur && cur.parent) {
      if (cur.name) parts.unshift(cur.name);
      cur = cur.parent;
    }
    return parts.join('/');
  }

  /**
   * Gets child by name.
   * @param {string} name - Name.
   * @returns {*|null}
   */
  getChildByName(name) {
    return this.children.find(c => c.name === name) || null;
  }

  /**
   * Executes replace or append.
   * @param {{ name?: string, directory?: any }} entry - Entry.
   * @returns {*}
   */
  _replaceOrAppend(entry) {
    const idx = this.children.findIndex(
      c => c.name === entry.name && Boolean(c.directory) === Boolean(entry.directory)
    );
    if (idx !== -1) this.children[idx] = entry;
    else this.children.push(entry);
    return entry;
  }

  /**
   * Adds directory.
   * @param {string} name - Name.
   * @returns {*}
   */
  addDirectory(name) {
    const existing = this.children.find(c => c.directory && c.name === name);
    if (existing) return existing;
    return this._replaceOrAppend(new ZipDirEntry(name, this));
  }

  /**
   * Adds text.
   * @param {string} name - Name.
   * @param {string} [text] - Text.
   * @returns {*}
   */
  addText(name, text = '') {
    return this._replaceOrAppend(new ZipFileEntry(name, this, String(text), 'text/plain'));
  }

  /**
   * Adds blob.
   * @param {string} name - Name.
   * @param {*} blob - Blob.
   * @returns {*}
   */
  addBlob(name, blob) {
    const type = blob?.type || 'application/octet-stream';
    return this._replaceOrAppend(new ZipFileEntry(name, this, blob, type));
  }

  /**
   * Adds file.
   * @param {*} file - File.
   * @returns {*}
   */
  addFile(file) {
    const name = file?.name || 'untitled';
    return this.addBlob(name, file);
  }

  /**
   * Adds uint8 array.
   * @param {string} name - Name.
   * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
   * @returns {*}
   */
  addUint8Array(name, bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this._replaceOrAppend(new ZipFileEntry(name, this, arr, 'application/octet-stream'));
  }

  /**
   * Adds data64 uri.
   * @param {string} name - Name.
   * @param {*} dataUri - Data uri.
   * @returns {*}
   */
  addData64URI(name, dataUri) {
    const m = String(dataUri || '').match(/^data:([^;,]+)/i);
    const mime = m ? m[1] : 'application/octet-stream';
    return this._replaceOrAppend(new ZipFileEntry(name, this, dataUriToUint8Array(dataUri), mime));
  }
}

/**
 * ZipFileSystem class.
 */
export class ZipFileSystem {
  /**
   * Creates a new ZipFileSystem instance.
   */
  constructor() {
    this.root = new ZipDirEntry('', null);
  }

  /**
   * Executes children.
   * @returns {*}
   */
  get children() {
    return this.root.children;
  }

  /**
   * Executes entries.
   * @returns {Array<any>}
   */
  get entries() {
    const list = [this.root];
    const walk = dir => {
      for (const child of dir.children || []) {
        list.push(child);
        if (child.directory) walk(child);
      }
    };
    walk(this.root);
    return list;
  }

  /**
   * Gets by ID.
   * @param {string} id - ID.
   * @returns {*|null}
   */
  getById(id) {
    return this.entries.find(e => e.id === id) || null;
  }

  /**
   * Finds the value.
   * @param {string} fullName - Full name.
   * @returns {*|null}
   */
  find(fullName) {
    const clean = String(fullName || '').replace(/^\/+|\/+$/g, '');
    if (!clean) return this.root;
    // Direct flat match first (supports entries added with slash-containing names)
    const direct = this.root.children.find(c => c.name === clean);
    if (direct) return direct;
    const parts = clean.split('/').filter(Boolean);
    let node = this.root;
    for (const part of parts) {
      if (!node.children) return null;
      const next = node.children.find(c => c.name === part);
      if (!next) return null;
      node = next;
    }
    return node;
  }

  /**
   * Removes the value.
   * @param {{ parent?: any }} entry - Entry.
   * @returns {boolean}
   */
  remove(entry) {
    if (!entry || !entry.parent || !Array.isArray(entry.parent.children)) return false;
    const idx = entry.parent.children.indexOf(entry);
    if (idx === -1) return false;
    entry.parent.children.splice(idx, 1);
    entry.parent = null;
    return true;
  }

  /**
   * Imports the uint8 array.
   * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
   * @returns {Promise<ZipFileSystem>}
   */
  async importUint8Array(bytes) {
    const archive = await JSZip.loadAsync(bytes);
    this.root = new ZipDirEntry('', null);

    const ensureDir = segments => {
      let node = this.root;
      for (const seg of segments) {
        if (!seg) continue;
        node = node.addDirectory(seg);
      }
      return node;
    };

    const entries = Object.values(archive.files).sort((a, b) => a.name.localeCompare(b.name));
    for (const file of entries) {
      const clean = file.name.replace(/^\/+/, '');
      if (!clean || clean.startsWith('__MACOSX/')) continue;
      if (file.dir) {
        ensureDir(clean.replace(/\/+$/, '').split('/'));
      } else {
        const parts = clean.split('/');
        const fileName = parts.pop();
        if (!fileName) continue;
        const parent = ensureDir(parts);
        const bytesData = await file.async('uint8array');
        parent.addUint8Array(fileName, bytesData);
      }
    }
    return this;
  }

  /**
   * Imports the blob.
   * @param {ArrayBuffer} blob - Blob.
   * @returns {Promise<*>}
   */
  async importBlob(blob) {
    if (!blob) throw new Error('importBlob requires a Blob or File');
    let bytes;
    if (typeof blob.arrayBuffer === 'function') {
      bytes = new Uint8Array(await blob.arrayBuffer());
    } else if (blob instanceof Uint8Array) {
      bytes = blob;
    } else if (blob instanceof ArrayBuffer) {
      bytes = new Uint8Array(blob);
    } else {
      throw new Error('Unsupported blob input');
    }
    return this.importUint8Array(bytes);
  }

  /**
   * Builds JS ZIP.
   * @returns {Promise<JSZip>}
   */
  async _buildJSZip() {
    const archive = new JSZip();
    const collected = [];

    const walk = (dir, prefix) => {
      for (const child of dir.children || []) {
        const childPath = prefix ? `${prefix}/${child.name}` : child.name;
        if (child.directory) {
          walk(child, childPath);
        } else {
          collected.push({ path: childPath.replace(/^\/+/, ''), entry: child });
        }
      }
    };
    walk(this.root, '');

    collected.sort((a, b) => a.path.localeCompare(b.path));
    for (const { path, entry } of collected) {
      const bytes = await entry.getUint8Array();
      archive.file(path, bytes, { date: DETERMINISTIC_DATE });
    }
    for (const zipEntry of Object.values(archive.files)) {
      zipEntry.date = DETERMINISTIC_DATE;
    }
    return archive;
  }

  /**
   * Exports the uint8 array.
   * @returns {Promise<*>}
   */
  async exportUint8Array() {
    const archive = await this._buildJSZip();
    return archive.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }

  /**
   * Exports the blob.
   * @returns {Promise<Blob>}
   */
  async exportBlob() {
    const bytes = await this.exportUint8Array();
    return new Blob([bytes], { type: 'application/zip' });
  }
}

/**
 * Creates ZIP file system.
 * @returns {ZipFileSystem}
 */
export function createZipFileSystem() {
  return new ZipFileSystem();
}

export const zipService = {
  createZipFileSystem,
  configure: () => {},
};

export default { createZipFileSystem, zipService, ZipFileSystem, ZipDirEntry, ZipFileEntry };
