/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debugWarn } from '../../../utils/debugLogger.js';

export const HDR_LINEAR_EFFECTS = new Set(['ssao', 'lightShafts', 'bloom', 'focalShift']);
export const FUSIBLE_TAIL_EFFECTS = new Set(['toneMap', 'colorGrade', 'vignette', 'filmGrain']);

/**
 * Resolves the multisampled MSAA FBO into the sampleable scene FBO (color + depth).
 * @param {import('./EffectManager.js').default} em
 */
export function resolveMsaaToScene(em) {
  if (!em.msaaActive || !em.msaaFBO || !em.sceneFBO) return;
  const gl = em.gl;
  if (typeof gl.blitFramebuffer !== 'function') return;

  const readTarget = gl.READ_FRAMEBUFFER || gl.FRAMEBUFFER;
  const drawTarget = gl.DRAW_FRAMEBUFFER || gl.FRAMEBUFFER;
  gl.bindFramebuffer(readTarget, em.msaaFBO);
  gl.bindFramebuffer(drawTarget, em.sceneFBO);
  gl.blitFramebuffer(
    0,
    0,
    em.width,
    em.height,
    0,
    0,
    em.width,
    em.height,
    gl.COLOR_BUFFER_BIT,
    gl.NEAREST || gl.LINEAR
  );
  const needDepth = em.hasDepthTexture && em._activeEffectsNeedDepth();
  if (needDepth) {
    gl.blitFramebuffer(
      0,
      0,
      em.width,
      em.height,
      0,
      0,
      em.width,
      em.height,
      gl.DEPTH_BUFFER_BIT,
      gl.NEAREST || gl.LINEAR
    );
  }
  // Apple/mobile TBDR: discard multisampled renderbuffer tile memory after resolving
  // so the GPU never flushes 4x MSAA buffers back to DRAM.
  const msaaAttachments = [];
  if (gl.COLOR_ATTACHMENT0 !== undefined) msaaAttachments.push(gl.COLOR_ATTACHMENT0);
  if (gl.DEPTH_ATTACHMENT !== undefined) msaaAttachments.push(gl.DEPTH_ATTACHMENT);
  em._invalidateFbo(readTarget, msaaAttachments);

  gl.bindFramebuffer(readTarget, null);
  gl.bindFramebuffer(drawTarget, null);
}

/**
 * Binds scene depth texture and camera near/far uniforms if declared by a shader.
 * @param {import('./EffectManager.js').default} em
 * @param {WebGLProgram} program
 */
export function bindDepthUniforms(em, program) {
  const gl = em.gl;
  const uniforms = program.uniforms || {};
  if (uniforms.uHasDepthTexture !== undefined && uniforms.uHasDepthTexture !== null) {
    gl.uniform1f(uniforms.uHasDepthTexture, em.hasDepthTexture ? 1.0 : 0.0);
  }
  if (
    em.hasDepthTexture &&
    em.sceneDepthTexture &&
    uniforms.uDepthTexture !== undefined &&
    uniforms.uDepthTexture !== null
  ) {
    const tex1 = gl.TEXTURE1 || gl.TEXTURE0 + 1;
    gl.activeTexture(tex1);
    gl.bindTexture(gl.TEXTURE_2D, em.sceneDepthTexture);
    gl.uniform1i(uniforms.uDepthTexture, 1);
    gl.activeTexture(gl.TEXTURE0);
  }
  const cam = em.renderManager?.camera;
  if (uniforms.uCameraNear !== undefined && uniforms.uCameraNear !== null) {
    gl.uniform1f(uniforms.uCameraNear, cam?.zNear ?? 0.1);
  }
  if (uniforms.uCameraFar !== undefined && uniforms.uCameraFar !== null) {
    gl.uniform1f(uniforms.uCameraFar, cam?.zFar ?? 160.0);
  }
}

/**
 * Uploads combined uniforms for the fused `finalComposite` pass.
 * @param {import('./EffectManager.js').default} em
 * @param {WebGLProgram} program
 * @param {string[]} tailIds
 * @param {boolean} autoToneMapAdded
 */
