/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Shadow depth pass fragment shader.
 * Discards transparent pixels on alpha-tested sprites and tiles so billboarding
 * pixel-art sprites cast crisp silhouette shadows.
 * @returns {string}
 */
export default function fs() {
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
