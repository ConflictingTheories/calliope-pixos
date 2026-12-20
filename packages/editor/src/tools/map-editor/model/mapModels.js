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
 * @returns {*|null}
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

const MIN_BOUND_EXTENT = 0.001;

/**
 * Compute flat triangle face normals for raw vertex positions (3 floats per vertex).
 * @param {Float32Array|number[]} positions
 * @returns {Float32Array}
 */
function computeFlatNormals(positions) {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ax = positions[i],
      ay = positions[i + 1],
      az = positions[i + 2];
    const bx = positions[i + 3],
      by = positions[i + 4],
      bz = positions[i + 5];
    const cx = positions[i + 6],
      cy = positions[i + 7],
      cz = positions[i + 8];
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az;
    const vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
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
  return normals;
}

/**
 * Build a canonical Y-up preview mesh matching `ModelObject.onLoadFromZip()` in core-js:
 * preserves true model-local origin/pivot, smooth vertex normals, and computes the exact
 * same normalization scale (`1 / max(spanX, spanZ)` for glTF/GLB; `1 / max(spanX, spanY, spanZ)`
 * for OBJ) so 3D models render at identical scale and orientation in the Studio viewport and Console.
 * @param {Float32Array|number[]} rawPositions
 * @param {Float32Array|number[]|null} rawNormals
 * @param {Float32Array|number[]|null} rawUvs
 * @param {'gltf'|'obj'} format
 * @param {Array<{ start: number, count: number, baseColor?: number[] }>} [submeshes]
 * @returns {Object|null}
 */
function buildCanonicalPreviewMesh(
  rawPositions,
  rawNormals = null,
  rawUvs = null,
  format = 'gltf',
  submeshes = null
) {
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
  const spanX = Math.max(MIN_BOUND_EXTENT, maxX - minX);
  const spanY = Math.max(MIN_BOUND_EXTENT, maxY - minY);
  const spanZ = Math.max(MIN_BOUND_EXTENT, maxZ - minZ);
  const normScale =
    format === 'obj'
      ? 1 / Math.max(spanX, spanY, spanZ, MIN_BOUND_EXTENT)
      : 1 / Math.max(spanX, spanZ, MIN_BOUND_EXTENT);

  const positions =
    rawPositions instanceof Float32Array ? rawPositions : new Float32Array(rawPositions);
  const vertCount = positions.length / 3;
  const normals =
    rawNormals && rawNormals.length === positions.length
      ? rawNormals instanceof Float32Array
        ? rawNormals
        : new Float32Array(rawNormals)
      : computeFlatNormals(positions);
  const uvs =
    rawUvs && rawUvs.length === vertCount * 2
      ? rawUvs instanceof Float32Array
        ? rawUvs
        : new Float32Array(rawUvs)
      : new Float32Array(vertCount * 2);

  return {
    positions,
    normals,
    uvs,
    vertexCount: vertCount,
    normScale,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
    modelSpace: 'y-up',
    format,
    ...(Array.isArray(submeshes) && submeshes.length > 0 ? { submeshes } : {}),
  };
}

/**
 * Parse material diffuse (`Kd`), specular (`Ks`), and shininess (`Ns`) properties
 * from a companion Wavefront `.mtl` file, matching `ModelObject.drawTexturedObj()`.
 * @param {string|null} mtlText
 * @returns {Map<string, { baseColor: number[], specular: number[], specularExponent: number }>}
 */
function parseMtlMaterials(mtlText) {
  const map = new Map();
  if (typeof mtlText !== 'string' || !mtlText.trim()) return map;
  let current = null;
  const ensure = name => {
    if (!map.has(name)) {
      map.set(name, {
        baseColor: [0.7, 0.7, 0.7],
        specular: [0.15, 0.15, 0.18],
        specularExponent: 16,
        textureUri: null,
      });
    }
    return map.get(name);
  };
  for (const rawLine of mtlText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('newmtl ')) {
      current = line.slice(7).trim();
      if (current) ensure(current);
    } else if (current && line.startsWith('Kd ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        ensure(current).baseColor = [
          parseFloat(parts[1]) || 0.7,
          parseFloat(parts[2]) || 0.7,
          parseFloat(parts[3]) || 0.7,
        ];
      }
    } else if (current && line.startsWith('Ks ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        ensure(current).specular = [
          parseFloat(parts[1]) || 0,
          parseFloat(parts[2]) || 0,
          parseFloat(parts[3]) || 0,
        ];
      }
    } else if (current && line.startsWith('Ns ')) {
      const ns = parseFloat(line.slice(3).trim());
      if (Number.isFinite(ns) && ns > 0) {
        ensure(current).specularExponent = ns;
      }
    } else if (current && line.startsWith('map_Kd ')) {
      const texPath = line.slice(7).trim().split(/\s+/).pop();
      if (texPath) ensure(current).textureUri = texPath;
    }
  }
  return map;
}

