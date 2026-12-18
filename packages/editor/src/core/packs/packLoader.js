import JSZip from 'jszip';
import { PACK_MANIFEST_NAME, validatePackManifest } from './packManifest.js';

/**
 * Loads a pack from raw ZIP bytes (`.pxpack` or `.zip`).
 * @param {Uint8Array|ArrayBuffer} bytes
 * @returns {Promise<{ manifest: object, files: Map<string, Uint8Array>, validation: {valid: boolean, errors: string[], warnings: string[]} }>}
 */
export async function loadPackFromBytes(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.values(zip.files).filter(e => !e.dir);
  const prefix = detectRootPrefix(entries.map(e => e.name));
  const fileMap = new Map();
  for (const entry of entries) {
    fileMap.set(entry.name.slice(prefix.length), await entry.async('uint8array'));
  }
  return finalizeLoadedPack(fileMap);
}

/**
 * Loads a `.pxpack` archive from a remote or same-origin URL (used by `?pack=<url>` deep-links).
 * @param {string} url
 * @param {typeof fetch} [fetchImpl=fetch]
 * @returns {Promise<*>}
 */
export async function loadPackFromUrl(url, fetchImpl = fetch) {
  const res = await fetchImpl(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch PixoPack (${res.status} ${res.statusText})`);
  }
  const buf = await res.arrayBuffer();
  return loadPackFromBytes(new Uint8Array(buf));
}

/**
 * Loads a pack from either a `.pxpack`/`.zip` archive or a picked folder (`webkitdirectory`).
 * @param {File[]} files - Files chosen in an `<input type="file">`.
 * @returns {Promise<{ manifest: object, files: Map<string, Blob|Uint8Array>, validation: {valid: boolean, errors: string[], warnings: string[]} }>}
 */
export async function loadPack(files) {
  const list = Array.from(files || []);
  if (!list.length) throw new Error('No files selected');

  const archive = list.find(f => /\.(pxpack|zip)$/i.test(f.name));
  if (archive) {
    return loadPackFromBytes(await archive.arrayBuffer());
  }

  const fileMap = new Map();
  const paths = list.map(f => f.webkitRelativePath || f.name);
  const prefix = detectRootPrefix(paths);
  list.forEach((file, i) => fileMap.set(paths[i].slice(prefix.length), file));
  return finalizeLoadedPack(fileMap);
}

/**
 * Executes finalize loaded pack.
 * @param {*} fileMap - File map.
 * @returns {Promise<{ manifest: Record<string, any>, files: any, validation: any }>}
 */
async function finalizeLoadedPack(fileMap) {
  const raw = fileMap.get(PACK_MANIFEST_NAME);
  if (!raw) throw new Error(`Pack is missing ${PACK_MANIFEST_NAME}`);
  const text = typeof raw.text === 'function' ? await raw.text() : new TextDecoder().decode(raw);
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (err) {
    throw new Error(`${PACK_MANIFEST_NAME} is not valid JSON: ${err.message}`);
  }
  return {
    manifest,
    files: fileMap,
    validation: validatePackManifest(manifest, fileMap.keys()),
  };
}

/**
 * Finds a shared leading folder (with trailing slash) when `pack.json` sits one level down.
 * @param {string[]} paths
 * @returns {string}
 */
export function detectRootPrefix(paths) {
  if (paths.includes(PACK_MANIFEST_NAME)) return '';
  const match = paths.find(p => p.endsWith(`/${PACK_MANIFEST_NAME}`) && p.split('/').length === 2);
  return match ? match.slice(0, match.length - PACK_MANIFEST_NAME.length) : '';
}
