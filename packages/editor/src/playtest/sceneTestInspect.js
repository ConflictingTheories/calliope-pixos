/**
 * Pure helpers for Alt+Click live-scene inspection inside SceneTest (Test Zone).
 * Projects live 3D sprite/portal coordinates through the active camera matrices
 * to resolve the closest inspectable entity under the cursor.
 * @param {{ x: number, y: number, z?: number }} pos - Pos.
 * @param {*} viewMat - View mat.
 * @param {*} projMat - Proj mat.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @returns {Object|null}
 */

export function projectWorldToCanvas(pos, viewMat, projMat, width, height) {
  if (!pos || !viewMat || !projMat || !width || !height) return null;
  const x = Number(pos.x ?? pos[0] ?? 0);
  const y = Number(pos.y ?? pos[1] ?? 0);
  const z = Number(pos.z ?? pos[2] ?? 0);

  // Column-major 4x4: view * [x, y, z, 1]
  const vx = viewMat[0] * x + viewMat[4] * y + viewMat[8] * z + viewMat[12];
  const vy = viewMat[1] * x + viewMat[5] * y + viewMat[9] * z + viewMat[13];
  const vz = viewMat[2] * x + viewMat[6] * y + viewMat[10] * z + viewMat[14];
  const vw = viewMat[3] * x + viewMat[7] * y + viewMat[11] * z + viewMat[15];

  // Column-major 4x4: proj * v
  const cx = projMat[0] * vx + projMat[4] * vy + projMat[8] * vz + projMat[12] * vw;
  const cy = projMat[1] * vx + projMat[5] * vy + projMat[9] * vz + projMat[13] * vw;
  const cw = projMat[3] * vx + projMat[7] * vy + projMat[11] * vz + projMat[15] * vw;

  if (!Number.isFinite(cw) || Math.abs(cw) < 1e-5 || cw <= 0) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (0.5 - ndcY * 0.5) * height,
  };
}

/**
 * Resolves sprite target.
 * @param {Sprite} sprite - Sprite.
 * @param {string} zoneId - Zone ID.
 * @returns {Object|null}
 */
function resolveSpriteTarget(sprite, zoneId) {
  const label = sprite.name || sprite.id || 'Sprite';
  const scriptPath =
    sprite.interactScript ||
    sprite.script ||
    sprite.onInteract ||
    sprite.config?.interactScript ||
    sprite.config?.script ||
    null;
  if (typeof scriptPath === 'string' && scriptPath.trim()) {
    return {
      kind: 'script',
      label,
      entityId: sprite.id || label,
      zoneId,
      path: scriptPath.trim(),
    };
  }
  const spriteId = sprite.spriteId || sprite.id;
  if (typeof spriteId === 'string' && spriteId.trim()) {
    const clean = spriteId
      .trim()
      .replace(/^sprites\//i, '')
      .replace(/\.json$/i, '');
    return {
      kind: 'sprite',
      label,
      entityId: sprite.id || label,
      zoneId,
      path: `sprites/${clean}.json`,
    };
  }
  return null;
}

/**
 * Executes pick inspect target.
 * @param {GLEngine} engine - Engine.
 * @param {number} clickX - Click x.
 * @param {number} clickY - Click y.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {string} [fallbackZoneId] - Fallback zone ID.
 * @param {number} [hitRadiusPx] - Hit radius px.
 * @returns {Record<string, any>|null}
 */
export function pickInspectTarget(
  engine,
  clickX,
  clickY,
  width,
  height,
  fallbackZoneId = 'main',
  hitRadiusPx = 56
) {
  const world = engine?.spritz?.world;
  const zone = world?.currentZone;
  const zoneId = zone?.id || zone?.name || fallbackZoneId || 'main';
  const viewMat = engine?.renderManager?.camera?.uViewMat;
  const projMat = engine?.renderManager?.uProjMat;

  let best = null;
  let bestDist = hitRadiusPx;

  if (zone && viewMat && projMat) {
    // 1. Check live sprites / NPCs (prefer non-avatar NPCs slightly on tie)
    const sprites = Array.isArray(zone.spriteList) ? zone.spriteList : [];
    for (const sprite of sprites) {
      if (!sprite?.pos) continue;
      const pt = projectWorldToCanvas(sprite.pos, viewMat, projMat, width, height);
      if (!pt) continue;
      const dist = Math.hypot(pt.x - clickX, pt.y - clickY);
      if (dist <= bestDist) {
        const target = resolveSpriteTarget(sprite, zoneId);
        if (target) {
          bestDist = dist;
          best = target;
        }
      }
    }

    // 2. Check zone portals
    const portals =
      (Array.isArray(zone.portals) && zone.portals) ||
      (Array.isArray(zone.mapJson?.portals) && zone.mapJson.portals) ||
      (Array.isArray(zone.config?.portals) && zone.config.portals) ||
      [];
    for (const portal of portals) {
      const pPos =
        portal?.pos ||
        (Array.isArray(portal?.from)
          ? { x: portal.from[0], y: portal.from[1], z: portal.from[2] ?? 0 }
          : portal && typeof portal.x === 'number' && typeof portal.y === 'number'
            ? { x: portal.x, y: portal.y, z: portal.z ?? 0 }
            : null);
      if (!pPos) continue;
      const pt = projectWorldToCanvas(pPos, viewMat, projMat, width, height);
      if (!pt) continue;
      const dist = Math.hypot(pt.x - clickX, pt.y - clickY);
      if (dist <= bestDist) {
        bestDist = dist;
        best = {
          kind: 'portal',
          label: portal.name || portal.target || portal.toZone || portal.url || 'Portal',
          entityId: portal.id || portal.target || 'portal',
          zoneId,
          path: `maps/${zoneId}/map.json`,
        };
      }
    }
  }

  if (best) return best;

  return {
    kind: 'map',
    label: `Zone: ${zoneId}`,
    entityId: zoneId,
    zoneId,
    path: `maps/${zoneId}/map.json`,
  };
}
