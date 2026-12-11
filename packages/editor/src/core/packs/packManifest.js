/**
 * Asset Pack format (`pixopack`).
 *
 * A pack is a folder (or `.pxpack` zip) with a root `pack.json` plus the asset files it lists.
 * Packs bundle tilesets, sprites, overlays, characters, VFX, cutscenes, UI skins, map templates,
 * scripts, and audio so designers can drop in a complete, art-directed kit.
 * This module is pure (no DOM) so it is unit-testable.
 */

import {
  PACK_FORMAT as SPEC_PACK_FORMAT,
  PACK_FORMAT_VERSION as SPEC_PACK_FORMAT_VERSION,
  isSafePackPath as specIsSafePackPath,
  validatePackArchive,
} from 'pixospritz-specs/pack';

export const PACK_FORMAT = SPEC_PACK_FORMAT || 'pixopack';
export const PACK_FORMAT_VERSION = SPEC_PACK_FORMAT_VERSION || '1.0.0';
export const PACK_MANIFEST_NAME = 'pack.json';

/** Content categories a pack may declare and how each maps to a project manifest field. */
export const PACK_CATEGORIES = {
  tilesets: { manifestKey: 'tilesets', idFrom: 'id', label: 'Tilesets' },
  sprites: { manifestKey: 'sprites', idFrom: 'id', label: 'Sprites' },
  overlays: { manifestKey: 'overlays', idFrom: 'id', label: 'Character Overlays' },
  characters: { manifestKey: 'characters', idFrom: 'id', label: 'Characters' },
  vfx: { manifestKey: 'vfx', idFrom: 'id', label: 'Pixel VFX & Transitions' },
  cutscenes: { manifestKey: 'cutscenes', idFrom: 'id', label: 'Cutscenes' },
  ui: { manifestKey: 'ui', idFrom: 'id', label: 'UI Skins' },
  templates: { manifestKey: 'maps', idFrom: 'id', label: 'Map Templates' },
  scripts: { manifestKey: 'scripts', idFrom: 'path', label: 'Scripts' },
  audio: { manifestKey: 'audio', idFrom: 'id', label: 'Audio' },
};

const SEMVER = /^\d+\.\d+\.\d+$/;

/**
 * Returns true when `path` is a relative, traversal-free archive path.
 * @param {string} path
 * @returns {boolean}
 */
export function isSafePackPath(path) {
  return specIsSafePackPath(path);
}

/**
 * Validates a parsed `pack.json` (and optionally checks against archive file entries).
 * @param {object} manifest
 * @param {Iterable<string>} [availableFiles]
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validatePackManifest(manifest, availableFiles = null) {
  const errors = [];
  const warnings = [];
  if (!manifest || typeof manifest !== 'object') {
    return { valid: false, errors: ['pack.json must be a JSON object'], warnings };
  }
  if (manifest.format !== PACK_FORMAT) errors.push(`format must be "${PACK_FORMAT}"`);
  if (!manifest.id || !/^[a-z0-9][a-z0-9-]*$/.test(manifest.id)) {
    errors.push('id is required (lowercase letters, digits, dashes)');
  }
  if (!manifest.name || typeof manifest.name !== 'string') errors.push('name is required');
  if (!SEMVER.test(manifest.version || '')) errors.push('version must be semver (x.y.z)');
  if (!manifest.license) warnings.push('license is missing - add one before sharing the pack');

  const contents = manifest.contents;
  if (!contents || typeof contents !== 'object') {
    errors.push('contents is required');
    return { valid: false, errors, warnings };
  }
  for (const [category, entries] of Object.entries(contents)) {
    if (!PACK_CATEGORIES[category]) {
      warnings.push(`unknown content category "${category}" will be ignored`);
      continue;
    }
    if (!Array.isArray(entries)) {
      errors.push(`contents.${category} must be an array`);
      continue;
    }
    entries.forEach((entry, i) => {
      const label = `contents.${category}[${i}]`;
      if (!entry || typeof entry !== 'object') {
        errors.push(`${label} must be an object`);
        return;
      }
      const key = PACK_CATEGORIES[category].idFrom;
      if (!entry[key]) errors.push(`${label}.${key} is required`);
      if (!Array.isArray(entry.files) || entry.files.length === 0) {
        errors.push(`${label}.files must list at least one file`);
        return;
      }
      for (const file of entry.files) {
        if (!isSafePackPath(file)) errors.push(`${label} has unsafe file path "${file}"`);
      }
    });
  }

  if (availableFiles) {
    const archiveCheck = validatePackArchive(Array.from(availableFiles), manifest);
    for (const err of archiveCheck.errors || []) {
      if (!errors.includes(err)) errors.push(err);
    }
    for (const warn of archiveCheck.warnings || []) {
      if (!warnings.includes(warn)) warnings.push(warn);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Lists every file a set of selected entries needs, de-duplicated.
 * @param {object} manifest - Validated pack manifest.
 * @param {Record<string, string[]>} [selection] - Optional `{ category: [entryIds] }`; all when omitted.
 * @returns {{ category: string, entry: object, files: string[] }[]}
 */
