/*
 * ---------------------------------------------------------------
 *     PixoSpritz – Editor – Offline WebGL2 GLB / GLTF 2.0 Renderer
 * ---------------------------------------------------------------
 * WebGL2 (with WebGL1 fallback) skinned-mesh viewer & sprite baker.
 * Pure glTF/OBJ parsing and pose evaluation live in `./gltfAssetParser.js`
 * and are re-exported here for backward compatibility.
 * Texture uploads delegate to `core-js` `createViewportTextureFromImage`.
 */

import { createViewportTextureFromImage } from '../../../../core-js/src/engine/core/render/UnifiedViewportRenderer.js';
import { linkGlProgram } from '../../../../core-js/src/engine/core/render/ShaderManager.js';
import {
  quatFromEulerDeg,
  mat4Identity,
  mat4Multiply,
  mat4FromTRS,
  mat4Perspective,
  mat4LookAt,
} from './gltfMath.js';
import {
  MAX_JOINTS,
  parseGltfAsset,
  parseObjAsset,
  parse3DModelAsset,
  evaluateGltfPose,
  mergeBounds,
  findBoneByHint,
} from './gltfAssetParser.js';

export {
  MAX_JOINTS,
  parseGltfAsset,
  parseObjAsset,
  parse3DModelAsset,
  evaluateGltfPose,
  mergeBounds,
  findBoneByHint,
};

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

    // 3-point 2.5HD studio lighting (warm key + cool fill + gentle rim)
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

/**
 * Creates a WebGL texture via the canonical core-js UnifiedViewportRenderer helper.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} img - Img.
 */
function createTextureFromImage(gl, img) {
  const tex = createViewportTextureFromImage(gl, img, {
    flipY: false,
    minFilter: gl.LINEAR,
    magFilter: gl.NEAREST,
  });
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

/**
 * Decodes image element.
 * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
 * @param {string} mimeType - Mime type.
 * @returns {Promise}
 */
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
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {*} asset - Asset.
 * @param {{ yawDeg?: any, pitchDeg?: any, distanceScale?: number, exposure?: any, [key: string]: any }} [options] - Options.
 * @returns {Record<string, any>}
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

  const program = linkGlProgram(gl, VERT_SHADER, FRAG_SHADER, { label: 'gltf-viewer' });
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
      if (typeof gl.isContextLost !== 'function' || !gl.isContextLost()) {
        try {
          gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
        } catch {
          // Best-effort GPU context release on model preview teardown
        }
      }
    },
  };
}
