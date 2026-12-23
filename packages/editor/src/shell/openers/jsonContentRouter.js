/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Classifies a parsed JSON document by its structural shape for Studio tool routing.
 * @param {unknown} obj
 * @returns {'map'|'tileset'|'sprite'|'cutscene'|'geometry'|null}
 */
export function classifyJsonContent(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (Array.isArray(obj.bounds) && typeof obj.tileset === 'string') return 'map';
  if (typeof obj.tileSize === 'number' && obj.sheetSize && typeof obj.textures === 'object')
    return 'tileset';
  if (obj.frames && typeof obj.frames === 'object') return 'sprite';
  if (obj.nodes || obj.timeline || obj.tracks) return 'cutscene';
  const keys = Object.keys(obj);
  if (
    keys.length > 0 &&
    keys.every(k => {
      const v = obj[k];
      return v && typeof v === 'object' && Array.isArray(v.vertices);
    })
  ) {
    return 'geometry';
  }
  return null;
}

/**
 * Picks the highest-priority zip entry candidate for a rail tool ID.
 * @param {string} toolId
 * @param {Array<{ entry: object, path: string }>} candidates
 * @param {object|null} manifestData
 * @returns {{ entry: object, path: string }|undefined}
 */
export function pickCandidateForTool(toolId, candidates, manifestData) {
  const initialZone = manifestData?.initialZones?.[0]?.toLowerCase();
  if (toolId === 'map-editor') {
    return (
      (initialZone && candidates.find(c => c.path === `maps/${initialZone}/map.json`)) ||
      candidates.find(c => c.path.endsWith('/map.json')) ||
      candidates[0]
    );
  }
  if (toolId === 'tile-editor') {
    return (
      candidates.find(c => c.path.endsWith('/tiles.json')) ||
      candidates.find(c => c.path.endsWith('/tileset.json')) ||
      candidates[0]
    );
  }
  if (toolId === 'model-preview') {
    return candidates.find(c => /\.(glb|gltf|obj)$/i.test(c.path)) || candidates[0];
  }
  if (toolId === 'script-editor') {
    return (
      candidates.find(c => c.path.endsWith('.pxs')) ||
      candidates.find(c => /\.(md|markdown)$/i.test(c.path)) ||
      candidates[0]
    );
  }
  return candidates[0];
}
