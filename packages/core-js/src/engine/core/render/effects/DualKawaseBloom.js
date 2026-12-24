/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Executes the multi-mip Dual-Kawase bloom pyramid and composites onto `destFbo`.
 * @param {import('./EffectManager.js').default} em
 * @param {WebGLTexture} sourceTex
 * @param {WebGLFramebuffer|null} destFbo
 * @returns {boolean} True if Dual-Kawase succeeded, false to fall back to single-pass bloom.
 */
export function runDualKawaseBloomPass(em, sourceTex, destFbo) {
  const gl = em.gl;
  const { prefilter, downsample, upsample, composite } = em._bloomPrograms;
  if (!prefilter || !downsample || !upsample || !composite || em.bloomMips.length === 0) {
    return false;
  }

  const defaults = em.registry?.bloom?.defaults || {};
  const overrides = em.effectParams?.bloom || {};
  const threshold = Number(overrides.uThreshold ?? defaults.uThreshold ?? 0.95);
  const intensity = Number(overrides.uIntensity ?? defaults.uIntensity ?? 0.24);
  const radius = Math.max(0.25, Number(overrides.uRadius ?? defaults.uRadius ?? 1.6));
  const knee = Math.max(0.06, threshold * 0.2);

  // 1. Bright-pass prefilter -> bloomMips[0]
  const mip0 = em.bloomMips[0];
  gl.bindFramebuffer(gl.FRAMEBUFFER, mip0.fbo);
  gl.viewport(0, 0, mip0.width, mip0.height);
  gl.useProgram(prefilter);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sourceTex);
  gl.uniform1i(prefilter.uTexture, 0);
  if (prefilter.uniforms.uThreshold) gl.uniform1f(prefilter.uniforms.uThreshold, threshold);
  if (prefilter.uniforms.uKnee) gl.uniform1f(prefilter.uniforms.uKnee, knee);
  em._drawFullscreenQuad(prefilter);

  // 2. Kawase downsample cascade
  gl.useProgram(downsample);
  for (let i = 1; i < em.bloomMips.length; i++) {
    const src = em.bloomMips[i - 1];
    const dst = em.bloomMips[i];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.width, dst.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.texture);
    gl.uniform1i(downsample.uTexture, 0);
    if (downsample.uniforms.uTexelSize) {
      gl.uniform2f(downsample.uniforms.uTexelSize, 1.0 / src.width, 1.0 / src.height);
    }
    if (downsample.uniforms.uOffset) {
      gl.uniform1f(downsample.uniforms.uOffset, radius * 0.5);
    }
    em._drawFullscreenQuad(downsample);
  }

  // 3. Kawase additive upsample cascade back to mip0
  if (em.bloomMips.length > 1) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE || 1, gl.ONE || 1);
    gl.useProgram(upsample);
    for (let i = em.bloomMips.length - 1; i >= 1; i--) {
      const src = em.bloomMips[i];
      const dst = em.bloomMips[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, dst.width, dst.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.texture);
      gl.uniform1i(upsample.uTexture, 0);
      if (upsample.uniforms.uTexelSize) {
        gl.uniform2f(upsample.uniforms.uTexelSize, 1.0 / src.width, 1.0 / src.height);
      }
      if (upsample.uniforms.uOffset) {
        gl.uniform1f(upsample.uniforms.uOffset, radius * 0.5);
      }
      em._drawFullscreenQuad(upsample);
    }
    gl.disable(gl.BLEND);
    gl.blendFunc?.(gl.SRC_ALPHA ?? 770, gl.ONE_MINUS_SRC_ALPHA ?? 771);
  }

  // 4. Composite HDR scene + bloom mip0 -> destFbo
  gl.bindFramebuffer(gl.FRAMEBUFFER, destFbo);
  gl.viewport(0, 0, em.width, em.height);
  gl.useProgram(composite);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sourceTex);
  gl.uniform1i(composite.uTexture, 0);

  const tex1 = gl.TEXTURE1 || gl.TEXTURE0 + 1;
  gl.activeTexture(tex1);
  gl.bindTexture(gl.TEXTURE_2D, mip0.texture);
  if (composite.uniforms.uBloomTexture) gl.uniform1i(composite.uniforms.uBloomTexture, 1);
  const mipNormalization = 1.0 / Math.max(1.0, 1.0 + (em.bloomMips.length - 1) * 0.75);
  const compositeIntensity = intensity * mipNormalization;
  if (composite.uniforms.uIntensity) {
    gl.uniform1f(composite.uniforms.uIntensity, compositeIntensity);
  }
  em._drawFullscreenQuad(composite);

  gl.activeTexture(tex1);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.activeTexture(gl.TEXTURE0);
  return true;
}
