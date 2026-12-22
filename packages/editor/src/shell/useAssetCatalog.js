/*
 * ---------------------------------------------------------------
 *             PixoSpritz – Editor – useAssetCatalog
 * ---------------------------------------------------------------
 * Copyright (c) 2020-2026 Kyle Derby MacInnis
 *
 * Builds a spec-driven asset catalog from a loaded package zip.
 *
 * The catalog groups assets by the package manifest categories
 * (maps, tilesets, sprites, objects, textures, audio, cutscenes,
 * shaders, scripts, models, other) and computes cross-reference
 * linkages so the shell can render an asset graph:
 *
 *   map → tileset → texture
 *   map → sprite → texture (portrait)
 *   map → object → model
 *   cutscene → portrait (texture)
 *
 * Grouping (the GUI owns the tedious bookkeeping)
 * -----------------------------------------------
 * Many PixoSpritz assets are really *several* files that only make
 * sense together:
 *
 *   maps/<zone>/map.json + cells.json + heights.json
 *   tilesets/<set>/tileset.json + tiles.json + geometry.json
 *
 * The GUI (map / tile editors) paints and manages the sidecars, so the
 * navigator presents the parent document as one conceptual whole and
 * folds the sidecars underneath it as "managed files". Sidecars are
 * therefore `hidden` from the category listing, still individually
 * selectable via the managed-files disclosure (so anything can be
 * hand-edited when needed), and excluded from cross-link noise.
 *
 * Every asset carries a `links` array describing what it references
 * and a `referencedBy` array for the reverse edges.
 */

import { useMemo } from 'react';

/** Category order for display. */
const CATEGORY_ORDER = [
  'maps',
  'modes',
  'characters',
  'database',
  'vfx',
  'tilesets',
  'sprites',
  'objects',
  'textures',
  'models',
  'cutscenes',
  'audio',
  'shaders',
  'scripts',
  'other',
];

const CATEGORY_LABELS = {
  maps: 'Maps',
  modes: 'Game Modes',
  characters: 'Characters',
  database: 'State & World Database',
  vfx: 'VFX & Skills',
  tilesets: 'Tilesets',
  sprites: 'Sprites',
  objects: 'Objects',
  textures: 'Textures',
  models: '3D Models',
  cutscenes: 'Cutscenes',
  audio: 'Audio',
  shaders: 'Shaders',
  scripts: 'Scripts & Docs',
  other: 'Other',
};

const CATEGORY_ICONS = {
  maps: '🗺️',
  modes: '🎮',
  characters: '👤',
  database: '📊',
  vfx: '💥',
  tilesets: '🧱',
  sprites: '🎨',
  objects: '📦',
  textures: '🖼️',
  models: '📐',
  cutscenes: '🎬',
  audio: '🔊',
  shaders: '✨',
  scripts: '📝',
  other: '📄',
};

