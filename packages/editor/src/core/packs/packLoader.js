import JSZip from 'jszip';
import { PACK_MANIFEST_NAME, validatePackManifest } from './packManifest.js';

/**
 * Loads a pack from either a `.pxpack`/`.zip` archive or a picked folder (`webkitdirectory`).
 * @param {File[]} files - Files chosen in an `<input type="file">`.
 * @returns {Promise<{ manifest: object, files: Map<string, Blob|Uint8Array>, validation: {valid: boolean, errors: string[], warnings: string[]} }>}
 */
export async function loadPack(files) {
  const list = Array.from(files || []);
  if (!list.length) throw new Error('No files selected');

  const archive = list.find(f => /\.(pxpack|zip)$/i.test(f.name));
  const fileMap = new Map();

  if (archive) {
    const zip = await JSZip.loadAsync(await archive.arrayBuffer());
    const entries = Object.values(zip.files).filter(e => !e.dir);
    // Archives may wrap everything in a single top-level folder.
    const prefix = detectRootPrefix(entries.map(e => e.name));
    for (const entry of entries) {
      fileMap.set(entry.name.slice(prefix.length), await entry.async('uint8array'));
    }
  } else {
    const paths = list.map(f => f.webkitRelativePath || f.name);
    const prefix = detectRootPrefix(paths);
    list.forEach((file, i) => fileMap.set(paths[i].slice(prefix.length), file));
  }

  const raw = fileMap.get(PACK_MANIFEST_NAME);
  if (!raw) throw new Error(`Pack is missing ${PACK_MANIFEST_NAME}`);
  const text = typeof raw.text === 'function' ? await raw.text() : new TextDecoder().decode(raw);
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch (err) {
    throw new Error(`${PACK_MANIFEST_NAME} is not valid JSON: ${err.message}`);
  }
  return { manifest, files: fileMap, validation: validatePackManifest(manifest) };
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
