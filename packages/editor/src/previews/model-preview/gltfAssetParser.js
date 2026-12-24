/*
 * ---------------------------------------------------------------
 *     PixoSpritz – Editor – Offline WebGL2 GLB / GLTF 2.0 Renderer
 * ---------------------------------------------------------------
 * Self-contained, zero-dependency GLTF 2.0 / GLB parser, skeletal
 * animation evaluator, and WebGL2 skinned-mesh renderer.
 *
 * Designed to run 100% offline inside the PixoSpritz Editor IDE
 * (and with pure parsing/pose math testable in Node.js):
 *  - Binary GLB v2 + JSON GLTF 2.0 parsing
 *  - Embedded bufferView / data-URI textures + external texture attachment
 *  - Skeletal skinning (JOINTS_0, WEIGHTS_0, inverseBindMatrices)
 *  - Keyframe animation playback (translation, rotation slerp, scale)
 *  - Auto-fit turntable camera matching PixoSpritz 4/8-direction angles
 *  - Transparent alpha rendering for crisp 2.5HD sprite baking
 */

import { mat4Identity } from './gltfMath.js';
import {
  MAX_JOINTS,
  computeAssetBounds,
  evaluateGltfPose,
  mergeBounds,
  findBoneByHint,
} from './gltfPoseAndBounds.js';
import { decodeDataUriBytes, parseObjAsset } from './objAssetParser.js';

export { MAX_JOINTS, parseObjAsset, evaluateGltfPose, mergeBounds, findBoneByHint };

const COMPONENT_TYPED_ARRAY = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

const COMPONENT_BYTE_SIZE = {
  5120: 1,
  5121: 1,
  5122: 2,
  5123: 2,
  5125: 4,
  5126: 4,
};

const TYPE_NUM_COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

// ---------------------------------------------------------------------------
// Pure GLB / GLTF 2.0 Parser (Works in Browser & Node.js)
// ---------------------------------------------------------------------------

/**
 * Reads accessor.
 * @param {Record<string, any>} json - JSON.
 * @param {Array<Uint8Array|null>} buffers - Buffers.
 * @param {number} accessorIndex - Accessor index.
 * @returns {TypedCtor|null}
 */
function readAccessor(json, buffers, accessorIndex) {
  const acc = json.accessors?.[accessorIndex];
  if (!acc) return null;
  const numComp = TYPE_NUM_COMPONENTS[acc.type] || 1;
  const count = acc.count || 0;
  const compSize = COMPONENT_BYTE_SIZE[acc.componentType] || 4;
  const TypedCtor = COMPONENT_TYPED_ARRAY[acc.componentType] || Float32Array;

  if (acc.bufferView == null) {
    return new TypedCtor(count * numComp);
  }
  const bv = json.bufferViews?.[acc.bufferView];
  if (!bv) return new TypedCtor(count * numComp);
  const bufBytes = buffers[bv.buffer || 0];
  if (!bufBytes) return new TypedCtor(count * numComp);

  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const elemBytes = numComp * compSize;
  const stride = bv.byteStride || elemBytes;

  if (stride === elemBytes && (bufBytes.byteOffset + baseOffset) % compSize === 0) {
    return new TypedCtor(bufBytes.buffer, bufBytes.byteOffset + baseOffset, count * numComp);
  }

  // Strided or unaligned read via DataView
  const view = new DataView(bufBytes.buffer, bufBytes.byteOffset, bufBytes.byteLength);
  const out = new TypedCtor(count * numComp);
  for (let i = 0; i < count; i++) {
    const rowOff = baseOffset + i * stride;
    for (let c = 0; c < numComp; c++) {
      const off = rowOff + c * compSize;
      let val = 0;
      switch (acc.componentType) {
        case 5120:
          val = view.getInt8(off);
          break;
        case 5121:
          val = view.getUint8(off);
          break;
        case 5122:
          val = view.getInt16(off, true);
          break;
        case 5123:
          val = view.getUint16(off, true);
          break;
        case 5125:
          val = view.getUint32(off, true);
          break;
        case 5126:
        default:
          val = view.getFloat32(off, true);
          break;
      }
      out[i * numComp + c] = val;
    }
  }
  return out;
}

