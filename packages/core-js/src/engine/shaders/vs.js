/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { FRAME_UBO_GLSL } from '../core/render/lighting/frameUbo.js';

/**
 * Canonical vertex shader. Supports both GLSL ES 1.00 (default for WebGL1/mock compatibility)
 * and GLSL ES 3.00 (`{ glsl300: true }` for WebGL2 UBO/VAO pipelines with `FrameBlock`).
 * @param {{ glsl300?: boolean }} [options]
 * @returns {string}
 */
export default function vs({ glsl300 = false } = {}) {
  const header = glsl300 ? '#version 300 es\n' : '';
  const attr = glsl300 ? 'in' : 'attribute';
  const vary = glsl300 ? 'out' : 'varying';
  const frameDecls = glsl300
    ? `${FRAME_UBO_GLSL}
  #define uViewMatrix uFrameViewMatrix
  #define uProjectionMatrix uFrameProjMatrix
  #define uCameraPosition uFrameCameraPosNear.xyz
  #define uWindTime uFrameFogFarFalloffTime.w
  #define uWindDirection uFrameWindDirStrHdr.xy
  #define uWindStrength uFrameWindDirStrHdr.z`
    : `uniform mat4 uViewMatrix;
  uniform mat4 uProjectionMatrix;
  uniform vec3 uCameraPosition;
  uniform float uWindTime;
  uniform float uWindStrength;
  uniform vec2 uWindDirection;`;
  return `${header}
  precision highp float;

  ${attr} vec3 aVertexPosition;
  ${attr} vec3 aVertexNormal;
  ${attr} vec2 aTextureCoord;
  ${attr} float aVertexAO;
  ${attr} float aVertexEmissive;
  ${attr} vec2 aVertexSurface;

  // Optional per-instance attributes for batched sprite draws. When
  // uUseInstancing is 0 (the default for every non-batched draw) these are
  // ignored and the classic attribute path is used unchanged.
  ${attr} mat4 aInstanceMatrix;
  ${attr} vec4 aInstanceUV;
  uniform float uUseInstancing;

  uniform mat4 uModelMatrix;
  uniform mat3 uNormalMatrix;
  ${frameDecls}
  ${vary} vec3 vFragPos;
  ${vary} vec3 vViewDir;
  ${vary} float vCameraDist;

  ${vary} vec3 vWorldNormal;
  ${vary} vec3 vTransformedNormal;
  ${vary} vec2 vTextureCoord;
  ${vary} float vVertexAO;
  ${vary} float vVertexEmissive;
  ${vary} vec2 vVertexSurface;

  uniform vec3 u_scale;
  uniform float uDepthBias;
  uniform float uSwayWeight;

  void main(void) {
    vec3 safeScale = vec3(
      abs(u_scale.x) > 0.0001 ? u_scale.x : 1.0,
      abs(u_scale.y) > 0.0001 ? u_scale.y : 1.0,
      abs(u_scale.z) > 0.0001 ? u_scale.z : 1.0
    );
    vec3 scaledPosition = aVertexPosition * u_scale;
    vec3 invScaledNormal = aVertexNormal / safeScale;

    mat4 instanceModel = uUseInstancing > 0.5 ? aInstanceMatrix : mat4(1.0);
    mat3 instanceRotation =
      uUseInstancing > 0.5
        ? mat3(
            normalize(instanceModel[0].xyz),
            normalize(instanceModel[1].xyz),
            normalize(instanceModel[2].xyz)
          )
        : mat3(1.0);

    vec4 worldPos = uModelMatrix * instanceModel * vec4(scaledPosition, 1.0);
    // GPU Secondary Motion: foliage, banners, grass, and cloth wind sway anchored at base (z == 0)
    if (uSwayWeight > 0.001 && uWindStrength > 0.001) {
      float heightFactor = clamp(scaledPosition.z, 0.0, 2.5);
      float phase = uWindTime * 2.4 + worldPos.x * 0.75 + worldPos.y * 0.55;
      float gust = sin(phase) * 0.7 + sin(phase * 2.13 + 1.1) * 0.3;
      float swayAmp = gust * uWindStrength * uSwayWeight * heightFactor * 0.14;
      vec2 windDir = length(uWindDirection) > 0.001 ? normalize(uWindDirection) : vec2(1.0, 0.35);
      worldPos.xy += windDir * swayAmp;
    }
    // Unit-quad instance UVs: aInstanceUV = [uAtLeft, uAtRight, vAtBottom, vAtTop].
    // aVertexPosition is the raw (unscaled) quad corner in the XZ plane.
    vTextureCoord =
      uUseInstancing > 0.5
        ? vec2(
            mix(aInstanceUV.x, aInstanceUV.y, aVertexPosition.x + 0.5),
            mix(aInstanceUV.z, aInstanceUV.w, aVertexPosition.z + 0.5)
          )
        : aTextureCoord;
    vTransformedNormal = uNormalMatrix * instanceRotation * invScaledNormal;
    vWorldNormal = mat3(uModelMatrix) * instanceRotation * invScaledNormal;
    vVertexAO = aVertexAO > 0.01 ? aVertexAO : 1.0;
    vVertexEmissive = aVertexEmissive;
    vVertexSurface = aVertexSurface;

    // Pass fragment position to fragment shader
    vFragPos = vec3(worldPos);

    // Calculate view direction and world-space camera distance
    vec3 toCam = uCameraPosition - vFragPos;
    float camDist = length(toCam);
    vCameraDist = camDist;
    vViewDir = camDist > 0.0001 ? toCam / camDist : vec3(0.0, -1.0, 0.5);

    vec4 clipPos = uProjectionMatrix * uViewMatrix * worldPos;
    if (abs(uDepthBias) > 0.000001) {
      clipPos.z -= uDepthBias * clipPos.w;
    }
    gl_Position = clipPos;
  }
`;
}