/** Extensions treated as images (can be referenced as textures/portraits). */
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']);
const MODEL_EXTS = new Set(['obj', 'gltf', 'glb', 'mtl']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a']);
const JSON_EXTS = new Set(['json']);
const SCRIPT_AND_DOC_EXTS = new Set([
  'pxs',
  'pxsl',
  'lua',
  'js',
  'mjs',
  'cjs',
  'ts',
  'md',
  'markdown',
  'txt',
]);
const CUTSCENE_EXTS = new Set(['pxc']);

/**
 * Files that act as the *document* for a directory of sidecars. A map
 * folder is a whole: nav shows `map.json`, the GUI owns `cells.json`
 * and `heights.json`.
 */
const PARENT_DOCUMENTS = ['map.json', 'tileset.json', 'mode.json'];

/** Sidecar file names that are folded into their parent document. */
const SIDECAR_FILES = [
  'cells.json',
  'heights.json',
  'attributes.json',
  'tiles.json',
  'geometry.json',
];
const MODE_SIDECAR_LABELS = {
  'setup.pxs': 'Setup script',
  'update.pxs': 'Update loop',
  'teardown.pxs': 'Teardown script',
  'mode.json': 'Mode config',
};

/** Sidecar file names (for quick lookup); exported for the shell. */
export const SIDECARS = new Set(SIDECAR_FILES);

/** Human labels for a managed sidecar, shown under the parent. */
export const SIDECAR_LABELS = {
  'cells.json': 'Cell grid',
  'heights.json': 'Height grid',
  'attributes.json': 'Cell attributes',
  'tiles.json': 'Composite tiles',
  'geometry.json': '3D block geometry',
};

/**
 * @param {string} name - Name.
 * @returns {string}
 */
function extOf(name) {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

/**
 * @param {string} name - Name.
 * @returns {string}
 */
function stemOf(name) {
  const base = basenameOf(name);
  const i = base.lastIndexOf('.');
  return (i < 0 ? base : base.slice(0, i)).toLowerCase();
}

/**
 * @param {string} path - Path.
 */
function basenameOf(path) {
  return path.split('/').pop();
}

/**
 * @param {string} path - Path.
 * @returns {string}
 */
function dirOf(path) {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i + 1);
}

/**
 * Categorize a single archive-relative path based on the manifest
 * category lists and file type heuristics.
 *
 * @param {string} path - archive-relative path
 * @param {Object} manifestCategories - { maps: Set, tilesets: Set, ... }
 * @returns {string} one of the category keys
 */
function categorizePath(path, manifestCategories) {
  const lower = path.toLowerCase();
  const basename = basenameOf(lower);

  if (/^modes\/[^/]+\/(?:mode\.json|(?:setup|update|teardown)\.pxs)$/i.test(lower)) {
    return 'modes';
  }
  if (lower.endsWith('.vfx.json') || lower.endsWith('.pxfx') || /^vfx\/.*\.pxc$/i.test(lower)) {
    return 'vfx';
  }
  if (
    lower.endsWith('.pxa') ||
    /^characters\/[^/]+\.json$/i.test(lower) ||
    /(?:^|\/)data\/character-schema\.json$/i.test(lower)
  ) {
    return 'characters';
  }
  if (
    /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|stages|statuses|outfits)\.json$/i.test(
      lower
    )
  ) {
    return 'database';
  }

  // Exact manifest membership wins (designer intent).
  for (const cat of CATEGORY_ORDER) {
    if (cat === 'other') continue;
    if (manifestCategories[cat] && manifestCategories[cat].has(path)) {
      return cat;
    }
  }

  // Heuristics for files not listed in the manifest.
  const ext = extOf(path);
  if (JSON_EXTS.has(ext)) {
    // Anchor to a path segment: a leading-slash-only check misses the
    // common `maps/<id>/cells.json` layout and mislabels sidecars as scripts.
    if (/(^|\/)maps?\//.test(lower) || basename === 'map.json') return 'maps';
    if (lower.includes('tileset') || lower.includes('/tiles/')) return 'tilesets';
    if (lower.includes('sprite')) return 'sprites';
    if (lower.includes('object')) return 'objects';
    if (lower.includes('cutscene')) return 'cutscenes';
    if (lower.includes('shader')) return 'shaders';
    return 'scripts';
  }
  if (IMAGE_EXTS.has(ext)) {
    return 'textures';
  }
  if (MODEL_EXTS.has(ext)) return 'models';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (SCRIPT_AND_DOC_EXTS.has(ext)) return 'scripts';
  if (CUTSCENE_EXTS.has(ext)) return 'cutscenes';
  return 'other';
}

/**
 * Build the asset catalog from a zip filesystem and an optional manifest.
 *
 * @param {JSZip} zip - zip.js filesystem (root-based tree)
 * @param {Object|null} manifest - parsed manifest.json (optional)
 * @param {Function} getData - async (entry, asText) => content
 * @returns {{ categories: any, byPath: Map, total: number }} { categories: [{ title, icon, key, items }], byPath: Map, total }
 */
export function buildAssetCatalog(zip, manifest, getData) {
  const entries = [];
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const fullPath = prefix ? `${prefix}/${child.name}` : child.name;
      if (fullPath.includes('__MACOSX') || child.name.startsWith('._')) continue;
      if (child.directory) {
        walk(child, fullPath);
      } else {
        entries.push({ ...child, fullPath });
      }
    }
  };
  walk(zip?.root || zip);

  // Manifest category membership sets (expand bare IDs like "battle" -> "maps/battle/map.json").
  const manifestCategories = {};
  for (const cat of CATEGORY_ORDER) {
    if (cat === 'other') continue;
    const arr = (manifest && manifest[cat]) || [];
    const expanded = new Set();
    if (Array.isArray(arr)) {
      for (const raw of arr) {
        const val = String(raw);
        expanded.add(val);
        if (cat === 'maps' && !val.includes('/')) {
          expanded.add(`maps/${val}/map.json`);
        } else if (cat === 'tilesets' && !val.includes('/')) {
          expanded.add(`tilesets/${val}/tileset.json`);
        }
      }
    }
    manifestCategories[cat] = expanded;
  }

  // Index every entry by full path.
  const byPath = new Map();
  for (const e of entries) byPath.set(e.fullPath, e);

  // Index by directory so sibling lookups (textures, models) stay O(1)
  // instead of scanning every entry for every asset.
  const byDir = new Map();
  for (const e of entries) {
    const dir = dirOf(e.fullPath);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(e.fullPath);
  }

  // Build per-item records with category + links.
  const items = new Map(); // path -> { path, name, category, icon, links: [{type, target, label}] }

  for (const e of entries) {
    const cat = categorizePath(e.fullPath, manifestCategories);
    const links = [];
    const basename = basenameOf(e.fullPath).toLowerCase();
    const ext = extOf(e.fullPath);
    const dir = dirOf(e.fullPath);
    const siblings = byDir.get(dir) || [];
    const siblingObjs = siblings.filter(p => extOf(p) === 'obj');

    // Determine if this file is a managed sidecar:
    // 1. Known JSON sidecars (cells.json, heights.json, attributes.json)
    // 2. .mtl material library paired with a .obj in the same directory
    // 3. Companion texture in a dedicated model folder (same stem as .obj or single-.obj models/ subfolder)
    let isSidecar = SIDECARS.has(basename);
    let sidecarLabel = SIDECAR_LABELS[basename] || null;
    let parentPath = null;

    if (isSidecar) {
      parentPath = PARENT_DOCUMENTS.map(name => `${dir}${name}`).find(p => byPath.has(p)) || null;
    } else if (/^modes\/[^/]+\/$/i.test(dir) && MODE_SIDECAR_LABELS[basename]) {
      const modeParent = byPath.has(`${dir}mode.json`)
        ? `${dir}mode.json`
        : byPath.has(`${dir}setup.pxs`)
          ? `${dir}setup.pxs`
          : null;
      if (modeParent && modeParent !== e.fullPath) {
        isSidecar = true;
        parentPath = modeParent;
        sidecarLabel = MODE_SIDECAR_LABELS[basename];
      }
    } else if (ext === 'mtl' && siblingObjs.length > 0) {
      const mtlStem = stemOf(e.fullPath);
      const exactObj = siblingObjs.find(p => stemOf(p) === mtlStem);
      parentPath = exactObj || (siblingObjs.length === 1 ? siblingObjs[0] : null);
      if (parentPath) {
        isSidecar = true;
        sidecarLabel = 'Material library';
      }
    } else if (IMAGE_EXTS.has(ext) && siblingObjs.length > 0) {
      const imgStem = stemOf(e.fullPath);
      const exactObj = siblingObjs.find(p => stemOf(p) === imgStem);
      const inModelSubfolder = /(^|\/)models\/[^/]+\//i.test(e.fullPath);
      if (exactObj) {
        parentPath = exactObj;
        isSidecar = true;
        sidecarLabel = 'Model texture';
      } else if (inModelSubfolder && siblingObjs.length === 1) {
        parentPath = siblingObjs[0];
        isSidecar = true;
        sidecarLabel = 'Model texture';
      }
    }

    // Derive linkages by category + content heuristics. Sidecars are part
    // of their parent document (managed by the GUI) and never get their
    // own cross-links — the parent carries the whole-asset relationships.
    if (!isSidecar) {
      if (cat === 'maps') {
        // Link the map document to its own sibling geometry/ressources
        // (excluding the managed grids, which live under "Managed files").
        for (const cand of siblings) {
          if (cand === e.fullPath) continue;
          // Texture: an atlas or background image in the same folder.
          if (IMAGE_EXTS.has(extOf(cand))) {
            links.push({ type: 'texture', target: cand, label: basenameOf(cand) });
          }
        }
      } else if (cat === 'tilesets') {
        // Texture: same dir images.
        for (const cand of siblings) {
          if (IMAGE_EXTS.has(extOf(cand))) {
            links.push({ type: 'texture', target: cand, label: basenameOf(cand) });
          }
        }
      } else if (cat === 'cutscenes') {
        // Portrait references: look for same-name texture.
        const base = basenameOf(e.fullPath).replace('.pxc', '').replace('.json', '');
        for (const cand of entries) {
          if (
            IMAGE_EXTS.has(extOf(cand.fullPath)) &&
            basenameOf(cand.fullPath).toLowerCase().includes(base.toLowerCase())
          ) {
            links.push({
              type: 'portrait',
              target: cand.fullPath,
              label: basenameOf(cand.fullPath),
            });
          }
        }
      } else if (cat === 'sprites') {
        // Sprite json may reference a texture/atlas image in the same folder.
        for (const cand of siblings) {
          if (IMAGE_EXTS.has(extOf(cand))) {
            links.push({ type: 'texture', target: cand, label: basenameOf(cand) });
          }
        }
      } else if (cat === 'objects') {
        // Object may reference a model (.obj/.gltf) in the same folder.
        for (const cand of siblings) {
          if (MODEL_EXTS.has(extOf(cand)) && extOf(cand) !== 'mtl') {
            links.push({ type: 'model', target: cand, label: basenameOf(cand) });
          }
        }
      } else if (cat === 'vfx') {
        const stem = basenameOf(e.fullPath)
          .replace(/\.vfx\.json$/i, '')
          .replace(/\.(?:pxc|pxfx)$/i, '');
        for (const cand of [
          `vfx/${stem}.vfx.json`,
          `vfx/${stem}.pxfx`,
          `vfx/${stem}.pxc`,
          `cutscenes/${stem}.pxc`,
          'data/skills.json',
        ]) {
          if (cand !== e.fullPath && byPath.has(cand)) {
            links.push({ type: 'related', target: cand, label: basenameOf(cand) });
          }
        }
      } else if (cat === 'characters') {
        const stem = stemOf(e.fullPath);
        for (const cand of [
          `sprites/${stem}.json`,
          `sprites/characters/${stem}.json`,
          'data/classes.json',
          'data/items.json',
          'data/statuses.json',
          'data/skills.json',
        ]) {
          if (cand !== e.fullPath && byPath.has(cand)) {
            links.push({ type: 'related', target: cand, label: basenameOf(cand) });
          }
        }
      } else if (cat === 'database') {
        if (basename === 'skills.json') {
          for (const p of byPath.keys()) {
            if (p.endsWith('.vfx.json') || /^cutscenes\/.*\.pxc$/i.test(p)) {
              links.push({ type: 'vfx', target: p, label: basenameOf(p) });
            }
          }
        } else if (basename === 'stages.json') {
          for (const p of byPath.keys()) {
            if (/^maps\/[^/]+\/map\.json$/i.test(p)) {
              links.push({ type: 'map', target: p, label: p.split('/')[1] });
            }
          }
        } else if (basename === 'outfits.json') {
          for (const p of byPath.keys()) {
            if (/^sprites\/overlays\/.*\.json$/i.test(p)) {
              links.push({ type: 'overlay', target: p, label: basenameOf(p) });
            }
          }
        }
      }
    }

    // An asset must never link to itself, and duplicate targets add noise
    // rather than signal in the related-assets panel.
    const safeLinks = links.filter(
      (link, index) =>
        link.target !== e.fullPath &&
        links.findIndex(other => other.target === link.target) === index
    );

    // Determine if this is a parent document (map.json, tileset.json, mode root, or .obj)
    const isModeParent =
      /^modes\/[^/]+\/(?:mode\.json|setup\.pxs)$/i.test(e.fullPath) && !isSidecar;
    const isParentDoc = PARENT_DOCUMENTS.includes(basename) || ext === 'obj' || isModeParent;

    items.set(e.fullPath, {
      path: e.fullPath,
      name: e.name,
      category: cat,
      icon: CATEGORY_ICONS[cat] || '📄',
      links: safeLinks,
      // Sidecars hidden from navigation unless no parent document exists.
      hidden: isSidecar && Boolean(parentPath),
      displayName: e.name,
      managedBy: null,
      isSidecar,
      sidecarLabel,
      isParentDoc,
      parentPath,
    });
  }

  // Attach managed sidecars to their parent document.
  for (const [path, item] of items) {
    if (!item.isSidecar || !item.parentPath) continue;
    const parent = items.get(item.parentPath);
    if (!parent) {
      // Orphan sidecar: keep it visible so hand-editing stays possible.
      item.hidden = false;
      continue;
    }
    parent.managedBy ||= [];
    parent.managedBy.push({
      path,
      label:
        item.sidecarLabel || SIDECAR_LABELS[basenameOf(path).toLowerCase()] || basenameOf(path),
    });
  }

  // Resolve `managedBy` entries into full item records so the catalog can
  // render each managed file's own name and sync state (`managedBy` stays
  // the lightweight list the inspector/tests rely on).
  for (const item of items.values()) {
    if (!item.managedBy) continue;
    item.managedItems = item.managedBy
      .map(entry => {
        const child = items.get(entry.path);
        return child ? { ...child, label: entry.label } : null;
      })
      .filter(Boolean);
  }

  // Compute reverse linkages (who references me).
  const referencesMe = new Map(); // path -> Set of paths that reference it
  for (const [path, item] of items) {
    for (const link of item.links) {
      if (!referencesMe.has(link.target)) referencesMe.set(link.target, new Set());
      referencesMe.get(link.target).add(path);
    }
  }
  // Attach "referenced by" to each item, excluding hidden managed files
  // (they are surfaced through their parent, not as standalone rows).
  for (const [path, item] of items) {
    const refs = referencesMe.get(path) || new Set();
    item.referencedBy = Array.from(refs)
      .filter(p => !items.get(p)?.hidden)
      .map(p => ({ path: p, label: items.get(p)?.name || p }));
  }

  // Display name: a map/tileset document reads better by its folder
  // ("village") than by its shared filename ("map.json").
  const displayNameOf = item => {
    const base = item.name.toLowerCase();
    if (
      PARENT_DOCUMENTS.includes(base) ||
      (/^modes\/[^/]+\/setup\.pxs$/i.test(item.path) && !item.hidden)
    ) {
      const dir = dirOf(item.path).replace(/\/$/, '');
      const folder = dir.split('/').pop();
      if (folder) return folder;
    }
    return item.name;
  };
  for (const item of items.values()) item.displayName = displayNameOf(item);

  // Group into categories, folding hidden sidecars under their parents.
  const grouped = {};
  for (const cat of CATEGORY_ORDER) grouped[cat] = [];
  for (const item of items.values()) {
    if (item.hidden) continue;
    grouped[item.category].push(item);
  }

  // Sort within category by display name.
  for (const cat of CATEGORY_ORDER) {
    grouped[cat].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  const categories = CATEGORY_ORDER.map(cat => ({
    key: cat,
    title: CATEGORY_LABELS[cat],
    icon: CATEGORY_ICONS[cat],
    items: grouped[cat],
  })).filter(c => c.items.length > 0);

  return {
    categories,
    byPath: items,
    total: [...items.values()].filter(item => !item.hidden).length,
  };
}

export { CATEGORY_ORDER, CATEGORY_LABELS, CATEGORY_ICONS };

/**
 * Convenience hook around buildAssetCatalog so callers can memoize on
 * the inputs they actually depend on.
 * @param {JSZip} zip - ZIP.
 * @param {Record<string, any>} manifest - Manifest.
 * @param {*} getData - Get data.
 */
export function useAssetCatalog(zip, manifest, getData) {
  return useMemo(() => {
    if (!zip || !zip.root) return { categories: [], byPath: new Map(), total: 0 };
    return buildAssetCatalog(zip, manifest || null, getData);
  }, [zip, manifest, getData]);
}

export default useAssetCatalog;
