/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * ViewportPicker — Canonical 3D ray-cast picker across terrain tiles, 3D model
 * objects, camera-facing billboard sprites, portals, and lights for Studio Editor.
 */

import { mul, invert } from '../../../utils/math/matrix4.js';
import { buildViewportCameraMatrices } from '../camera/ViewportCamera.js';
import { getEffectiveCellTopZ } from './viewportTerrainMath.js';

/**
 * Ray-AABB slab intersection returning the nearest non-negative hit distance `t`, or `Infinity`.
 * @param {number} ox
 * @param {number} oy
 * @param {number} oz
 * @param {number} invDx
 * @param {number} invDy
 * @param {number} invDz
 * @param {number} minX
 * @param {number} minY
 * @param {number} minZ
 * @param {number} maxX
 * @param {number} maxY
 * @param {number} maxZ
 * @returns {number}
 */
function rayAabbHit(ox, oy, oz, invDx, invDy, invDz, minX, minY, minZ, maxX, maxY, maxZ) {
  const tx1 = (minX - ox) * invDx;
  const tx2 = (maxX - ox) * invDx;
  let tmin = Math.min(tx1, tx2);
  let tmax = Math.max(tx1, tx2);

  const ty1 = (minY - oy) * invDy;
  const ty2 = (maxY - oy) * invDy;
  tmin = Math.max(tmin, Math.min(ty1, ty2));
  tmax = Math.min(tmax, Math.max(ty1, ty2));

  const tz1 = (minZ - oz) * invDz;
  const tz2 = (maxZ - oz) * invDz;
  tmin = Math.max(tmin, Math.min(tz1, tz2));
  tmax = Math.min(tmax, Math.max(tz1, tz2));

  if (tmax >= Math.max(0, tmin) && tmax > 0) {
    return tmin > 0 ? tmin : tmax;
  }
  return Infinity;
}

/**
 * Computes and caches local-space min/max bounds for a 3D preview mesh.
 * @param {Record<string, any>} mesh
 * @returns {{ minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number }|null}
 */
function getMeshLocalBounds(mesh) {
  if (!mesh?.positions || !mesh.vertexCount) return null;
  if (mesh._cachedBounds) return mesh._cachedBounds;
  const pos = mesh.positions;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.vertexCount; i++) {
    const px = pos[i * 3];
    const py = pos[i * 3 + 1];
    const pz = pos[i * 3 + 2];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  if (!Number.isFinite(minX)) return null;
  mesh._cachedBounds = { minX, maxX, minY, maxY, minZ, maxZ };
  return mesh._cachedBounds;
}

/**
 * Resolves the world-space Z elevation of an entity (explicit `pos[2]` or cell top Z).
 * @param {Record<string, any>} entity
 * @param {Object} scene
 * @returns {number}
 */
function resolveEntityBaseZ(entity, scene) {
  const rawZ = Array.isArray(entity?.pos) ? entity.pos[2] : undefined;
  if (typeof rawZ === 'number' && Number.isFinite(rawZ)) return rawZ;
  const x = Array.isArray(entity?.pos) ? Number(entity.pos[0]) || 0 : 0;
  const y = Array.isArray(entity?.pos) ? Number(entity.pos[1]) || 0 : 0;
  const topZ = getEffectiveCellTopZ(
    scene.cells,
    scene.heights,
    scene.tiles,
    scene.geometry,
    Math.floor(x),
    Math.floor(y)
  );
  return topZ <= -1.99 ? 0 : topZ;
}

/**
 * Full 3D ray-cast picker across terrain tiles, 3D model objects, sprites/portals,
 * and lights. Works accurately from every 3D orbit angle (pitch/yaw) and 2D ortho
 * without perspective distortion.
 * @param {number} screenX
 * @param {number} screenY
 * @param {Record<string, any>} camera
 * @param {HTMLCanvasElement} canvas
 * @param {Object} scene
 * @returns {{ cell: { x: number, y: number }|null, entity: { kind: string, index: number, id?: string, x: number, y: number }|null, hitT: number }}
 */