export function uploadFusedTailUniforms(em, program, tailIds, autoToneMapAdded) {
  const gl = em.gl;
  const u = program.uniforms || {};
  const hasTm = tailIds.includes('toneMap');
  const hasCg = tailIds.includes('colorGrade');
  const hasVig = tailIds.includes('vignette');
  const hasGrain = tailIds.includes('filmGrain');

  if (u.uApplyToneMap) gl.uniform1f(u.uApplyToneMap, hasTm ? 1.0 : 0.0);
  if (hasTm) {
    const def = em.registry.toneMap?.defaults || {};
    const ov = em.effectParams.toneMap || {};
    const mode =
      autoToneMapAdded && !em.effectParams.toneMap
        ? em.pipelineConfig.toneMapMode
        : (ov.uMode ?? def.uMode ?? 0);
    const exp =
      autoToneMapAdded && !em.effectParams.toneMap
        ? em.pipelineConfig.toneMapExposure
        : (ov.uExposure ?? def.uExposure ?? 1.0);
    const tint = ov.uTint ?? def.uTint ?? [1, 1, 1];
    if (u.uTmMode) gl.uniform1i(u.uTmMode, Math.trunc(Number(mode) || 0));
    if (u.uTmExposure) gl.uniform1f(u.uTmExposure, Number(exp) || 1.0);
    if (u.uTmGamma) gl.uniform1f(u.uTmGamma, Number(ov.uGamma ?? def.uGamma ?? 1.0));
    if (u.uTmContrast) gl.uniform1f(u.uTmContrast, Number(ov.uContrast ?? def.uContrast ?? 1.0));
    if (u.uTmSaturation)
      gl.uniform1f(u.uTmSaturation, Number(ov.uSaturation ?? def.uSaturation ?? 1.0));
    if (u.uTmTint)
      gl.uniform3f(u.uTmTint, Number(tint[0]) || 1, Number(tint[1]) || 1, Number(tint[2]) || 1);
  }

  if (u.uApplyColorGrade) gl.uniform1f(u.uApplyColorGrade, hasCg ? 1.0 : 0.0);
  if (hasCg) {
    const def = em.registry.colorGrade?.defaults || {};
    const ov = em.effectParams.colorGrade || {};
    const tint = ov.uTint ?? def.uTint ?? [1, 1, 1];
    const fCol = ov.uFlashColor ?? def.uFlashColor ?? [1, 1, 1];
    if (u.uCgTint)
      gl.uniform3f(u.uCgTint, Number(tint[0]) || 1, Number(tint[1]) || 1, Number(tint[2]) || 1);
    if (u.uCgExposure) gl.uniform1f(u.uCgExposure, Number(ov.uExposure ?? def.uExposure ?? 1.0));
    if (u.uCgContrast) gl.uniform1f(u.uCgContrast, Number(ov.uContrast ?? def.uContrast ?? 1.0));
    if (u.uCgSaturation)
      gl.uniform1f(u.uCgSaturation, Number(ov.uSaturation ?? def.uSaturation ?? 1.0));
    if (u.uCgFlash) gl.uniform1f(u.uCgFlash, Number(ov.uFlash ?? def.uFlash ?? 0.0));
    if (u.uCgFlashColor)
      gl.uniform3f(
        u.uCgFlashColor,
        Number(fCol[0]) || 1,
        Number(fCol[1]) || 1,
        Number(fCol[2]) || 1
      );
  }

  if (u.uApplyVignette) gl.uniform1f(u.uApplyVignette, hasVig ? 1.0 : 0.0);
  if (hasVig) {
    const def = em.registry.vignette?.defaults || {};
    const ov = em.effectParams.vignette || {};
    if (u.uVigIntensity)
      gl.uniform1f(u.uVigIntensity, Number(ov.uIntensity ?? def.uIntensity ?? 0.5));
    if (u.uVigSoftness) gl.uniform1f(u.uVigSoftness, Number(ov.uSoftness ?? def.uSoftness ?? 0.5));
  }

  if (u.uApplyFilmGrain) gl.uniform1f(u.uApplyFilmGrain, hasGrain ? 1.0 : 0.0);
  if (hasGrain) {
    const def = em.registry.filmGrain?.defaults || {};
    const ov = em.effectParams.filmGrain || {};
    if (u.uGrainIntensity)
      gl.uniform1f(u.uGrainIntensity, Number(ov.uIntensity ?? def.uIntensity ?? 0.25));
  }
}

/**
 * Sets effect-specific uniforms by merging co-located registry defaults with runtime overrides.
 * @param {import('./EffectManager.js').default} em
 * @param {string} effectId
 * @param {WebGLProgram} program
 * @param {Record<string, number|number[]>|null} [extraOverrides]
 */
