/*
 * ---------------------------------------------------------------
 *             PixoSpritz – Editor – useAssetCatalog
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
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
 * Every asset carries a `links` array describing what it references
 * and what references it, so the UI can surface "open related asset"
 * affordances instead of making the designer hunt through folders.
 */

import { useMemo } from 'react';

/** Category order for display. */
const CATEGORY_ORDER = [
  'maps',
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
  tilesets: 'Tilesets',
  sprites: 'Sprites',
  objects: 'Objects',
  textures: 'Textures',
  models: '3D Models',
  cutscenes: 'Cutscenes',
  audio: 'Audio',
  shaders: 'Shaders',
  scripts: 'Scripts',
  other: 'Other',
};

const CATEGORY_ICONS = {
  maps: '🗺️',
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
const LUA_EXTS = new Set(['pxs', 'pxsl', 'lua', 'js']);
const CUTSCENE_EXTS = new Set(['pxc']);

function extOf(name) {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

function basenameOf(name) {
  return name.split('/').pop();
}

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
    if (/(^|\/)maps?\//.test(lower) || basenameOf(lower) === 'map.json') return 'maps';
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
  if (LUA_EXTS.has(ext)) return 'scripts';
  return 'other';
}

/**
 * Build the asset catalog from a zip filesystem and an optional manifest.
 *
 * @param {Object} zip - zip.js filesystem (root-based tree)
 * @param {Object|null} manifest - parsed manifest.json (optional)
 * @param {Function} getData - async (entry, asText) => content
 * @returns {Object} { categories: [{ title, icon, key, items }], byPath: Map, linkages: Map }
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
  walk(zip);

  // Manifest category membership sets.
  const manifestCategories = {};
  for (const cat of CATEGORY_ORDER) {
    if (cat === 'other') continue;
    const arr = (manifest && manifest[cat]) || [];
    manifestCategories[cat] = new Set(Array.isArray(arr) ? arr.map(String) : []);
  }

  // Index every entry by full path.
  const byPath = new Map();
  for (const e of entries) byPath.set(e.fullPath, e);

  // Build per-item records with category + links.
  const items = new Map(); // path -> { path, name, category, icon, links: [{type, target, label}] }

  for (const e of entries) {
    const cat = categorizePath(e.fullPath, manifestCategories);
    const links = [];

    // Derive linkages by category + content heuristics.
    if (cat === 'maps') {
      // Link the map document to its sidecars (and vice versa) by directory.
      // Self-links are excluded so the graph never points an asset at itself.
      const mapDir = dirOf(e.fullPath);
      for (const sibling of ['map.json', 'cells.json', 'heights.json']) {
        const p = `${mapDir}${sibling}`;
        if (p !== e.fullPath && byPath.has(p)) {
          links.push({ type: 'sibling', target: p, label: sibling });
        }
      }
    } else if (cat === 'tilesets') {
      const dir = dirOf(e.fullPath);
      for (const sib of ['tiles.json', 'geometry.json']) {
        const p = `${dir}${sib}`;
        if (byPath.has(p)) links.push({ type: 'sibling', target: p, label: sib });
      }
      // Texture: same dir images.
      for (const cand of entries) {
        if (IMAGE_EXTS.has(extOf(cand.fullPath)) && dirOf(cand.fullPath) === dir) {
          links.push({ type: 'texture', target: cand.fullPath, label: basenameOf(cand.fullPath) });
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
          links.push({ type: 'portrait', target: cand.fullPath, label: basenameOf(cand.fullPath) });
        }
      }
    } else if (cat === 'sprites') {
      // Sprite json may reference a texture/atlas image.
      const dir = dirOf(e.fullPath);
      for (const cand of entries) {
        if (IMAGE_EXTS.has(extOf(cand.fullPath)) && dirOf(cand.fullPath) === dir) {
          links.push({ type: 'texture', target: cand.fullPath, label: basenameOf(cand.fullPath) });
        }
      }
    } else if (cat === 'objects') {
      // Object may reference a model (.obj/.gltf).
      const dir = dirOf(e.fullPath);
      for (const cand of entries) {
        if (MODEL_EXTS.has(extOf(cand.fullPath)) && dirOf(cand.fullPath) === dir) {
          links.push({ type: 'model', target: cand.fullPath, label: basenameOf(cand.fullPath) });
        }
      }
    }

    // An asset must never link to itself, and duplicate targets add noise
    // rather than signal in the related-assets panel.
    const safeLinks = links.filter(
      (link, index) =>
        link.target !== e.fullPath && links.findIndex(other => other.target === link.target) === index
    );

    items.set(e.fullPath, {
      path: e.fullPath,
      name: e.name,
      category: cat,
      icon: CATEGORY_ICONS[cat] || '📄',
      links: safeLinks,
    });
  }

  // Compute reverse linkages (who references me).
  const referencesMe = new Map(); // path -> Set of paths that reference it
  for (const [path, item] of items) {
    for (const link of item.links) {
      if (!referencesMe.has(link.target)) referencesMe.set(link.target, new Set());
      referencesMe.get(link.target).add(path);
    }
  }
  // Attach "referenced by" to each item.
  for (const [path, item] of items) {
    const refs = referencesMe.get(path) || new Set();
    item.referencedBy = Array.from(refs).map(p => ({
      path: p,
      label: items.get(p)?.name || p,
    }));
  }

  // Group into categories.
  const grouped = {};
  for (const cat of CATEGORY_ORDER) grouped[cat] = [];
  for (const item of items.values()) {
    grouped[item.category].push(item);
  }

  // Sort within category by name.
  for (const cat of CATEGORY_ORDER) {
    grouped[cat].sort((a, b) => a.name.localeCompare(b.name));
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
    total: items.length,
  };
}

export { CATEGORY_ORDER, CATEGORY_LABELS, CATEGORY_ICONS };
