/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * glTF 2.0 (.gltf / .glb) PBR & skinned-model inspector and package importer for PixoSpritz.
 * Validates glTF 2.0 headers/JSON, extracts PBR materials, skin/joint counts, and animation clips,
 * and maps model + external buffer/texture URIs cleanly into `models/` and `models/Textures/`.
 */

const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_JSON_CHUNK = 0x4e4f534a; // "JSON"

/**
 * Converts a string into a URL-friendly slug.
 * @param {string} name - Name.
 * @param {string} [fallback] - Fallback.
 * @returns {string}
 */
function slugify(name, fallback = 'model') {
  const s = String(name || '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

/**
 * Extracts the JSON header from either a .gltf JSON string/object or a binary .glb Uint8Array.
 * @param {string|object|Uint8Array|ArrayBuffer} input
 * @returns {{ json: object, isGlb: boolean }}
 */
export function parseGltfHeader(input) {
  if (input instanceof ArrayBuffer) {
    input = new Uint8Array(input);
  }
  if (input instanceof Uint8Array) {
    if (input.byteLength >= 20) {
      const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
      if (view.getUint32(0, true) === GLB_MAGIC) {
        const version = view.getUint32(4, true);
        if (version !== 2)
          throw new Error(`Unsupported GLB version ${version} (expected glTF 2.0).`);
        const chunkLen = view.getUint32(12, true);
        const chunkType = view.getUint32(16, true);
        if (chunkType !== GLB_JSON_CHUNK) {
          throw new Error('Invalid GLB: first chunk is not JSON.');
        }
        const jsonBytes = input.subarray(20, 20 + chunkLen);
        const json = JSON.parse(new TextDecoder().decode(jsonBytes));
        return { json, isGlb: true };
      }
    }
    const text = new TextDecoder().decode(input);
    return { json: JSON.parse(text), isGlb: false };
  }
  if (typeof input === 'string') {
    return { json: JSON.parse(input), isGlb: false };
  }
  if (input && typeof input === 'object') {
    return { json: input, isGlb: false };
  }
  throw new Error('Unsupported glTF input.');
}

/**
 * Inspects a glTF 2.0 / GLB model and returns its PixoSpritz package path, PBR summary,
 * skinning metadata, animation clips, and external URI dependencies.
 * @param {string} fileName
 * @param {string|object|Uint8Array|ArrayBuffer} input
 * @returns {Record<string, any>}
 */
export function inspectGltfModel(fileName, input) {
  const { json, isGlb } = parseGltfHeader(input);
  const version = json?.asset?.version || '';
  if (!String(version).startsWith('2')) {
    throw new Error(`Expected glTF 2.0 asset, found version "${version || 'unknown'}".`);
  }

  const modelId = slugify(fileName, 'model');
  const ext = isGlb || /\.glb$/i.test(fileName) ? 'glb' : 'gltf';
  const targetPath = `models/${modelId}.${ext}`;

  const materials = (json.materials || []).map((m, idx) => ({
    name: m.name || `material_${idx}`,
    hasPbrMetallicRoughness: Boolean(m.pbrMetallicRoughness),
    baseColorFactor: m.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1],
    metallicFactor: m.pbrMetallicRoughness?.metallicFactor ?? 1,
    roughnessFactor: m.pbrMetallicRoughness?.roughnessFactor ?? 1,
  }));

  const animations = (json.animations || []).map((a, idx) => ({
    index: idx,
    name: a.name || `clip_${idx}`,
    channels: Array.isArray(a.channels) ? a.channels.length : 0,
  }));

  const skins = (json.skins || []).map((s, idx) => ({
    name: s.name || `skin_${idx}`,
    jointCount: Array.isArray(s.joints) ? s.joints.length : 0,
  }));

  const externalBuffers = (json.buffers || [])
    .map(b => b.uri)
    .filter(u => typeof u === 'string' && u.length > 0 && !u.startsWith('data:'));
  const externalImages = (json.images || [])
    .map(img => img.uri)
    .filter(u => typeof u === 'string' && u.length > 0 && !u.startsWith('data:'));

  return {
    modelId,
    targetPath,
    format: ext,
    meshCount: (json.meshes || []).length,
    nodeCount: (json.nodes || []).length,
    materials,
    animations,
    skins,
    isSkinned: skins.length > 0,
    externalBuffers,
    externalImages,
  };
}

export default { parseGltfHeader, inspectGltfModel };
