/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { normalize, set, mul, invert, subtractVectors } from '../../../utils/math/matrix4.js';
import { Vector } from '../../../utils/math/vector.js';

/**
 * Analytical 3D raycast from screen coordinates onto the closest elevated tile top surface.
 * @param {Float32Array} uProjMat
 * @param {Float32Array} uViewMat
 * @param {number} clientX
 * @param {number} clientY
 * @param {HTMLCanvasElement} canvas
 * @param {object} zone
 * @returns {{x:number, y:number, z:number, worldX:number, worldY:number}|null}
 */
export function projectScreenToTile(uProjMat, uViewMat, clientX, clientY, canvas, zone) {
  if (!canvas || !zone || !uProjMat || !uViewMat) return null;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
  const invVP = invert(mul(uProjMat, uViewMat));
  if (!invVP) return null;

  const unproject = ndcZ => {
    const x = ndcX * invVP[0] + ndcY * invVP[4] + ndcZ * invVP[8] + invVP[12];
    const y = ndcX * invVP[1] + ndcY * invVP[5] + ndcZ * invVP[9] + invVP[13];
    const z = ndcX * invVP[2] + ndcY * invVP[6] + ndcZ * invVP[10] + invVP[14];
    const w = ndcX * invVP[3] + ndcY * invVP[7] + ndcZ * invVP[11] + invVP[15];
    return Math.abs(w) > 1e-6 ? [x / w, y / w, z / w] : [x, y, z];
  };

  const nearPt = unproject(-1);
  const farPt = unproject(1);
  const dx = farPt[0] - nearPt[0];
  const dy = farPt[1] - nearPt[1];
  const dz = farPt[2] - nearPt[2];

  const width = zone.size?.[0] || 0;
  const height = zone.size?.[1] || 0;
  const bx = zone.bounds?.[0] || 0;
  const by = zone.bounds?.[1] || 0;

  let bestHit = null;
  let bestT = Infinity;

  if (Math.abs(dz) > 1e-6) {
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const zTop =
          typeof zone.getHeight === 'function' ? zone.getHeight(bx + i + 0.5, by + j + 0.5) : 0;
        const t = (zTop - nearPt[2]) / dz;
        if (t < 0 || t >= bestT) continue;
        const hx = nearPt[0] + dx * t;
        const hy = nearPt[1] + dy * t;
        if (hx >= bx + i && hx <= bx + i + 1 && hy >= by + j && hy <= by + j + 1) {
          bestT = t;
          bestHit = { x: bx + i, y: by + j, z: zTop, worldX: hx, worldY: hy };
        }
      }
    }
  }

  if (bestHit) return bestHit;

  if (Math.abs(dz) > 1e-6) {
    const t0 = -nearPt[2] / dz;
    if (t0 > 0) {
      const hx = nearPt[0] + dx * t0;
      const hy = nearPt[1] + dy * t0;
      const tx = Math.floor(hx);
      const ty = Math.floor(hy);
      if (tx >= bx && ty >= by && tx < bx + width && ty < by + height) {
        const zTop = typeof zone.getHeight === 'function' ? zone.getHeight(tx + 0.5, ty + 0.5) : 0;
        return { x: tx, y: ty, z: zTop, worldX: hx, worldY: hy };
      }
    }
  }
  return null;
}

/**
 * Builds a right-handed lookAt view matrix matching RenderManager's clip-Y flip (`uProjMat[5] *= -1`).
 * @param {Vector|number[]} pos
 * @param {Vector|number[]} target
 * @param {Vector|number[]} [up]
 * @param {Float32Array} outMat
 * @returns {Float32Array}
 */
export function buildLookAtViewMatrix(pos, target, up, outMat) {
  const posArr = Array.isArray(pos) ? pos : [pos?.x ?? 0, pos?.y ?? 0, pos?.z ?? 0];
  const targetArr = Array.isArray(target)
    ? target
    : [target?.x ?? 0, target?.y ?? 0, target?.z ?? 0];
  const upVec =
    up && typeof up.cross === 'function'
      ? up
      : Array.isArray(up)
        ? new Vector(up[0] ?? 0, up[1] ?? 0, up[2] ?? 1)
        : new Vector(0, 0, 1);

  let forwardArr = normalize(subtractVectors(posArr, targetArr));
  if (
    !Number.isFinite(forwardArr[0]) ||
    !Number.isFinite(forwardArr[1]) ||
    !Number.isFinite(forwardArr[2])
  ) {
    forwardArr = [0, 0, 1];
  }
  let zAxis = new Vector(...forwardArr);
  if (zAxis.length() === 0) zAxis = new Vector(0, 0, 1);
  let xAxis = zAxis.cross(upVec).normal();
  if (xAxis.length() === 0) {
    xAxis = new Vector(1, 0, 0);
  }
  const yAxis = zAxis.cross(xAxis).normal();

  const viewMatrix = [
    xAxis.x,
    yAxis.x,
    zAxis.x,
    0,
    xAxis.y,
    yAxis.y,
    zAxis.y,
    0,
    xAxis.z,
    yAxis.z,
    zAxis.z,
    0,
    -(xAxis.x * posArr[0] + xAxis.y * posArr[1] + xAxis.z * posArr[2]),
    -(yAxis.x * posArr[0] + yAxis.y * posArr[1] + yAxis.z * posArr[2]),
    -(zAxis.x * posArr[0] + zAxis.y * posArr[1] + zAxis.z * posArr[2]),
    1,
  ];
  return set(viewMatrix, outMat);
}

/**
 * Canonical 3D world-to-screen projector shared by GLEngine, Hud, and DamagePopupManager.
 * @param {object} renderManager
 * @param {number} wx
 * @param {number} wy
 * @param {number} wz
 * @param {number} viewportW
 * @param {number} viewportH
 * @param {{ useModelMat?: boolean }} [options]
 * @returns {{ x: number, y: number, visible: boolean, behind: boolean }|null}
 */
export function projectWorldToScreen(
  renderManager,
  wx,
  wy,
  wz,
  viewportW,
  viewportH,
  options = {}
) {
  const cam = renderManager?.camera;
  const v = cam?.uViewMat;
  const p = renderManager?.uProjMat;
  if (!renderManager || !v || !p) return null;

  let x = wx;
  let y = wy;
  let z = wz;
  let w = 1;
  if (options.useModelMat && renderManager.uModelMat) {
    const m = renderManager.uModelMat;
    x = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
    y = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
    z = m[2] * wx + m[6] * wy + m[10] * wz + m[14];
    w = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
  }

  const vx = v[0] * x + v[4] * y + v[8] * z + v[12] * w;
  const vy = v[1] * x + v[5] * y + v[9] * z + v[13] * w;
  const vz = v[2] * x + v[6] * y + v[10] * z + v[14] * w;
  const vw = v[3] * x + v[7] * y + v[11] * z + v[15] * w;

  const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
  const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
  const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;

  if (!Number.isFinite(cw) || Math.abs(cw) < 0.0001) {
    return { x: viewportW * 0.5, y: viewportH * 0.5, visible: false, behind: true };
  }
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    x: (ndcX * 0.5 + 0.5) * viewportW,
    y: (0.5 - ndcY * 0.5) * viewportH,
    visible: cw > 0 && ndcX >= -1.4 && ndcX <= 1.4 && ndcY >= -1.4 && ndcY <= 1.4,
    behind: cw < 0,
  };
}
