/*
 * ---------------------------------------------------------------
 *             PixoSpritz – Editor – Asset Folder Tree Helpers
 * ---------------------------------------------------------------
 * Builds a recursive collapsible folder tree from flat asset item
 * lists so AssetCatalog can display true directory hierarchy in
 * both Category and Folder views.
 */

/**
 * Normalizes a slash-delimited package path.
 * @param {string} rawPath - Raw path string.
 * @returns {string}
 */
export function normalizeAssetPath(rawPath) {
  return String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

/**
 * Returns all ancestor folder keys for a given item path (with optional root prefix stripped).
 * @param {string} rawPath - Full package path (e.g. "models/nature/trees/oak.glb").
 * @param {string} [stripPrefix=''] - Optional leading segment to strip (e.g. "models").
 * @returns {string[]}
 */
export function getAncestorFolderKeys(rawPath, stripPrefix = '') {
  let clean = normalizeAssetPath(rawPath);
  const prefix = normalizeAssetPath(stripPrefix);
  if (prefix && clean.startsWith(`${prefix}/`)) {
    clean = clean.slice(prefix.length + 1);
  }
  const parts = clean.split('/').filter(Boolean);
  if (parts.length <= 1) return [];
  const keys = [];
  let acc = '';
  for (let i = 0; i < parts.length - 1; i++) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    keys.push(acc);
  }
  return keys;
}

/**
 * Builds a sorted recursive folder tree from an array of catalog items.
 * @param {Array<{ path: string, [key: string]: any }>} items - Catalog items.
 * @param {{ stripPrefix?: string }} [options] - Optional prefix to strip from paths.
 * @returns {{ name: string, key: string, folders: Array<any>, items: Array<any>, totalCount: number }}
 */
export function buildAssetFolderTree(items = [], { stripPrefix = '' } = {}) {
  const prefix = normalizeAssetPath(stripPrefix);
  const root = {
    name: '',
    key: '',
    folderMap: new Map(),
    items: [],
    totalCount: 0,
  };

  for (const item of items) {
    let rel = normalizeAssetPath(item?.path);
    if (prefix && rel.startsWith(`${prefix}/`)) {
      rel = rel.slice(prefix.length + 1);
    }
    const parts = rel.split('/').filter(Boolean);
    let node = root;
    let accKey = '';
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      accKey = accKey ? `${accKey}/${seg}` : seg;
      if (!node.folderMap.has(seg)) {
        node.folderMap.set(seg, {
          name: seg,
          key: accKey,
          folderMap: new Map(),
          items: [],
          totalCount: 0,
        });
      }
      node = node.folderMap.get(seg);
    }
    node.items.push(item);
  }

  const finalize = node => {
    const folders = Array.from(node.folderMap.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(finalize);
    const totalCount = node.items.length + folders.reduce((sum, f) => sum + f.totalCount, 0);
    return {
      name: node.name,
      key: node.key,
      folders,
      items: node.items,
      totalCount,
    };
  };

  return finalize(root);
}

/**
 * Collects every folder key in a folder tree (for Expand All / Collapse All).
 * @param {{ folders?: Array<any> }} node - Root tree node.
 * @returns {string[]}
 */
export function collectFolderKeys(node) {
  const keys = [];
  const walk = current => {
    for (const folder of current?.folders || []) {
      keys.push(folder.key);
      walk(folder);
    }
  };
  walk(node);
  return keys;
}
