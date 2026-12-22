/**
 * 2.5HD Map Editor — Transform Gizmo Snapping & Multi-Select Marquee Utilities.
 *
 * Pure, deterministic helpers shared by the 2.5HD Map Editor viewport and
 * inspector panels for:
 *  - Grid / Half-Grid / Free XY gizmo snapping + optional Elevation (Z) snapping
 *  - Rectangular screen-space marquee multi-selection across sprites, objects, and lights
 */

export const SNAP_MODES = Object.freeze({
  GRID: 'grid',
  HALF_GRID: 'half-grid',
  FREE: 'free',
});

export const SNAP_INCREMENT_BY_MODE = Object.freeze({
  [SNAP_MODES.GRID]: 1,
  [SNAP_MODES.HALF_GRID]: 0.5,
  [SNAP_MODES.FREE]: 0,
});

/**
 * Snaps a `[x, y, z]` entity position according to the active gizmo snap toggles.
 *
 * @param {[number, number, number?]} pos
 * @param {{ snapMode?: 'grid'|'half-grid'|'free', elevationSnap?: boolean, elevationStep?: number }} [options]
 * @returns {[number, number, number]}
 */
export function snapEntityPosition(
  pos,
  { snapMode = SNAP_MODES.GRID, elevationSnap = true, elevationStep = 0.5 } = {}
) {
  const x = Number(pos?.[0]) || 0;
  const y = Number(pos?.[1]) || 0;
  const z = Number(pos?.[2]) || 0;
  const inc = SNAP_INCREMENT_BY_MODE[snapMode] ?? 0;

  const snapVal = (v, step) => {
    if (!step || step <= 0) return Math.round(v * 1000) / 1000;
    return Math.round(v / step) * step;
  };

  return [
    snapVal(x, inc),
    snapVal(y, inc),
    elevationSnap ? snapVal(z, elevationStep) : Math.round(z * 1000) / 1000,
  ];
}

/**
 * Normalizes a drag marquee `{ startX, startY, endX, endY }` into `{ minX, minY, maxX, maxY }`.
 */
export function normalizeMarqueeRect(rect) {
  if (!rect) return null;
  const x1 = Number(rect.startX ?? rect.x1 ?? rect.minX ?? 0);
  const y1 = Number(rect.startY ?? rect.y1 ?? rect.minY ?? 0);
  const x2 = Number(rect.endX ?? rect.x2 ?? rect.maxX ?? x1);
  const y2 = Number(rect.endY ?? rect.y2 ?? rect.maxY ?? y1);
  return {
    minX: Math.min(x1, x2),
    minY: Math.min(y1, y2),
    maxX: Math.max(x1, x2),
    maxY: Math.max(y1, y2),
  };
}

/**
 * Selects all map entities (sprites, 3D objects, lights) whose projected screen
 * coordinates fall inside the active marquee rectangle.
 *
 * @param {object} marqueeRect - `{ startX, startY, endX, endY }`
 * @param {{ sprites?: Array<object>, objects?: Array<object>, lights?: Array<object> }} collections
 * @param {(pos: [number, number, number]) => { x: number, y: number } | null} projectFn
 * @returns {Array<{ kind: 'sprite'|'object'|'light', id: string, index: number, entity: object }>}
 */
export function selectEntitiesInMarquee(marqueeRect, collections = {}, projectFn) {
  const box = normalizeMarqueeRect(marqueeRect);
  if (!box || typeof projectFn !== 'function') return [];

  const hits = [];
  const checkList = (kind, list) => {
    if (!Array.isArray(list)) return;
    list.forEach((entity, index) => {
      if (!entity || !Array.isArray(entity.pos)) return;
      const pt = projectFn([
        Number(entity.pos[0]) || 0,
        Number(entity.pos[1]) || 0,
        Number(entity.pos[2]) || 0,
      ]);
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
      if (pt.x >= box.minX && pt.x <= box.maxX && pt.y >= box.minY && pt.y <= box.maxY) {
        hits.push({
          kind,
          id: entity.id || `${kind}_${index}`,
          index,
          entity,
        });
      }
    });
  };

  checkList('sprite', collections.sprites);
  checkList('object', collections.objects);
  checkList('light', collections.lights);
  return hits;
}
