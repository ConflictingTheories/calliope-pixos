/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure cross-reference resolution, package asset suggestions, preview URI
 * lookup, and broken-reference counters for `GameDatabaseEditor`.
 */

const DIRECT_PATH_FIELDS = new Set([
  'cutawayScript',
  'vfxScript',
  'script',
  'linkedCutscene',
  'linkedScript',
  'entryCutscene',
  'modelPath',
]);

/**
 * Resolves a database row field value to its target package path and existence flag.
 * @param {string} field
 * @param {any} val
 * @param {Array<string> | null | undefined} packageFiles
 * @returns {{ targetPath: string, exists: boolean | null } | null}
 */
export function resolveDatabaseCrossRef(field, val, packageFiles) {
  if (!val || typeof val !== 'string') return null;
  const hasFiles = Array.isArray(packageFiles);
  if (DIRECT_PATH_FIELDS.has(field)) {
    return { targetPath: val, exists: hasFiles ? packageFiles.includes(val) : null };
  }
  if (field === 'unlockFlag') {
    return {
      targetPath: 'data/flags.json',
      exists: hasFiles ? packageFiles.includes('data/flags.json') : null,
    };
  }
  if (field === 'mapId') {
    const targetPath = `maps/${val}/map.json`;
    return { targetPath, exists: hasFiles ? packageFiles.includes(targetPath) : null };
  }
  if (field === 'sprite' || field === 'spriteId') {
    const targetPath = val.startsWith('sprites/') ? val : `sprites/${val}.json`;
    return { targetPath, exists: hasFiles ? packageFiles.includes(targetPath) : null };
  }
  if (field === 'portraitSrc' || field === 'src') {
    const alt = val.startsWith('textures/') ? val : `textures/${val}`;
    const match = hasFiles
      ? packageFiles.includes(val)
        ? val
        : packageFiles.includes(alt)
          ? alt
          : val
      : val;
    return { targetPath: match, exists: hasFiles ? packageFiles.includes(match) : null };
  }
  if (field === 'classId') {
    return {
      targetPath: 'data/classes.json',
      exists: hasFiles ? packageFiles.includes('data/classes.json') : null,
    };
  }
  if (field === 'statusId') {
    return {
      targetPath: 'data/statuses.json',
      exists: hasFiles ? packageFiles.includes('data/statuses.json') : null,
    };
  }
  return null;
}

/**
 * Builds categorized autocomplete suggestions from `packageFiles`.
 * @param {Array<string> | null | undefined} packageFiles
 * @returns {{ characters: string[], mapId: string[], script: string[], sprite: string[], src: string[] }}
 */
export function buildPackageSuggestions(packageFiles) {
  const files = Array.isArray(packageFiles) ? packageFiles : [];
  return {
    characters: files.filter(p => /^characters\/[^/]+\.json$/i.test(p)).sort(),
    mapId: files.filter(p => /^maps\/[^/]+\/map\.json$/i.test(p)).map(p => p.split('/')[1]),
    script: files.filter(p => p.endsWith('.vfx.json') || p.endsWith('.pxc') || p.endsWith('.pxs')),
    sprite: files
      .filter(p => /^sprites\/.*\.json$/i.test(p))
      .map(p => p.replace(/^sprites\//, '').replace(/\.json$/i, '')),
    src: files.filter(
      p =>
        /\.(png|jpg|jpeg|gif|json)$/i.test(p) &&
        (p.startsWith('textures/') || p.startsWith('sprites/'))
    ),
  };
}

/**
 * Indexes asset preview URIs by package path.
 * @param {Array<{ path?: string, uri?: string }> | null | undefined} assets
 * @returns {Map<string, string>}
 */
export function buildAssetUriMap(assets) {
  const map = new Map();
  for (const a of Array.isArray(assets) ? assets : []) {
    if (a?.path && a?.uri) map.set(a.path, a.uri);
  }
  return map;
}

/**
 * Resolves an image preview URI for a database field value.
 * @param {string} field
 * @param {any} val
 * @param {Map<string, string>} assetUriByPath
 * @returns {string | null}
 */
export function resolveFieldPreviewUri(field, val, assetUriByPath) {
  if (!val || typeof val !== 'string' || assetUriByPath.size === 0) return null;
  if (field === 'src' || field === 'portraitSrc') {
    return assetUriByPath.get(val) || assetUriByPath.get(`textures/${val}`) || null;
  }
  if (field === 'sprite' || field === 'spriteId') {
    const clean = val.replace(/^sprites\//, '').replace(/\.json$/i, '');
    return (
      assetUriByPath.get(`textures/sprites/${clean}.png`) ||
      assetUriByPath.get(`sprites/${clean}.png`) ||
      null
    );
  }
  return null;
}

/**
 * Suggests a quick-fix replacement target for a broken cross-reference field.
 * @param {string} field
 * @param {any} val
 * @param {{ mapId: string[], script: string[], sprite: string[], src: string[] }} pkgSuggestions
 * @returns {string | null}
 */
export function findCrossRefQuickFix(field, val, pkgSuggestions) {
  const pool =
    field === 'mapId'
      ? pkgSuggestions.mapId
      : field === 'sprite' || field === 'spriteId'
        ? pkgSuggestions.sprite
        : field === 'src' || field === 'portraitSrc'
          ? pkgSuggestions.src
          : pkgSuggestions.script;
  if (!pool.length) return null;
  const base = String(val || '')
    .split('/')
    .pop()
    .toLowerCase();
  return pool.find(p => p.toLowerCase().endsWith(base)) || pool[0] || null;
}

/**
 * Counts how many broken cross-references exist in a database row.
 * @param {Record<string, any> | null | undefined} row
 * @param {Array<string> | null | undefined} packageFiles
 * @returns {number}
 */
export function countDatabaseRowBrokenRefs(row, packageFiles) {
  if (!row || typeof row !== 'object' || !Array.isArray(packageFiles)) return 0;
  let broken = 0;
  for (const [f, v] of Object.entries(row)) {
    if (v && typeof v === 'string') {
      const ref = resolveDatabaseCrossRef(f, v, packageFiles);
      if (ref && ref.exists === false) broken += 1;
    }
  }
  return broken;
}

/**
 * Resolves a thumbnail preview URI for a database entry row.
 * @param {Record<string, any> | null | undefined} row
 * @param {Map<string, string>} assetUriByPath
 * @returns {string | null}
 */
export function resolveDatabaseRowThumb(row, assetUriByPath) {
  if (!row || typeof row !== 'object' || assetUriByPath.size === 0) return null;
  for (const f of ['portraitSrc', 'src', 'sprite', 'spriteId']) {
    const uri = resolveFieldPreviewUri(f, row[f], assetUriByPath);
    if (uri) return uri;
  }
  if (row.overlayLayer?.src) {
    const uri = resolveFieldPreviewUri('src', row.overlayLayer.src, assetUriByPath);
    if (uri) return uri;
  }
  return null;
}
