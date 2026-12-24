/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export function createBufferForRenderManager(rm, contents, type, itemSize) {
  const { gl } = rm.engine;
  const buf = gl.createBuffer();
  rm.stats.trackBuffer();
  buf.itemSize = itemSize;
  const data = contents instanceof Float32Array ? contents : new Float32Array(contents);
  buf.numItems = data.length / itemSize;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, type);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  return buf;
}

export function updateBufferForRenderManager(rm, buffer, contents) {
  const { gl } = rm.engine;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferSubData(
    gl.ARRAY_BUFFER,
    0,
    contents instanceof Float32Array ? contents : new Float32Array(contents)
  );
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
}

export function bindBufferForRenderManager(rm, buffer, attribute) {
  const { gl } = rm.engine;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute, buffer.itemSize, gl.FLOAT, false, 0, 0);
}

export function bindChunkVaoForRenderManager(
  rm,
  chunk,
  shaderProgram,
  { hasNorm = false, hasAO = false, hasEm = false, hasSurface = false } = {}
) {
  const gl = rm.engine?.gl;
  if (!gl || !chunk) return false;
  const canUseVao =
    typeof gl.createVertexArray === 'function' && typeof gl.bindVertexArray === 'function';
  const bindAttrs = () => {
    rm.bindBuffer(chunk.vPos, shaderProgram.aVertexPosition);
    rm.bindBuffer(chunk.vTex, shaderProgram.aTextureCoord);
    if (chunk.vNorm && hasNorm) rm.bindBuffer(chunk.vNorm, shaderProgram.aVertexNormal);
    if (chunk.vAO && hasAO) rm.bindBuffer(chunk.vAO, shaderProgram.aVertexAO);
    if (chunk.vEmissive && hasEm) rm.bindBuffer(chunk.vEmissive, shaderProgram.aVertexEmissive);
    if (chunk.vSurface && hasSurface) {
      rm.bindBuffer(chunk.vSurface, shaderProgram.aVertexSurface);
    }
  };
  if (!canUseVao) {
    bindAttrs();
    return false;
  }
  const key = `${shaderProgram.aVertexPosition}:${shaderProgram.aTextureCoord}:${hasNorm ? shaderProgram.aVertexNormal : -1}:${hasAO ? shaderProgram.aVertexAO : -1}:${hasEm ? shaderProgram.aVertexEmissive : -1}:${hasSurface ? shaderProgram.aVertexSurface : -1}`;
  if (!chunk._vaoCache) chunk._vaoCache = new Map();
  let vao = chunk._vaoCache.get(key);
  if (!vao) {
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    bindAttrs();
    chunk._vaoCache.set(key, vao);
  } else {
    gl.bindVertexArray(vao);
  }
  return true;
}

export function getStatsForRenderManager(rm) {
  return {
    ...rm.stats.snapshot(),
    tilesDrawn: rm.debug?.tilesDrawn ?? 0,
    spritesDrawn: rm.debug?.spritesDrawn ?? 0,
    objectsDrawn: rm.debug?.objectsDrawn ?? 0,
  };
}

export function precacheShadersForRenderManager(
  rm,
  effectNames = ['bloom', 'vignette', 'colorGrade', 'focalShift']
) {
  const em = rm.effectManager;
  if (!em || typeof em.getEffectProgram !== 'function') return [];
  const warmed = [];
  for (const name of effectNames) {
    if (!name) continue;
    try {
      if (em.getEffectProgram(String(name))) {
        warmed.push(String(name));
      }
    } catch {
      // Ignore unavailable effect shader in headless/partial contexts
    }
  }
  return warmed;
}
