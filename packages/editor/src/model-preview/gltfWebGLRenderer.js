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
 *  - Transparent alpha rendering for crisp HD-2D sprite baking
 */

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

const MAX_JOINTS = 64;

function quatFromEulerDeg(deg = [0, 0, 0]) {
  const rx = ((Number(deg[0]) || 0) * Math.PI) / 360;
  const ry = ((Number(deg[1]) || 0) * Math.PI) / 360;
  const rz = ((Number(deg[2]) || 0) * Math.PI) / 360;
  const sx = Math.sin(rx),
    cx = Math.cos(rx);
  const sy = Math.sin(ry),
    cy = Math.cos(ry);
  const sz = Math.sin(rz),
    cz = Math.cos(rz);
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ];
}

// ---------------------------------------------------------------------------
// Minimal 4x4 Column-Major Matrix & Quaternion Math (GLTF / WebGL convention)
// ---------------------------------------------------------------------------

function mat4Identity(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

function mat4Multiply(a, b, out = new Float32Array(16)) {
  const a00 = a[0],
    a01 = a[1],
    a02 = a[2],
    a03 = a[3];
  const a10 = a[4],
    a11 = a[5],
    a12 = a[6],
    a13 = a[7];
  const a20 = a[8],
    a21 = a[9],
    a22 = a[10],
    a23 = a[11];
  const a30 = a[12],
    a31 = a[13],
    a32 = a[14],
    a33 = a[15];

  for (let col = 0; col < 4; col++) {
    const o = col * 4;
    const b0 = b[o],
      b1 = b[o + 1],
      b2 = b[o + 2],
      b3 = b[o + 3];
    out[o] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[o + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[o + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[o + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

function mat4FromTRS(t, q, s, out = new Float32Array(16)) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  const x2 = x + x,
    y2 = y + y,
    z2 = z + z;
  const xx = x * x2,
    xy = x * y2,
    xz = x * z2;
  const yy = y * y2,
    yz = y * z2,
    zz = z * z2;
  const wx = w * x2,
    wy = w * y2,
    wz = w * z2;
  const sx = s[0],
    sy = s[1],
    sz = s[2];

  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;

  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;

  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;

  out[12] = t[0];
  out[13] = t[1];
  out[14] = t[2];
  out[15] = 1;
  return out;
}

function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(0.001, aspect);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0],
    zy = eye[1] - target[1],
    zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function quatSlerp(a, b, t) {
  let ax = a[0],
    ay = a[1],
    az = a[2],
    aw = a[3];
  let bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];

  let cosom = ax * bx + ay * by + az * bz + aw * bw;
  if (cosom < 0) {
    cosom = -cosom;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  let scale0, scale1;
  if (1.0 - cosom > 1e-6) {
    const omega = Math.acos(Math.min(1, Math.max(-1, cosom)));
    const sinom = Math.sin(omega);
    scale0 = Math.sin((1.0 - t) * omega) / sinom;
    scale1 = Math.sin(t * omega) / sinom;
  } else {
    scale0 = 1.0 - t;
    scale1 = t;
  }

  const rx = scale0 * ax + scale1 * bx;
  const ry = scale0 * ay + scale1 * by;
  const rz = scale0 * az + scale1 * bz;
  const rw = scale0 * aw + scale1 * bw;
  const len = Math.hypot(rx, ry, rz, rw) || 1;
  return [rx / len, ry / len, rz / len, rw / len];
}

// ---------------------------------------------------------------------------
// Pure GLB / GLTF 2.0 Parser (Works in Browser & Node.js)
// ---------------------------------------------------------------------------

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
 * orbit/zoom, wireframe, and HD-2D sprite baking work identically for
 * .obj/.mtl, .glb, and .gltf.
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

// ---------------------------------------------------------------------------
// WebGL2 / WebGL1 Skinned Mesh Renderer (Browser)
// ---------------------------------------------------------------------------

const VERT_SHADER = `
  precision highp float;
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  attribute vec2 aTexCoord;
  attribute vec4 aJoints;
  attribute vec4 aWeights;
  attribute vec4 aColor;

  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform float uHasSkin;
  uniform float uHasColor;
  uniform mat4 uJointMatrices[${MAX_JOINTS}];

  varying vec3 vNormal;
  varying vec2 vTexCoord;
  varying vec4 vColor;
  varying vec3 vWorldPos;

  void main() {
    vec4 pos = vec4(aPosition, 1.0);
    vec3 norm = aNormal;
    if (uHasSkin > 0.5) {
      mat4 skinMat =
        aWeights.x * uJointMatrices[int(aJoints.x)] +
        aWeights.y * uJointMatrices[int(aJoints.y)] +
        aWeights.z * uJointMatrices[int(aJoints.z)] +
        aWeights.w * uJointMatrices[int(aJoints.w)];
      vec4 worldPos = skinMat * pos;
      vWorldPos = worldPos.xyz;
      vNormal = normalize(mat3(skinMat) * norm);
      gl_Position = uViewProj * worldPos;
    } else {
      vec4 worldPos = uModel * pos;
      vWorldPos = worldPos.xyz;
      vNormal = normalize(mat3(uModel) * norm);
      gl_Position = uViewProj * worldPos;
    }
    vTexCoord = aTexCoord;
    vColor = uHasColor > 0.5 ? aColor : vec4(1.0);
  }
`;

const FRAG_SHADER = `
  precision highp float;
  varying vec3 vNormal;
  varying vec2 vTexCoord;
  varying vec4 vColor;
  varying vec3 vWorldPos;

  uniform vec4 uBaseColorFactor;
  uniform float uHasTexture;
  uniform float uExposure;
  uniform float uAlphaCutoff;
  uniform sampler2D uBaseColorTex;
  uniform vec3 uCameraPos;

  void main() {
    vec4 baseColor = uBaseColorFactor * vColor;
    if (uHasTexture > 0.5) {
      baseColor *= texture2D(uBaseColorTex, vTexCoord);
    }
    if (baseColor.a < uAlphaCutoff) {
      discard;
    }

    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);

    // 3-point HD-2D studio lighting (warm key + cool fill + gentle rim)
    vec3 keyDir = normalize(vec3(0.45, 0.78, 0.55));
    vec3 fillDir = normalize(vec3(-0.65, 0.35, -0.4));
    float keyDiff = max(dot(N, keyDir), 0.0);
    float fillDiff = max(dot(N, fillDir), 0.0);
    float hemi = N.y * 0.5 + 0.5;
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5) * 0.16;

    vec3 ambient = mix(vec3(0.28, 0.30, 0.38), vec3(0.48, 0.49, 0.52), hemi);
    vec3 light = ambient + keyDiff * vec3(0.76, 0.74, 0.70) + fillDiff * vec3(0.22, 0.27, 0.36) + vec3(rim);
    vec3 rgb = baseColor.rgb * light * uExposure;
    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), baseColor.a);
  }
`;

function compileShader(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL shader error: ${info}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`WebGL link error: ${info}`);
  }
  return prog;
}

function createTextureFromImage(gl, img) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

function decodeImageElement(bytes, mimeType) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([bytes], { type: mimeType || 'image/png' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode GLTF texture'));
    };
    img.src = url;
  });
}