export function pickViewportTarget(screenX, screenY, camera, canvas, scene) {
  const empty = { cell: null, entity: null, hitT: Infinity };
  const {
    cells,
    heights,
    tiles,
    geometry,
    viewMode,
    sprites = [],
    objects = [],
    lights = [],
    modelMeshCache = null,
    spritePreviewCache = null,
  } = scene || {};
  if (!cells || cells.length === 0 || !canvas) return empty;

  const rect = canvas.getBoundingClientRect
    ? canvas.getBoundingClientRect()
    : { width: canvas.width, height: canvas.height };
  const cssWidth = rect.width || canvas.width;
  const cssHeight = rect.height || canvas.height;
  if (!cssWidth || !cssHeight) return empty;

  const normX = (screenX / cssWidth) * 2 - 1;
  const normY = 1 - (screenY / cssHeight) * 2;
  const aspect = cssWidth / cssHeight;

  let viewMatrixForBillboard = null;
  let camX, camY, camZ, rayDirX, rayDirY, rayDirZ;
  if (viewMode === '2D') {
    const halfH = camera.distance * 0.5;
    camX = camera.centerX + normX * halfH * aspect;
    camY = camera.centerY - normY * halfH;
    camZ = 200;
    rayDirX = 0;
    rayDirY = 0;
    rayDirZ = -1;
  } else {
    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(
      camera,
      viewMode,
      cssWidth,
      cssHeight
    );
    viewMatrixForBillboard = viewMatrix;
    const invVP = invert(mul(projectionMatrix, viewMatrix));
    if (!invVP) return empty;

    const unproject = ndcZ => {
      const ux = normX * invVP[0] + normY * invVP[4] + ndcZ * invVP[8] + invVP[12];
      const uy = normX * invVP[1] + normY * invVP[5] + ndcZ * invVP[9] + invVP[13];
      const uz = normX * invVP[2] + normY * invVP[6] + ndcZ * invVP[10] + invVP[14];
      const uw = normX * invVP[3] + normY * invVP[7] + ndcZ * invVP[11] + invVP[15];
      return Math.abs(uw) > 1e-6 ? [ux / uw, uy / uw, uz / uw] : [ux, uy, uz];
    };

    const nearPt = unproject(-1);
    const farPt = unproject(1);
    camX = nearPt[0];
    camY = nearPt[1];
    camZ = nearPt[2];
    const dx = farPt[0] - nearPt[0];
    const dy = farPt[1] - nearPt[1];
    const dz = farPt[2] - nearPt[2];
    const dLen = Math.hypot(dx, dy, dz);
    if (dLen < 1e-6) return empty;
    rayDirX = dx / dLen;
    rayDirY = dy / dLen;
    rayDirZ = dz / dLen;
  }

  const invDx = Math.abs(rayDirX) > 1e-6 ? 1 / rayDirX : Infinity;
  const invDy = Math.abs(rayDirY) > 1e-6 ? 1 / rayDirY : Infinity;
  const invDz = Math.abs(rayDirZ) > 1e-6 ? 1 / rayDirZ : Infinity;

  let bestEntity = null;
  let bestEntityT = Infinity;

  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    if (!obj) continue;
    const ox = (Array.isArray(obj.pos) ? Number(obj.pos[0]) || 0 : 0) + 0.5;
    const oy = (Array.isArray(obj.pos) ? Number(obj.pos[1]) || 0 : 0) + 0.5;
    const oz = resolveEntityBaseZ(obj, scene);
    const mesh = modelMeshCache?.get?.(obj.type);
    const bounds = getMeshLocalBounds(mesh);
    const isYUp = mesh?.modelSpace === 'y-up';
    let localMinX = -0.35;
    let localMaxX = 0.35;
    let localMinY = -0.35;
    let localMaxY = 0.35;
    let localMinZ = 0;
    let localMaxZ = 0.95;
    if (bounds) {
      const norm = Number.isFinite(mesh.normScale) && mesh.normScale > 0 ? mesh.normScale : 1;
      const scaleArr = Array.isArray(obj.scale)
        ? obj.scale
        : typeof obj.scale === 'number'
          ? [obj.scale, obj.scale, obj.scale]
          : [1, 1, 1];
      const sx = norm * (Number(scaleArr[0]) || 1);
      const sy = norm * (Number(scaleArr[1]) || 1);
      const sz = norm * (Number(scaleArr[2]) || 1);
      // Match buildModelWorldTransform(): Y-up models rotate +90 deg around X -> (x, y, z) -> (x, -z, y)
      const rawMinX = bounds.minX * sx;
      const rawMaxX = bounds.maxX * sx;
      const rawMinY = isYUp ? -bounds.maxZ * sz : bounds.minY * sy;
      const rawMaxY = isYUp ? -bounds.minZ * sz : bounds.maxY * sy;
      const rawMinZ = isYUp ? bounds.minY * sy : bounds.minZ * sz;
      const rawMaxZ = isYUp ? bounds.maxY * sy : bounds.maxZ * sz;
      const padX = Math.max(0, 0.32 - (rawMaxX - rawMinX) * 0.5);
      const padY = Math.max(0, 0.32 - (rawMaxY - rawMinY) * 0.5);
      localMinX = rawMinX - padX;
      localMaxX = rawMaxX + padX;
      localMinY = rawMinY - padY;
      localMaxY = rawMaxY + padY;
      localMinZ = rawMinZ;
      localMaxZ = Math.max(rawMinZ + 0.4, rawMaxZ);
    }
    const rotDeg = Array.isArray(obj.rotation)
      ? obj.rotation
      : typeof obj.rotation === 'number' && Number.isFinite(obj.rotation)
        ? isYUp
          ? [0, obj.rotation, 0]
          : [0, 0, obj.rotation]
        : obj.rotation && typeof obj.rotation === 'object'
          ? [obj.rotation.x ?? 0, obj.rotation.y ?? 0, obj.rotation.z ?? 0]
          : [0, 0, 0];
    const rxDeg = Number(rotDeg[0]) || 0;
    const ryDeg = Number(rotDeg[1]) || 0;
    const rzDeg = Number(rotDeg[2]) || 0;
    const hasExplicitRot =
      Math.abs(rxDeg) > 1e-4 || Math.abs(ryDeg) > 1e-4 || Math.abs(rzDeg) > 1e-4;
    let yawDeg = isYUp ? ryDeg : rzDeg;
    if (!hasExplicitRot) {
      yawDeg =
        obj.facing === 'Up' ? 180 : obj.facing === 'Left' ? -90 : obj.facing === 'Right' ? 90 : 0;
    } else if (!isYUp && typeof obj.rotation === 'number') {
      yawDeg = obj.rotation;
    }
    const yawRad = (yawDeg * Math.PI) / 180;
    let t;
    if (Math.abs(yawRad) > 1e-5) {
      const cosR = Math.cos(-yawRad);
      const sinR = Math.sin(-yawRad);
      const rx0 = camX - ox;
      const ry0 = camY - oy;
      const loX = rx0 * cosR - ry0 * sinR;
      const loY = rx0 * sinR + ry0 * cosR;
      const ldX = rayDirX * cosR - rayDirY * sinR;
      const ldY = rayDirX * sinR + rayDirY * cosR;
      const lInvDx = Math.abs(ldX) > 1e-6 ? 1 / ldX : Infinity;
      const lInvDy = Math.abs(ldY) > 1e-6 ? 1 / ldY : Infinity;
      t = rayAabbHit(
        loX,
        loY,
        camZ - oz,
        lInvDx,
        lInvDy,
        invDz,
        localMinX,
        localMinY,
        localMinZ,
        localMaxX,
        localMaxY,
        localMaxZ
      );
    } else {
      t = rayAabbHit(
        camX,
        camY,
        camZ,
        invDx,
        invDy,
        invDz,
        ox + localMinX,
        oy + localMinY,
        oz + localMinZ,
        ox + localMaxX,
        oy + localMaxY,
        oz + localMaxZ
      );
    }
    if (t < bestEntityT) {
      bestEntityT = t;
      bestEntity = {
        kind: 'object',
        index: i,
        id: obj.id || obj.type,
        x: Math.floor(ox),
        y: Math.floor(oy),
      };
    }
  }

  for (let i = 0; i < sprites.length; i++) {
    const sp = sprites[i];
    if (!sp) continue;
    const sxPos = (Array.isArray(sp.pos) ? Number(sp.pos[0]) || 0 : 0) + 0.5;
    const syPos = (Array.isArray(sp.pos) ? Number(sp.pos[1]) || 0 : 0) + 0.5;
    const szPos = resolveEntityBaseZ(sp, scene);
    const preview = spritePreviewCache?.get?.(sp.type);
    const defScale = Array.isArray(preview?.scale) ? preview.scale : [1, 1, 1];
    const entScale = Array.isArray(sp.scale)
      ? sp.scale
      : typeof sp.scale === 'number'
        ? [sp.scale, sp.scale, sp.scale]
        : [1, 1, 1];
    const scaleX = (Number(defScale[0]) || 1) * (Number(entScale[0]) || 1);
    const scaleZ =
      (Number(defScale[2]) || Number(defScale[1]) || 1) *
      (Number(entScale[2]) || Number(entScale[1]) || 1);
    const aspectSp = Number.isFinite(preview?.aspectRatio) ? preview.aspectRatio : 1.0;
    const worldSize = Array.isArray(preview?.worldSize) ? preview.worldSize : null;
    const baseH =
      worldSize && Number.isFinite(Number(worldSize[1])) && Number(worldSize[1]) > 0
        ? Number(worldSize[1])
        : 1.15;
    const quadH = Math.max(0.4, Math.min(4.5, baseH * scaleZ));
    const halfW =
      worldSize && Number.isFinite(Number(worldSize[0])) && Number(worldSize[0]) > 0
        ? Math.max(0.35, Math.min(4.5, Number(worldSize[0]) * scaleX)) / 2
        : (quadH * aspectSp * Math.max(0.35, Math.min(4.0, scaleX))) / 2;

    let t = Infinity;
    if (viewMode !== '2D' && viewMatrixForBillboard) {
      let rx = Number(viewMatrixForBillboard[0]) || 1;
      let ry = Number(viewMatrixForBillboard[4]) || 0;
      const rLen = Math.hypot(rx, ry);
      if (rLen > 1e-4) {
        rx /= rLen;
        ry /= rLen;
        const nx = ry;
        const ny = -rx;
        const denom = rayDirX * nx + rayDirY * ny;
        if (Math.abs(denom) > 1e-6) {
          const hitT = ((sxPos - camX) * nx + (syPos - camY) * ny) / denom;
          if (hitT >= 0) {
            const hx = camX + rayDirX * hitT - sxPos;
            const hy = camY + rayDirY * hitT - syPos;
            const hz = camZ + rayDirZ * hitT - szPos;
            const localX = hx * rx + hy * ry;
            if (Math.abs(localX) <= halfW && hz >= 0 && hz <= quadH) {
              t = hitT;
            }
          }
        }
      }
    } else {
      t = rayAabbHit(
        camX,
        camY,
        camZ,
        invDx,
        invDy,
        invDz,
        sxPos - halfW,
        syPos - halfW,
        szPos,
        sxPos + halfW,
        syPos + halfW,
        szPos + quadH
      );
    }
    if (t < bestEntityT) {
      bestEntityT = t;
      const isPortal =
        (Array.isArray(sp.zones) && sp.zones.length > 0) || sp.type === 'furniture/portal';
      bestEntity = {
        kind: isPortal ? 'portal' : 'sprite',
        index: i,
        id: sp.id || sp.type,
        x: Math.floor(sxPos),
        y: Math.floor(syPos),
      };
    }
  }

  for (let i = 0; i < lights.length; i++) {
    const lt = lights[i];
    if (!lt) continue;
    const lx = (Array.isArray(lt.pos) ? Number(lt.pos[0]) || 0 : 0) + 0.5;
    const ly = (Array.isArray(lt.pos) ? Number(lt.pos[1]) || 0 : 0) + 0.5;
    const lz = resolveEntityBaseZ(lt, scene);
    const t = rayAabbHit(
      camX,
      camY,
      camZ,
      invDx,
      invDy,
      invDz,
      lx - 0.3,
      ly - 0.3,
      lz,
      lx + 0.3,
      ly + 0.3,
      lz + 0.75
    );
    if (t < bestEntityT) {
      bestEntityT = t;
      bestEntity = {
        kind: 'light',
        index: i,
        id: lt.id || `light-${i + 1}`,
        x: Math.floor(lx),
        y: Math.floor(ly),
      };
    }
  }

  const rows = cells.length;
  const cols = cells[0]?.length || 0;
  let bestTileT = Infinity;
  let bestTile = null;

  if (viewMode === '2D') {
    const cx = Math.floor(camX);
    const cy = Math.floor(camY);
    if (cx >= 0 && cx < cols && cy >= 0 && cy < rows) {
      bestTile = { x: cx, y: cy };
      bestTileT = 200;
    }
  } else {
    // Broad-phase grid AABB rejection avoids scanning all rows*cols when ray misses the map
    const gridHitT = rayAabbHit(camX, camY, camZ, invDx, invDy, invDz, 0, 0, -16, cols, rows, 64);
    if (gridHitT < Infinity) {
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          const effTop = getEffectiveCellTopZ(cells, heights, tiles, geometry, cx, cy);
          const isEmpty = effTop <= -1.99;
          const zMax = isEmpty ? 0 : effTop;
          const zMin = isEmpty ? -0.05 : Math.min(-0.05, zMax - 1.5);
          const t = rayAabbHit(
            camX,
            camY,
            camZ,
            invDx,
            invDy,
            invDz,
            cx,
            cy,
            zMin,
            cx + 1,
            cy + 1,
            zMax
          );
          if (t < bestTileT) {
            bestTileT = t;
            bestTile = { x: cx, y: cy };
          }
        }
      }
    }
    if (!bestTile && Math.abs(rayDirZ) > 1e-6) {
      const tFloor = -camZ / rayDirZ;
      if (tFloor >= 0) {
        const fx = Math.floor(camX + tFloor * rayDirX);
        const fy = Math.floor(camY + tFloor * rayDirY);
        if (fx >= 0 && fx < cols && fy >= 0 && fy < rows) {
          bestTile = { x: fx, y: fy };
          bestTileT = tFloor;
        }
      }
    }
  }

  const pickedEntity =
    bestEntity && (bestEntityT <= bestTileT + 0.08 || !bestTile) ? bestEntity : null;
  const cell = bestTile || (pickedEntity ? { x: pickedEntity.x, y: pickedEntity.y } : null);
  return {
    cell,
    entity: pickedEntity,
    hitT: pickedEntity ? bestEntityT : bestTileT,
  };
}

/**
 * Ray-box cell picking for both 2D orthographic and 3D perspective viewports.
 * @param {number} screenX
 * @param {number} screenY
 * @param {Record<string, any>} camera
 * @param {HTMLCanvasElement} canvas
 * @param {Object} scene
 * @returns {{ x: number, y: number }|null}
 */
export function screenToCell(screenX, screenY, camera, canvas, scene) {
  return pickViewportTarget(screenX, screenY, camera, canvas, scene).cell;
}
