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

function uint8ArrayToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export class ZipFileEntry {
  constructor(name, parent, rawData, mimeType = 'application/octet-stream') {
    this.id = nextEntryId++;
    this.name = name;
    this.parent = parent;
    this.directory = false;
    this.mimeType = mimeType;
    this.data = rawData;
    this._fullName = null;
  }

  get fullName() {
    return this._fullName || this.getFullname();
  }

  set fullName(value) {
    this._fullName = value ? String(value) : null;
  }

  get fullname() {
    return this.fullName;
  }

  set fullname(value) {
    this.fullName = value;
  }

  getFullname() {
    const parts = [];
    let cur = this;
    while (cur && cur.parent) {
      if (cur.name) parts.unshift(cur.name);
      cur = cur.parent;
    }
    return parts.join('/');
  }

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

  async getText() {
    if (typeof this.data === 'string') return this.data;
    if (this.data && typeof this.data.text === 'function') {
      return this.data.text();
    }
    return new TextDecoder().decode(await this.getUint8Array());
  }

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

  async getData64URI(mimeType) {
    const type = mimeType || this.mimeType || 'application/octet-stream';
    const bytes = await this.getUint8Array();
    return `data:${type};base64,${uint8ArrayToBase64(bytes)}`;
  }
}

export class ZipDirEntry {
  constructor(name = '', parent = null) {
    this.id = nextEntryId++;
    this.name = name;
    this.parent = parent;
    this.directory = true;
    this.children = [];
    this._fullName = null;
  }

  get fullName() {
    return this._fullName || this.getFullname();
  }

  set fullName(value) {
    this._fullName = value ? String(value) : null;
  }

  get fullname() {
    return this.fullName;
  }

  set fullname(value) {
    this.fullName = value;
  }

  getFullname() {
    const parts = [];
    let cur = this;
    while (cur && cur.parent) {
      if (cur.name) parts.unshift(cur.name);
      cur = cur.parent;
    }
    return parts.join('/');
  }

  getChildByName(name) {
    return this.children.find(c => c.name === name) || null;
  }

  _replaceOrAppend(entry) {
    const idx = this.children.findIndex(
      c => c.name === entry.name && Boolean(c.directory) === Boolean(entry.directory)
    );
    if (idx !== -1) this.children[idx] = entry;
    else this.children.push(entry);
    return entry;
  }

  addDirectory(name) {
    const existing = this.children.find(c => c.directory && c.name === name);
    if (existing) return existing;
    return this._replaceOrAppend(new ZipDirEntry(name, this));
  }

  addText(name, text = '') {
    return this._replaceOrAppend(new ZipFileEntry(name, this, String(text), 'text/plain'));
  }

  addBlob(name, blob) {
    const type = blob?.type || 'application/octet-stream';
    return this._replaceOrAppend(new ZipFileEntry(name, this, blob, type));
  }

  addFile(file) {
    const name = file?.name || 'untitled';
    return this.addBlob(name, file);
  }

  addUint8Array(name, bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return this._replaceOrAppend(new ZipFileEntry(name, this, arr, 'application/octet-stream'));
  }

  addData64URI(name, dataUri) {
    const m = String(dataUri || '').match(/^data:([^;,]+)/i);
    const mime = m ? m[1] : 'application/octet-stream';
    return this._replaceOrAppend(new ZipFileEntry(name, this, dataUriToUint8Array(dataUri), mime));
  }
}

export class ZipFileSystem {
  constructor() {
    this.root = new ZipDirEntry('', null);
  }

  get children() {
    return this.root.children;
  }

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

  getById(id) {
    return this.entries.find(e => e.id === id) || null;
  }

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

  remove(entry) {
    if (!entry || !entry.parent || !Array.isArray(entry.parent.children)) return false;
    const idx = entry.parent.children.indexOf(entry);
    if (idx === -1) return false;
    entry.parent.children.splice(idx, 1);
    entry.parent = null;
    return true;
  }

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

  async exportUint8Array() {
    const archive = await this._buildJSZip();
    return archive.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }

  async exportBlob() {
    const bytes = await this.exportUint8Array();
    return new Blob([bytes], { type: 'application/zip' });
  }
}

export function createZipFileSystem() {
  return new ZipFileSystem();
}

export const zipService = {
  createZipFileSystem,
  configure: () => {},
};

export default { createZipFileSystem, zipService, ZipFileSystem, ZipDirEntry, ZipFileEntry };
