/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure glTF skeletal pose evaluation, bounds computation, and bone hint lookup.
 */

import { mat4Identity, mat4Multiply, mat4FromTRS, quatSlerp } from './gltfMath.js';

export const MAX_JOINTS = 64;

/**
 * Evaluates a GLTF asset's node world matrices and skin joint matrices at a given
 * animation clip and timestamp. Pure JS (runs in Browser and Node).
 * @param {*} asset - Asset.
 * @param {number} [clipNameOrIndex] - Clip name or index.
 * @param {number} [timeSec] - Time sec.
 * @returns {{ worldMatrices: Array, skinMatrices: any }}
 */
export function evaluateGltfPose(asset, clipNameOrIndex = null, timeSec = 0) {
  const nodeCount = asset.nodes.length;
  const localT = asset.nodes.map(n => [...n.translation]);
  const localR = asset.nodes.map(n => [...n.rotation]);
  const localS = asset.nodes.map(n => [...n.scale]);
  const animTouched = new Uint8Array(nodeCount);

  let clip = null;
  if (typeof clipNameOrIndex === 'number' && clipNameOrIndex >= 0) {
    clip = asset.animations[clipNameOrIndex] || null;
  } else if (typeof clipNameOrIndex === 'string' && clipNameOrIndex) {
    clip = asset.animations.find(a => a.name === clipNameOrIndex) || null;
  }

  if (clip && clip.channels.length > 0) {
    const t = clip.duration > 0 ? ((timeSec % clip.duration) + clip.duration) % clip.duration : 0;
    for (const ch of clip.channels) {
      const { targetNode, path, times, values, interpolation } = ch;
      if (targetNode < 0 || targetNode >= nodeCount) continue;
      animTouched[targetNode] = 1;
      const stride = path === 'rotation' ? 4 : 3;
      const isCubic = interpolation === 'CUBICSPLINE';
      const valBlock = isCubic ? stride * 3 : stride;
      const valOffset = isCubic ? stride : 0;

      let k = 0;
      if (t <= times[0] || times.length === 1) {
        k = 0;
        const off = k * valBlock + valOffset;
        const dst =
          path === 'translation'
            ? localT[targetNode]
            : path === 'scale'
              ? localS[targetNode]
              : localR[targetNode];
        for (let c = 0; c < stride; c++) dst[c] = values[off + c];
      } else if (t >= times[times.length - 1]) {
        k = times.length - 1;
        const off = k * valBlock + valOffset;
        const dst =
          path === 'translation'
            ? localT[targetNode]
            : path === 'scale'
              ? localS[targetNode]
              : localR[targetNode];
        for (let c = 0; c < stride; c++) dst[c] = values[off + c];
      } else {
        // Binary search keyframe bracket
        let lo = 0;
        let hi = times.length - 1;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1;
          if (times[mid] <= t) lo = mid;
          else hi = mid;
        }
        const t0 = times[lo];
        const t1 = times[hi];
        const alpha = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
        const off0 = lo * valBlock + valOffset;
        const off1 = hi * valBlock + valOffset;

        if (interpolation === 'STEP') {
          const dst =
            path === 'translation'
              ? localT[targetNode]
              : path === 'scale'
                ? localS[targetNode]
                : localR[targetNode];
          for (let c = 0; c < stride; c++) dst[c] = values[off0 + c];
        } else if (path === 'rotation') {
          const q0 = [values[off0], values[off0 + 1], values[off0 + 2], values[off0 + 3]];
          const q1 = [values[off1], values[off1 + 1], values[off1 + 2], values[off1 + 3]];
          localR[targetNode] = quatSlerp(q0, q1, alpha);
        } else {
          const dst = path === 'translation' ? localT[targetNode] : localS[targetNode];
          for (let c = 0; c < 3; c++) {
            dst[c] = values[off0 + c] + (values[off1 + c] - values[off0 + c]) * alpha;
          }
        }
      }
    }
  }

  const localMatrices = asset.nodes.map((n, i) => {
    if (n.matrix && !animTouched[i]) return n.matrix;
    return mat4FromTRS(localT[i], localR[i], localS[i]);
  });

  const worldMatrices = new Array(nodeCount);
  const computeWorld = idx => {
    if (worldMatrices[idx]) return worldMatrices[idx];
    const node = asset.nodes[idx];
    if (node.parent >= 0) {
      const parentWorld = computeWorld(node.parent);
      worldMatrices[idx] = mat4Multiply(parentWorld, localMatrices[idx]);
    } else {
      worldMatrices[idx] = localMatrices[idx];
    }
    return worldMatrices[idx];
  };
  for (let i = 0; i < nodeCount; i++) computeWorld(i);

  // Build per-skin joint matrices (packed Float32Array of MAX_JOINTS * 16)
  const skinMatrices = asset.skins.map(skin => {
    const count = Math.min(MAX_JOINTS, skin.joints.length);
    const out = new Float32Array(MAX_JOINTS * 16);
    const tmpIbm = new Float32Array(16);
    const tmpRes = new Float32Array(16);
    for (let j = 0; j < MAX_JOINTS; j++) {
      if (j < count) {
        const jointWorld = worldMatrices[skin.joints[j]] || mat4Identity();
        tmpIbm.set(skin.inverseBindMatrices.subarray(j * 16, (j + 1) * 16));
        mat4Multiply(jointWorld, tmpIbm, tmpRes);
        out.set(tmpRes, j * 16);
      } else {
        out[j * 16] = 1;
        out[j * 16 + 5] = 1;
        out[j * 16 + 10] = 1;
        out[j * 16 + 15] = 1;
      }
    }
    return out;
  });

  return { worldMatrices, skinMatrices };
}

