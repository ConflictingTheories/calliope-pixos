/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  buildViewportCameraMatrices,
  projectWorldToScreenPercent,
} from 'pixospritz-core/engine/core/render/UnifiedWebGLRenderer.js';

const DEG2RAD = Math.PI / 180;

/**
 * Normalizes a 3-element vector; returns fallback if zero-length.
 * @param {[number, number, number]} v
 * @param {[number, number, number]} [fallback=[0, 0, 1]]
 * @returns {[number, number, number]}
 */
function normalize3(v, fallback = [0, 0, 1]) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!Number.isFinite(len) || len < 1e-6) return fallback;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Cross product a x b.
 * @param {[number, number, number]} a
 * @param {[number, number, number]} b
 * @returns {[number, number, number]}
 */
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * Convert CutscenePlayer `baseCamera` state into the canonical `UnifiedWebGLRenderer`
 * camera object (`centerX, centerY, centerZ, distance, angleX, angleY, roll, fov`).
 * @param {Record<string, any>} baseCamera
 * @param {{ x?: number, y?: number, rotate?: number }} [shakeOffset]
 * @param {number} [mapWidth=20]
 * @param {number} [mapHeight=16]
 * @returns {Record<string, any>}
 */
export function buildCutsceneRenderCamera(
  baseCamera = {},
  shakeOffset = { x: 0, y: 0, rotate: 0 },
  mapWidth = 20,
  mapHeight = 16
) {
  const sx = Number(shakeOffset?.x) || 0;
  const sy = Number(shakeOffset?.y) || 0;
  const sr = Number(shakeOffset?.rotate) || 0;

  const centerX = Number.isFinite(baseCamera.focusX)
    ? baseCamera.focusX - sx * 0.04
    : mapWidth / 2 - ((Number(baseCamera.x) || 0) + sx) * 0.04;
  const centerY = Number.isFinite(baseCamera.focusY)
    ? baseCamera.focusY - sy * 0.04
    : mapHeight / 2 - ((Number(baseCamera.y) || 0) + sy) * 0.04;
  const centerZ = Number.isFinite(baseCamera.focusZ) ? baseCamera.focusZ : 0;

  const distance = Number.isFinite(baseCamera.distance)
    ? Math.max(3, baseCamera.distance)
    : Math.max(3, 16.5 / Math.max(0.25, baseCamera.scale || 1));

  // CameraManager._rebuildViewMatrix() rotates by `pitchDeg` directly around +X
  // (5° = high top-down, 42° = standard isometric, 64° = low dramatic).
  // buildViewportCameraMatrices() computes `pitchRad = Math.PI/2 - camera.angleX`,
  // so `angleX` MUST be `(90 - pitchDeg) * DEG2RAD` for 1-to-1 parity with the game!
  const pitchDeg = Math.max(
    5,
    Math.min(82, Number.isFinite(baseCamera.pitch) ? baseCamera.pitch : 42)
  );
  const angleX = (90 - pitchDeg) * DEG2RAD;
  const yawDeg = Number(baseCamera.yaw) || 0;
  const rollDeg = Number(baseCamera.roll ?? baseCamera.rotate ?? 0) + sr;
  const fov = Number.isFinite(baseCamera.fov) ? Math.max(15, Math.min(90, baseCamera.fov)) : 45;

  return {
    centerX,
    centerY,
    centerZ,
    distance,
    angleX,
    angleY: yawDeg * DEG2RAD,
    roll: rollDeg * DEG2RAD,
    fov,
    pitchDeg,
    yawDeg,
    rollDeg,
  };
}

/**
 * Compute world-space 3D geometry of a camera's viewing frustum (eye position,
 * look-at target, near plane quad, focus-plane quad, up-chevron tip, and ground
 * intersection footprint at `z = cam.centerZ`).
 *
 * Uses the exact `buildViewportCameraMatrices` view matrix so the frustum matches
 * the WebGL2 renderer 1-to-1.
 *
 * @param {Record<string, any>} cam - Canonical camera object from `buildCutsceneRenderCamera`
 * @param {number} [aspect=16/9]
 * @returns {{
 *   eye: [number, number, number],
 *   target: [number, number, number],
 *   nearCorners: Array<[number, number, number]>,
 *   farCorners: Array<[number, number, number]>,
 *   groundFootprint: Array<[number, number, number]>,
 *   upTip: [number, number, number],
 *   fov: number,
 *   distance: number,
 * }}
 */
