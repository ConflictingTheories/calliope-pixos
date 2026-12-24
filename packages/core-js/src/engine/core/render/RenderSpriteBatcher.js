/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { buildSpriteInstanceData, INSTANCED_SPRITE_QUAD } from './viewport/UnifiedWebGLRenderer.js';

/**
 * Builds CPU-side instance data for a batched sprite draw.
 * @param {import('./RenderManager.js').default} rm
 * @param {Array<Record<string, any>>} instances
 */
export function createSpriteBatchForRenderManager(rm, instances) {
  if (!rm.engine?.gl) return null;
  const { transformData, uvData, instanceCount } = buildSpriteInstanceData(instances);
  return { transformData, uvData, instanceCount, vertexCount: 6 };
}

/**
 * Ensures the shared instanced sprite VAO/buffers exist with at least `needed` capacity.
 * @param {import('./RenderManager.js').default} rm
 * @param {number} needed
 */
export function ensureSpriteBatchResourcesForRenderManager(rm, needed) {
  const gl = rm.engine?.gl;
  const program = rm.shaderProgram;
  if (!gl || !program || typeof gl.createVertexArray !== 'function') return null;

  if (rm._spriteBatch && rm._spriteBatch.capacity >= needed) return rm._spriteBatch;

  disposeSpriteBatchResourcesForRenderManager(rm);

  const capacity = Math.max(16, 1 << Math.ceil(Math.log2(Math.max(1, needed))));
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, INSTANCED_SPRITE_QUAD, gl.STATIC_DRAW);
  const posLoc = program.aVertexPosition;
  if (posLoc >= 0) {
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, 12, 0);
  }

  const transformBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, transformBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, capacity * 16 * 4, gl.DYNAMIC_DRAW);
  const baseLoc = program.aInstanceMatrix;
  for (let col = 0; col < 4; col += 1) {
    const loc = baseLoc >= 0 ? baseLoc + col : -1;
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 64, col * 16);
      gl.vertexAttribDivisor(loc, 1);
    }
  }

  const uvBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, capacity * 4 * 4, gl.DYNAMIC_DRAW);
  const uvLoc = program.aInstanceUV;
  if (uvLoc >= 0) {
    gl.enableVertexAttribArray(uvLoc);
    gl.vertexAttribPointer(uvLoc, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(uvLoc, 1);
  }

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  rm._spriteBatch = { vao, quadBuffer, transformBuffer, uvBuffer, capacity };
  return rm._spriteBatch;
}

/**
 * Releases the shared instanced sprite VAO/buffers.
 * @param {import('./RenderManager.js').default} rm
 */
export function disposeSpriteBatchResourcesForRenderManager(rm) {
  const gl = rm.engine?.gl;
  const res = rm._spriteBatch;
  rm._spriteBatch = null;
  if (!gl || !res) return;
  if (typeof gl.deleteVertexArray === 'function' && res.vao) gl.deleteVertexArray(res.vao);
  if (typeof gl.deleteBuffer === 'function') {
    if (res.quadBuffer) gl.deleteBuffer(res.quadBuffer);
    if (res.transformBuffer) gl.deleteBuffer(res.transformBuffer);
    if (res.uvBuffer) gl.deleteBuffer(res.uvBuffer);
  }
}

/**
 * Draws a batched sprite group with one shared uniform setup, one texture bind,
 * and two instanced draw calls (main + occluded silhouette).
 * @param {import('./RenderManager.js').default} rm
 * @param {{ transformData: Float32Array, uvData: Float32Array, instanceCount: number, vertexCount?: number }|null} batch
 * @param {object|null} [texture=null]
 * @returns {boolean}
 */
export function drawSpriteBatchForRenderManager(rm, batch, texture = null) {
  const gl = rm.engine?.gl;
  const program = rm.shaderProgram;
  if (
    !gl ||
    !program ||
    !batch ||
    !batch.instanceCount ||
    typeof gl.drawArraysInstanced !== 'function' ||
    !(program.aInstanceMatrix >= 0)
  ) {
    return false;
  }

  const res = ensureSpriteBatchResourcesForRenderManager(rm, batch.instanceCount);
  if (!res) return false;

  texture?.attach?.();

  if (program.aVertexNormal !== -1 && program.aVertexNormal !== undefined) {
    gl.disableVertexAttribArray(program.aVertexNormal);
    gl.vertexAttrib3f(program.aVertexNormal, 0.0, -0.944, 0.33);
  }

  program.setMatrixUniforms({
    id: [0, 0, 0, 1],
    isSelected: false,
    sampler: 1.0,
    colorMultiplier: [1, 1, 1, 1],
    isBillboard: true,
    ...(rm.atmosphere?.rimLightColor ? { rimLightColor: rm.atmosphere.rimLightColor } : {}),
  });
  if (program.uUseInstancing) gl.uniform1f(program.uUseInstancing, 1.0);

  gl.bindVertexArray(res.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, res.transformBuffer);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.transformData);
  gl.bindBuffer(gl.ARRAY_BUFFER, res.uvBuffer);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.uvData);

  const vertexCount = batch.vertexCount || 6;
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, vertexCount, batch.instanceCount);

  const shouldDrawSilhouette =
    Boolean(program.uSilhouettePass) &&
    rm.enableSpriteSilhouette !== false &&
    batch.enableSilhouette !== false;
  if (shouldDrawSilhouette) {
    gl.uniform1f(program.uSilhouettePass, 1.0);
    gl.depthFunc(gl.GREATER);
    gl.depthMask(false);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, vertexCount, batch.instanceCount);
    gl.uniform1f(program.uSilhouettePass, 0.0);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
  }

  gl.bindVertexArray(null);
  if (program.uUseInstancing) gl.uniform1f(program.uUseInstancing, 0.0);
  return true;
}
