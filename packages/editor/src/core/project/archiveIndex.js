/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Archive Index Utilities
 * ---------------------------------------------------------------
 * Unified traversal and path helpers over zip.js FS trees so
 * components and hooks do not duplicate recursive walk loops.
 */

/**
 * Resolve the normalized relative path of a zip.js FS entry.
 * @param {object} entry
 * @returns {string}
 */
export function getEntryFullPath(entry) {
  if (!entry) return '';
  if (entry.fullName) {
    return String(entry.fullName).replace(/^\/+/, '');
  }
  const parts = [];
  let cur = entry;
  const visited = new Set();
  while (cur && cur.name && cur !== cur.parent) {
    if (visited.has(cur)) break;
    visited.add(cur);
    parts.unshift(cur.name);
    cur = cur.parent;
  }
  return parts.join('/').replace(/^\/+/, '');
}

/**
 * Flatten all entries in a zip.js FS tree.
 * @param {object} zipFs
 * @returns {Array<object>}
 */
export function getZipEntries(zipFs) {
  if (!zipFs) return [];
  if (typeof zipFs.getEntries === 'function') {
    return zipFs.getEntries() || [];
  }
  const entries = [];
  const walk = node => {
    if (!node) return;
    if (node.children) {
      for (const child of node.children) {
        entries.push(child);
        if (child.directory || child.children) {
          walk(child);
        }
      }
    }
  };
  walk(zipFs.root || zipFs);
  return entries;
}

/**
 * Return all non-directory file paths in a zip.js FS tree.
 * @param {object} zipFs
 * @param {string} [dir] Optional directory prefix filter (without trailing slash)
 * @returns {string[]}
 */
export function listArchivePaths(zipFs, dir = '') {
  const out = [];
  const walk = (node, prefix) => {
    for (const child of node?.children || []) {
      const p = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.directory) walk(child, p);
      else out.push(p);
    }
  };
  walk(zipFs?.root || zipFs, '');
  if (!dir) return out;
  const cleanDir = dir.replace(/\/+$/, '');
  return out.filter(p => p.startsWith(`${cleanDir}/`));
}
