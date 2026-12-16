/**
 * Helpers for discovering, inspecting, and previewing 3D models (.obj, .gltf, .glb)
 * and GLTF animations inside the Map Editor.
 */
import {
  parseGLB,
  parseGLTF,
  evaluateGLTFAnimation,
} from 'pixospritz-core/engine/utils/loaders/gltf.js';

export { evaluateGLTFAnimation };

const FORMAT_PRIORITY = { glb: 3, gltf: 2, obj: 1, sprite: 0 };

/**
 * Scan package entries and return selectable placeable objects (3D models + 2D prop sprites).
 * Each returned item has:
 *   { type, label, path, format: 'glb'|'gltf'|'obj'|'sprite', mtl?: string|null }
 *
 * `type` matches the engine ObjectLoader contract:
 *   models/<type>.{glb,gltf,obj}  or  sprites/<type>.json
 * @param {Array} [entries] - Entries.
 * @returns {*}
 */
export function discoverPackageModels(entries = []) {
  const mtlByDirAndStem = new Map();
  const byType = new Map();

  for (const entry of entries) {
    const fullPath = String(entry?.fullName || entry?.name || '').replace(/^\/+/, '');
    if (!fullPath || fullPath.includes('__MACOSX') || fullPath.includes('/.')) continue;
    const lower = fullPath.toLowerCase();
    if (lower.endsWith('.mtl')) {
      const noExt = fullPath.slice(0, -4);
      mtlByDirAndStem.set(noExt.toLowerCase(), fullPath);
    }
  }

  for (const entry of entries) {
    const fullPath = String(entry?.fullName || entry?.name || '').replace(/^\/+/, '');
    if (!fullPath || fullPath.includes('__MACOSX') || fullPath.includes('/.')) continue;
    const lower = fullPath.toLowerCase();

    if (lower.endsWith('.glb') || lower.endsWith('.gltf') || lower.endsWith('.obj')) {
      const ext = lower.endsWith('.glb') ? 'glb' : lower.endsWith('.gltf') ? 'gltf' : 'obj';
      const withoutExt = fullPath.slice(0, -(ext.length + 1));
      const type = withoutExt.startsWith('models/')
        ? withoutExt.slice('models/'.length)
        : withoutExt;
      const mtlFull = ext === 'obj' ? mtlByDirAndStem.get(withoutExt.toLowerCase()) || null : null;
      const mtl =
        mtlFull && mtlFull.startsWith('models/') ? mtlFull.slice('models/'.length) : mtlFull;

      const existing = byType.get(type);
      if (!existing || FORMAT_PRIORITY[ext] > FORMAT_PRIORITY[existing.format]) {
        byType.set(type, {
          type,
          label: `${type} [${ext.toUpperCase()}]`,
          path: fullPath,
          format: ext,
          mtl,
        });
      }
      continue;
    }

    if (fullPath.startsWith('sprites/') && lower.endsWith('.json')) {
      const typePath = fullPath.slice('sprites/'.length, -'.json'.length);
      if (typePath.startsWith('objects/') || typePath.startsWith('furniture/')) {
        if (!byType.has(typePath)) {
          byType.set(typePath, {
            type: typePath,
            label: `${typePath} [2D]`,
            path: fullPath,
            format: 'sprite',
            mtl: null,
          });
        }
      }
    }
  }

  return Array.from(byType.values()).sort((a, b) => {
    const aModel = a.format !== 'sprite' ? 0 : 1;
    const bModel = b.format !== 'sprite' ? 0 : 1;
    if (aModel !== bModel) return aModel - bModel;
    return a.type.localeCompare(b.type);
  });
}

/**
 * Decode JSON root from either .gltf text/bytes or .glb binary bytes.
 * @param {string} bytesOrText - Bytes or text.
 * @param {boolean} [isGlb] - Is GLB.
 * @returns {null}
 */
