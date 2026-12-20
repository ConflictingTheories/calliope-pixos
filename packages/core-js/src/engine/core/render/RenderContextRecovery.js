/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Initializes the optimized 1x1 pixel picker framebuffer on a RenderManager.
 * @param {import('./RenderManager.js').default} rm
 */
export function initPickerFBOForRenderManager(rm) {
  const { gl } = rm.engine;

  rm.pickerFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, rm.pickerFBO);

  rm.pickerTexture = gl.createTexture();
  rm.stats.trackTexture();
  gl.bindTexture(gl.TEXTURE_2D, rm.pickerTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rm.pickerTexture, 0);

  rm.pickerDepthBuffer = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rm.pickerDepthBuffer);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1, 1);
  gl.framebufferRenderbuffer(
    gl.FRAMEBUFFER,
    gl.DEPTH_ATTACHMENT,
    gl.RENDERBUFFER,
    rm.pickerDepthBuffer
  );

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    console.warn('Picker FBO is not complete:', status);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
}

/**
 * Re-initializes WebGL shaders/FBOs and re-uploads textures, chunk VAOs/VBOs,
 * and sprite buffers after a `webglcontextrestored` event.
 * @param {import('./RenderManager.js').default} rm
 * @returns {{ ok: boolean, texturesRehydrated: number, zonesRebuilt: number }}
 */
export function rehydrateRenderManagerContext(rm) {
  const gl = rm.engine?.gl;
  if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
    return { ok: false, texturesRehydrated: 0, zonesRebuilt: 0 };
  }

  if (rm.transitionManager) {
    rm.transitionManager.transitionGL = {};
  }
  rm.effectPrograms = {};
  rm.init();

  let texturesRehydrated = 0;
  const seenTextures = new Set();
  const tryRehydrateTex = tex => {
    if (!tex || seenTextures.has(tex)) return;
    seenTextures.add(tex);
    if (typeof tex.rehydrate === 'function' && tex.rehydrate()) {
      texturesRehydrated++;
    }
  };

  const rmCache = rm.engine?.resourceManager?.textureCache;
  if (rmCache && typeof rmCache.values === 'function') {
    for (const tex of rmCache.values()) tryRehydrateTex(tex);
  }
  const speeches = rm.engine?.resourceManager?.speeches;
  if (speeches && typeof speeches === 'object') {
    for (const sp of Object.values(speeches)) {
      if (typeof sp?.rehydrate === 'function') sp.rehydrate();
    }
  }

  let zonesRebuilt = 0;
  const world = rm.engine?.spritz?.world;
  const zones = new Set(world?.zoneList || []);
  if (world?.currentZone) zones.add(world.currentZone);

  for (const zone of zones) {
    if (!zone) continue;
    if (zone.tileset?.texture) tryRehydrateTex(zone.tileset.texture);
    if (Array.isArray(zone.chunks)) {
      for (const chunk of zone.chunks) {
        if (chunk?._vaoCache) chunk._vaoCache.clear();
      }
    }
    if (typeof zone.rebuildMeshes === 'function') {
      zone.rebuildMeshes();
      zonesRebuilt++;
    } else if (typeof zone.buildChunks === 'function') {
      zone.buildChunks();
      zonesRebuilt++;
    }
    for (const sp of zone.spriteList || []) {
      if (sp?._vaoCache) sp._vaoCache.clear();
      tryRehydrateTex(sp?.texture);
    }
  }

  rm.engine?._callbackManager?.emit?.('renderer:context-restored', {
    texturesRehydrated,
    zonesRebuilt,
  });
  return { ok: true, texturesRehydrated, zonesRebuilt };
}
