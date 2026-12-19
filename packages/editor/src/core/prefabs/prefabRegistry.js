/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Reusable Entity Prefab / Blueprint Registry (`data/prefabs.json`).
 * Lets creators compose reusable bundles (Sprite + PointLight + ParticleEmitter + Scripts),
 * instantiate them onto maps with per-instance overrides, and propagate prefab updates
 * across all linked instances in a map without overwriting custom instance fields.
 */

export const PREFABS_FILE_PATH = 'data/prefabs.json';

/**
 * Normalizes a prefab definition with defaults and version tracking.
 * @param {object} raw
 * @returns {object}
 */
export function normalizePrefab(raw = {}) {
  const id = String(raw.id || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!id) throw new Error('Prefab requires a non-empty id');
  return {
    id,
    name: String(raw.name || id),
    category: String(raw.category || 'props'),
    version: Math.max(1, Math.floor(Number(raw.version) || 1)),
    sprite: raw.sprite ? { ...raw.sprite } : null,
    light: raw.light ? { ...raw.light } : null,
    emitter: raw.emitter ? { ...raw.emitter } : null,
    scripts: raw.scripts ? { ...raw.scripts } : {},
    tags: Array.isArray(raw.tags) ? [...raw.tags] : [],
  };
}

/**
 * Instantiates a prefab at `(x, y, z)` with optional per-instance overrides.
 * Returns `{ sprite, light, emitter }` ready to merge into `map.json`.
 * @param {object} prefab
 * @param {{ instanceId?: string, x?: number, y?: number, z?: number, overrides?: Record<string, any> }} [opts]
 * @returns {{ instanceId: string, sprite: object|null, light: object|null, emitter: object|null }}
 */
export function instantiatePrefab(prefab, opts = {}) {
  const def = normalizePrefab(prefab);
  const x = Number(opts.x) || 0;
  const y = Number(opts.y) || 0;
  const z = Number(opts.z) || 0;
  const instanceId = String(opts.instanceId || `${def.id}_${Math.round(x)}_${Math.round(y)}`);
  const overrides =
    opts.overrides && typeof opts.overrides === 'object' ? { ...opts.overrides } : {};

  const sprite = def.sprite
    ? {
        ...def.sprite,
        ...(overrides.sprite || {}),
        id: instanceId,
        pos: [x, y, z],
        scripts: { ...def.scripts, ...(overrides.scripts || {}) },
        prefabId: def.id,
        prefabVersion: def.version,
        prefabOverrides: Object.keys(overrides.sprite || {}),
      }
    : null;

  const light = def.light
    ? {
        ...def.light,
        ...(overrides.light || {}),
        id: `${instanceId}_light`,
        position: [
          x + (def.light.offset?.[0] ?? 0.5),
          y + (def.light.offset?.[1] ?? 0.5),
          z + (def.light.offset?.[2] ?? 0.85),
        ],
        prefabId: def.id,
        prefabInstanceId: instanceId,
        prefabVersion: def.version,
      }
    : null;

  const emitter = def.emitter
    ? {
        ...def.emitter,
        ...(overrides.emitter || {}),
        id: `${instanceId}_emitter`,
        position: [
          x + (def.emitter.offset?.[0] ?? 0.5),
          y + (def.emitter.offset?.[1] ?? 0.5),
          z + (def.emitter.offset?.[2] ?? 0.5),
        ],
        prefabId: def.id,
        prefabInstanceId: instanceId,
        prefabVersion: def.version,
      }
    : null;

  return { instanceId, sprite, light, emitter };
}

/**
 * Propagates updated prefab definitions across all linked instances in a `mapDoc`,
 * preserving each instance's `id`, `pos`, and declared `prefabOverrides`.
 * @param {object} mapDoc
 * @param {Record<string, object>|Array<object>} prefabs
 * @returns {{ mapDoc: object, updatedCount: number }}
 */
export function syncPrefabInstances(mapDoc, prefabs) {
  if (!mapDoc || typeof mapDoc !== 'object') return { mapDoc, updatedCount: 0 };
  const byId = new Map();
  if (Array.isArray(prefabs)) {
    for (const p of prefabs) {
      if (p?.id) byId.set(p.id, normalizePrefab(p));
    }
  } else if (prefabs && typeof prefabs === 'object') {
    for (const [id, p] of Object.entries(prefabs)) {
      byId.set(id, normalizePrefab({ id, ...p }));
    }
  }

  let updatedCount = 0;
  const nextSprites = (mapDoc.sprites || []).map(sp => {
    if (!sp?.prefabId || !byId.has(sp.prefabId)) return sp;
    const def = byId.get(sp.prefabId);
    if (!def.sprite) return sp;
    const keepKeys = new Set([
      'id',
      'pos',
      'prefabId',
      'prefabOverrides',
      ...(sp.prefabOverrides || []),
    ]);
    const merged = { ...def.sprite, scripts: { ...def.scripts, ...(sp.scripts || {}) } };
    for (const key of keepKeys) {
      if (sp[key] !== undefined) merged[key] = sp[key];
    }
    merged.prefabId = def.id;
    merged.prefabVersion = def.version;
    updatedCount += 1;
    return merged;
  });

  const nextLights = (mapDoc.lights || []).map(lt => {
    if (!lt?.prefabId || !byId.has(lt.prefabId)) return lt;
    const def = byId.get(lt.prefabId);
    if (!def.light) return lt;
    updatedCount += 1;
    return {
      ...def.light,
      id: lt.id,
      position: lt.position,
      prefabId: def.id,
      prefabInstanceId: lt.prefabInstanceId,
      prefabVersion: def.version,
    };
  });

  const nextEmitters = (mapDoc.emitters || []).map(em => {
    if (!em?.prefabId || !byId.has(em.prefabId)) return em;
    const def = byId.get(em.prefabId);
    if (!def.emitter) return em;
    updatedCount += 1;
    return {
      ...def.emitter,
      id: em.id,
      position: em.position,
      prefabId: def.id,
      prefabInstanceId: em.prefabInstanceId,
      prefabVersion: def.version,
    };
  });

  return {
    mapDoc: {
      ...mapDoc,
      sprites: nextSprites,
      lights: nextLights,
      emitters: nextEmitters,
    },
    updatedCount,
  };
}

export default {
  PREFABS_FILE_PATH,
  normalizePrefab,
  instantiatePrefab,
  syncPrefabInstances,
};