/**
 * @param {Record<string, any>} json - JSON.
 * @param {Array<Uint8Array|null>} buffers - Buffers.
 * @param {number} accessorIndex - Accessor index.
 * @returns {Uint8Array|Float32Array|null}
 */
function accessorToFloat32(json, buffers, accessorIndex) {
  const raw = readAccessor(json, buffers, accessorIndex);
  if (!raw) return null;
  if (raw instanceof Float32Array) return raw;
  const acc = json.accessors[accessorIndex];
  const out = new Float32Array(raw.length);
  let scale = 1;
  if (acc?.normalized) {
    if (acc.componentType === 5121) scale = 1 / 255;
    else if (acc.componentType === 5123) scale = 1 / 65535;
    else if (acc.componentType === 5120) scale = 1 / 127;
    else if (acc.componentType === 5122) scale = 1 / 32767;
  }
  for (let i = 0; i < raw.length; i++) out[i] = raw[i] * scale;
  return out;
}

/**
 * Computes flat normals.
 * @param {*} positions - Positions.
 * @param {number[]} indices - Indices.
 * @returns {Float32Array}
 */
function computeFlatNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  const triCount = indices ? indices.length / 3 : positions.length / 9;
  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const ax = positions[i0 * 3],
      ay = positions[i0 * 3 + 1],
      az = positions[i0 * 3 + 2];
    const bx = positions[i1 * 3],
      by = positions[i1 * 3 + 1],
      bz = positions[i1 * 3 + 2];
    const cx = positions[i2 * 3],
      cy = positions[i2 * 3 + 1],
      cz = positions[i2 * 3 + 2];
    const e1x = bx - ax,
      e1y = by - ay,
      e1z = bz - az;
    const e2x = cx - ax,
      e2y = cy - ay,
      e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    for (const idx of [i0, i1, i2]) {
      normals[idx * 3] += nx;
      normals[idx * 3 + 1] += ny;
      normals[idx * 3 + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len;
    normals[i + 1] /= len;
    normals[i + 2] /= len;
  }
  return normals;
}

/**
 * Parses a GLB binary or GLTF JSON asset into a structured scene object
 * ready for skeletal evaluation and WebGL2 rendering.
 *
 * @param {ArrayBuffer|Uint8Array|string} source - Raw bytes or data URI
 * @returns {object} Parsed GLTF asset
 */
