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

import {
  quatFromEulerDeg,
  mat4Identity,
  mat4Multiply,
  mat4FromTRS,
  mat4Perspective,
  mat4LookAt,
  quatSlerp,
} from './gltfMath.js';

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

export const MAX_JOINTS = 64;

// ---------------------------------------------------------------------------
// Pure GLB / GLTF 2.0 Parser (Works in Browser & Node.js)
// ---------------------------------------------------------------------------

/**
 * Decodes base64 to bytes.
 * @param {*} b64 - B64.
 * @returns {Uint8Array}
 */
function decodeBase64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Decodes data uri bytes.
 * @param {string} uri - Uri.
 * @returns {Uint8Array|Float32Array|null}
 */
function decodeDataUriBytes(uri) {
  const comma = uri.indexOf(',');
  if (comma < 0) return null;
  const header = uri.slice(0, comma);
  const payload = uri.slice(comma + 1);
  if (header.includes(';base64')) {
    return decodeBase64ToBytes(payload);
  }
  return new TextEncoder().encode(decodeURIComponent(payload));
}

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
 * Parses a Wavefront .mtl material library string into a map of material defs.
 * @param {string} mtlText - Mtl text.
 * @returns {Record<string, any>}
 */
function parseMtlText(mtlText) {
  const materials = {};
  if (typeof mtlText !== 'string' || !mtlText.trim()) return materials;
  let current = null;
  for (const raw of mtlText.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'newmtl') {
      current = parts.slice(1).join(' ');
      materials[current] = { kd: [0.85, 0.85, 0.85], d: 1.0, mapKd: null };
    } else if (current) {
      if (parts[0] === 'Kd') {
        const vals = parts.slice(1).map(Number);
        if (vals.length >= 3 && vals.every(Number.isFinite)) {
          materials[current].kd = [vals[0], vals[1], vals[2]];
        }
      } else if (parts[0] === 'd') {
        const v = Number(parts[1]);
        if (Number.isFinite(v)) materials[current].d = v;
      } else if (parts[0] === 'map_Kd') {
        materials[current].mapKd = parts.slice(1).join(' ').replace(/\\/g, '/');
      }
    }
  }
  return materials;
}

/**
 * Parses a Wavefront .obj text (with optional .mtl text and pre-resolved
 * textures map `{ [uriOrBasename]: dataUriOrBytes }`) into the exact same
 * normalized asset structure as `parseGltfAsset`, so WebGL2 viewing,
 * orbit/zoom, wireframe, and 2.5HD sprite baking work identically for
 * .obj/.mtl, .glb, and .gltf.
 * @param {string} objText - OBJ text.
 * @param {string} [mtlText] - Mtl text.
 * @param {Object} [texturesMap] - Textures map.
 * @returns {Record<string, any>}
 */
