/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * GLTF 2.0 loader for PixoSpritz (custom WebGL, no Three.js).
 *
 * Supports:
 * - .gltf (JSON with embedded base64 or external .bin)
 * - .glb (binary container)
 * - Meshes: POSITION, NORMAL, TEXCOORD_0, indices
 * - Materials: PBR metallic-roughness (baseColorFactor, metallicFactor, roughnessFactor)
 * - Node hierarchy with TRS transforms
 *
 * Does not support (yet): extensions, morph targets.
 */

const COMPONENT_TYPES = {
  5120: Int8Array, // BYTE
  5121: Uint8Array, // UNSIGNED_BYTE
  5122: Int16Array, // SHORT
  5123: Uint16Array, // UNSIGNED_SHORT
  5125: Uint32Array, // UNSIGNED_INT
  5126: Float32Array, // FLOAT
};

const TYPE_SIZES = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

/**
 * Parse a .glb binary container into { json, buffers }.
 * @param {ArrayBuffer} data
 * @returns {{ json: null, buffers: Array<any> }}
 */
export function parseGLB(data) {
  const view = new DataView(data);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    // 'glTF'
    throw new Error('Not a GLB file (bad magic)');
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    throw new Error(`Unsupported GLB version: ${version}`);
  }

  let offset = 12;
  let json = null;
  const buffers = [];

  while (offset < data.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkData = data.slice(offset + 8, offset + 8 + chunkLength);

    if (chunkType === 0x4e4f534a) {
      // 'JSON'
      const text = new TextDecoder().decode(chunkData);
      json = JSON.parse(text);
    } else if (chunkType === 0x004e4942) {
      // 'BIN'
      buffers.push(chunkData);
    }
    offset += 8 + chunkLength;
  }

  if (!json) throw new Error('GLB missing JSON chunk');
  return { json, buffers };
}

/**
 * Decode a base64 data URI into an ArrayBuffer.
 * @param {string} uri - Uri.
 * @returns {*}
 */