export function setEffectUniforms(em, effectId, program, extraOverrides = null) {
  const gl = em.gl;
  const uniforms = program.uniforms || {};
  const types = program.uniformTypes || {};
  const defaults = em.registry?.[effectId]?.defaults || {};
  const overrides = em.effectParams?.[effectId] || {};
  const merged = extraOverrides
    ? { ...defaults, ...overrides, ...extraOverrides }
    : { ...defaults, ...overrides };

  for (const [key, val] of Object.entries(merged)) {
    const loc = uniforms[key];
    if (loc === undefined || loc === null) continue;
    const type = types[key] || 'float';
    if (type === 'int') {
      if (Number.isFinite(Number(val))) gl.uniform1i(loc, Math.trunc(Number(val)));
    } else if (type === 'vec2' && Array.isArray(val) && val.length >= 2) {
      gl.uniform2f(loc, Number(val[0]) || 0, Number(val[1]) || 0);
    } else if (type === 'vec3' && Array.isArray(val) && val.length >= 3) {
      gl.uniform3f(loc, Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0);
    } else if (type === 'vec4' && Array.isArray(val) && val.length >= 4) {
      gl.uniform4f(
        loc,
        Number(val[0]) || 0,
        Number(val[1]) || 0,
        Number(val[2]) || 0,
        Number(val[3]) || 0
      );
    } else if (Number.isFinite(Number(val))) {
      gl.uniform1f(loc, Number(val));
    }
  }
}

/**
 * Completes scene rendering and applies active post-processing effects to the screen.
 * @param {import('./EffectManager.js').default} em
 * @param {number} timestamp
 */