/**
 * Parse a Wavefront .obj text string into canonical preview triangle buffers.
 * @param {string} objText - OBJ text.
 * @param {string|null} [mtlText=null] - Optional companion MTL text for diffuse/specular materials.
 * @returns {Object|null}
 */
export function parseObjPreviewMesh(objText, mtlText = null) {
  if (typeof objText !== 'string' || !objText.trim()) return null;
  const verts = [];
  const vnorms = [];
  const vuvs = [];
  const mtlMaterials = parseMtlMaterials(mtlText);
  const rawPositions = [];
  const rawNormals = [];
  const rawUvs = [];
  let hasExplicitNormals = false;
  let hasExplicitUvs = false;
  const submeshes = [];
  let currentMtl = null;
  let currentStart = 0;

  const flushSubmesh = () => {
    const endVert = rawPositions.length / 3;
    if (endVert > currentStart) {
      const mat = currentMtl ? mtlMaterials.get(currentMtl) : null;
      submeshes.push({
        start: currentStart,
        count: endVert - currentStart,
        baseColor: mat?.baseColor || [0.7, 0.7, 0.7],
        specular: mat?.specular || [0.15, 0.15, 0.18],
        specularExponent: mat?.specularExponent || 16,
        ...(mat?.textureUri ? { textureUri: mat.textureUri } : {}),
      });
      currentStart = endVert;
    }
  };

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
    } else if (line.startsWith('vt ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 3) {
        vuvs.push([parseFloat(parts[1]) || 0, 1 - (parseFloat(parts[2]) || 0)]);
      }
    } else if (line.startsWith('vn ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        vnorms.push([
          parseFloat(parts[1]) || 0,
          parseFloat(parts[2]) || 0,
          parseFloat(parts[3]) || 0,
        ]);
      }
    } else if (line.startsWith('usemtl ')) {
      flushSubmesh();
      currentMtl = line.slice(7).trim();
    } else if (line.startsWith('f ')) {
      const parts = line.split(/\s+/).slice(1);
      const faceVerts = [];
      for (const tok of parts) {
        const comps = tok.split('/');
        const vi = parseInt(comps[0], 10);
        if (!Number.isFinite(vi)) continue;
        const resolvedV = vi < 0 ? verts.length + vi : vi - 1;
        if (resolvedV < 0 || resolvedV >= verts.length) continue;
        let resolvedT = -1;
        if (comps[1]) {
          const ti = parseInt(comps[1], 10);
          if (Number.isFinite(ti)) {
            const rt = ti < 0 ? vuvs.length + ti : ti - 1;
            if (rt >= 0 && rt < vuvs.length) resolvedT = rt;
          }
        }
        let resolvedN = -1;
        if (comps[2]) {
          const ni = parseInt(comps[2], 10);
          if (Number.isFinite(ni)) {
            const rn = ni < 0 ? vnorms.length + ni : ni - 1;
            if (rn >= 0 && rn < vnorms.length) resolvedN = rn;
          }
        }
        faceVerts.push({ v: resolvedV, t: resolvedT, n: resolvedN });
      }

      for (let i = 1; i + 1 < faceVerts.length; i++) {
        const tri = [faceVerts[0], faceVerts[i], faceVerts[i + 1]];
        const a = verts[tri[0].v];
        const b = verts[tri[1].v];
        const c = verts[tri[2].v];
        rawPositions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        if (tri[0].t >= 0 && tri[1].t >= 0 && tri[2].t >= 0) {
          hasExplicitUvs = true;
          const ta = vuvs[tri[0].t];
          const tb = vuvs[tri[1].t];
          const tc = vuvs[tri[2].t];
          rawUvs.push(ta[0], ta[1], tb[0], tb[1], tc[0], tc[1]);
        } else {
          rawUvs.push(0, 0, 0, 0, 0, 0);
        }
        if (tri[0].n >= 0 && tri[1].n >= 0 && tri[2].n >= 0) {
          hasExplicitNormals = true;
          const na = vnorms[tri[0].n];
          const nb = vnorms[tri[1].n];
          const nc = vnorms[tri[2].n];
          rawNormals.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
        } else {
          rawNormals.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
        }
      }
    }
  }
  flushSubmesh();

  const built = buildCanonicalPreviewMesh(
    rawPositions,
    hasExplicitNormals && rawNormals.length === rawPositions.length ? rawNormals : null,
    hasExplicitUvs ? rawUvs : null,
    'obj',
    submeshes
  );
  if (!built) return null;
  return {
    ...built,
    baseColor: submeshes[0]?.baseColor || [0.7, 0.7, 0.7],
  };
}

