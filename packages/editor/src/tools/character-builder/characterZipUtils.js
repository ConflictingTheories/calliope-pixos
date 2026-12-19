import { readZipEntryData } from '../../shell/zipEntryData.js';
import { getRoleMeta } from './characterModel.js';

export const DIRECTIONS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];

export const RANDOM_PALETTE = [
  '#f6d2b8',
  '#e0ac69',
  '#c68642',
  '#8d5524',
  '#2d3748',
  '#9b2c2c',
  '#2b6cb0',
  '#2f855a',
  '#b7791f',
  '#6b46c1',
  '#d53f8c',
  '#e2e8f0',
];

/**
 * Creates default character.
 * @param {Record<string, any>} schema - Schema.
 * @param {string} [id] - ID.
 * @param {string} [name] - Name.
 * @param {string} [role] - Role.
 * @returns {Record<string, any>}
 */
export function createDefaultCharacter(
  schema,
  id = 'hero_custom',
  name = 'New Character',
  role = 'npc'
) {
  const stats = {};
  for (const st of schema?.stats || []) {
    stats[st.id] = st.default ?? 10;
  }
  const meta = getRoleMeta(role);
  return {
    id,
    name,
    title: '',
    role,
    playability: { ...meta.defaultPlayability },
    customization: { mode: 'fixed', allowNameChange: false },
    classId: '',
    level: 1,
    exp: 0,
    sprite: '',
    appearance: {
      bodyType: 'default',
      skinTint: '#ffffff',
      hairStyle: '',
      hairTint: '#ffffff',
      eyeStyle: '',
      eyeTint: '#ffffff',
      layers: [],
    },
    stats,
    equipment: {},
    inventory: [],
    statuses: [],
    skills: [],
    tags: [],
  };
}

/**
 * Finds entry in ZIP.
 * @param {JSZip} zip - ZIP.
 * @param {string} targetPath - Target path.
 * @returns {*|null}
 */
export function findEntryInZip(zip, targetPath) {
  if (!zip || !targetPath) return null;
  const clean = targetPath.replace(/^\/+/, '');
  if (typeof zip.file === 'function') {
    return zip.file(clean) || zip.file(targetPath) || null;
  }
  if (typeof zip.find === 'function') {
    return zip.find(clean) || zip.find(targetPath) || null;
  }
  const root = zip.root || zip;
  const parts = clean.split('/').filter(Boolean);
  let node = root;
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    const isLast = i === parts.length - 1;
    const child = node?.children?.find(
      c => (isLast ? !c.directory : c.directory) && c.name === seg
    );
    if (!child) return null;
    node = child;
  }
  return node;
}

/**
 * @param {JSZip} zip - ZIP.
 * @returns {Array<any>}
 */
export function collectZipPaths(zip) {
  if (!zip) return [];
  if (typeof zip.file === 'function' && zip.files) {
    return Object.keys(zip.files).filter(k => !zip.files[k]?.dir);
  }
  const paths = [];
  const walk = (node, prefix = '') => {
    if (!node?.children) return;
    for (const child of node.children) {
      const full = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.directory) walk(child, full);
      else if (child.name && !child.name.startsWith('._')) paths.push(full);
    }
  };
  walk(zip.root || zip);
  return paths;
}

/**
 * Reads ZIP JSON.
 * @param {JSZip} zip - ZIP.
 * @param {string} targetPath - Target path.
 * @returns {Promise<null>}
 */
export async function readZipJson(zip, targetPath) {
  if (!zip || !targetPath) return null;
  try {
    const entry = findEntryInZip(zip, targetPath);
    if (!entry) return null;
    if (typeof entry.async === 'function') {
      return JSON.parse(await entry.async('string'));
    }
    const text = await readZipEntryData(entry, true);
    return JSON.parse(typeof text === 'string' ? text : new TextDecoder().decode(text));
  } catch {
    return null;
  }
}

/**
 * Reads ZIP image.
 * @param {JSZip} zip - ZIP.
 * @param {string} srcPath - Src path.
 * @param {Object} cache - Cache.
 * @returns {Promise<null>}
 */
export async function readZipImage(zip, srcPath, cache) {
  if (!zip || !srcPath) return null;
  const clean = srcPath.replace(/^\/+/, '');
  const candidates = [clean];
  if (!clean.startsWith('textures/')) candidates.push(`textures/${clean}`);
  else candidates.push(clean.replace(/^textures\//, ''));
  for (const cand of candidates) {
    if (cache.has(cand)) return cache.get(cand);
    const entry = findEntryInZip(zip, cand);
    if (!entry) continue;
    try {
      let blob;
      if (typeof entry.async === 'function') {
        blob = await entry.async('blob');
      } else {
        const bytes = await readZipEntryData(entry, false);
        blob = bytes instanceof Blob ? bytes : new Blob([bytes]);
      }
      const url = URL.createObjectURL(blob);
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => {
          URL.revokeObjectURL(url);
          resolve(el);
        };
        el.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error(`Failed to decode ${cand}`));
        };
        el.src = url;
      });
      cache.set(cand, img);
      return img;
    } catch {
      // try next candidate
    }
  }
  return null;
}