export function computeCameraFrustumWorld(cam, aspect = 16 / 9) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9;
  const w = 640;
  const h = Math.max(64, Math.round(w / safeAspect));
  const { viewMatrix, cameraPos } = buildViewportCameraMatrices(cam, '3D', w, h);

  const eye = [cameraPos[0], cameraPos[1], cameraPos[2]];
  const target = [cam.centerX ?? 8, cam.centerY ?? 8, cam.centerZ ?? 0];

  // Columns of viewMatrix^T (rows of column-major viewMatrix) are camera basis vectors in world space.
  // Because buildViewportCameraMatrices flips projectionMatrix[5] *= -1, world "up on screen"
  // corresponds to -row1 of viewMatrix.
  const right = normalize3([viewMatrix[0], viewMatrix[4], viewMatrix[8]], [1, 0, 0]);
  const forward = normalize3(
    [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]],
    [0, -1, -1]
  );
  // Screen-up vector perpendicular to forward and right
  const upRaw = normalize3([-viewMatrix[1], -viewMatrix[5], -viewMatrix[9]], [0, 0, 1]);
  // Re-orthogonalize up against forward/right
  const orthoRight = normalize3(cross3(forward, upRaw), right);
  const up = normalize3(cross3(orthoRight, forward), upRaw);

  const fovRad = ((cam.fov || 45) * DEG2RAD) / 2;
  const tanHalfY = Math.tan(fovRad);
  const tanHalfX = tanHalfY * safeAspect;

  const dist = Math.max(
    1.5,
    Math.hypot(target[0] - eye[0], target[1] - eye[1], target[2] - eye[2])
  );
  const nearDist = Math.min(1.6, dist * 0.16);
  // Visualize the frustum plane at ~65% of distance to target (or full target distance)
  // so it frames the scene clearly without clipping off-screen in diorama view.
  const farDist = Math.min(dist, Math.max(nearDist + 1.5, dist * 0.72));

  const buildPlaneCorners = d => {
    const halfH = d * tanHalfY;
    const halfW = d * tanHalfX;
    const cx = eye[0] + forward[0] * d;
    const cy = eye[1] + forward[1] * d;
    const cz = eye[2] + forward[2] * d;
    // Order: top-left, top-right, bottom-right, bottom-left
    return [
      [
        cx - orthoRight[0] * halfW + up[0] * halfH,
        cy - orthoRight[1] * halfW + up[1] * halfH,
        cz - orthoRight[2] * halfW + up[2] * halfH,
      ],
      [
        cx + orthoRight[0] * halfW + up[0] * halfH,
        cy + orthoRight[1] * halfW + up[1] * halfH,
        cz + orthoRight[2] * halfW + up[2] * halfH,
      ],
      [
        cx + orthoRight[0] * halfW - up[0] * halfH,
        cy + orthoRight[1] * halfW - up[1] * halfH,
        cz + orthoRight[2] * halfW - up[2] * halfH,
      ],
      [
        cx - orthoRight[0] * halfW - up[0] * halfH,
        cy - orthoRight[1] * halfW - up[1] * halfH,
        cz - orthoRight[2] * halfW - up[2] * halfH,
      ],
    ];
  };

  const nearCorners = buildPlaneCorners(nearDist);
  const farCorners = buildPlaneCorners(farDist);

  // Intersect each frustum corner ray with ground plane z = target[2] (clamped to max 2.4 * dist)
  const groundZ = target[2];
  const maxRayT = dist * 2.4;
  const groundFootprint = farCorners.map(corner => {
    const dir = normalize3([corner[0] - eye[0], corner[1] - eye[1], corner[2] - eye[2]]);
    let t = dist;
    if (Math.abs(dir[2]) > 0.04) {
      const hitT = (groundZ - eye[2]) / dir[2];
      if (hitT > 0.5) t = Math.min(maxRayT, hitT);
    }
    return [eye[0] + dir[0] * t, eye[1] + dir[1] * t, groundZ];
  });

  // Small chevron tip above top-center of far plane to indicate camera "UP" orientation
  const topMid = [
    (farCorners[0][0] + farCorners[1][0]) * 0.5,
    (farCorners[0][1] + farCorners[1][1]) * 0.5,
    (farCorners[0][2] + farCorners[1][2]) * 0.5,
  ];
  const upArrowLen = farDist * tanHalfY * 0.22;
  const upTip = [
    topMid[0] + up[0] * upArrowLen,
    topMid[1] + up[1] * upArrowLen,
    topMid[2] + up[2] * upArrowLen,
  ];

  return {
    eye,
    target,
    nearCorners,
    farCorners,
    groundFootprint,
    upTip,
    fov: cam.fov || 45,
    distance: dist,
  };
}

/**
 * Project a world-space frustum through a viewer (Diorama) camera's projection & view matrices
 * into SVG percentage coordinates [0..100].
 *
 * @param {ReturnType<typeof computeCameraFrustumWorld>} frustum
 * @param {Float32Array|number[]} viewerProjectionMatrix
 * @param {Float32Array|number[]} viewerViewMatrix
 * @returns {{
 *   eye: { x: number, y: number, visible: boolean }|null,
 *   target: { x: number, y: number, visible: boolean }|null,
 *   nearCorners: Array<{ x: number, y: number, visible: boolean }|null>,
 *   farCorners: Array<{ x: number, y: number, visible: boolean }|null>,
 *   groundFootprint: Array<{ x: number, y: number, visible: boolean }|null>,
 *   upTip: { x: number, y: number, visible: boolean }|null,
 * }|null}
 */
export function projectFrustumToStage(frustum, viewerProjectionMatrix, viewerViewMatrix) {
  if (!frustum || !viewerProjectionMatrix || !viewerViewMatrix) return null;
  const proj = pt =>
    projectWorldToScreenPercent(pt[0], pt[1], pt[2], viewerProjectionMatrix, viewerViewMatrix);

  return {
    eye: proj(frustum.eye),
    target: proj(frustum.target),
    nearCorners: frustum.nearCorners.map(proj),
    farCorners: frustum.farCorners.map(proj),
    groundFootprint: frustum.groundFootprint.map(proj),
    upTip: proj(frustum.upTip),
  };
}