/**
 * Creates a self-contained WebGL2 (with WebGL1 fallback) viewer & sprite baker
 * attached to a `<canvas>` element.
 */
export function createGltfWebGLViewer(canvas, asset, options = {}) {
  const gl =
    canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
    }) ||
    canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
    });

  if (!gl) {
    throw new Error('WebGL context is unavailable in this browser.');
  }

  const isWebGL2 =
    typeof globalThis.WebGL2RenderingContext !== 'undefined' &&
    gl instanceof globalThis.WebGL2RenderingContext;
  if (!isWebGL2) {
    gl.getExtension('OES_element_index_uint');
  }

  const program = createProgram(gl, VERT_SHADER, FRAG_SHADER);
  const loc = {
    aPosition: gl.getAttribLocation(program, 'aPosition'),
    aNormal: gl.getAttribLocation(program, 'aNormal'),
    aTexCoord: gl.getAttribLocation(program, 'aTexCoord'),
    aJoints: gl.getAttribLocation(program, 'aJoints'),
    aWeights: gl.getAttribLocation(program, 'aWeights'),
    aColor: gl.getAttribLocation(program, 'aColor'),
    uViewProj: gl.getUniformLocation(program, 'uViewProj'),
    uModel: gl.getUniformLocation(program, 'uModel'),
    uHasSkin: gl.getUniformLocation(program, 'uHasSkin'),
    uHasColor: gl.getUniformLocation(program, 'uHasColor'),
    uJointMatrices: gl.getUniformLocation(program, 'uJointMatrices[0]'),
    uBaseColorFactor: gl.getUniformLocation(program, 'uBaseColorFactor'),
    uHasTexture: gl.getUniformLocation(program, 'uHasTexture'),
    uExposure: gl.getUniformLocation(program, 'uExposure'),
    uAlphaCutoff: gl.getUniformLocation(program, 'uAlphaCutoff'),
    uBaseColorTex: gl.getUniformLocation(program, 'uBaseColorTex'),
    uCameraPos: gl.getUniformLocation(program, 'uCameraPos'),
  };

  // Upload mesh primitives to GPU buffers
  const gpuBuffers = [];
  const makeBuffer = (target, data, targetBuffers = gpuBuffers) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(target, buf);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    targetBuffers.push(buf);
    return buf;
  };

  const uploadAssetToGpu = (targetAsset, targetBuffers = gpuBuffers) => {
    const meshes = targetAsset.meshes.map(mesh =>
      mesh.primitives.map(prim => {
        let clampedJoints = null;
        if (prim.joints) {
          clampedJoints = new Float32Array(prim.joints.length);
          for (let i = 0; i < prim.joints.length; i++) {
            const j = prim.joints[i];
            clampedJoints[i] = Number.isFinite(j) ? Math.max(0, Math.min(MAX_JOINTS - 1, j)) : 0;
          }
        } else {
          clampedJoints = new Float32Array(prim.vertCount * 4);
        }
        const dummyWeights = prim.weights || new Float32Array(prim.vertCount * 4);
        const dummyColor = prim.colors || new Float32Array(prim.vertCount * 4).fill(1);
        return {
          posBuf: makeBuffer(gl.ARRAY_BUFFER, prim.positions, targetBuffers),
          normBuf: makeBuffer(gl.ARRAY_BUFFER, prim.normals, targetBuffers),
          uvBuf: makeBuffer(gl.ARRAY_BUFFER, prim.uvs, targetBuffers),
          jointBuf: makeBuffer(gl.ARRAY_BUFFER, clampedJoints, targetBuffers),
          weightBuf: makeBuffer(gl.ARRAY_BUFFER, dummyWeights, targetBuffers),
          colorBuf: makeBuffer(gl.ARRAY_BUFFER, dummyColor, targetBuffers),
          idxBuf: prim.indices
            ? makeBuffer(gl.ELEMENT_ARRAY_BUFFER, prim.indices, targetBuffers)
            : null,
          idxType: prim.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
          count: prim.indices ? prim.indices.length : prim.vertCount,
          hasSkin: prim.hasSkin,
          hasColor: Boolean(prim.colors),
          materialIndex: prim.materialIndex,
        };
      })
    );
    const textures = new Map();
    for (const img of targetAsset.images) {
      if (img.bytes && img.bytes.length > 0) {
        decodeImageElement(img.bytes, img.mimeType)
          .then(el => {
            if (disposed) return;
            const prev = textures.get(img.index);
            if (prev) gl.deleteTexture(prev);
            textures.set(img.index, createTextureFromImage(gl, el));
            renderFrame();
          })
          .catch(() => {});
      }
    }
    return { meshes, textures, buffers: targetBuffers };
  };

  let disposed = false;
  const baseGpu = uploadAssetToGpu(asset);
  const gpuMeshes = baseGpu.meshes;
  const gpuTextures = baseGpu.textures;
  const attachments = new Map();
  let visibleNodeIndices = null; // null = all visible
  let lockedBounds = null;

  const uploadImageToIndex = (imageIndex, imgEl) => {
    if (disposed) return;
    const prev = gpuTextures.get(imageIndex);
    if (prev) gl.deleteTexture(prev);
    gpuTextures.set(imageIndex, createTextureFromImage(gl, imgEl));
    renderFrame();
  };

  let yawDeg = options.yawDeg ?? 0;
  let pitchDeg = options.pitchDeg ?? 22;
  let distanceScale = options.distanceScale ?? 1.0;
  let exposure = options.exposure ?? 1.05;
  let activeClip = options.initialClip ?? (asset.animations[0]?.name || '');
  let currentTime = 0;

  const baseBounds = asset.bounds;
  const identityJoints = new Float32Array(MAX_JOINTS * 16);
  for (let j = 0; j < MAX_JOINTS; j++) {
    identityJoints[j * 16] = 1;
    identityJoints[j * 16 + 5] = 1;
    identityJoints[j * 16 + 10] = 1;
    identityJoints[j * 16 + 15] = 1;
  }

  const bindAttr = (attrLoc, buf, size) => {
    if (attrLoc < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(attrLoc);
    gl.vertexAttribPointer(attrLoc, size, gl.FLOAT, false, 0, 0);
  };

  const drawAssetNodes = (
    targetAsset,
    targetMeshes,
    targetTextures,
    pose,
    { nodeFilter = null, modelTransform = null, sharedSkinBasePose = null } = {}
  ) => {
    for (const node of targetAsset.nodes) {
      if (node.mesh == null) continue;
      if (nodeFilter && !nodeFilter.has(node.index)) continue;
      const prims = targetMeshes[node.mesh];
      if (!prims) continue;

      let worldMat = pose.worldMatrices[node.index] || mat4Identity();
      if (modelTransform) {
        worldMat = mat4Multiply(modelTransform, worldMat);
      }

      let skinMats = null;
      if (node.skin != null) {
        if (sharedSkinBasePose && targetAsset.skins[node.skin]) {
          const skin = targetAsset.skins[node.skin];
          const out = new Float32Array(MAX_JOINTS * 16);
          const tmpIbm = new Float32Array(16);
          const tmpRes = new Float32Array(16);
          const count = Math.min(MAX_JOINTS, skin.joints.length);
          for (let j = 0; j < MAX_JOINTS; j++) {
            if (j < count) {
              const attJointNode = targetAsset.nodes[skin.joints[j]];
              const attName = (attJointNode?.name || '').toLowerCase();
              const baseIdx = attName
                ? asset.nodes.findIndex(bn => (bn.name || '').toLowerCase() === attName)
                : -1;
              const jointWorld =
                baseIdx >= 0
                  ? sharedSkinBasePose.worldMatrices[baseIdx]
                  : pose.worldMatrices[skin.joints[j]] || mat4Identity();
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
          skinMats = out;
        } else {
          skinMats = pose.skinMatrices[node.skin];
        }
      }

      gl.uniformMatrix4fv(loc.uModel, false, worldMat);

      for (const prim of prims) {
        const useSkin = prim.hasSkin && Boolean(skinMats);
        gl.uniform1f(loc.uHasSkin, useSkin ? 1.0 : 0.0);
        gl.uniform1f(loc.uHasColor, prim.hasColor ? 1.0 : 0.0);
        gl.uniformMatrix4fv(loc.uJointMatrices, false, useSkin ? skinMats : identityJoints);

        const mat = prim.materialIndex >= 0 ? targetAsset.materials[prim.materialIndex] : null;
        const baseColor = mat?.baseColorFactor || [0.85, 0.87, 0.92, 1.0];
        const tex = mat && mat.imageIndex != null ? targetTextures.get(mat.imageIndex) : null;

        if (mat?.doubleSided) gl.disable(gl.CULL_FACE);
        else {
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.BACK);
        }

        gl.uniform4fv(loc.uBaseColorFactor, baseColor);
        gl.uniform1f(loc.uAlphaCutoff, mat?.alphaMode === 'MASK' ? mat.alphaCutoff : 0.01);

        if (tex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform1i(loc.uBaseColorTex, 0);
          gl.uniform1f(loc.uHasTexture, 1.0);
        } else {
          gl.uniform1f(loc.uHasTexture, 0.0);
        }

        bindAttr(loc.aPosition, prim.posBuf, 3);
        bindAttr(loc.aNormal, prim.normBuf, 3);
        bindAttr(loc.aTexCoord, prim.uvBuf, 2);
        bindAttr(loc.aJoints, prim.jointBuf, 4);
        bindAttr(loc.aWeights, prim.weightBuf, 4);
        bindAttr(loc.aColor, prim.colorBuf, 4);

        if (prim.idxBuf) {
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, prim.idxBuf);
          gl.drawElements(gl.TRIANGLES, prim.count, prim.idxType, 0);
        } else {
          gl.drawArrays(gl.TRIANGLES, 0, prim.count);
        }
      }
    }
  };

  const renderFrame = (renderOpts = {}) => {
    if (disposed) return;
    const transparent = Boolean(renderOpts.transparent);
    const clearColor = renderOpts.clearColor || [0.08, 0.09, 0.13, 1.0];

    const w = canvas.width || 384;
    const h = canvas.height || 384;
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    if (transparent) {
      gl.clearColor(0, 0, 0, 0);
    } else {
      gl.clearColor(clearColor[0], clearColor[1], clearColor[2], clearColor[3]);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const bounds = lockedBounds || baseBounds;
    const fovRad = (34 * Math.PI) / 180;
    const aspect = w / Math.max(1, h);
    const halfH = Math.max(bounds.size[1] * 0.56, bounds.radius * 0.72, 0.25);
    const halfW = Math.max(bounds.size[0], bounds.size[2], 0.25) * 0.62;
    const distV = halfH / Math.tan(fovRad / 2);
    const distH = halfW / (Math.tan(fovRad / 2) * Math.min(1, aspect));
    const dist = Math.max(distV, distH) * 1.18 * distanceScale;

    const yawRad = (yawDeg * Math.PI) / 180;
    const pitchRad = (Math.max(-80, Math.min(80, pitchDeg)) * Math.PI) / 180;
    const eye = [
      bounds.center[0] + Math.sin(yawRad) * Math.cos(pitchRad) * dist,
      bounds.center[1] + Math.sin(pitchRad) * dist,
      bounds.center[2] + Math.cos(yawRad) * Math.cos(pitchRad) * dist,
    ];

    const proj = mat4Perspective(fovRad, aspect, Math.max(0.01, dist * 0.02), dist * 20);
    const view = mat4LookAt(eye, bounds.center, [0, 1, 0]);
    const viewProj = mat4Multiply(proj, view);

    const pose = evaluateGltfPose(asset, activeClip || null, currentTime);

    gl.useProgram(program);
    gl.uniformMatrix4fv(loc.uViewProj, false, viewProj);
    gl.uniform3fv(loc.uCameraPos, eye);
    gl.uniform1f(loc.uExposure, exposure);

    const onlyAttachmentId = renderOpts.onlyAttachmentId || null;
    const hideBase = Boolean(renderOpts.hideBase || onlyAttachmentId);
    const baseFilter = renderOpts.onlyNodeIndices || visibleNodeIndices;

    if (!hideBase) {
      drawAssetNodes(asset, gpuMeshes, gpuTextures, pose, { nodeFilter: baseFilter });
    }

    for (const att of attachments.values()) {
      if (onlyAttachmentId && att.id !== onlyAttachmentId) continue;
      if (!onlyAttachmentId && !att.visible) continue;
      const attPose = evaluateGltfPose(att.asset, null, 0);
      const scaleVal = Number(att.scale) || 1;
      const localXform = mat4FromTRS(
        att.offset || [0, 0, 0],
        quatFromEulerDeg(att.rotationDeg || [0, 0, 0]),
        [scaleVal, scaleVal, scaleVal]
      );
      if (att.mode === 'shared-skin') {
        drawAssetNodes(att.asset, att.gpu.meshes, att.gpu.textures, attPose, {
          sharedSkinBasePose: pose,
          modelTransform: localXform,
        });
      } else {
        const boneWorld =
          att.attachBoneIndex >= 0 && pose.worldMatrices[att.attachBoneIndex]
            ? pose.worldMatrices[att.attachBoneIndex]
            : mat4Identity();
        const combinedXform = mat4Multiply(boneWorld, localXform);
        drawAssetNodes(att.asset, att.gpu.meshes, att.gpu.textures, attPose, {
          modelTransform: combinedXform,
        });
      }
    }
  };

  // Interactive pointer orbit + wheel zoom
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onPointerDown = e => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = e => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yawDeg = (yawDeg - dx * 0.65 + 360) % 360;
    pitchDeg = Math.max(-75, Math.min(75, pitchDeg + dy * 0.5));
    renderFrame();
  };
  const onPointerUp = () => {
    dragging = false;
  };
  const onWheel = e => {
    e.preventDefault();
    distanceScale = Math.max(0.45, Math.min(2.6, distanceScale * (e.deltaY > 0 ? 1.08 : 0.92)));
    renderFrame();
  };

  if (options.interactive !== false) {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  return {
    canvas,
    asset,
    getAvailableAnimations: () => asset.animations.map(a => a.name),
    getDuration: clipName => {
      const target = clipName ?? activeClip;
      const found = asset.animations.find(a => a.name === target);
      return found ? found.duration : 0;
    },
    setClip: clipName => {
      activeClip = clipName || '';
    },
    setTime: t => {
      currentTime = Number(t) || 0;
    },
    setOrbit: (nextYaw, nextPitch, nextDist) => {
      if (nextYaw != null) yawDeg = Number(nextYaw);
      if (nextPitch != null) pitchDeg = Number(nextPitch);
      if (nextDist != null) distanceScale = Number(nextDist);
    },
    getOrbit: () => ({ yawDeg, pitchDeg, distanceScale }),
    setExposure: val => {
      exposure = Math.max(0.2, Math.min(2.5, Number(val) || 1.0));
    },
    attachExternalTexture: async (fileOrUrl, matchHint = '') => {
      let imgEl;
      if (typeof fileOrUrl === 'string') {
        imgEl = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Failed to load texture image'));
          el.src = fileOrUrl;
        });
      } else {
        const buf = await fileOrUrl.arrayBuffer();
        imgEl = await decodeImageElement(new Uint8Array(buf), fileOrUrl.type || 'image/png');
      }
      const hintBase = String(matchHint || fileOrUrl?.name || '')
        .split('/')
        .pop()
        .toLowerCase();
      let matched = 0;
      for (const img of asset.images) {
        const uriBase = String(img.externalUri || img.name || '')
          .split('/')
          .pop()
          .toLowerCase();
        if (!hintBase || !uriBase || uriBase === hintBase || asset.images.length === 1) {
          uploadImageToIndex(img.index, imgEl);
          matched += 1;
        }
      }
      if (matched === 0 && asset.images.length > 0) {
        uploadImageToIndex(0, imgEl);
      }
      return matched;
    },
    renderFrame,
    getMeshNodes: () =>
      asset.nodes
        .filter(n => n.mesh != null)
        .map(n => ({ index: n.index, name: n.name || `Mesh_${n.index}`, mesh: n.mesh })),
    getBones: () =>
      asset.nodes.map((n, idx) => ({
        index: idx,
        name: n.name || `Node_${idx}`,
        hasMesh: n.mesh != null,
      })),
    setVisibleNodes: nodeSetOrArray => {
      if (!nodeSetOrArray) {
        visibleNodeIndices = null;
      } else {
        visibleNodeIndices =
          nodeSetOrArray instanceof Set ? nodeSetOrArray : new Set(nodeSetOrArray);
      }
    },
    lockBounds: b => {
      lockedBounds = b || null;
    },
    getBounds: () => {
      const list = [baseBounds];
      for (const att of attachments.values()) {
        if (att.visible && att.asset?.bounds) list.push(att.asset.bounds);
      }
      return mergeBounds(list);
    },
    addAttachment: (id, parsedAttAsset, cfg = {}) => {
      if (!id || !parsedAttAsset) return null;
      const existing = attachments.get(id);
      if (existing) {
        for (const buf of existing.gpu.buffers || []) gl.deleteBuffer(buf);
        for (const tex of existing.gpu.textures.values()) gl.deleteTexture(tex);
      }
      const attHasMatchingSkin =
        parsedAttAsset.skins?.length > 0 &&
        parsedAttAsset.nodes.some(n =>
          asset.nodes.some(
            bn => bn.name && n.name && bn.name.toLowerCase() === n.name.toLowerCase()
          )
        );
      const slot = cfg.slot || 'weapon';
      const defaultBone = findBoneByHint(asset, slot);
      const mode = cfg.mode || (attHasMatchingSkin ? 'shared-skin' : 'bone');
      const attBuffers = [];
      const gpu = uploadAssetToGpu(parsedAttAsset, attBuffers);
      const entry = {
        id,
        name: cfg.name || id,
        slot,
        mode,
        attachBoneIndex: cfg.attachBoneIndex ?? defaultBone,
        visible: cfg.visible !== false,
        offset: Array.isArray(cfg.offset) ? [...cfg.offset] : [0, 0, 0],
        rotationDeg: Array.isArray(cfg.rotationDeg) ? [...cfg.rotationDeg] : [0, 0, 0],
        scale: cfg.scale ?? 1,
        asset: parsedAttAsset,
        gpu,
      };
      attachments.set(id, entry);
      renderFrame();
      return entry;
    },
    updateAttachment: (id, patch = {}) => {
      const entry = attachments.get(id);
      if (!entry) return false;
      Object.assign(entry, patch);
      renderFrame();
      return true;
    },
    removeAttachment: id => {
      const entry = attachments.get(id);
      if (!entry) return false;
      for (const buf of entry.gpu.buffers || []) gl.deleteBuffer(buf);
      for (const tex of entry.gpu.textures.values()) gl.deleteTexture(tex);
      attachments.delete(id);
      renderFrame();
      return true;
    },
    listAttachments: () => Array.from(attachments.values()).map(({ gpu: _gpu, ...rest }) => rest),
    dispose: () => {
      disposed = true;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      for (const buf of gpuBuffers) gl.deleteBuffer(buf);
      for (const tex of gpuTextures.values()) gl.deleteTexture(tex);
      gpuTextures.clear();
      for (const att of attachments.values()) {
        for (const buf of att.gpu.buffers || []) gl.deleteBuffer(buf);
        for (const tex of att.gpu.textures.values()) gl.deleteTexture(tex);
      }
      attachments.clear();
      gl.deleteProgram(program);
    },
  };
}
