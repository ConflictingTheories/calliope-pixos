/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Effect Shader Library - Post-processing visual effects
 *
 * Each effect exports a vertex shader (vs) and fragment shader (fs)
 * for use with the post-processing pipeline.
 */

import { commonVS } from './commonVS.js';
import {
  crt,
  bloom,
  scanlines,
  chromaticAberration,
  posterize,
  grayscale,
  sepia,
  thermal,
  displacement,
  vignette,
  pixelate,
  filmGrain,
} from './colorAndStylizeEffects.js';
import {
  toneMap,
  fxaa,
  lightShafts,
  ssao,
  bloomPrefilter,
  kawaseDownsample,
  kawaseUpsample,
  bloomComposite,
  waterReflection,
  finalComposite,
} from './pipelineEffects.js';

export {
  commonVS,
  crt,
  bloom,
  scanlines,
  chromaticAberration,
  posterize,
  grayscale,
  sepia,
  thermal,
  displacement,
  vignette,
  pixelate,
  filmGrain,
  toneMap,
  fxaa,
  lightShafts,
  ssao,
  bloomPrefilter,
  kawaseDownsample,
  kawaseUpsample,
  bloomComposite,
  waterReflection,
  finalComposite,
};

export const focalShift = {
  vs: commonVS,
  defaults: {
    uFocusY: 0.5,
    uFocusRange: 0.22,
    uBlurAmount: 1.6,
    uBokehBoost: 0.55,
    uTiltAngle: 0.0,
    uCameraPitch: 0.72,
    uPitchCoupling: 0.35,
    uUseDepth: 0.0,
    uFocusDistance: 18.0,
    uFocusDepthRange: 6.0,
    uMaxSamples: 24.0,
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform sampler2D uDepthTexture;
    uniform vec2 uResolution;
    uniform float uHasDepthTexture;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uFocusY;          // 0-1 vertical focal center (0.5 = center)
    uniform float uFocusRange;      // 0-0.5 half-width of sharp focal band
    uniform float uBlurAmount;      // Blur radius multiplier (0-4)
    uniform float uBokehBoost;      // Highlights boost in blurred regions (0-1)
    uniform float uTiltAngle;       // Slight focal plane tilt in radians
    uniform float uCameraPitch;     // Camera elevation pitch in radians (couples miniature band)
    uniform float uPitchCoupling;   // Strength of camera-pitch miniature tilt-shift coupling (0-1)
    uniform float uUseDepth;        // 1.0 = depth-buffer DoF when depth texture is available
    uniform float uFocusDistance;   // World-space focus distance for depth DoF
    uniform float uFocusDepthRange; // Sharp depth range around uFocusDistance
    uniform float uMaxSamples;      // Adaptive sample count (8 mobile / 16 balanced / 24 high)

    float linearizeDepth(float depth) {
        float nearP = uCameraNear > 0.001 ? uCameraNear : 0.5;
        float farP = uCameraFar > nearP + 0.1 ? uCameraFar : 160.0;
        float z = depth * 2.0 - 1.0;
        return (2.0 * nearP * farP) / (farP + nearP - z * (farP - nearP));
    }

    // Precomputed 24-tap Golden-Angle Vogel-Disc offsets (eliminates sqrt/cos/sin per pixel)
    vec2 vogelOffset(int i) {
        if (i == 0) return vec2(0.144338, 0.000000);
        if (i == 1) return vec2(-0.184344, 0.168865);
        if (i == 2) return vec2(0.028191, -0.321459);
        if (i == 3) return vec2(0.246469, 0.291696);
        if (i == 4) return vec2(-0.427254, -0.070671);
        if (i == 5) return vec2(0.369381, -0.304569);
        if (i == 6) return vec2(-0.088463, 0.511997);
        if (i == 7) return vec2(-0.325782, -0.454275);
        if (i == 8) return vec2(0.587778, 0.092817);
        if (i == 9) return vec2(-0.491015, 0.393550);
        if (i == 10) return vec2(0.118054, -0.651203);
        if (i == 11) return vec2(0.388346, 0.571880);
        if (i == 12) return vec2(-0.713561, -0.112841);
        if (i == 13) return vec2(0.606224, -0.440445);
        if (i == 14) return vec2(-0.141918, 0.764716);
        if (i == 15) return vec2(-0.443741, -0.671099);
        if (i == 16) return vec2(0.819484, 0.130198);
        if (i == 17) return vec2(-0.697994, 0.491119);
        if (i == 18) return vec2(0.163110, -0.861731);
        if (i == 19) return vec2(0.493982, 0.753827);
        if (i == 20) return vec2(-0.912533, -0.144943);
        if (i == 21) return vec2(0.778842, -0.537039);
        if (i == 22) return vec2(-0.181841, 0.946706);
        return vec2(-0.539660, -0.829972);
    }

    void main() {
        vec2 safeRes = max(vec2(1.0), uResolution);
        float coc = 0.0;

        if (uUseDepth > 0.5 && uHasDepthTexture > 0.5) {
            float rawDepth = texture2D(uDepthTexture, vUV).r;
            float linDepth = linearizeDepth(rawDepth);
            float distFromFocus = abs(linDepth - max(0.5, uFocusDistance));
            float sharpRange = max(0.25, uFocusDepthRange);
            coc = smoothstep(sharpRange * 0.75, sharpRange * 2.2, distFromFocus);
        } else {
            // Couple miniature tilt-shift focus band to camera pitch: steeper pitch narrows the sharp band
            float pitchFactor = clamp((uCameraPitch - 0.35) / 1.1, 0.0, 1.0) * clamp(uPitchCoupling, 0.0, 1.0);
            float effectiveFocusY = clamp(uFocusY - pitchFactor * 0.06, 0.15, 0.85);
            float effectiveRange = max(0.06, uFocusRange * (1.0 - pitchFactor * 0.35));
            vec2 centered = vUV - vec2(0.5, effectiveFocusY);
            float c = cos(uTiltAngle);
            float s = sin(uTiltAngle);
            float planeDist = abs(centered.x * s + centered.y * c);
            coc = smoothstep(effectiveRange * 0.85, effectiveRange + 0.24, planeDist);
        }

        vec4 base = texture2D(uTexture, vUV);
        if (coc < 0.01 || uBlurAmount <= 0.01) {
            gl_FragColor = base;
            return;
        }

        float resScale = max(1.0, safeRes.y / 540.0);
        float radiusPx = min(coc * max(0.0, uBlurAmount) * 7.5 * resScale, 36.0 * resScale);
        if (radiusPx < 0.25) {
            gl_FragColor = base;
            return;
        }
        vec2 radiusUV = radiusPx / safeRes;
        int maxTaps = int(clamp(uMaxSamples, 4.0, 24.0));
        vec3 accum = base.rgb;
        float weightSum = 1.0;

        for (int i = 0; i < 24; i++) {
            if (i >= maxTaps) break;
            vec2 offset = vogelOffset(i) * radiusUV;
            vec3 tap = texture2D(uTexture, clamp(vUV + offset, 0.0, 1.0)).rgb;
            float lum = dot(tap, vec3(0.2126, 0.7152, 0.0722));
            float hi = smoothstep(0.55, 1.35, lum);
            float w = 1.0 + uBokehBoost * hi * hi * 3.5;
            accum += tap * w;
            weightSum += w;
        }

        vec3 blurred = accum / max(0.0001, weightSum);
        float edgeBlend = smoothstep(0.0, 0.15, coc);
        gl_FragColor = vec4(mix(base.rgb, blurred, edgeBlend), base.a);
    }
  `,
};

/**
 * Radial / Zoom Speed-Lines Blur Effect
 * Dramatic radial impact zoom blur radiating from a focus point
 */
export const radialBlur = {
  vs: commonVS,
  defaults: { uCenter: [0.5, 0.5], uStrength: 0.06, uEdgeDarken: 0.35 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uCenter;       // Normalized focus point (0.5, 0.5)
    uniform float uStrength;    // Blur streak strength (0-0.15)
    uniform float uEdgeDarken;  // Dramatic peripheral darkening (0-1)

    void main() {
        vec2 dir = vUV - uCenter;
        float dist = length(dir);
        vec3 accum = vec3(0.0);
        float weightSum = 0.0;

        for (int i = 0; i < 8; i++) {
            float t = float(i) / 7.0;
            float w = 1.0 - t * 0.65;
            vec2 sampleUV = clamp(vUV - dir * uStrength * t, 0.0, 1.0);
            accum += texture2D(uTexture, sampleUV).rgb * w;
            weightSum += w;
        }

        vec3 color = accum / max(0.0001, weightSum);
        color *= 1.0 - uEdgeDarken * smoothstep(0.25, 0.85, dist);
        gl_FragColor = vec4(color, texture2D(uTexture, vUV).a);
    }
  `,
};

/**
 * Color Grading & Impact Flash Effect
 * Atmospheric tinting, exposure, contrast, saturation, and dramatic screen flashes
 */
export const colorGrade = {
  vs: commonVS,
  defaults: {
    uTint: [1.0, 1.0, 1.0],
    uExposure: 1.0,
    uContrast: 1.0,
    uSaturation: 1.0,
    uFlash: 0.0,
    uFlashColor: [1.0, 1.0, 1.0],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec3 uTint;         // RGB tint multiplier (1,1,1 = neutral)
    uniform float uExposure;    // Exposure multiplier (1.0 = neutral)
    uniform float uContrast;    // Contrast multiplier (1.0 = neutral)
    uniform float uSaturation;  // Saturation multiplier (1.0 = neutral)
    uniform float uFlash;       // Flash blend amount (0-1)
    uniform vec3 uFlashColor;   // Flash RGB color

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 color = base.rgb * uTint * uExposure;
        color = (color - 0.5) * uContrast + 0.5;
        float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(vec3(lum), color, uSaturation);
        color = mix(color, uFlashColor, clamp(uFlash, 0.0, 1.0));
        gl_FragColor = vec4(clamp(color, 0.0, 1.0), base.a);
    }
  `,
};

export const effects = {
  crt,
  bloom,
  scanlines,
  chromaticAberration,
  posterize,
  grayscale,
  sepia,
  thermal,
  displacement,
  vignette,
  pixelate,
  filmGrain,
  focalShift,
  radialBlur,
  colorGrade,
  toneMap,
  fxaa,
  lightShafts,
  ssao,
  waterReflection,
};

/** Canonical list of built-in post-processing effect names. */
export const EFFECT_NAMES = Object.freeze(Object.keys(effects));

/**
 * Returns a shallow copy of the default uniform values for a built-in effect.
 * @param {string} id
 * @returns {Record<string, number|number[]>}
 */
export function getEffectDefaults(id) {
  const def = effects[id]?.defaults;
  if (!def) return {};
  const out = {};
  for (const [k, v] of Object.entries(def)) {
    out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}

export default effects;