/**
 * Parse a .glb or self-contained .gltf (or .gltf with resolved external buffers)
 * into canonical preview triangle buffers + parsed glTF nodes/animations.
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
    const rawNormals = [];
    const rawUvs = [];
    const submeshes = [];
    let hasAllNormals = true;
    let hasAnyUvs = false;

    const meshesList = parsed.meshes || [];
    for (let mi = 0; mi < meshesList.length; mi++) {
      const mesh = meshesList[mi];
      const pts = mesh.positions;
      const nrm = mesh.normals;
      const uvs = mesh.uvs;
      if (!pts || pts.length < 9) continue;
      const startVert = rawPositions.length / 3;
      const mat = parsed.materials?.[mesh.materialIndex || 0];
      const baseColor = mat?.baseColor || [0.7, 0.7, 0.7, 1.0];
      const metallic = mat?.metallic ?? 1.0;
      const roughness = mat?.roughness ?? 1.0;
      const specVal = metallic * 0.5;
      const specExp = (1 - roughness) * 100 + 2;

      if (mesh.indices && mesh.indices.length >= 3) {
        for (let i = 0; i < mesh.indices.length; i++) {
          const vIdx = mesh.indices[i];
          const vi = vIdx * 3;
          const ti = vIdx * 2;
          if (vi + 2 < pts.length) {
            rawPositions.push(pts[vi], pts[vi + 1], pts[vi + 2]);
            if (nrm && vi + 2 < nrm.length) {
              rawNormals.push(nrm[vi], nrm[vi + 1], nrm[vi + 2]);
            } else {
              hasAllNormals = false;
            }
            if (uvs && ti + 1 < uvs.length) {
              hasAnyUvs = true;
              rawUvs.push(uvs[ti], uvs[ti + 1]);
            } else {
              rawUvs.push(0, 0);
            }
          }
        }
      } else {
        const vCount = Math.floor(pts.length / 3);
        for (let i = 0; i < pts.length; i++) rawPositions.push(pts[i]);
        if (nrm && nrm.length === pts.length) {
          for (let i = 0; i < nrm.length; i++) rawNormals.push(nrm[i]);
        } else {
          hasAllNormals = false;
        }
        if (uvs && uvs.length >= vCount * 2) {
          hasAnyUvs = true;
          for (let i = 0; i < vCount * 2; i++) rawUvs.push(uvs[i]);
        } else {
          for (let i = 0; i < vCount * 2; i++) rawUvs.push(0);
        }
      }

      const endVert = rawPositions.length / 3;
      if (endVert > startVert) {
        submeshes.push({
          start: startVert,
          count: endVert - startVert,
          meshIndex: mesh.meshIndex ?? mi,
          baseColor: [baseColor[0] ?? 0.7, baseColor[1] ?? 0.7, baseColor[2] ?? 0.7],
          specular: [specVal, specVal, specVal],
          specularExponent: specExp,
          ...(mat?.baseColorTextureDataUrl ? { textureDataUrl: mat.baseColorTextureDataUrl } : {}),
          ...(mat?.baseColorTextureUri ? { textureUri: mat.baseColorTextureUri } : {}),
        });
      }
    }

    const built = buildCanonicalPreviewMesh(
      rawPositions,
      hasAllNormals && rawNormals.length === rawPositions.length ? rawNormals : null,
      hasAnyUvs ? rawUvs : null,
      'gltf',
      submeshes
    );
    if (!built) return null;
    return {
      ...built,
      animations: parsed.animations || [],
      nodes: parsed.nodes || [],
      baseColor: parsed.materials?.[0]?.baseColor ||
        submeshes[0]?.baseColor || [0.7, 0.7, 0.7, 1.0],
    };
  } catch {
    return null;
  }
}
