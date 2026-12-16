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
 * Shadow depth pass vertex shader.
 * Projects vertices into directional light clip space for shadow map generation.
 * @returns {string}
 */
export default function vs() {
  return `
    precision highp float;

    attribute vec3 aVertexPosition;
    attribute vec2 aTextureCoord;

    uniform mat4 uModelMatrix;
    uniform mat4 uLightSpaceMatrix;
    uniform vec3 u_scale;

    varying vec2 vTextureCoord;

    void main(void) {
      vec3 scaledPosition = aVertexPosition * u_scale;
      vTextureCoord = aTextureCoord;
      gl_Position = uLightSpaceMatrix * uModelMatrix * vec4(scaledPosition, 1.0);
    }
  `;
}