export function parseGltfAsset(source) {
  let bytes;
  if (typeof source === 'string') {
    if (source.startsWith('data:')) {
      bytes = decodeDataUriBytes(source);
    } else {
      bytes = new TextEncoder().encode(source);
    }
  } else if (ArrayBuffer.isView(source)) {
    bytes = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  } else if (
    source instanceof ArrayBuffer ||
    Object.prototype.toString.call(source) === '[object ArrayBuffer]'
  ) {
    bytes = new Uint8Array(source);
  } else {
    throw new Error('Unsupported GLTF/GLB input source');
  }

  if (!bytes || bytes.length < 12) {
    throw new Error('GLTF/GLB file is empty or truncated');
  }

  let json = null;
  let binChunk = null;

  // Detect GLB binary header: magic 'glTF' (0x46546C67)
  const isGlb = bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;

  if (isGlb) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const chunkLen = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      offset += 8;
      if (offset + chunkLen > bytes.length) break;
      if (chunkType === 0x4e4f534a) {
        const jsonText = new TextDecoder().decode(bytes.subarray(offset, offset + chunkLen));
        json = JSON.parse(jsonText);
      } else if (chunkType === 0x004e4942) {
        binChunk = bytes.subarray(offset, offset + chunkLen);
      }
      offset += chunkLen;
    }
  } else {
    const jsonText = new TextDecoder().decode(bytes);
    json = JSON.parse(jsonText);
  }

  if (!json || typeof json !== 'object') {
    throw new Error('Could not parse GLTF JSON structure');
  }

  // Decode buffers
  const buffers = (json.buffers || []).map((buf, idx) => {
    if (idx === 0 && binChunk && !buf.uri) return binChunk;
    if (typeof buf.uri === 'string' && buf.uri.startsWith('data:')) {
      return decodeDataUriBytes(buf.uri);
    }
    return idx === 0 ? binChunk : null;
  });

  // Decode images & record external texture references
  const externalTextures = [];
  const images = (json.images || []).map((img, index) => {
    let imgBytes = null;
    let externalUri = null;
    if (img.bufferView != null) {
      const bv = json.bufferViews?.[img.bufferView];
      const buf = bv ? buffers[bv.buffer || 0] : null;
      if (bv && buf) {
        const start = bv.byteOffset || 0;
        imgBytes = buf.subarray(start, start + bv.byteLength);
      }
    } else if (typeof img.uri === 'string') {
      if (img.uri.startsWith('data:')) {
        imgBytes = decodeDataUriBytes(img.uri);
      } else {
        externalUri = img.uri;
        if (!externalTextures.includes(img.uri)) externalTextures.push(img.uri);
      }
    }
    return {
      index,
      name: img.name || img.uri || `image_${index}`,
      mimeType: img.mimeType || 'image/png',
      bytes: imgBytes,
      externalUri,
    };
  });

  const textures = (json.textures || []).map(t => ({
    source: t.source ?? null,
    sampler: t.sampler ?? null,
  }));

  const materials = (json.materials || []).map((m, idx) => {
    const pbr = m.pbrMetallicRoughness || {};
    const texIdx = pbr.baseColorTexture?.index ?? null;
    const imageIndex = texIdx != null ? (textures[texIdx]?.source ?? null) : null;
    return {
      index: idx,
      name: m.name || `Material_${idx}`,
      baseColorFactor: Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor : [1, 1, 1, 1],
      imageIndex,
      doubleSided: Boolean(m.doubleSided),
      alphaMode: m.alphaMode || 'OPAQUE',
      alphaCutoff: m.alphaCutoff ?? 0.5,
    };
  });

  // Decode meshes
  const meshes = (json.meshes || []).map((mesh, meshIndex) => {
    const primitives = (mesh.primitives || [])
      .filter(p => (p.mode ?? 4) === 4 && p.attributes?.POSITION != null)
      .map(prim => {
        const positions = accessorToFloat32(json, buffers, prim.attributes.POSITION);
        const vertCount = positions ? positions.length / 3 : 0;
        let indices = prim.indices != null ? readAccessor(json, buffers, prim.indices) : null;
        if (indices && !(indices instanceof Uint16Array) && !(indices instanceof Uint32Array)) {
          indices = new Uint16Array(indices);
        }
        const normals =
          prim.attributes.NORMAL != null
            ? accessorToFloat32(json, buffers, prim.attributes.NORMAL)
            : computeFlatNormals(positions, indices);
        const uvs =
          prim.attributes.TEXCOORD_0 != null
            ? accessorToFloat32(json, buffers, prim.attributes.TEXCOORD_0)
            : new Float32Array(vertCount * 2);

        const rawJoints =
          prim.attributes.JOINTS_0 != null
            ? readAccessor(json, buffers, prim.attributes.JOINTS_0)
            : null;
        const joints = rawJoints ? Float32Array.from(rawJoints) : null;
        const weights =
          prim.attributes.WEIGHTS_0 != null
            ? accessorToFloat32(json, buffers, prim.attributes.WEIGHTS_0)
            : null;

        let colors = null;
        if (prim.attributes.COLOR_0 != null) {
          const rawCol = accessorToFloat32(json, buffers, prim.attributes.COLOR_0);
          const colType = json.accessors[prim.attributes.COLOR_0]?.type;
          if (rawCol) {
            if (colType === 'VEC4') {
              colors = rawCol;
            } else if (colType === 'VEC3') {
              colors = new Float32Array(vertCount * 4);
              for (let i = 0; i < vertCount; i++) {
                colors[i * 4] = rawCol[i * 3];
                colors[i * 4 + 1] = rawCol[i * 3 + 1];
                colors[i * 4 + 2] = rawCol[i * 3 + 2];
                colors[i * 4 + 3] = 1;
              }
            }
          }
        }

        return {
          positions,
          normals,
          uvs,
          joints,
          weights,
          colors,
          indices,
          vertCount,
          hasSkin: Boolean(joints && weights),
          materialIndex: prim.material ?? -1,
        };
      });
    return {
      index: meshIndex,
      name: mesh.name || `Mesh_${meshIndex}`,
      primitives,
    };
  });

  // Decode nodes + parent links
  const rawNodes = json.nodes || [];
  const parentMap = new Int32Array(rawNodes.length).fill(-1);
  rawNodes.forEach((n, idx) => {
    for (const c of n.children || []) {
      if (c >= 0 && c < rawNodes.length) parentMap[c] = idx;
    }
  });
  const nodes = rawNodes.map((n, index) => ({
    index,
    name: n.name || `Node_${index}`,
    parent: parentMap[index],
    children: Array.isArray(n.children) ? [...n.children] : [],
    mesh: n.mesh ?? null,
    skin: n.skin ?? null,
    translation: Array.isArray(n.translation) ? [...n.translation] : [0, 0, 0],
    rotation: Array.isArray(n.rotation) ? [...n.rotation] : [0, 0, 0, 1],
    scale: Array.isArray(n.scale) ? [...n.scale] : [1, 1, 1],
    matrix: Array.isArray(n.matrix) ? new Float32Array(n.matrix) : null,
  }));

  // Decode skins
  const skins = (json.skins || []).map((skin, index) => {
    const joints = Array.isArray(skin.joints) ? [...skin.joints] : [];
    const ibm =
      skin.inverseBindMatrices != null
        ? accessorToFloat32(json, buffers, skin.inverseBindMatrices)
        : null;
    const inverseBindMatrices = new Float32Array(joints.length * 16);
    for (let j = 0; j < joints.length; j++) {
      if (ibm && (j + 1) * 16 <= ibm.length) {
        inverseBindMatrices.set(ibm.subarray(j * 16, (j + 1) * 16), j * 16);
      } else {
        inverseBindMatrices.set(mat4Identity(), j * 16);
      }
    }
    return {
      index,
      name: skin.name || `Skin_${index}`,
      joints,
      inverseBindMatrices,
    };
  });

  // Decode animations
  const animations = (json.animations || []).map((anim, index) => {
    const samplers = anim.samplers || [];
    let duration = 0;
    const channels = [];
    for (const ch of anim.channels || []) {
      if (ch.target?.node == null || !ch.target?.path) continue;
      if (!['translation', 'rotation', 'scale'].includes(ch.target.path)) continue;
      const sampler = samplers[ch.sampler];
      if (!sampler) continue;
      const times = accessorToFloat32(json, buffers, sampler.input);
      const values = accessorToFloat32(json, buffers, sampler.output);
      if (!times || !values || times.length === 0) continue;
      const lastTime = times[times.length - 1];
      if (lastTime > duration) duration = lastTime;
      channels.push({
        targetNode: ch.target.node,
        path: ch.target.path,
        interpolation: sampler.interpolation || 'LINEAR',
        times,
        values,
      });
    }
    return {
      index,
      name: anim.name || `Clip_${index + 1}`,
      duration,
      channels,
    };
  });

  const sceneIdx = json.scene ?? 0;
  const rootNodes =
    json.scenes?.[sceneIdx]?.nodes || nodes.filter(n => n.parent === -1).map(n => n.index);

  const asset = {
    nodes,
    rootNodes,
    meshes,
    materials,
    images,
    skins,
    animations,
    externalTextures,
    bounds: null,
  };

  asset.bounds = computeAssetBounds(asset);
  return asset;
}

/**
 * Unified 3D model parser supporting .glb, .gltf, and .obj (+ optional .mtl & textures).
 * @param {string} source - Source.
 * @param {Object} [options] - Options.
 */
export function parse3DModelAsset(source, options = {}) {
  const { fileName = '', mtlText = '', textures = {} } = options;
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.obj')) {
    const text =
      typeof source === 'string'
        ? source
        : new TextDecoder().decode(
            ArrayBuffer.isView(source)
              ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
              : new Uint8Array(source)
          );
    return parseObjAsset(text, mtlText, textures);
  }
  if (
    typeof source === 'string' &&
    !source.startsWith('data:') &&
    !source.trim().startsWith('{') &&
    /(^|\n)\s*(v\s|vt\s|vn\s|f\s|mtllib|usemtl)/i.test(source.slice(0, 4096))
  ) {
    return parseObjAsset(source, mtlText, textures);
  }
  const asset = parseGltfAsset(source);
  asset.format = lower.endsWith('.gltf') ? 'gltf' : 'glb';
  return asset;
}