/**
 * Computes asset bounds.
 * @param {*} asset - Asset.
 * @returns {Record<string, any>}
 */
export function computeAssetBounds(asset) {
  const pose = evaluateGltfPose(asset, null, 0);
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (const node of asset.nodes) {
    if (node.mesh == null) continue;
    const mesh = asset.meshes[node.mesh];
    if (!mesh) continue;
    const m = pose.worldMatrices[node.index];
    const skinMat = node.skin != null ? pose.skinMatrices[node.skin] : null;
    for (const prim of mesh.primitives) {
      const pos = prim.positions;
      for (let i = 0; i < prim.vertCount; i++) {
        const vx = pos[i * 3],
          vy = pos[i * 3 + 1],
          vz = pos[i * 3 + 2];
        let wx, wy, wz;
        if (prim.hasSkin && skinMat) {
          wx = 0;
          wy = 0;
          wz = 0;
          for (let k = 0; k < 4; k++) {
            const w = prim.weights[i * 4 + k];
            if (w <= 0) continue;
            const jIdx = Math.min(MAX_JOINTS - 1, Math.max(0, Math.round(prim.joints[i * 4 + k])));
            const o = jIdx * 16;
            wx +=
              (skinMat[o] * vx + skinMat[o + 4] * vy + skinMat[o + 8] * vz + skinMat[o + 12]) * w;
            wy +=
              (skinMat[o + 1] * vx + skinMat[o + 5] * vy + skinMat[o + 9] * vz + skinMat[o + 13]) *
              w;
            wz +=
              (skinMat[o + 2] * vx + skinMat[o + 6] * vy + skinMat[o + 10] * vz + skinMat[o + 14]) *
              w;
          }
        } else {
          wx = m[0] * vx + m[4] * vy + m[8] * vz + m[12];
          wy = m[1] * vx + m[5] * vy + m[9] * vz + m[13];
          wz = m[2] * vx + m[6] * vy + m[10] * vz + m[14];
        }
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
        if (wz > maxZ) maxZ = wz;
      }
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      min: [-0.5, 0, -0.5],
      max: [0.5, 1, 0.5],
      center: [0, 0.5, 0],
      size: [1, 1, 1],
      radius: 0.75,
    };
  }

  const size = [maxX - minX, maxY - minY, maxZ - minZ];
  const center = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
  const radius = Math.max(0.1, Math.hypot(size[0], size[1], size[2]) * 0.5);
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center,
    size,
    radius,
  };
}

/**
 * Computes combined AABB + bounding sphere across multiple bounds objects
 * so modular base + attachments bake with identical locked framing.
 * @param {Array<object>} boundsList
 * @returns {object}
 */
export function mergeBounds(boundsList = []) {
  const valid = (Array.isArray(boundsList) ? boundsList : []).filter(
    b => b && Array.isArray(b.min) && Array.isArray(b.max)
  );
  if (valid.length === 0) {
    return {
      min: [-0.5, 0, -0.5],
      max: [0.5, 1, 0.5],
      center: [0, 0.5, 0],
      size: [1, 1, 1],
      radius: 0.75,
    };
  }
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const b of valid) {
    if (b.min[0] < minX) minX = b.min[0];
    if (b.min[1] < minY) minY = b.min[1];
    if (b.min[2] < minZ) minZ = b.min[2];
    if (b.max[0] > maxX) maxX = b.max[0];
    if (b.max[1] > maxY) maxY = b.max[1];
    if (b.max[2] > maxZ) maxZ = b.max[2];
  }
  const size = [maxX - minX, maxY - minY, maxZ - minZ];
  const center = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
  const radius = Math.max(0.1, Math.hypot(size[0], size[1], size[2]) * 0.5);
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center,
    size,
    radius,
  };
}

const BONE_HINT_PATTERNS = {
  weapon: /(hand[_-]?r|right[_-]?hand|weapon|arm[_-]?r|wrist[_-]?r)/i,
  offhand: /(hand[_-]?l|left[_-]?hand|shield|offhand|arm[_-]?l|wrist[_-]?l)/i,
  hat: /(head|helmet|hat|crown|skull)/i,
  hair: /(head|hair|skull)/i,
  back: /(torso|spine|chest|back|cape|upperbody)/i,
  armor: /(torso|spine|chest|upperbody)/i,
  outfit: /(torso|spine|chest|hips|pelvis)/i,
  accessory: /(torso|head|spine|neck)/i,
};

/**
 * Finds the best matching bone/node index in a parsed GLTF asset for a slot or hint.
 * @param {object} asset
 * @param {string} [hint='weapon']
 * @returns {number} node index or -1
 */
export function findBoneByHint(asset, hint = 'weapon') {
  const nodes = asset?.nodes || [];
  if (nodes.length === 0) return -1;
  const lowerHint = String(hint || '').toLowerCase();
  const exact = nodes.findIndex(n => (n.name || '').toLowerCase() === lowerHint);
  if (exact >= 0) return exact;
  const pat = BONE_HINT_PATTERNS[lowerHint] || new RegExp(lowerHint.replace(/[^a-z0-9]/g, ''), 'i');
  const byPattern = nodes.findIndex(n => pat.test(n.name || ''));
  if (byPattern >= 0) return byPattern;
  return nodes.findIndex(n => /root|armature|hips|body|torso/i.test(n.name || ''));
}
