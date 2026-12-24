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
 * Flatten all entries in a zip.js FS tree, skipping macOS resource forks (`._*`, `__MACOSX`)
 * and backfilling `fullName` on nested file entries when absent.
 * @param {object} zipFs
 * @returns {Array<object>}
 */
export function getZipEntries(zipFs) {
  if (!zipFs) return [];
  if (typeof zipFs.getEntries === 'function') {
    return zipFs.getEntries() || [];
  }
  if (typeof zipFs.entries === 'function') {
    return Array.from(zipFs.entries());
  }
  if (Array.isArray(zipFs.entries)) {
    return zipFs.entries.filter(e => e && e !== zipFs.root);
  }
  const entries = [];
  const walk = (node, prefix = '') => {
    if (!node?.children) return;
    for (const child of node.children) {
      const fullPath = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.name && !child.name.startsWith('._') && !fullPath.includes('__MACOSX')) {
        if (!child.fullName && !child.directory) child.fullName = fullPath;
        entries.push(child);
      }
      if (child.directory || child.children) {
        walk(child, fullPath);
      }
    }
  };
  walk(zipFs.root || zipFs);
  return entries;
}

/**
 * Return all non-directory file paths in a zip.js FS tree or JSZip archive,
 * skipping macOS resource forks (`._*`, `__MACOSX`).
 * @param {object} zipFs
 * @param {string} [dir] Optional directory prefix filter (without trailing slash)
 * @returns {string[]}
 */
export function listArchivePaths(zipFs, dir = '') {
  if (!zipFs) return [];
  let out;
  if (typeof zipFs.file === 'function' && zipFs.files) {
    out = Object.keys(zipFs.files).filter(
      k => !zipFs.files[k]?.dir && !k.includes('__MACOSX') && !k.split('/').pop()?.startsWith('._')
    );
  } else {
    out = [];
    const walk = (node, prefix) => {
      for (const child of node?.children || []) {
        const p = prefix ? `${prefix}/${child.name}` : child.name;
        if (child.directory) walk(child, p);
        else if (child.name && !child.name.startsWith('._') && !p.includes('__MACOSX')) {
          out.push(p);
        }
      }
    };
    walk(zipFs?.root || zipFs, '');
  }
  if (!dir) return out;
  const cleanDir = dir.replace(/\/+$/, '');
  return out.filter(p => p.startsWith(`${cleanDir}/`));
}
