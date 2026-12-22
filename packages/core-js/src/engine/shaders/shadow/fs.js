/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Shadow depth pass fragment shader.
 * Discards transparent pixels on alpha-tested sprites and tiles so billboarding
 * pixel-art sprites cast crisp silhouette shadows.
 * @returns {string}
 */
export default function fs({ opaque = false } = {}) {
  if (opaque) {
    return `
      void main(void) {}
    `;
  }
  return `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
    #else
      precision mediump float;
    #endif

    varying vec2 vTextureCoord;

    uniform float useSampler;
    uniform float uAlphaCutoff;
    uniform sampler2D uSampler;

    void main(void) {
      if (useSampler > 0.5) {
        vec4 texel = texture2D(uSampler, vTextureCoord);
        if (texel.a < uAlphaCutoff) discard;
      }
    }
  `;
}