export function decodeGltfJson(bytesOrText, isGlb = false) {
  try {
    if (!bytesOrText) return null;
    if (isGlb) {
      const arr =
        bytesOrText instanceof Uint8Array
          ? bytesOrText
          : bytesOrText instanceof ArrayBuffer
            ? new Uint8Array(bytesOrText)
            : null;
      if (!arr || arr.byteLength < 20) return null;
      const ab = arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength);
      return parseGLB(ab).json;
    }
    const text =
      typeof bytesOrText === 'string'
        ? bytesOrText
        : new TextDecoder().decode(
            bytesOrText instanceof Uint8Array ? bytesOrText : new Uint8Array(bytesOrText)
          );
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Extract animation clip metadata from a .gltf or .glb file without needing external .bin buffers.
 * Returns [{ index, name, channels, duration }].
 * @param {string} bytesOrText - Bytes or text.
 * @param {boolean} [isGlb] - Is GLB.
 * @returns {Array<any>}
 */
export function extractGltfAnimations(bytesOrText, isGlb = false) {
  const json = decodeGltfJson(bytesOrText, isGlb);
  if (!json || !Array.isArray(json.animations)) return [];
  const accessors = Array.isArray(json.accessors) ? json.accessors : [];
  return json.animations.map((anim, index) => {
    let duration = 0;
    for (const sampler of anim.samplers || []) {
      const acc = accessors[sampler.input];
      if (acc && Array.isArray(acc.max) && typeof acc.max[0] === 'number') {
        duration = Math.max(duration, acc.max[0]);
      }
    }
    return {
      index,
      name: anim.name || `Clip ${index + 1}`,
      channels: anim.channels?.length || 0,
      duration,
    };
  });
}

/**
 * Normalize an array of triangle vertex positions (x, y, z) from Y-up 3D model space
 * into the map editor's Z-up tile space centered at (0, 0) resting on z = 0.
 * @param {*} rawPositions - Raw positions.
 * @returns {Object|null}
 */
function normalizeToMapTile(rawPositions) {
  if (!rawPositions || rawPositions.length < 9) return null;
  let minX = Infinity,
    maxX = -Infinity;
  let minY = Infinity,
    maxY = -Infinity;
  let minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < rawPositions.length; i += 3) {
    const x = rawPositions[i];
    const y = rawPositions[i + 1];
    const z = rawPositions[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const spanX = Math.max(0.001, maxX - minX);
  const spanZ = Math.max(0.001, maxZ - minZ);
  const scale = 0.85 / Math.max(spanX, spanZ, 0.001);
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const vertCount = rawPositions.length / 3;
  const positions = new Float32Array(rawPositions.length);
  const normals = new Float32Array(rawPositions.length);
  const uvs = new Float32Array(vertCount * 2);

  // Convert Y-up (x, y, z) -> Z-up map coords (x, -z, y) resting on z = 0
  for (let i = 0; i < rawPositions.length; i += 3) {
    positions[i] = (rawPositions[i] - cx) * scale;
    positions[i + 1] = -(rawPositions[i + 2] - cz) * scale;
    positions[i + 2] = (rawPositions[i + 1] - minY) * scale;
  }

  // Compute flat face normals
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i],
      ay = positions[i + 1],
      az = positions[i + 2];
    const bx = positions[i + 3],
      by = positions[i + 4],
      bz = positions[i + 5];
    const cx2 = positions[i + 6],
      cy2 = positions[i + 7],
      cz2 = positions[i + 8];
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az;
    const vx = cx2 - ax,
      vy = cy2 - ay,
      vz = cz2 - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (let k = 0; k < 3; k++) {
      normals[i + k * 3] = nx;
      normals[i + k * 3 + 1] = ny;
      normals[i + k * 3 + 2] = nz;
    }
  }

  return { positions, normals, uvs, vertexCount: vertCount };
}

/**
 * Parse a Wavefront .obj text string into normalized preview triangle buffers.
 * @param {string} objText - OBJ text.
 * @returns {null}
 */
export function parseObjPreviewMesh(objText) {
  if (typeof objText !== 'string' || !objText.trim()) return null;
  const verts = [];
  const rawPositions = [];
  const lines = objText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        verts.push([
          parseFloat(parts[1]) || 0,
          parseFloat(parts[2]) || 0,
          parseFloat(parts[3]) || 0,
        ]);
      }
    } else if (line.startsWith('f ')) {
      const parts = line.split(/\s+/).slice(1);
      const faceIdx = parts
        .map(tok => {
          const idx = parseInt(tok.split('/')[0], 10);
          if (!Number.isFinite(idx)) return -1;
          return idx < 0 ? verts.length + idx : idx - 1;
        })
        .filter(i => i >= 0 && i < verts.length);

      for (let i = 1; i + 1 < faceIdx.length; i++) {
        const a = verts[faceIdx[0]];
        const b = verts[faceIdx[i]];
        const c = verts[faceIdx[i + 1]];
        rawPositions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      }
    }
  }

  return normalizeToMapTile(rawPositions);
}

/**
 * Parse a .glb or self-contained .gltf (or .gltf with resolved external buffers)
 * into normalized preview triangle buffers + parsed glTF nodes/animations.
 * @param {string} bytesOrText - Bytes or text.
 * @param {boolean} [isGlb] - Is GLB.
 * @param {Array} [externalBuffers] - External buffers.
 * @returns {Object|null}
 */
export function parseGltfPreviewMesh(bytesOrText, isGlb = false, externalBuffers = []) {
  try {
    let gltf = null;
    let buffers = [];
    if (isGlb) {
      const arr =
        bytesOrText instanceof Uint8Array
          ? bytesOrText
          : bytesOrText instanceof ArrayBuffer
            ? new Uint8Array(bytesOrText)
            : null;
      if (!arr || arr.byteLength < 20) return null;
      const ab = arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength);
      const parsed = parseGLB(ab);
      gltf = parsed.json;
      buffers = parsed.buffers;
    } else {
      const text =
        typeof bytesOrText === 'string'
          ? bytesOrText
          : new TextDecoder().decode(
              bytesOrText instanceof Uint8Array ? bytesOrText : new Uint8Array(bytesOrText)
            );
      gltf = JSON.parse(text);
      buffers = (gltf.buffers || []).map((buf, idx) => {
        if (buf.uri && buf.uri.startsWith('data:')) {
          const b64 = buf.uri.split(',')[1] || '';
          const bin = atob(b64);
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return out.buffer;
        }
        return externalBuffers[idx] || new ArrayBuffer(0);
      });
    }

    const parsed = parseGLTF(gltf, buffers);
    const rawPositions = [];
    for (const mesh of parsed.meshes || []) {
      const pts = mesh.positions;
      if (!pts || pts.length < 9) continue;
      if (mesh.indices && mesh.indices.length >= 3) {
        for (let i = 0; i < mesh.indices.length; i++) {
          const vi = mesh.indices[i] * 3;
          if (vi + 2 < pts.length) {
            rawPositions.push(pts[vi], pts[vi + 1], pts[vi + 2]);
          }
        }
      } else {
        for (let i = 0; i < pts.length; i++) rawPositions.push(pts[i]);
      }
    }

    const normalized = normalizeToMapTile(rawPositions);
    if (!normalized) return null;
    return {
      ...normalized,
      animations: parsed.animations || [],
      nodes: parsed.nodes || [],
      baseColor: parsed.materials?.[0]?.baseColor || [0.55, 0.78, 1.0, 1.0],
    };
  } catch {
    return null;
  }
}
