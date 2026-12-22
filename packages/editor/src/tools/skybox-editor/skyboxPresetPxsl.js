/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Editable PixoShaderLang (.pxsl) equivalents for every built-in skybox preset
 * (`cosmic`, `morning`, `sky`, `sunset`, `matrix`, `neon`).
 *
 * Clicking "Edit Preset in Shader Editor" forks the matching preset's actual
 * `.pxsl` shader so creators can tune colors, stars, auroras, sun disc, rain,
 * or grid lines directly in Shader Editor and re-apply it to any map.
 */

const COMMON_VERTEX = `@vertex
input position: vec3
input uv: vec2
uniform modelMatrix: mat4
uniform viewMatrix: mat4
uniform projectionMatrix: mat4
output vUV: vec2

main {
  vUV = uv
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
}`;

const PRESET_FRAGMENTS = {
  cosmic: `  let dir = normalize(vec3(vUV.x * 2.0 - 1.0, vUV.y * 2.0 - 1.0, 1.0))
  let horizon = vec3(0.33, 0.18, 0.51)
  let zenith = vec3(0.06, 0.05, 0.22)
  let baseSky = skyGradient(horizon, zenith, vUV.y)
  let auroraWave = 0.5 + 0.5 * sin(vUV.x * 6.0 + time * 0.65 + sin(vUV.y * 5.0))
  let auroraBand = vec3(0.20, 0.85, 0.78) * auroraWave * smoothstep(0.25, 0.85, vUV.y) * 0.28
  let starField = vec3(stars(dir, 110.0)) * (0.55 + 0.45 * sin(time * 2.2 + vUV.x * 18.0))
  let color = (baseSky + auroraBand + starField) * tint
  fragColor = vec4(color, 1.0)`,

  morning: `  let dir = normalize(vec3(vUV.x * 2.0 - 1.0, vUV.y * 2.0 - 1.0, 1.0))
  let horizon = vec3(0.95, 0.84, 0.63)
  let zenith = vec3(0.46, 0.74, 0.91)
  let baseSky = skyGradient(horizon, zenith, vUV.y)
  let sun = sunDisc(dir, normalize(vec3(0.28, 0.18, 1.0)), 0.04, 0.26)
  let glow = vec3(1.0, 0.92, 0.72) * sun
  let color = (baseSky + glow) * tint
  fragColor = vec4(color, 1.0)`,

  sky: `  let dir = normalize(vec3(vUV.x * 2.0 - 1.0, vUV.y * 2.0 - 1.0, 1.0))
  let horizon = vec3(0.76, 0.91, 0.94)
  let zenith = vec3(0.15, 0.47, 0.78)
  let baseSky = skyGradient(horizon, zenith, vUV.y)
  let wisps = smoothstep(0.45, 0.85, 0.5 + 0.5 * sin(vUV.x * 8.0 + time * 0.25) * cos(vUV.y * 9.0))
  let clouds = vec3(1.0, 1.0, 1.0) * wisps * smoothstep(0.15, 0.7, vUV.y) * 0.22
  let sun = sunDisc(dir, normalize(vec3(-0.25, 0.42, 1.0)), 0.035, 0.18)
  let color = (baseSky + clouds + vec3(1.0, 0.96, 0.84) * sun) * tint
  fragColor = vec4(color, 1.0)`,

  sunset: `  let dir = normalize(vec3(vUV.x * 2.0 - 1.0, vUV.y * 2.0 - 1.0, 1.0))
  let horizon = vec3(0.98, 0.46, 0.34)
  let zenith = vec3(0.32, 0.12, 0.44)
  let baseSky = skyGradient(horizon, zenith, vUV.y)
  let duskBand = vec3(1.0, 0.83, 0.54) * exp(-abs(vUV.y - 0.18) * 7.5) * 0.55
  let sun = sunDisc(dir, normalize(vec3(0.0, 0.06, 1.0)), 0.06, 0.28)
  let color = (baseSky + duskBand + vec3(1.0, 0.88, 0.62) * sun) * tint
  fragColor = vec4(color, 1.0)`,

  matrix: `  let col = floor(vUV.x * 48.0)
  let drop = fract(vUV.y * 1.8 + time * (0.45 + fract(sin(col * 12.9898) * 43758.5453) * 0.7))
  let trail = smoothstep(0.0, 0.85, drop) * smoothstep(1.0, 0.92, drop)
  let grid = step(0.18, fract(vUV.x * 48.0))
  let rain = vec3(0.08, 0.92, 0.46) * trail * grid
  let bg = vec3(0.01, 0.05, 0.03)
  let color = (bg + rain) * tint
  fragColor = vec4(color, 1.0)`,

  neon: `  let horizon = vec3(0.86, 0.09, 0.55)
  let zenith = vec3(0.12, 0.02, 0.30)
  let baseSky = skyGradient(horizon, zenith, vUV.y)
  let scan = 0.85 + 0.15 * sin(vUV.y * 90.0 - time * 3.0)
  let cyanGlow = vec3(0.03, 0.85, 0.93) * exp(-abs(vUV.y - 0.12) * 9.0) * 0.65
  let color = (baseSky * scan + cyanGlow) * tint
  fragColor = vec4(color, 1.0)`,
};

/**
 * Generates an editable PixoShaderLang (`.pxsl`) source file for a built-in skybox preset.
 * @param {string} [presetId='cosmic']
 * @param {string} [shaderName]
 * @returns {string}
 */
export function buildSkyboxPresetPxsl(presetId = 'cosmic', shaderName = null) {
  const key = String(presetId || 'cosmic').toLowerCase();
  const fragBody = PRESET_FRAGMENTS[key] || PRESET_FRAGMENTS.cosmic;
  const name = shaderName || `skybox_${key}`;
  return `@shader "${name}"
; Editable skybox shader derived from built-in preset "${key}"

${COMMON_VERTEX}

@fragment
input vUV: vec2
uniform time: float
uniform tint: vec3
output fragColor: vec4

main {
${fragBody}
}
`;
}