export function parseObjAsset(objText, mtlText = '', texturesMap = {}) {
  if (typeof objText !== 'string' || !objText.trim()) {
    throw new Error('OBJ content is empty');
  }
  const mtlMats = parseMtlText(mtlText);
  const srcPos = [];
  const srcUv = [];
  const srcNorm = [];

  const groups = new Map();
  let currentMat = 'default';
  const getGroup = matName => {
    let g = groups.get(matName);
    if (!g) {
      g = { positions: [], normals: [], uvs: [] };
      groups.set(matName, g);
    }
    return g;
  };

  for (const raw of objText.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === 'v' && parts.length >= 4) {
      srcPos.push(parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0);
    } else if (cmd === 'vt' && parts.length >= 3) {
      // Flip V from OBJ bottom-up to GLTF top-down convention
      srcUv.push(parseFloat(parts[1]) || 0, 1.0 - (parseFloat(parts[2]) || 0));
    } else if (cmd === 'vn' && parts.length >= 4) {
      srcNorm.push(parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0, parseFloat(parts[3]) || 0);
    } else if (cmd === 'usemtl') {
      currentMat = parts.slice(1).join(' ') || 'default';
    } else if (cmd === 'f' && parts.length >= 4) {
      const grp = getGroup(currentMat);
      const verts = parts.slice(1).map(tok => {
        const seg = tok.split('/');
        return {
          v: seg[0] ? parseInt(seg[0], 10) : 0,
          vt: seg[1] ? parseInt(seg[1], 10) : 0,
          vn: seg[2] ? parseInt(seg[2], 10) : 0,
        };
      });
      const vCount = srcPos.length / 3;
      const vtCount = srcUv.length / 2;
      const vnCount = srcNorm.length / 3;

      for (let i = 1; i + 1 < verts.length; i++) {
        const tri = [verts[0], verts[i], verts[i + 1]];
        const triPos = tri.map(f => {
          const idx = f.v > 0 ? f.v - 1 : vCount + f.v;
          return idx >= 0 && idx < vCount
            ? [srcPos[idx * 3], srcPos[idx * 3 + 1], srcPos[idx * 3 + 2]]
            : [0, 0, 0];
        });
        const needFlat = tri.every(f => !f.vn);
        let fn = [0, 1, 0];
        if (needFlat) {
          const e1x = triPos[1][0] - triPos[0][0],
            e1y = triPos[1][1] - triPos[0][1],
            e1z = triPos[1][2] - triPos[0][2];
          const e2x = triPos[2][0] - triPos[0][0],
            e2y = triPos[2][1] - triPos[0][1],
            e2z = triPos[2][2] - triPos[0][2];
          const nx = e1y * e2z - e1z * e2y;
          const ny = e1z * e2x - e1x * e2z;
          const nz = e1x * e2y - e1y * e2x;
          const len = Math.hypot(nx, ny, nz) || 1;
          fn = [nx / len, ny / len, nz / len];
        }
        for (let k = 0; k < 3; k++) {
          grp.positions.push(triPos[k][0], triPos[k][1], triPos[k][2]);
          const f = tri[k];
          if (f.vt) {
            const idx = f.vt > 0 ? f.vt - 1 : vtCount + f.vt;
            if (idx >= 0 && idx < vtCount) grp.uvs.push(srcUv[idx * 2], srcUv[idx * 2 + 1]);
            else grp.uvs.push(0, 0);
          } else {
            grp.uvs.push(0, 0);
          }
          if (f.vn) {
            const idx = f.vn > 0 ? f.vn - 1 : vnCount + f.vn;
            if (idx >= 0 && idx < vnCount) {
              grp.normals.push(srcNorm[idx * 3], srcNorm[idx * 3 + 1], srcNorm[idx * 3 + 2]);
            } else {
              grp.normals.push(fn[0], fn[1], fn[2]);
            }
          } else {
            grp.normals.push(fn[0], fn[1], fn[2]);
          }
        }
      }
    }
  }

  const materials = [];
  const images = [];
  const externalTextures = [];
  const imageIndexByUri = new Map();
  const primitives = [];

  const resolveTexBytes = uri => {
    if (!texturesMap || !uri) return null;
    const base = uri.split('/').pop();
    const hit = texturesMap[uri] || texturesMap[base] || null;
    if (!hit) return null;
    if (typeof hit === 'string' && hit.startsWith('data:')) return decodeDataUriBytes(hit);
    if (ArrayBuffer.isView(hit)) return new Uint8Array(hit.buffer, hit.byteOffset, hit.byteLength);
    return null;
  };

  for (const [matName, grp] of groups.entries()) {
    if (grp.positions.length === 0) continue;
    const mtl = mtlMats[matName] || null;
    let imageIndex = null;
    if (mtl?.mapKd) {
      if (imageIndexByUri.has(mtl.mapKd)) {
        imageIndex = imageIndexByUri.get(mtl.mapKd);
      } else {
        const bytes = resolveTexBytes(mtl.mapKd);
        imageIndex = images.length;
        imageIndexByUri.set(mtl.mapKd, imageIndex);
        images.push({
          index: imageIndex,
          name: mtl.mapKd,
          mimeType: /\.jpe?g$/i.test(mtl.mapKd) ? 'image/jpeg' : 'image/png',
          bytes,
          externalUri: bytes ? null : mtl.mapKd,
        });
        if (!bytes && !externalTextures.includes(mtl.mapKd)) {
          externalTextures.push(mtl.mapKd);
        }
      }
    } else if (Object.keys(texturesMap || {}).length > 0 && images.length === 0) {
      const [firstKey] = Object.keys(texturesMap);
      const bytes = resolveTexBytes(firstKey);
      if (bytes) {
        imageIndex = 0;
        images.push({
          index: 0,
          name: firstKey,
          mimeType: /\.jpe?g$/i.test(firstKey) ? 'image/jpeg' : 'image/png',
          bytes,
          externalUri: null,
        });
      }
    }

    const materialIndex = materials.length;
    const kd = mtl?.kd || [0.88, 0.88, 0.9];
    materials.push({
      index: materialIndex,
      name: matName,
      baseColorFactor: [kd[0], kd[1], kd[2], mtl?.d ?? 1.0],
      imageIndex,
      doubleSided: false,
      alphaMode: 'OPAQUE',
      alphaCutoff: 0.5,
    });

    primitives.push({
      positions: new Float32Array(grp.positions),
      normals: new Float32Array(grp.normals),
      uvs: new Float32Array(grp.uvs),
      joints: null,
      weights: null,
      colors: null,
      indices: null,
      vertCount: grp.positions.length / 3,
      hasSkin: false,
      materialIndex,
    });
  }

  // Ensure at least one image slot exists so attachExternalTexture works even without MTL
  if (images.length === 0 && materials.length > 0) {
    images.push({
      index: 0,
      name: 'colormap.png',
      mimeType: 'image/png',
      bytes: null,
      externalUri: 'colormap.png',
    });
  }
  if (images.length > 0) {
    for (const m of materials) {
      if (m.imageIndex == null) m.imageIndex = 0;
    }
  }

  const asset = {
    format: 'obj',
    nodes: [
      {
        index: 0,
        name: 'OBJ_Root',
        parent: -1,
        children: [],
        mesh: 0,
        skin: null,
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
        matrix: null,
      },
    ],
    rootNodes: [0],
    meshes: [{ index: 0, name: 'OBJ_Mesh', primitives }],
    materials,
    images,
    skins: [],
    animations: [],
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
function computeAssetBounds(asset) {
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

