/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Wavefront OBJ/MTL parser and shared base64/data-URI byte decoders.
 */

import { computeAssetBounds } from './gltfPoseAndBounds.js';

/**
 * Decodes base64 to bytes.
 * @param {*} b64 - B64.
 * @returns {Uint8Array}
 */
export function decodeBase64ToBytes(b64) {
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
export function decodeDataUriBytes(uri) {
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
