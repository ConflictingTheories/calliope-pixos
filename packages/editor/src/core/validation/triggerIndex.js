/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Resolves a trigger/script/cutscene reference against a set of archive file paths.
 * @param {string} rawRef
 * @param {Set<string>} fileSet
 * @returns {{ resolvedPath: string|null, broken: boolean, kind: 'script'|'cutscene' }}
 */
export function resolveReferencePath(rawRef, fileSet) {
  const clean = String(rawRef || '')
    .trim()
    .replace(/^\/+/, '');
  const isCutscene = clean.endsWith('.pxc') || clean.startsWith('cutscenes/');
  const kind = isCutscene ? 'cutscene' : 'script';
  if (!clean) return { resolvedPath: null, broken: true, kind };

  const candidates = [clean];
  if (isCutscene) {
    if (!clean.endsWith('.pxc')) candidates.push(`${clean}.pxc`);
    if (!clean.startsWith('cutscenes/')) {
      candidates.push(`cutscenes/${clean}`, `cutscenes/${clean}.pxc`);
    }
  } else {
    if (!clean.endsWith('.pxs')) candidates.push(`${clean}.pxs`);
    candidates.push(
      `triggers/${clean}`,
      `triggers/${clean}.pxs`,
      `scripts/${clean}`,
      `scripts/${clean}.pxs`
    );
  }

  for (const c of candidates) {
    if (fileSet.has(c)) {
      return { resolvedPath: c, broken: false, kind };
    }
  }
  return { resolvedPath: null, broken: true, kind };
}

/**
 * Normalizes a JSZip / zip.js filesystem / Map<string, string> into a flat list of { path, readText }.
 * @param {string} source - Source.
 * @returns {Array<any>}
 */
function normalizeSource(source) {
  if (!source) return [];
  if (source instanceof Map) {
    return Array.from(source.entries()).map(([path, content]) => ({
      path,
      readText: async () => (typeof content === 'string' ? content : JSON.stringify(content)),
    }));
  }
  if (typeof source.file === 'function' && source.files) {
    return Object.keys(source.files)
      .filter(p => !source.files[p].dir)
      .map(path => ({
        path,
        readText: async () => source.file(path).async('string'),
      }));
  }
  const list = [];
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const p = child.fullName || (prefix ? `${prefix}/${child.name}` : child.name);
      if (p.includes('__MACOSX') || child.name?.startsWith('._')) continue;
      if (child.directory) {
        walk(child, p);
      } else {
        list.push({
          path: p,
          readText: async () => {
            if (typeof child.getText === 'function') return child.getText();
            if (typeof child.async === 'function') return child.async('string');
            if (child.data instanceof Blob) return child.data.text();
            if (child.data?.getData) {
              const stream = new TransformStream();
              const textPromise = new Response(stream.readable).text();
              await child.data.getData(stream.writable);
              return textPromise;
            }
            return '';
          },
        });
      }
    }
  };
  walk(source.root || source, '');
  return list;
}

/**
 * Scans every map in a project archive and extracts all wired script & cutscene references:
 * - map.selectTrigger
 * - map.scripts[] (zone load triggers)
 * - sprite / object selectTrigger, onStep, cutscene, scripts.{onInteract, onEnter, onExit, onUpdate, ...}
 * - attributes.json cell events
 *
 * @param {object} zipOrMap
 * @returns {Promise<Array<{ id: string, mapId: string, mapPath: string, ownerType: string, ownerId: string, hook: string, ref: string, resolvedPath: string|null, broken: boolean, kind: 'script'|'cutscene' }>>}
 */
export async function scanProjectTriggers(zipOrMap) {
  const entries = normalizeSource(zipOrMap);
  const fileSet = new Set(entries.map(e => e.path));
  const results = [];

  const pushRef = (mapId, mapPath, ownerType, ownerId, hook, ref) => {
    if (!ref || typeof ref !== 'string' || !ref.trim()) return;
    const { resolvedPath, broken, kind } = resolveReferencePath(ref, fileSet);
    results.push({
      id: `${mapId}:${ownerType}:${ownerId}:${hook}:${ref}`,
      mapId,
      mapPath,
      ownerType,
      ownerId,
      hook,
      ref: ref.trim(),
      resolvedPath,
      broken,
      kind,
    });
  };

  for (const entry of entries) {
    const mapMatch = entry.path.match(/^maps\/([^/]+)\/map\.json$/);
    if (!mapMatch) continue;
    const mapId = mapMatch[1];
    try {
      const mapDoc = JSON.parse((await entry.readText()) || '{}');
      if (mapDoc.selectTrigger) {
        pushRef(mapId, entry.path, 'map', mapId, 'selectTrigger', mapDoc.selectTrigger);
      }
      if (Array.isArray(mapDoc.scripts)) {
        for (const sc of mapDoc.scripts) {
          const ref = typeof sc === 'string' ? sc : sc?.trigger || sc?.script || sc?.path;
          const scId = typeof sc === 'object' && sc?.id ? sc.id : 'zone-script';
          pushRef(mapId, entry.path, 'zone-script', scId, 'onLoad', ref);
        }
      }
      for (const sp of mapDoc.sprites || []) {
        const spId = sp?.id || sp?.type || 'sprite';
        if (sp.selectTrigger)
          pushRef(mapId, entry.path, 'sprite', spId, 'selectTrigger', sp.selectTrigger);
        if (sp.onStep) pushRef(mapId, entry.path, 'sprite', spId, 'onStep', sp.onStep);
        if (sp.cutscene) pushRef(mapId, entry.path, 'sprite', spId, 'cutscene', sp.cutscene);
        if (sp.scripts && typeof sp.scripts === 'object') {
          for (const [hook, ref] of Object.entries(sp.scripts)) {
            pushRef(mapId, entry.path, 'sprite', spId, hook, ref);
          }
        }
      }
      for (const obj of mapDoc.objects || []) {
        const objId = obj?.id || obj?.type || 'object';
        if (obj.selectTrigger)
          pushRef(mapId, entry.path, 'object', objId, 'selectTrigger', obj.selectTrigger);
        if (obj.onStep) pushRef(mapId, entry.path, 'object', objId, 'onStep', obj.onStep);
        if (obj.cutscene) pushRef(mapId, entry.path, 'object', objId, 'cutscene', obj.cutscene);
        if (obj.scripts && typeof obj.scripts === 'object') {
          for (const [hook, ref] of Object.entries(obj.scripts)) {
            pushRef(mapId, entry.path, 'object', objId, hook, ref);
          }
        }
      }
    } catch {
      // skip malformed map.json
    }
  }

  return results;
}

export default { scanProjectTriggers, resolveReferencePath };
