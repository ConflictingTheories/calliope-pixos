/** Canonical explicit sort layers for 2.5D HD depth ordering. */
export const SORT_LAYERS = {
  background: 0,
  ground: 1,
  default: 2,
  character: 3,
  foreground: 4,
  overlay: 5,
};

/** Resolves a named or numeric sort layer to a deterministic rank. @param {string|number|undefined} layer @returns {number} */
export function resolveSortLayer(layer) {
  if (typeof layer === 'number' && Number.isFinite(layer)) return layer;
  if (typeof layer === 'string' && layer in SORT_LAYERS) return SORT_LAYERS[layer];
  return SORT_LAYERS.default;
}

/** Ensures entities are sorted by (sortLayer, pos.y) for deterministic 2.5D layering. @param {Array} arr - Arr. */
export function ensureSortedByLayerAndY(arr) {
  for (let i = 1; i < arr.length; i++) {
    const prevL = resolveSortLayer(arr[i - 1].sortLayer);
    const currL = resolveSortLayer(arr[i].sortLayer);
    if (prevL > currL || (prevL === currL && arr[i - 1].pos.y > arr[i].pos.y)) {
      arr.sort((a, b) => {
        const dl = resolveSortLayer(a.sortLayer) - resolveSortLayer(b.sortLayer);
        return dl !== 0 ? dl : a.pos.y - b.pos.y;
      });
      break;
    }
  }
}

/** Ensures entities are sorted by (sortLayer, view-space depth) back-to-front so orbiting never flips transparency ordering. @param {Array} arr - Arr. @param {Float32Array|number[]|null} viewMat - Active 4x4 view matrix. */
export function ensureSortedByLayerAndDepth(arr, viewMat) {
  if (!arr || arr.length <= 1) return;
  if (!viewMat || viewMat.length < 16) {
    ensureSortedByLayerAndY(arr);
    return;
  }
  const m2 = viewMat[2] || 0;
  const m6 = viewMat[6] || 0;
  const m10 = viewMat[10] || 0;
  const m14 = viewMat[14] || 0;
  if (Math.abs(m2) + Math.abs(m6) + Math.abs(m10) <= 1e-6) {
    ensureSortedByLayerAndY(arr);
    return;
  }
  const viewZOf = entity => {
    const p = entity?.pos;
    if (!p) return 0;
    const x = Array.isArray(p) ? (p[0] ?? 0) : (p.x ?? 0);
    const y = Array.isArray(p) ? (p[1] ?? 0) : (p.y ?? 0);
    const z = Array.isArray(p) ? (p[2] ?? 0) : (p.z ?? 0);
    return m2 * x + m6 * y + m10 * z + m14;
  };
  let needsSort = false;
  let prevL = resolveSortLayer(arr[0]?.sortLayer);
  let prevZ = viewZOf(arr[0]);
  for (let i = 1; i < arr.length; i++) {
    const currL = resolveSortLayer(arr[i]?.sortLayer);
    const currZ = viewZOf(arr[i]);
    if (prevL > currL || (prevL === currL && prevZ > currZ)) {
      needsSort = true;
      break;
    }
    prevL = currL;
    prevZ = currZ;
  }
  if (needsSort) {
    arr.sort((a, b) => {
      const dl = resolveSortLayer(a?.sortLayer) - resolveSortLayer(b?.sortLayer);
      return dl !== 0 ? dl : viewZOf(a) - viewZOf(b);
    });
  }
}
