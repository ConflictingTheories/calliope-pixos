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
 * Executes fs.
 * @returns {string}
 */
export default function fs() {
  return `
  precision highp float;
  uniform sampler2D uSkyboxTexture;
  uniform mat4 uViewDirectionProjectionInverse;
  varying vec4 vPosition;
  void main() {
    vec4 t = uViewDirectionProjectionInverse * vPosition;
    vec3 dir = normalize(t.xyz / max(abs(t.w), 0.0001));
    float u = atan(dir.x, dir.z) / 6.2831853 + 0.5;
    // Screen-anchored vertical gradient blended with view elevation keeps twilight horizons framed in isometric views
    float screenV = 1.0 - clamp(vPosition.y * 0.5 + 0.5, 0.0, 1.0);
    float dirV = clamp(0.5 - asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265, 0.0, 1.0);
    float v = mix(screenV, dirV, 0.35);
    vec4 skyboxColor = texture2D(uSkyboxTexture, vec2(u, v));
    gl_FragColor = vec4(skyboxColor.rgb, 1.0);
  }
`;
}
