/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * ViewportCamera — Canonical camera projection/view matrix construction and
 * world-to-screen projection shared between the runtime engine and Studio viewport.
 */

import {
  create,
  perspective,
  ortho,
  lookAt,
  translate,
  rotate,
  mul,
} from '../../../utils/math/matrix4.js';

const MIN_PITCH_RAD = (5 * Math.PI) / 180;
const MAX_PITCH_RAD = (82 * Math.PI) / 180;
const DEFAULT_PITCH_RAD = (42 * Math.PI) / 180;

/**
 * Build canonical camera projection/view matrices and world-space eye position
 * matching `RenderManager.initProjection()` + `CameraManager._rebuildViewMatrix()`.
 *
 * Coordinate convention (identical across Console, Studio Preview, and Map Viewport):
 *  - World +X projects RIGHT, +Y (increasing map row) projects DOWN (row 0 at top),
 *    and +Z (elevation) projects UP.
 *  - 3D mode applies PixoSpritz's clip-Y flip (`projectionMatrix[5] *= -1`) with
 *    `T(0, 0, -distance) * Rx(pitch) * Rz(yaw) * T(-center)` so nothing is mirrored.
 *  - `camera.angleX` is elevation above ground (radians); `pitch = pi/2 - angleX`.
 *  - `camera.angleY` is yaw around +Z (radians; 0 = facing North toward row 0).
 *
 * @param {Record<string, any>} camera
 * @param {'2D'|'3D'|string} viewMode
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @returns {{ projectionMatrix: Float32Array, viewMatrix: Float32Array, cameraPos: [number, number, number], aspect: number }}
 */
export function buildViewportCameraMatrices(camera, viewMode, viewportWidth, viewportHeight) {
  const aspect = viewportWidth && viewportHeight ? viewportWidth / viewportHeight : 1;
  const centerX = Number.isFinite(camera?.centerX) ? camera.centerX : 8;
  const centerY = Number.isFinite(camera?.centerY) ? camera.centerY : 8;
  const centerZ = Number.isFinite(camera?.centerZ) ? camera.centerZ : 0;
  const distance = Number.isFinite(camera?.distance) ? Math.max(0.5, camera.distance) : 20;

  if (viewMode === '2D') {
    const size = distance * 0.5;
    const projectionMatrix = ortho(-size * aspect, size * aspect, size, -size, 0.1, 1000.0);
    const camZ = 200;
    const viewMatrix = lookAt([centerX, centerY, camZ], [centerX, centerY, 0], [0, 1, 0]);
    return {
      projectionMatrix,
      viewMatrix,
      cameraPos: [centerX, centerY, camZ],
      aspect,
    };
  }

  const fovDeg = Number.isFinite(camera?.fov) ? camera.fov : 45;
  const projectionMatrix = perspective((fovDeg * Math.PI) / 180, aspect, 0.1, 1000.0);
  // Canonical PixoSpritz clip-Y flip matching RenderManager.initProjection()
  projectionMatrix[5] *= -1;

  const rawPitch = Number.isFinite(camera?.angleX)
    ? Math.PI / 2 - camera.angleX
    : DEFAULT_PITCH_RAD;
  const pitchRad = Math.max(MIN_PITCH_RAD, Math.min(MAX_PITCH_RAD, rawPitch));
  const yawRad = Number.isFinite(camera?.angleY) ? camera.angleY : 0;
  const rollRad = Number.isFinite(camera?.roll) ? camera.roll : 0;

  const viewMatrix = create();
  if (Math.abs(rollRad) > 1e-6) {
    rotate(viewMatrix, viewMatrix, rollRad, [0, 0, 1]);
  }
  translate(viewMatrix, viewMatrix, [0, 0, -distance]);
  rotate(viewMatrix, viewMatrix, pitchRad, [1, 0, 0]);
  rotate(viewMatrix, viewMatrix, yawRad, [0, 0, 1]);
  translate(viewMatrix, viewMatrix, [-centerX, -centerY, -centerZ]);

  const camX = centerX + viewMatrix[2] * distance;
  const camY = centerY + viewMatrix[6] * distance;
  const camZ = centerZ + viewMatrix[10] * distance;

  return {
    projectionMatrix,
    viewMatrix,
    cameraPos: [camX, camY, camZ],
    aspect,
  };
}

/**
 * Project a 3D world-space coordinate `(wx, wy, wz)` through `projectionMatrix * viewMatrix`
 * into viewport percentage coordinates `{ x: [0..100], y: [0..100], visible: boolean }`.
 * @param {number} wx
 * @param {number} wy
 * @param {number} wz
 * @param {Float32Array|number[]} projectionMatrix
 * @param {Float32Array|number[]} viewMatrix
 * @returns {{ x: number, y: number, visible: boolean }|null}
 */
export function projectWorldToScreenPercent(wx, wy, wz, projectionMatrix, viewMatrix) {
  if (!projectionMatrix || !viewMatrix) return null;
  const vp = mul(projectionMatrix, viewMatrix);
  const cx = wx * vp[0] + wy * vp[4] + wz * vp[8] + vp[12];
  const cy = wx * vp[1] + wy * vp[5] + wz * vp[9] + vp[13];
  const cz = wx * vp[2] + wy * vp[6] + wz * vp[10] + vp[14];
  const cw = wx * vp[3] + wy * vp[7] + wz * vp[11] + vp[15];
  if (!Number.isFinite(cw) || Math.abs(cw) < 1e-5) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  return {
    x: (ndcX * 0.5 + 0.5) * 100,
    y: (0.5 - ndcY * 0.5) * 100,
    visible: cw > 0 && ndcZ >= -1.1 && ndcZ <= 1.1,
  };
}
