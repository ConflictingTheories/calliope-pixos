/**
 * Deterministic PixoPack (`.pxpack`) exporter for PixoSpritz Studio (ED-01).
 *
 * Categorizes selected project asset paths, generates a schema-valid `pack.json`,
 * validates the archive via `validatePackArchive`, and outputs deterministic ZIP bytes.
 */

import JSZip from 'jszip';
import {
  PACK_FORMAT,
  PACK_FORMAT_VERSION,
  PACK_MANIFEST_NAME,
  PACK_CATEGORIES,
  isSafePackPath,
} from './packManifest.js';
import { validatePackArchive } from 'pixospritz-specs/pack';
import { DETERMINISTIC_DATE } from '../project/repository.js';

const CATEGORY_MATCHERS = [
  { category: 'tilesets', match: p => /^tilesets\//i.test(p) },
  { category: 'sprites', match: p => /^sprites\//i.test(p) },
  { category: 'overlays', match: p => /^overlays\//i.test(p) },
  { category: 'characters', match: p => /^characters\//i.test(p) },
  { category: 'vfx', match: p => /^(vfx|effects)\//i.test(p) },
  { category: 'cutscenes', match: p => /^cutscenes\//i.test(p) || /\.pxc$/i.test(p) },
  { category: 'ui', match: p => /^ui\//i.test(p) },
  { category: 'templates', match: p => /^maps\//i.test(p) },
  { category: 'scripts', match: p => /^scripts\//i.test(p) || /\.pxs$/i.test(p) },
  { category: 'audio', match: p => /^audio\//i.test(p) },
];

/**
 * Classifies a project file path into one of the 10 PixoPack content categories.
 * Returns null for non-packable project root files (e.g. `manifest.json`).
 * @param {string} filePath
 * @returns {string|null}
 */
export function classifyPackCategory(filePath) {
  const clean = String(filePath || '').replace(/^\/+/, '');
  if (!clean || clean === 'manifest.json' || clean === PACK_MANIFEST_NAME) return null;
  for (const rule of CATEGORY_MATCHERS) {
    if (rule.match(clean)) return rule.category;
  }
  return null;
}

/**
 * Groups a list of project paths into PixoPack `contents` entries by category.
 * @param {string[]} paths
 * @returns {Record<string, Array<{ id?: string, path?: string, name: string, files: string[] }>>}
 */
export function categorizeProjectPaths(paths) {
  const contents = {};
  const mapGroups = new Map();

  for (const rawPath of [...new Set(paths || [])].sort()) {
    const clean = String(rawPath || '').replace(/^\/+/, '');
    if (!isSafePackPath(clean)) continue;
    const category = classifyPackCategory(clean);
    if (!category) continue;

    if (category === 'templates') {
      const parts = clean.split('/');
      const mapId = parts[1] || 'template';
      if (!mapGroups.has(mapId)) mapGroups.set(mapId, []);
      mapGroups.get(mapId).push(clean);
      continue;
    }

    const meta = PACK_CATEGORIES[category];
    const baseName = clean.split('/').pop() || clean;
    const stem = baseName.replace(/\.[^.]+$/, '');
    const idSlug =
      stem
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || 'asset';

    const entry =
      meta.idFrom === 'path'
        ? { path: clean, name: stem, files: [clean] }
        : { id: idSlug, name: stem, files: [clean] };

    (contents[category] ||= []).push(entry);
  }

  if (mapGroups.size > 0) {
    contents.templates = [...mapGroups.entries()].map(([mapId, files]) => ({
      id:
        mapId
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-|-$/g, '') || 'map-template',
      name: mapId,
      files: files.sort(),
    }));
  }

  return contents;
}

/**
 * Slugifies a pack name into a valid `pack.json` id (`^[a-z0-9][a-z0-9-]*$`).
 * @param {string} raw
 * @returns {string}
 */
export function slugifyPackId(raw) {
  const slug = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'custom-pack';
}

/**
 * Builds a deterministic, schema-valid `.pxpack` archive from a map of file payloads.
 * @param {{
 *   meta: { id?: string, name: string, version?: string, author?: string, license?: string, description?: string },
 *   files: Map<string, Uint8Array|string>|Record<string, Uint8Array|string>,
 *   contents?: Record<string, any[]>
 * }} options
 * @returns {Promise<{ bytes: Uint8Array, manifest: object, filename: string, validation: { valid: boolean, errors: string[], warnings: string[] } }>}
 */
export async function buildPixoPack({ meta, files, contents }) {
  if (!meta?.name || !String(meta.name).trim()) {
    throw new Error('Pack name is required');
  }
  const fileEntries =
    files instanceof Map ? Array.from(files.entries()) : Object.entries(files || {});
  if (fileEntries.length === 0) {
    throw new Error('Select at least one asset file to export in the PixoPack');
  }

  const cleanFiles = new Map();
  for (const [rawPath, data] of fileEntries) {
    const clean = String(rawPath || '').replace(/^\/+/, '');
    if (!isSafePackPath(clean)) {
      throw new Error(`Unsafe pack file path: "${rawPath}"`);
    }
    cleanFiles.set(clean, data);
  }

  const resolvedContents = contents || categorizeProjectPaths([...cleanFiles.keys()]);
  const id = slugifyPackId(meta.id || meta.name);
  const manifest = {
    format: PACK_FORMAT,
    formatVersion: PACK_FORMAT_VERSION,
    id,
    name: String(meta.name).trim(),
    version: /^\d+\.\d+\.\d+$/.test(String(meta.version || '')) ? String(meta.version) : '1.0.0',
    ...(meta.author ? { author: String(meta.author).trim() } : {}),
    license: String(meta.license || 'CC-BY-4.0').trim(),
    ...(meta.description ? { description: String(meta.description).trim() } : {}),
    contents: resolvedContents,
  };

  const archivePaths = [PACK_MANIFEST_NAME, ...cleanFiles.keys()];
  const validation = validatePackArchive(archivePaths, manifest);
  if (!validation.valid) {
    throw new Error(`Invalid PixoPack: ${validation.errors.join('; ')}`);
  }

  const zip = new JSZip();
  zip.file(PACK_MANIFEST_NAME, `${JSON.stringify(manifest, null, 2)}\n`, {
    date: DETERMINISTIC_DATE,
    compression: 'DEFLATE',
    createFolders: false,
  });

  for (const p of [...cleanFiles.keys()].sort()) {
    const payload = cleanFiles.get(p);
    const zipData =
      typeof payload === 'string'
        ? payload
        : payload instanceof Uint8Array
          ? payload
          : ArrayBuffer.isView(payload)
            ? new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength)
            : payload instanceof ArrayBuffer
              ? new Uint8Array(payload)
              : new Uint8Array(await payload.arrayBuffer());
    zip.file(p, zipData, {
      date: DETERMINISTIC_DATE,
      compression: 'DEFLATE',
      createFolders: false,
    });
  }

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return { bytes, manifest, filename: `${id}.pxpack`, validation };
}