export function executeEndScenePasses(em, timestamp) {
  if (em._skippedBeginScene) {
    em._skippedBeginScene = false;
    return;
  }
  if (em.activeEffects.length === 0) return;

  const gl = em.gl;
  em._resolveMsaaToScene();

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);

  // Build effective pass queue: run linear HDR passes before toneMap, LDR passes after toneMap
  const autoToneMapAdded = Boolean(
    em.hdrActive &&
    em.pipelineConfig.autoToneMap &&
    !em.activeEffects.includes('toneMap') &&
    em.getEffectProgram('toneMap')
  );
  const hasToneMap = em.hdrActive && (autoToneMapAdded || em.activeEffects.includes('toneMap'));
  let passes;
  if (hasToneMap) {
    const withoutToneMap = em.activeEffects.filter(id => id !== 'toneMap');
    const hdrRaw = withoutToneMap.filter(id => HDR_LINEAR_EFFECTS.has(id));
    const hdrPasses = [
      ...hdrRaw.filter(id => id === 'ssao'),
      ...hdrRaw.filter(id => id !== 'ssao'),
    ];
    const ldrPasses = withoutToneMap.filter(id => !HDR_LINEAR_EFFECTS.has(id));
    passes = [...hdrPasses, 'toneMap', ...ldrPasses];
  } else {
    passes = [...em.activeEffects];
  }

  // Fuse 2+ consecutive tail effects from { toneMap, colorGrade, vignette, filmGrain } into 1 pass
  // on mobile/balanced tiers (or when explicitly enabled via `pipelineConfig.fuseFinalPass`).
  let fusedTailStart = passes.length;
  let fusedTail = null;
  if (em.pipelineConfig.fuseFinalPass) {
    for (let i = passes.length - 1; i >= 0; i--) {
      if (FUSIBLE_TAIL_EFFECTS.has(passes[i])) fusedTailStart = i;
      else break;
    }
    fusedTail = passes.length - fusedTailStart >= 2 ? passes.slice(fusedTailStart) : null;
    if (fusedTail) {
      const fusedProg = em._ensureFinalCompositeProgram();
      if (fusedProg) {
        passes = passes.slice(0, fusedTailStart);
        passes.push('__finalComposite__');
      }
    }
  }

  let useFirstPingPong = true;
  let currentSourceTex = em.sceneTexture;
  let prevSourceFbo = em.sceneFBO;

  for (let i = 0; i < passes.length; i++) {
    const effectId = passes[i];
    const isLast = i === passes.length - 1;
    const targetFbo = useFirstPingPong ? em.pingPongFBO : em.pingPongFBO2;
    const targetTex = useFirstPingPong ? em.pingPongTexture : em.pingPongTexture2;
    const destFbo = isLast ? null : targetFbo;

    // Fused final composite pass (toneMap + colorGrade + vignette + filmGrain)
    if (effectId === '__finalComposite__' && fusedTail) {
      const program = em._finalCompositeProgram;
      gl.bindFramebuffer(gl.FRAMEBUFFER, destFbo);
      gl.viewport(0, 0, em.width, em.height);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentSourceTex);
      gl.uniform1i(program.uTexture, 0);
      gl.uniform1f(program.uTime, timestamp / 1000);
      em._uploadFusedTailUniforms(program, fusedTail, autoToneMapAdded);
      em._drawFullscreenQuad(program);
      if (prevSourceFbo && prevSourceFbo !== em.sceneFBO) {
        em._invalidateFbo(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
      }
      prevSourceFbo = destFbo;
      continue;
    }

    // Use multi-mip Dual-Kawase bloom pyramid when enabled and available
    if (
      effectId === 'bloom' &&
      em.pipelineConfig.dualKawaseBloom &&
      em._runDualKawaseBloom(currentSourceTex, destFbo)
    ) {
      if (!isLast) {
        currentSourceTex = targetTex;
        prevSourceFbo = targetFbo;
        useFirstPingPong = !useFirstPingPong;
      }
      continue;
    }

    // Render to screen if last, otherwise to color-only ping-pong target
    gl.bindFramebuffer(gl.FRAMEBUFFER, destFbo);
    gl.viewport(0, 0, em.width, em.height);

    const program = em.getEffectProgram(effectId);
    if (!program) {
      debugWarn('EffectManager', `EffectManager: No program for effect ${effectId}`);
      continue;
    }

    gl.useProgram(program);

    // Bind current source texture
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, currentSourceTex);
    gl.uniform1i(program.uTexture, 0);

    // Optional depth texture & frustum uniforms (focalShift depth DoF, lightShafts occlusion, SSAO)
    em._bindDepthUniforms(program);

    // Standard uniforms
    gl.uniform2f(program.uResolution, em.width, em.height);
    gl.uniform1f(program.uTime, timestamp / 1000);

    // Effect-specific uniforms (with implicit pipelineConfig overrides for auto toneMap & depth DoF)
    if (effectId === 'toneMap' && autoToneMapAdded && !em.effectParams.toneMap) {
      em._setEffectUniforms('toneMap', program, {
        uMode: em.pipelineConfig.toneMapMode,
        uExposure: em.pipelineConfig.toneMapExposure,
      });
    } else if (effectId === 'ssao') {
      em._setEffectUniforms('ssao', program, {
        uSampleCount: em.pipelineConfig.ssaoSamples ?? 8,
      });
    } else if (effectId === 'focalShift') {
      const extra = { uMaxSamples: em.pipelineConfig.focalShiftSamples ?? 24 };
      if (
        Number(em.effectParams.focalShift?.uUseDepth ?? 0) > 0.5 &&
        em.effectParams.focalShift?.uFocusDistance === undefined
      ) {
        extra.uFocusDistance = em.renderManager?.camera?.cameraDistance ?? 16.5;
      }
      em._setEffectUniforms('focalShift', program, extra);
    } else {
      em._setEffectUniforms(effectId, program);
    }

    em._drawFullscreenQuad(program);

    // Swap color-only ping-pong targets (never write back to sceneFBO, which owns sceneDepthTexture)
    if (!isLast) {
      currentSourceTex = targetTex;
      prevSourceFbo = targetFbo;
      useFirstPingPong = !useFirstPingPong;
    }
  }

  // Apple TBDR: discard sceneFBO depth once post-FX finished reading it
  // Use READ_FRAMEBUFFER so sceneFBO is never rebound as a draw target.
  if (
    em.sceneFBO &&
    gl.DEPTH_ATTACHMENT !== undefined &&
    typeof gl.invalidateFramebuffer === 'function'
  ) {
    const readTarget = gl.READ_FRAMEBUFFER || gl.FRAMEBUFFER;
    gl.bindFramebuffer(readTarget, em.sceneFBO);
    em._invalidateFbo(readTarget, [gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(readTarget, null);
  }

  if (typeof gl.bindVertexArray === 'function') {
    gl.bindVertexArray(null);
  }

  const tex1 = gl.TEXTURE1 || gl.TEXTURE0 + 1;
  gl.activeTexture(tex1);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, em.width, em.height);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc?.(gl.SRC_ALPHA ?? 770, gl.ONE_MINUS_SRC_ALPHA ?? 771);
}
