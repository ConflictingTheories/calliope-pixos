/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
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
 * Executes vs.
 * @returns {string}
 */
export default function vs() {
  return `
  precision mediump float;

  attribute vec3 aVertexPosition;
  attribute vec3 aVertexNormal;
  attribute vec2 aTextureCoord;
  attribute float aVertexAO;
  attribute float aVertexEmissive;

  uniform mat4 uModelMatrix;
  uniform mat4 uViewMatrix;
  uniform mat4 uProjectionMatrix;
  uniform mat3 uNormalMatrix;

  uniform vec3 uCameraPosition;
  varying vec3 vFragPos;
  varying vec3 vViewDir;
  varying float vCameraDist;

  varying vec4 vWorldVertex;
  varying vec3 vWorldNormal;
  varying vec3 vTransformedNormal;
  varying vec4 vPosition;
  varying vec2 vTextureCoord;
  varying float vVertexAO;
  varying float vVertexEmissive;

  uniform vec3 u_scale;
  uniform float uDepthBias;
  uniform float uWindTime;
  uniform float uWindStrength;
  uniform vec2 uWindDirection;
  uniform float uSwayWeight;

  void main(void) {
    vec3 safeScale = vec3(
      abs(u_scale.x) > 0.0001 ? u_scale.x : 1.0,
      abs(u_scale.y) > 0.0001 ? u_scale.y : 1.0,
      abs(u_scale.z) > 0.0001 ? u_scale.z : 1.0
    );
    vec3 scaledPosition = aVertexPosition * u_scale;
    vec3 invScaledNormal = aVertexNormal / safeScale;

    vPosition = uModelMatrix * vec4(scaledPosition, 1.0);
    // GPU Secondary Motion: foliage, banners, grass, and cloth wind sway anchored at base (z == 0)
    if (uSwayWeight > 0.001 && uWindStrength > 0.001) {
      float heightFactor = clamp(scaledPosition.z, 0.0, 2.5);
      float phase = uWindTime * 2.4 + vPosition.x * 0.75 + vPosition.y * 0.55;
      float gust = sin(phase) * 0.7 + sin(phase * 2.13 + 1.1) * 0.3;
      float swayAmp = gust * uWindStrength * uSwayWeight * heightFactor * 0.14;
      vec2 windDir = length(uWindDirection) > 0.001 ? normalize(uWindDirection) : vec2(1.0, 0.35);
      vPosition.xy += windDir * swayAmp;
    }
    vWorldVertex = vPosition;
    vTextureCoord = aTextureCoord;
    vTransformedNormal = uNormalMatrix * invScaledNormal;
    vWorldNormal = mat3(uModelMatrix) * invScaledNormal;
    vVertexAO = aVertexAO > 0.01 ? aVertexAO : 1.0;
    vVertexEmissive = aVertexEmissive;

    // Pass fragment position to fragment shader
    vFragPos = vec3(vPosition);

    // Calculate view direction and world-space camera distance safely
    vec3 toCam = uCameraPosition - vFragPos;
    float camDist = length(toCam);
    vCameraDist = camDist;
    vViewDir = camDist > 0.0001 ? toCam / camDist : vec3(0.0, -1.0, 0.5);

    vec4 clipPos = uProjectionMatrix * uViewMatrix * vPosition;
    if (abs(uDepthBias) > 0.000001) {
      clipPos.z -= uDepthBias * clipPos.w;
    }
    gl_Position = clipPos;
  }
`;
}