function decodeDataURI(uri) {
  const base64 = uri.split(',')[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Get accessor data as a typed array.
 * @param {*} gltf - GLTF.
 * @param {Array<Uint8Array|null>} buffers - Buffers.
 * @param {number} accessorIndex - Accessor index.
 * @returns {ComponentType}
 */
function getAccessorData(gltf, buffers, accessorIndex) {
  const accessor = gltf.accessors[accessorIndex];
  const bufferView = gltf.bufferViews[accessor.bufferView];
  const buffer = buffers[bufferView.buffer];

  const byteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
  const ComponentType = COMPONENT_TYPES[accessor.componentType];
  const numComponents = TYPE_SIZES[accessor.type];
  const count = accessor.count * numComponents;

  return new ComponentType(buffer, byteOffset, count);
}

/**
 * Load a GLTF model from a zip archive.
 * @param {object} zip - JSZip instance
 * @param {string} basePath - e.g. 'models/my-model'
 * @returns {Promise<object>} { meshes: [...], materials: [...] }
 */
export async function loadGLTFFromZip(zip, basePath) {
  // Try .glb first, then .gltf
  let gltf,
    buffers = [];

  const glbPath = `${basePath}.glb`;
  const glbExists = typeof zip.has === 'function' ? await zip.has(glbPath) : zip.file(glbPath);
  const glbFile = glbExists ? zip.file(glbPath) : null;
  if (glbFile) {
    const data = await glbFile.async('arraybuffer');
    const parsed = parseGLB(data);
    gltf = parsed.json;
    buffers = parsed.buffers;
  } else {
    const gltfPath = `${basePath}.gltf`;
    const gltfExists = typeof zip.has === 'function' ? await zip.has(gltfPath) : zip.file(gltfPath);
    const gltfFile = gltfExists ? zip.file(gltfPath) : null;
    if (!gltfFile) throw new Error(`No GLTF file found: ${basePath}.glb or .gltf`);
    const text = await gltfFile.async('string');
    gltf = JSON.parse(text);

    // Load buffers (resolve relative to the .gltf folder first, then models/)
    const baseDir = basePath.includes('/') ? basePath.slice(0, basePath.lastIndexOf('/')) : '';
    for (const buf of gltf.buffers || []) {
      if (buf.uri.startsWith('data:')) {
        buffers.push(decodeDataURI(buf.uri));
      } else {
        const candidates = [
          baseDir ? `${baseDir}/${buf.uri}` : buf.uri,
          `models/${buf.uri}`,
          buf.uri,
        ];
        let binFile = null;
        for (const candidate of candidates) {
          const exists =
            typeof zip.has === 'function' ? await zip.has(candidate) : zip.file(candidate);
          if (exists) {
            binFile = zip.file(candidate);
            if (binFile) break;
          }
        }
        if (!binFile) throw new Error(`Missing buffer: ${buf.uri}`);
        buffers.push(await binFile.async('arraybuffer'));
      }
    }
  }

  return parseGLTF(gltf, buffers);
}

/**
 * Parse GLTF JSON + buffers into engine-ready mesh data.
 * @param {*} gltf - GLTF.
 * @param {Array<Uint8Array|null>} buffers - Buffers.
 * @returns {Record<string, any>}
 */
export function parseGLTF(gltf, buffers) {
  const meshes = [];
  const materials = [];

  // Materials (including optional baseColorTexture embedded/external image references)
  const images = Array.isArray(gltf.images) ? gltf.images : [];
  const textures = Array.isArray(gltf.textures) ? gltf.textures : [];
  const resolveImageData = imageIdx => {
    const img = images[imageIdx];
    if (!img) return null;
    if (typeof img.uri === 'string' && img.uri) {
      if (img.uri.startsWith('data:')) return { dataUrl: img.uri, uri: null };
      return { dataUrl: null, uri: img.uri };
    }
    if (img.bufferView !== undefined && gltf.bufferViews?.[img.bufferView]) {
      const bv = gltf.bufferViews[img.bufferView];
      const buf = buffers[bv.buffer];
      if (buf) {
        const bytes = new Uint8Array(buf, bv.byteOffset || 0, bv.byteLength);
        const mime = img.mimeType || 'image/png';
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return { dataUrl: `data:${mime};base64,${btoa(bin)}`, uri: null };
      }
    }
    return null;
  };

  for (const mat of gltf.materials || []) {
    const pbr = mat.pbrMetallicRoughness || {};
    const texInfo = pbr.baseColorTexture;
    const texDef = texInfo !== undefined ? textures[texInfo.index] : null;
    const imgResolved = texDef?.source !== undefined ? resolveImageData(texDef.source) : null;
    materials.push({
      name: mat.name || 'default',
      baseColor: pbr.baseColorFactor || [1, 1, 1, 1],
      metallic: pbr.metallicFactor ?? 1.0,
      roughness: pbr.roughnessFactor ?? 1.0,
      doubleSided: mat.doubleSided || false,
      ...(imgResolved?.dataUrl ? { baseColorTextureDataUrl: imgResolved.dataUrl } : {}),
      ...(imgResolved?.uri ? { baseColorTextureUri: imgResolved.uri } : {}),
    });
  }

  // Meshes
  for (let meshIdx = 0; meshIdx < (gltf.meshes || []).length; meshIdx++) {
    const mesh = gltf.meshes[meshIdx];
    for (const prim of mesh.primitives || []) {
      const attributes = prim.attributes || {};
      const meshData = {
        name: mesh.name || `mesh_${meshIdx}`,
        meshIndex: meshIdx,
        materialIndex: prim.material ?? 0,
        positions: null,
        normals: null,
        uvs: null,
        indices: null,
      };

      if (attributes.POSITION !== undefined) {
        meshData.positions = Array.from(getAccessorData(gltf, buffers, attributes.POSITION));
      }
      if (attributes.NORMAL !== undefined) {
        meshData.normals = Array.from(getAccessorData(gltf, buffers, attributes.NORMAL));
      }
      if (attributes.TEXCOORD_0 !== undefined) {
        meshData.uvs = Array.from(getAccessorData(gltf, buffers, attributes.TEXCOORD_0));
      }
      if (prim.indices !== undefined) {
        meshData.indices = Array.from(getAccessorData(gltf, buffers, prim.indices));
      }

      // Skinning: joint indices and weights
      if (attributes.JOINTS_0 !== undefined) {
        meshData.joints = Array.from(getAccessorData(gltf, buffers, attributes.JOINTS_0));
      }
      if (attributes.WEIGHTS_0 !== undefined) {
        meshData.weights = Array.from(getAccessorData(gltf, buffers, attributes.WEIGHTS_0));
      }
      if (prim.skin !== undefined) {
        meshData.skinIndex = prim.skin;
      }

      meshes.push(meshData);
    }
  }

  // Skins: skeletal data for skinned meshes
  const skins = [];
  for (const skin of gltf.skins || []) {
    const skinData = {
      name: skin.name || `skin_${skins.length}`,
      joints: skin.joints || [], // node indices
      inverseBindMatrices: null,
      skeleton: skin.skeleton,
    };
    if (skin.inverseBindMatrices !== undefined) {
      const ibm = Array.from(getAccessorData(gltf, buffers, skin.inverseBindMatrices));
      // Convert flat array to array of 4x4 matrices
      skinData.inverseBindMatrices = [];
      for (let i = 0; i < ibm.length; i += 16) {
        skinData.inverseBindMatrices.push(ibm.slice(i, i + 16));
      }
    }
    skins.push(skinData);
  }

  // Animations: keyframed node transforms
  const animations = [];
  for (const anim of gltf.animations || []) {
    const animData = {
      name: anim.name || `anim_${animations.length}`,
      channels: [],
      samplers: [],
      duration: 0,
    };
    // Samplers: input times, output values, interpolation
    for (const sampler of anim.samplers || []) {
      const input = Array.from(getAccessorData(gltf, buffers, sampler.input));
      const output = Array.from(getAccessorData(gltf, buffers, sampler.output));
      animData.samplers.push({
        input, // keyframe times
        output, // keyframe values (flat)
        interpolation: sampler.interpolation || 'LINEAR',
      });
      // Track duration
      if (input.length > 0) {
        animData.duration = Math.max(animData.duration, input[input.length - 1]);
      }
    }
    // Channels: which node, which property, which sampler
    for (const channel of anim.channels || []) {
      animData.channels.push({
        sampler: channel.sampler,
        targetNode: channel.target.node,
        targetPath: channel.target.path, // 'translation', 'rotation', 'scale'
      });
    }
    animations.push(animData);
  }

  // Node transforms indexed by original glTF node index so animation targetNode matches
  const nodes = (gltf.nodes || []).map((node, nodeIndex) => ({
    index: nodeIndex,
    name: node.name || `node_${nodeIndex}`,
    translation: node.translation ? [...node.translation] : [0, 0, 0],
    rotation: node.rotation ? [...node.rotation] : [0, 0, 0, 1], // quaternion [x,y,z,w]
    scale: node.scale ? [...node.scale] : [1, 1, 1],
    mesh: node.mesh,
    skin: node.skin,
    children: node.children || [],
  }));

  return { meshes, materials, nodes, skins, animations };
}

/**
 * Sample a single animation sampler at time `t`.
 * @param {*} sampler - Sampler.
 * @param {number} t - T.
 * @param {number} stride - Stride.
 * @returns {*|null}
 */
function sampleGLTFTrack(sampler, t, stride) {
  const { input, output, interpolation } = sampler;
  if (!input || input.length === 0 || !output || output.length === 0) return null;
  const isCubic = interpolation === 'CUBICSPLINE';
  const block = isCubic ? stride * 3 : stride;
  const valueOffset = isCubic ? stride : 0;

  if (t <= input[0] || input.length === 1) {
    return output.slice(valueOffset, valueOffset + stride);
  }
  const last = input.length - 1;
  if (t >= input[last]) {
    const base = last * block + valueOffset;
    return output.slice(base, base + stride);
  }

  let i = 0;
  while (i < last - 1 && input[i + 1] <= t) i++;
  const t0 = input[i];
  const t1 = input[i + 1];
  const alpha = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  const aBase = i * block + valueOffset;
  const bBase = (i + 1) * block + valueOffset;

  if (interpolation === 'STEP') {
    return output.slice(aBase, aBase + stride);
  }

  const out = new Array(stride);
  if (stride === 4) {
    // Normalized linear quaternion interpolation (shortest-arc)
    let dot = 0;
    for (let k = 0; k < 4; k++) dot += output[aBase + k] * output[bBase + k];
    const sign = dot < 0 ? -1 : 1;
    let lenSq = 0;
    for (let k = 0; k < 4; k++) {
      out[k] = output[aBase + k] + (sign * output[bBase + k] - output[aBase + k]) * alpha;
      lenSq += out[k] * out[k];
    }
    const len = Math.sqrt(lenSq) || 1;
    for (let k = 0; k < 4; k++) out[k] /= len;
    return out;
  }

  for (let k = 0; k < stride; k++) {
    out[k] = output[aBase + k] + (output[bBase + k] - output[aBase + k]) * alpha;
  }
  return out;
}

/**
 * Evaluate a GLTF animation clip at `timeSec` and return per-node TRS overrides.
 * @param {Array} animations - Parsed glTF animations
 * @param {Array} nodes - Parsed glTF nodes
 * @param {string|number} animNameOrIndex - Clip name or index
 * @param {number} timeSec - Elapsed time in seconds
 * @param {boolean} [loop=true] - Whether to wrap time at duration
 * @returns {Map<number, {translation:number[], rotation:number[], scale:number[]}>}
 */
export function evaluateGLTFAnimation(animations, nodes, animNameOrIndex, timeSec, loop = true) {
  const pose = new Map();
  if (!Array.isArray(animations) || animations.length === 0) return pose;
  let clip = null;
  if (typeof animNameOrIndex === 'number') {
    clip = animations[animNameOrIndex] || null;
  } else if (typeof animNameOrIndex === 'string' && animNameOrIndex) {
    clip = animations.find(a => a.name === animNameOrIndex) || null;
  }
  if (!clip) clip = animations[0];
  if (!clip) return pose;

  const duration = clip.duration || 0;
  const t =
    duration > 0
      ? loop
        ? ((timeSec % duration) + duration) % duration
        : Math.max(0, Math.min(timeSec, duration))
      : 0;

  for (const ch of clip.channels || []) {
    const sampler = clip.samplers?.[ch.sampler];
    if (!sampler || ch.targetNode == null) continue;
    const stride = ch.targetPath === 'rotation' ? 4 : 3;
    if (
      ch.targetPath !== 'translation' &&
      ch.targetPath !== 'rotation' &&
      ch.targetPath !== 'scale'
    ) {
      continue;
    }
    const val = sampleGLTFTrack(sampler, t, stride);
    if (!val) continue;
    const baseNode = nodes?.[ch.targetNode] || {
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    };
    const entry = pose.get(ch.targetNode) || {
      translation: [...(baseNode.translation || [0, 0, 0])],
      rotation: [...(baseNode.rotation || [0, 0, 0, 1])],
      scale: [...(baseNode.scale || [1, 1, 1])],
    };
    entry[ch.targetPath] = val;
    pose.set(ch.targetNode, entry);
  }
  return pose;
}

export default { parseGLB, parseGLTF, loadGLTFFromZip, evaluateGLTFAnimation };
