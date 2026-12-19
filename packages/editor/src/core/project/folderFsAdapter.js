/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Exploded Folder Project Adapter (Git-Ready Workflow).
 * Bridges browser File System Access API `FileSystemDirectoryHandle` (or native
 * desktop directory bridges) onto Studio's canonical `ZipFileSystem` tree model so
 * teams can version-control uncompressed maps, scripts, and cutscenes in Git while
 * exporting deterministic `.pxz` cartridges on demand.
 */

import { ZipFileSystem } from './zipFsAdapter.js';

const IGNORED_NAMES = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db', '__MACOSX']);

/**
 * Validates and normalizes a relative archive path, rejecting path traversal (`..`).
 * @param {string} rawPath
 * @returns {string}
 */
export function sanitizeFolderRelPath(rawPath) {
  const clean = String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  if (!clean) throw new Error('FolderFsAdapter: empty relative path');
  const parts = clean.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') {
      throw new Error(`FolderFsAdapter: unsafe path segment in "${rawPath}"`);
    }
  }
  return parts.join('/');
}

/**
 * Returns true if the current browser runtime supports the File System Access API.
 * @returns {boolean}
 */
export function isFolderProjectSupported() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

/**
 * FolderFileSystem extends `ZipFileSystem` with live bidirectional sync against a
 * `FileSystemDirectoryHandle`, enabling Git-friendly exploded project folders.
 */
export class FolderFileSystem extends ZipFileSystem {
  /**
   * @param {FileSystemDirectoryHandle|null} [dirHandle=null]
   */
  constructor(dirHandle = null) {
    super();
    this.dirHandle = dirHandle;
    this.folderName = dirHandle?.name || 'project';
    this.isExplodedFolder = true;
  }

  /**
   * Recursively imports all project files from a `FileSystemDirectoryHandle` into
   * the in-memory Studio tree (skipping `.git`, `node_modules`, and OS metadata).
   * @param {FileSystemDirectoryHandle} dirHandle
   * @returns {Promise<FolderFileSystem>}
   */
  async importFromDirectoryHandle(dirHandle) {
    if (!dirHandle || typeof dirHandle.entries !== 'function') {
      throw new Error('FolderFileSystem: valid FileSystemDirectoryHandle required');
    }
    this.dirHandle = dirHandle;
    this.folderName = dirHandle.name || 'project';
    this.root.children = [];

    const walk = async (handle, targetDir) => {
      for await (const [name, child] of handle.entries()) {
        if (!name || IGNORED_NAMES.has(name) || name.startsWith('._')) continue;
        if (child.kind === 'directory') {
          const subDir = targetDir.addDirectory(name);
          await walk(child, subDir);
        } else if (child.kind === 'file') {
          const file = await child.getFile();
          const bytes = new Uint8Array(await file.arrayBuffer());
          targetDir.addUint8Array(name, bytes);
        }
      }
    };

    await walk(dirHandle, this.root);
    return this;
  }

  /**
   * Writes a single file both into the in-memory tree and directly to disk inside
   * the mounted `FileSystemDirectoryHandle` (creating parent directories as needed).
   * @param {string} relPath
   * @param {string|Uint8Array|ArrayBuffer|Blob} content
   * @returns {Promise<{ ok: boolean, path: string }>}
   */
  async writeFileToDisk(relPath, content) {
    const safePath = sanitizeFolderRelPath(relPath);
    const parts = safePath.split('/');
    const fileName = parts.pop();

    // Update in-memory tree first
    let memDir = this.root;
    for (const seg of parts) {
      memDir = memDir.addDirectory(seg);
    }
    if (typeof content === 'string') {
      memDir.addText(fileName, content);
    } else if (content instanceof Uint8Array || content instanceof ArrayBuffer) {
      memDir.addUint8Array(fileName, content);
    } else if (content && typeof content.arrayBuffer === 'function') {
      memDir.addBlob(fileName, content);
    } else {
      memDir.addText(fileName, String(content ?? ''));
    }

    if (!this.dirHandle) {
      return { ok: true, path: safePath };
    }

    let diskDir = this.dirHandle;
    for (const seg of parts) {
      diskDir = await diskDir.getDirectoryHandle(seg, { create: true });
    }
    const fileHandle = await diskDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(content);
    } finally {
      await writable.close();
    }
    return { ok: true, path: safePath };
  }

  /**
   * Deletes a file from both the in-memory tree and the mounted directory handle.
   * @param {string} relPath
   * @returns {Promise<{ ok: boolean, path: string }>}
   */
  async deleteFileFromDisk(relPath) {
    const safePath = sanitizeFolderRelPath(relPath);
    const existing = this.find(safePath);
    if (existing) this.remove(existing);

    if (this.dirHandle) {
      const parts = safePath.split('/');
      const fileName = parts.pop();
      let diskDir = this.dirHandle;
      for (const seg of parts) {
        diskDir = await diskDir.getDirectoryHandle(seg, { create: false });
      }
      await diskDir.removeEntry(fileName);
    }
    return { ok: true, path: safePath };
  }

  /**
   * Flushes all files currently in the Studio tree out to `targetDirHandle` (or `this.dirHandle`).
   * @param {FileSystemDirectoryHandle} [targetDirHandle]
   * @returns {Promise<{ filesWritten: number }>}
   */
  async syncToDirectoryHandle(targetDirHandle = this.dirHandle) {
    if (!targetDirHandle) {
      throw new Error('FolderFileSystem: no directory handle available to sync');
    }
    this.dirHandle = targetDirHandle;
    let filesWritten = 0;

    const walk = async (dirNode, prefix) => {
      for (const child of dirNode.children || []) {
        const rel = prefix ? `${prefix}/${child.name}` : child.name;
        if (child.directory) {
          await walk(child, rel);
        } else {
          const bytes = await child.getUint8Array();
          await this.writeFileToDisk(rel, bytes);
          filesWritten += 1;
        }
      }
    };
    await walk(this.root, '');
    return { filesWritten };
  }
}

/**
 * Prompts the user to pick a local project folder and hydrates a `FolderFileSystem`.
 * @returns {Promise<FolderFileSystem|null>}
 */
export async function openFolderProject() {
  if (!isFolderProjectSupported()) {
    throw new Error('Folder projects require the File System Access API (Chrome/Edge/Desktop).');
  }
  const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
  const fs = new FolderFileSystem(handle);
  return fs.importFromDirectoryHandle(handle);
}

export default {
  FolderFileSystem,
  sanitizeFolderRelPath,
  isFolderProjectSupported,
  openFolderProject,
};
