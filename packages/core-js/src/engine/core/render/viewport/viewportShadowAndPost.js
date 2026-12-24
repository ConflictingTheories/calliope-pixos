/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Post-processing sync and directional depth shadow pass helpers for `UnifiedViewportRenderer`.
 */

import { applyPostEffects } from '../../scene/zone/ZonePostEffects.js';
import {
  IDENTITY_4,
  buildModelWorldTransform,
  getModelGlBuffers,
  resolveSubmeshTransform,
} from './viewportModels.js';

/**
 * Syncs `EffectManager` active effects with `scene.postProcessing` using the
 * exact same `applyPostEffects()` helper as the live game runtime.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} resolvedAtmo
 * @param {Record<string, any>|null} postProcessing
 * @returns {boolean} True when post-processing FBO pass is active.
 */
export function syncViewportPostEffects(state, gl, resolvedAtmo, postProcessing) {
  const em = state.effectManager;
  if (!em) return false;

  const w = Math.max(1, gl.canvas?.width || 1);
  const h = Math.max(1, gl.canvas?.height || 1);
  if (em.width !== w || em.height !== h) {
    em.handleResize(w, h);
  }

  const pp = postProcessing && typeof postProcessing === 'object' ? postProcessing : null;
  if (state.lastPostRef !== pp) {
    state.lastPostRef = pp;
    let sig = '';
    try {
      sig = pp ? JSON.stringify(pp) : '';
    } catch {
      sig = String(Date.now());
    }
    if (state.lastPostSig !== sig) {
      state.lastPostSig = sig;
      applyPostEffects(em, pp, resolvedAtmo, false);
    }
  }

  return em.activeEffects.length > 0;
}

/**
 * Executes the real `ShadowManager` directional depth shadow pass for static terrain
 * and placed 3D model objects.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} resolvedAtmo
 * @param {Array<Array<any>>} cells
 * @param {boolean} hasTexture
 * @param {Array<any>} [objects=[]]
 * @param {Map<string, any>|null} [modelMeshCache=null]
 * @param {Function|null} [evaluateAnimation=null]
 * @param {Record<string, any>|null} [scene=null]
 * @param {number|null} [frameTimeSec=null]
 */
export function runViewportShadowPass(
  state,
  gl,
  resolvedAtmo,
  cells,
  hasTexture,
  objects = [],
  modelMeshCache = null,
  evaluateAnimation = null,
  scene = null,
  frameTimeSec = null
) {
  const shadowMgr = state.shadowManager;
  const shadowProg = state.shadowProgram;
  const shadowAdapter = state.shadowAdapter;
  const sm = state.staticMesh;
  if (!shadowMgr || !shadowProg || !shadowAdapter || !sm.buffers || sm.vertexCount <= 0) return;

  const rawShadows = resolvedAtmo.shadows;
  const shadowCfg =
    typeof rawShadows === 'boolean'
      ? { enabled: rawShadows }
      : rawShadows && typeof rawShadows === 'object'
        ? rawShadows
        : { enabled: true };
  const cols = cells[0]?.length || 16;
  const rows = cells.length || 16;
  const sunDir = Array.isArray(resolvedAtmo.sunDirection)
    ? resolvedAtmo.sunDirection.join(',')
    : '';
  const showTiles = scene?.showTiles !== false;
  const hasAnimatedObjects =
    Array.isArray(objects) &&
    modelMeshCache &&
    objects.some(o => {
      if (!o) return false;
      const m = modelMeshCache.get(o.type);
      return Boolean(m?.animations?.length > 0 && (o.animation || o.animationAutoplay !== false));
    });
  const shadowKey = hasAnimatedObjects
    ? null
    : `${sm.vertexCount}:${cols}x${rows}:${objects?.length || 0}:${sunDir}:${Boolean(shadowCfg.enabled)}:${shadowCfg.resolution || ''}:${shadowCfg.castFromTerrain !== false && showTiles}:${shadowCfg.castFromObjects !== false}`;

  if (
    shadowKey &&
    state.shadowCacheKey === shadowKey &&
    state.shadowCacheDeps === sm.deps &&
    state.shadowCacheObjects === objects &&
    shadowMgr.passRenderedThisFrame
  ) {
    return;
  }

  shadowMgr.configure(shadowCfg);
  shadowAdapter.atmosphere = resolvedAtmo;
  shadowAdapter.engine.spritz.world.currentZone = { size: [cols, rows], bounds: [0, 0] };

  if ((shadowCfg.castFromTerrain === false || !showTiles) && shadowCfg.castFromObjects === false) {
    shadowMgr.passRenderedThisFrame = false;
    state.shadowCacheKey = null;
    return;
  }

  if (!shadowMgr.beginShadowPass()) return;
  state.shadowCacheKey = shadowKey;
  state.shadowCacheDeps = sm.deps;
  state.shadowCacheObjects = objects;

  if (shadowCfg.castFromTerrain !== false && showTiles) {
    shadowAdapter.uModelMat = IDENTITY_4;
    if (shadowProg.aVertexPosition >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, sm.buffers.position);
      gl.enableVertexAttribArray(shadowProg.aVertexPosition);
      gl.vertexAttribPointer(shadowProg.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
    }
    if (shadowProg.aTextureCoord >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, sm.buffers.uv);
      gl.enableVertexAttribArray(shadowProg.aTextureCoord);
      gl.vertexAttribPointer(shadowProg.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
    }
    if (hasTexture && state.texture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.texture);
    }
    shadowProg.setMatrixUniforms({ sampler: hasTexture ? 1.0 : 0.0, alphaCutoff: 0.15 });
    gl.drawArrays(gl.TRIANGLES, 0, sm.vertexCount);
  }

  if (
    shadowCfg.castFromObjects !== false &&
    Array.isArray(objects) &&
    objects.length > 0 &&
    modelMeshCache
  ) {
    for (const obj of objects) {
      if (!obj) continue;
      const mesh = modelMeshCache.get(obj.type);
      if (!mesh || !mesh.vertexCount || !mesh.positions) continue;
      const {
        modelMatrix: baseModelMat,
        baseScale,
        poseMap,
      } = buildModelWorldTransform(obj, mesh, evaluateAnimation, scene, frameTimeSec);
      const buffers = getModelGlBuffers(state, gl, mesh);
      if (shadowProg.aVertexPosition >= 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
        gl.enableVertexAttribArray(shadowProg.aVertexPosition);
        gl.vertexAttribPointer(shadowProg.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
      }
      if (shadowProg.aTextureCoord >= 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
        gl.enableVertexAttribArray(shadowProg.aTextureCoord);
        gl.vertexAttribPointer(shadowProg.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
      }
      const submeshes =
        Array.isArray(mesh.submeshes) && mesh.submeshes.length > 0
          ? mesh.submeshes
          : [{ start: 0, count: mesh.vertexCount }];
      for (const sub of submeshes) {
        const { modelMatrix, effScale } = resolveSubmeshTransform(
          baseModelMat,
          baseScale,
          mesh,
          sub,
          poseMap
        );
        shadowAdapter.uModelMat = modelMatrix;
        shadowProg.setMatrixUniforms({ scale: effScale, sampler: 0.0, alphaCutoff: 0.0 });
        gl.drawArrays(gl.TRIANGLES, sub.start, sub.count);
      }
    }
    shadowAdapter.uModelMat = IDENTITY_4;
  }

  shadowMgr.endShadowPass();
}
