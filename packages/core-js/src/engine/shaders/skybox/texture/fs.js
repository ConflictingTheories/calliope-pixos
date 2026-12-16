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
 * Handles fs.
 * @returns {string}
 */
export default function fs() {
  return `#version 300 es
precision highp float;
uniform sampler2D uSkyboxTexture;
uniform vec3 uSkyboxCenter;
out vec4 outColor;
void main() {
  vec3 direction = normalize(gl_FragCoord.xyz - uSkyboxCenter);
  vec4 skyboxColor = texture(uSkyboxTexture, direction.xy);
  float dotProduct = dot(direction, skyboxColor.rgb);
  if (dotProduct < 0.01) {
    discard;
  } else {
    outColor = vec4(dotProduct, dotProduct, dotProduct, 1.0);
  }
}
`;
}