export function selectPackEntries(manifest, selection = null) {
  const out = [];
  for (const [category, meta] of Object.entries(PACK_CATEGORIES)) {
    const entries = manifest.contents?.[category] || [];
    for (const entry of entries) {
      const id = entry[meta.idFrom];
      if (selection && !(selection[category] || []).includes(id)) continue;
      out.push({ category, entry, files: entry.files });
    }
  }
  return out;
}

/**
 * Rewrites internal path references inside a JSON file payload when files were renamed
 * due to a `conflict: 'rename'` import plan.
 * @param {string} targetPath
 * @param {Blob|Uint8Array|string} data
 * @param {Record<string, string>} pathMap - Map of original pack path -> renamed target path.
 * @returns {Promise<Blob|Uint8Array|string>}
 */
export async function rewriteRenamedJsonContent(targetPath, data, pathMap) {
  if (!/\.json$/i.test(targetPath) || !pathMap) return data;
  const renames = Object.entries(pathMap).filter(([from, to]) => from !== to);
  if (!renames.length) return data;

  let text;
  if (typeof data === 'string') {
    text = data;
  } else if (data instanceof Uint8Array) {
    text = new TextDecoder().decode(data);
  } else if (data && typeof data.text === 'function') {
    text = await data.text();
  } else {
    return data;
  }

  let updated = text;
  for (const [from, to] of renames) {
    if (updated.includes(from)) {
      updated = updated.split(from).join(to);
    }
  }
  if (updated === text) return data;
  if (typeof data === 'string') return updated;
  return new TextEncoder().encode(updated);
}

/**
 * Plans an import without writing anything.
 * @param {object} manifest - Validated pack manifest.
 * @param {Set<string>|string[]} availableFiles - Paths present in the pack archive.
 * @param {Set<string>|string[]} existingPaths - Paths already in the project.
 * @param {{ selection?: Record<string,string[]>, conflict?: 'skip'|'overwrite'|'rename', targetPrefix?: string }} [options]
 * @returns {{ writes: {from: string, to: string}[], pathMap: Record<string, string>, skipped: string[], conflicts: string[], missing: string[], manifestPatch: (prev: object) => object }}
 */
export function planPackImport(manifest, availableFiles, existingPaths, options = {}) {
  const { selection = null, conflict = 'skip', targetPrefix = '' } = options;
  const available = new Set(availableFiles);
  const existing = new Set(existingPaths);
  const writes = [];
  const pathMap = {};
  const skipped = [];
  const conflicts = [];
  const missing = [];
  const claimed = new Set();
  const picked = selectPackEntries(manifest, selection);

  const resolveTarget = from => {
    const to = `${targetPrefix}${from}`;
    if (!existing.has(to) && !claimed.has(to)) return to;
    conflicts.push(to);
    if (conflict === 'overwrite') return to;
    if (conflict === 'rename') {
      const dot = to.lastIndexOf('.');
      const stem = dot > 0 ? to.slice(0, dot) : to;
      const ext = dot > 0 ? to.slice(dot) : '';
      let n = 2;
      while (existing.has(`${stem}_${n}${ext}`) || claimed.has(`${stem}_${n}${ext}`)) n++;
      return `${stem}_${n}${ext}`;
    }
    return null;
  };

  for (const { files } of picked) {
    for (const from of files) {
      if (pathMap[from]) continue;
      if (!available.has(from)) {
        missing.push(from);
        continue;
      }
      const to = resolveTarget(from);
      if (to === null) {
        skipped.push(from);
        continue;
      }
      claimed.add(to);
      pathMap[from] = to;
      writes.push({ from, to });
    }
  }

  const additions = {};
  for (const { category, entry } of picked) {
    const meta = PACK_CATEGORIES[category];
    const key = meta?.manifestKey;
    if (!key) continue;
    const rawValue =
      key === 'scripts' ? entry.path || entry.id || entry.files?.[0] : entry[meta.idFrom];
    let resolvedValue = rawValue;
    if (key === 'scripts' && pathMap[rawValue]) {
      resolvedValue = pathMap[rawValue];
    } else if (conflict === 'rename' && Array.isArray(entry.files) && entry.files.length > 0) {
      const firstFrom = entry.files[0];
      const firstTo = pathMap[firstFrom];
      if (firstTo && firstTo !== firstFrom) {
        const match = firstTo.match(/_(\d+)(\.[^./]+)?$/);
        if (match) resolvedValue = `${rawValue}_${match[1]}`;
      }
    }
    (additions[key] ||= []).push(resolvedValue);
  }
  const manifestPatch = prev => {
    const patch = {};
    for (const [key, values] of Object.entries(additions)) {
      patch[key] = Array.from(new Set([...(prev?.[key] || []), ...values]));
    }
    return patch;
  };

  return { writes, pathMap, skipped, conflicts, missing, manifestPatch };
}

/**
 * Builds a human-readable summary of a pack for the browser UI.
 * @param {object} manifest
 * @returns {{ category: string, label: string, count: number }[]}
 */
export function summarizePack(manifest) {
  return Object.entries(PACK_CATEGORIES)
    .map(([category, meta]) => ({
      category,
      label: meta.label,
      count: manifest.contents?.[category]?.length || 0,
    }))
    .filter(row => row.count > 0);
}
