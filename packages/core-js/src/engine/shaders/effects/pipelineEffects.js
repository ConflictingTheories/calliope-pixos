/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { commonVS } from './commonVS.js';

/**
 * Filmic HDR Tone Mapping Effect (ACES / AgX / Reinhard)
 * Maps linear HDR radiance into display range with optional color grading.
 */
export const toneMap = {
  vs: commonVS,
  defaults: {
    uMode: 0, // 0 = ACES Filmic, 1 = AgX, 2 = Reinhard
    uExposure: 1.0,
    uGamma: 1.0,
    uContrast: 1.0,
    uSaturation: 1.0,
    uTint: [1.0, 1.0, 1.0],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform int uMode;
    uniform float uExposure;
    uniform float uGamma;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uTint;

    vec3 acesFilmic(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 agxDefaultContrastApprox(vec3 x) {
        vec3 x2 = x * x;
        vec3 x4 = x2 * x2;
        return + 15.5     * x4 * x2
               - 40.14    * x4 * x
               + 31.96    * x4
               - 6.868    * x2 * x
               + 0.4298   * x2
               + 0.1191   * x
               - 0.00232;
    }

    vec3 agxToneMap(vec3 val) {
        const mat3 agxMat = mat3(
            0.842479062253094, 0.0423282422610123, 0.0423756549057051,
            0.0784335999999992, 0.878468636469772, 0.0784336,
            0.0792237451477643, 0.0791661274605434, 0.879142973793104
        );
        const mat3 agxMatInv = mat3(
            1.19687900512017, -0.0528968517574562, -0.0529716355144438,
            -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
            -0.0990297440797205, -0.0989611768448433, 1.15107367264116
        );
        const float minEv = -12.47393;
        const float maxEv = 4.026069;
        vec3 v = agxMat * max(val, vec3(1e-6));
        v = clamp(log2(v), minEv, maxEv);
        v = (v - minEv) / (maxEv - minEv);
        v = agxDefaultContrastApprox(v);
        v = agxMatInv * v;
        return clamp(v, 0.0, 1.0);
    }

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 color = max(vec3(0.0), base.rgb) * max(0.01, uExposure);

        if (uMode == 1) {
            color = agxToneMap(color);
        } else if (uMode == 2) {
            color = color / (vec3(1.0) + color);
        } else {
            color = acesFilmic(color * 0.82);
        }

        color *= uTint;
        color = (color - 0.5) * uContrast + 0.5;
        float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(vec3(lum), color, uSaturation);
        color = clamp(color, 0.0, 1.0);

        float safeGamma = max(0.2, uGamma);
        if (abs(safeGamma - 1.0) > 0.001) {
            color = pow(color, vec3(1.0 / safeGamma));
        }

        gl_FragColor = vec4(color, base.a);
    }
  `,
};

/**
 * FXAA Anti-Aliasing Effect
 * Lightweight luma-based edge smoothing for crisp 3D geometry and sprite silhouettes.
 */
export const fxaa = {
  vs: commonVS,
  defaults: {
    uSubpix: 0.75,
    uEdgeThreshold: 0.125,
    uEdgeThresholdMin: 0.0312,
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uSubpix;
    uniform float uEdgeThreshold;
    uniform float uEdgeThresholdMin;

    float luma(vec3 rgb) {
        return dot(rgb, vec3(0.299, 0.587, 0.114));
    }

    void main() {
        vec2 texel = 1.0 / max(vec2(1.0), uResolution);
        vec4 centerSample = texture2D(uTexture, vUV);
        vec3 rgbM = centerSample.rgb;

        vec3 rgbNW = texture2D(uTexture, vUV + vec2(-1.0, -1.0) * texel).rgb;
        vec3 rgbNE = texture2D(uTexture, vUV + vec2( 1.0, -1.0) * texel).rgb;
        vec3 rgbSW = texture2D(uTexture, vUV + vec2(-1.0,  1.0) * texel).rgb;
        vec3 rgbSE = texture2D(uTexture, vUV + vec2( 1.0,  1.0) * texel).rgb;

        float lumaM  = luma(rgbM);
        float lumaNW = luma(rgbNW);
        float lumaNE = luma(rgbNE);
        float lumaSW = luma(rgbSW);
        float lumaSE = luma(rgbSE);

        float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
        float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
        float lumaRange = lumaMax - lumaMin;

        if (lumaRange < max(uEdgeThresholdMin, lumaMax * uEdgeThreshold)) {
            gl_FragColor = centerSample;
            return;
        }

        vec2 dir;
        dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
        dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

        float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.25 * (1.0 / 8.0), 1.0 / 128.0);
        float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
        dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * texel;

        vec3 rgbA = 0.5 * (
            texture2D(uTexture, clamp(vUV + dir * (1.0 / 3.0 - 0.5), 0.0, 1.0)).rgb +
            texture2D(uTexture, clamp(vUV + dir * (2.0 / 3.0 - 0.5), 0.0, 1.0)).rgb
        );
        vec3 rgbB = rgbA * 0.5 + 0.25 * (
            texture2D(uTexture, clamp(vUV + dir * -0.5, 0.0, 1.0)).rgb +
            texture2D(uTexture, clamp(vUV + dir *  0.5, 0.0, 1.0)).rgb
        );

        float lumaB = luma(rgbB);
        vec3 result = (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
        gl_FragColor = vec4(mix(rgbM, result, clamp(uSubpix, 0.0, 1.0)), centerSample.a);
    }
  `,
};

/**
 * Volumetric Screen-Space Light Shafts (God Rays)
 * Radial occlusion-aware light shafts with optional depth-buffer sky masking.
 */
export const lightShafts = {
  vs: commonVS,
  defaults: {
    uLightScreenPos: [0.75, 0.85],
    uDensity: 0.85,
    uWeight: 0.25,
    uDecay: 0.94,
    uExposure: 0.45,
    uThreshold: 0.65,
    uColor: [1.0, 0.94, 0.82],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform sampler2D uDepthTexture;
    uniform float uHasDepthTexture;
    uniform vec2 uLightScreenPos;
    uniform float uDensity;
    uniform float uWeight;
    uniform float uDecay;
    uniform float uExposure;
    uniform float uThreshold;
    uniform vec3 uColor;

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        const int NUM_SAMPLES = 24;
        vec2 deltaUV = (vUV - uLightScreenPos) * (uDensity / float(NUM_SAMPLES));
        vec2 sampleUV = vUV;
        float illuminationDecay = 1.0;
        vec3 accum = vec3(0.0);

        for (int i = 0; i < NUM_SAMPLES; i++) {
            sampleUV -= deltaUV;
            vec2 clampedUV = clamp(sampleUV, 0.0, 1.0);
            vec3 tap = texture2D(uTexture, clampedUV).rgb;
            float lum = dot(tap, vec3(0.2126, 0.7152, 0.0722));
            float mask = smoothstep(uThreshold, uThreshold + 0.35, lum);
            if (uHasDepthTexture > 0.5) {
                float d = texture2D(uDepthTexture, clampedUV).r;
                mask *= smoothstep(0.92, 0.998, d);
            }
            accum += tap * mask * illuminationDecay * uWeight;
            illuminationDecay *= uDecay;
        }

        vec3 shafts = accum * uExposure * uColor;
        gl_FragColor = vec4(base.rgb + shafts, base.a);
    }
  `,
};

/**
 * Lightweight Screen-Space Ambient Occlusion (SSAO) Effect
 * Uses the WebGL2 depth texture (when available) to ground sprites, props, and tile corners.
 * passes through unchanged when no depth texture is bound.
 */
export const ssao = {
  vs: commonVS,
  defaults: {
    uIntensity: 0.45,
    uRadius: 2.8,
    uBias: 0.08,
    uMaxDistance: 4.5,
    uSampleCount: 8,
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
    uniform float uIntensity;
    uniform float uRadius;
    uniform float uBias;
    uniform float uMaxDistance;
    uniform float uSampleCount;

    float linearizeDepth(float depth, float depthNum, float depthSum, float depthDiff) {
        float z = depth * 2.0 - 1.0;
        return depthNum / (depthSum - z * depthDiff);
    }

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        if (uHasDepthTexture < 0.5 || uIntensity <= 0.001) {
            gl_FragColor = base;
            return;
        }

        float centerRaw = texture2D(uDepthTexture, vUV).r;
        if (centerRaw >= 0.999) {
            gl_FragColor = base;
            return;
        }
        float nearP = uCameraNear > 0.001 ? uCameraNear : 0.5;
        float farP = uCameraFar > nearP + 0.1 ? uCameraFar : 160.0;
        float depthNum = 2.0 * nearP * farP;
        float depthSum = farP + nearP;
        float depthDiff = farP - nearP;
        float centerDepth = linearizeDepth(centerRaw, depthNum, depthSum, depthDiff);
        vec2 texel = 1.0 / max(vec2(1.0), uResolution);
        float radiusPx = max(1.0, uRadius);
        float maxDist = max(0.25, uMaxDistance);
        vec2 stepScale = texel * radiusPx * 2.0;

        // Interleaved per-pixel rotation to eliminate banding
        float angle = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
        float ca = cos(angle);
        float sa = sin(angle);
        mat2 rot = mat2(ca, -sa, sa, ca);

        float occlusion = 0.0;
        float taps = 4.0;

        vec2 dir;
        float sampleDepth;
        float delta;

        dir = rot * vec2(0.55, 0.0);
        sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
        delta = centerDepth - sampleDepth;
        occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));

        dir = rot * vec2(-0.55, 0.0);
        sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
        delta = centerDepth - sampleDepth;
        occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));

        dir = rot * vec2(0.0, 0.55);
        sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
        delta = centerDepth - sampleDepth;
        occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));

        dir = rot * vec2(0.0, -0.55);
        sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
        delta = centerDepth - sampleDepth;
        occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));

        if (uSampleCount > 4.5) {
            taps = 6.0;
            dir = rot * vec2(0.70710678, 0.70710678);
            sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
            delta = centerDepth - sampleDepth;
            occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));

            dir = rot * vec2(-0.70710678, -0.70710678);
            sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
            delta = centerDepth - sampleDepth;
            occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));
        }

        if (uSampleCount > 6.5) {
            taps = 8.0;
            dir = rot * vec2(-0.70710678, 0.70710678);
            sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
            delta = centerDepth - sampleDepth;
            occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));

            dir = rot * vec2(0.70710678, -0.70710678);
            sampleDepth = linearizeDepth(texture2D(uDepthTexture, clamp(vUV + dir * stepScale, 0.0, 1.0)).r, depthNum, depthSum, depthDiff);
            delta = centerDepth - sampleDepth;
            occlusion += (delta > uBias ? 1.0 : 0.0) * smoothstep(maxDist, 0.0, abs(delta));
        }

        occlusion = (occlusion / taps) * clamp(uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(base.rgb * (1.0 - occlusion * 0.65), base.a);
    }
  `,
};

/**
 * Internal Dual-Kawase Bloom Pipeline Shaders (used by EffectManager multi-mip bloom)
 */
export const bloomPrefilter = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uThreshold;
    uniform float uKnee;

    void main() {
        vec3 c = max(vec3(0.0), texture2D(uTexture, vUV).rgb);
        float brightness = max(c.r, max(c.g, c.b));
        float knee = max(0.001, uKnee);
        float soft = clamp(brightness - uThreshold + knee, 0.0, 2.0 * knee);
        soft = (soft * soft) / (4.0 * knee + 0.0001);
        float contrib = max(soft, brightness - uThreshold) / max(brightness, 0.0001);
        gl_FragColor = vec4(c * max(0.0, contrib), 1.0);
    }
  `,
};

export const kawaseDownsample = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uTexelSize;
    uniform float uOffset;

    void main() {
        vec2 hp = uTexelSize * (0.5 + uOffset);
        vec3 sum = texture2D(uTexture, vUV).rgb * 4.0;
        sum += texture2D(uTexture, vUV - hp).rgb;
        sum += texture2D(uTexture, vUV + hp).rgb;
        sum += texture2D(uTexture, vUV + vec2(hp.x, -hp.y)).rgb;
        sum += texture2D(uTexture, vUV - vec2(hp.x, -hp.y)).rgb;
        gl_FragColor = vec4(sum * 0.125, 1.0);
    }
  `,
};

export const kawaseUpsample = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uTexelSize;
    uniform float uOffset;

    void main() {
        vec2 hp = uTexelSize * (0.5 + uOffset);
        vec3 sum = vec3(0.0);
        sum += texture2D(uTexture, vUV + vec2(-hp.x * 2.0, 0.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2(-hp.x,  hp.y)).rgb * 2.0;
        sum += texture2D(uTexture, vUV + vec2( 0.0,   hp.y * 2.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2( hp.x,  hp.y)).rgb * 2.0;
        sum += texture2D(uTexture, vUV + vec2( hp.x * 2.0, 0.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2( hp.x, -hp.y)).rgb * 2.0;
        sum += texture2D(uTexture, vUV + vec2( 0.0,  -hp.y * 2.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2(-hp.x, -hp.y)).rgb * 2.0;
        gl_FragColor = vec4(sum * 0.08333333, 1.0);
    }
  `,
};

export const bloomComposite = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform sampler2D uBloomTexture;
    uniform float uIntensity;

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 glow = max(vec3(0.0), texture2D(uBloomTexture, vUV).rgb);
        vec3 softGlow = glow / (vec3(1.0) + glow * 0.45);
        gl_FragColor = vec4(base.rgb + softGlow * uIntensity, base.a);
    }
  `,
};

/**
 * Get all available effects
 */
/**
 * Planar Water Reflection Effect (2.5HD Optical Signature)
 * Reflects upper-scene pixels across a configurable horizon/waterline with
 * animated ripple distortion and Fresnel tinting.
 */
export const waterReflection = {
  vs: commonVS,
  defaults: {
    uWaterLevelY: 0.32,
    uReflectivity: 0.55,
    uRippleAmplitude: 0.006,
    uRippleFrequency: 38.0,
    uRippleSpeed: 2.2,
    uWaterTint: [0.68, 0.84, 0.96],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uTime;
    uniform float uWaterLevelY;
    uniform float uReflectivity;
    uniform float uRippleAmplitude;
    uniform float uRippleFrequency;
    uniform float uRippleSpeed;
    uniform vec3 uWaterTint;

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        if (vUV.y > uWaterLevelY || uReflectivity <= 0.001) {
            gl_FragColor = base;
            return;
        }
        float depthBelow = max(0.0, uWaterLevelY - vUV.y);
        float ripple = sin(depthBelow * uRippleFrequency + uTime * uRippleSpeed) * uRippleAmplitude;
        float reflectedY = clamp(uWaterLevelY + depthBelow, 0.0, 1.0);
        vec2 reflectUV = vec2(clamp(vUV.x + ripple * (0.4 + depthBelow * 2.5), 0.0, 1.0), reflectedY);
        vec3 refl = texture2D(uTexture, reflectUV).rgb * uWaterTint;
        float fresnel = clamp(uReflectivity * smoothstep(0.0, 0.08, depthBelow), 0.0, 0.9);
        gl_FragColor = vec4(mix(base.rgb, refl, fresnel), base.a);
    }
  `,
};

/**
 * Fused Final Composite Shader (internal fast-path)
 * Combines toneMap + colorGrade + vignette + filmGrain in a single full-resolution pass.
 */
export const finalComposite = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uTime;

    // Tone map
    uniform float uApplyToneMap;
    uniform int uTmMode;
    uniform float uTmExposure;
    uniform float uTmGamma;
    uniform float uTmContrast;
    uniform float uTmSaturation;
    uniform vec3 uTmTint;

    // Color grade
    uniform float uApplyColorGrade;
    uniform vec3 uCgTint;
    uniform float uCgExposure;
    uniform float uCgContrast;
    uniform float uCgSaturation;
    uniform float uCgFlash;
    uniform vec3 uCgFlashColor;

    // Vignette
    uniform float uApplyVignette;
    uniform float uVigIntensity;
    uniform float uVigSoftness;

    // Film grain
    uniform float uApplyFilmGrain;
    uniform float uGrainIntensity;

    vec3 acesFilmic(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    vec3 agxDefaultContrastApprox(vec3 x) {
        vec3 x2 = x * x;
        vec3 x4 = x2 * x2;
        return + 15.5     * x4 * x2
               - 40.14    * x4 * x
               + 31.96    * x4
               - 6.868    * x2 * x
               + 0.4298   * x2
               + 0.1191   * x
               - 0.00232;
    }

    vec3 agxToneMap(vec3 val) {
        const mat3 agxMat = mat3(
            0.842479062253094, 0.0423282422610123, 0.0423756549057051,
            0.0784335999999992, 0.878468636469772, 0.0784336,
            0.0792237451477643, 0.0791661274605434, 0.879142973793104
        );
        const mat3 agxMatInv = mat3(
            1.19687900512017, -0.0528968517574562, -0.0529716355144438,
            -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
            -0.0990297440797205, -0.0989611768448433, 1.15107367264116
        );
        vec3 v = agxMat * max(val, vec3(1e-6));
        v = clamp(log2(v), -12.47393, 4.026069);
        v = (v + 12.47393) / 16.5;
        v = agxMatInv * agxDefaultContrastApprox(v);
        return clamp(v, 0.0, 1.0);
    }

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 color = base.rgb;

        if (uApplyToneMap > 0.5) {
            color = max(vec3(0.0), color) * max(0.01, uTmExposure);
            if (uTmMode == 1) {
                color = agxToneMap(color);
            } else if (uTmMode == 2) {
                color = color / (vec3(1.0) + color);
            } else {
                color = acesFilmic(color * 0.82);
            }
            color *= uTmTint;
            color = (color - 0.5) * uTmContrast + 0.5;
            float tmLum = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = clamp(mix(vec3(tmLum), color, uTmSaturation), 0.0, 1.0);
            float safeGamma = max(0.2, uTmGamma);
            if (abs(safeGamma - 1.0) > 0.001) {
                color = pow(color, vec3(1.0 / safeGamma));
            }
        }

        if (uApplyColorGrade > 0.5) {
            color = color * uCgTint * uCgExposure;
            color = (color - 0.5) * uCgContrast + 0.5;
            float cgLum = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = mix(vec3(cgLum), color, uCgSaturation);
            color = clamp(mix(color, uCgFlashColor, clamp(uCgFlash, 0.0, 1.0)), 0.0, 1.0);
        }

        if (uApplyVignette > 0.5) {
            float dist = length(vUV - 0.5) * 1.41421356;
            float vig = smoothstep(1.0, 1.0 - max(0.001, uVigSoftness), dist);
            color *= mix(1.0 - uVigIntensity, 1.0, vig);
        }

        if (uApplyFilmGrain > 0.5) {
            vec2 p = vUV * 127.1 + fract(uTime * 1.73) * 31.7;
            float noise = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) * 2.0 - 1.0;
            color = clamp(color + noise * uGrainIntensity * 0.1, 0.0, 1.0);
        }

        gl_FragColor = vec4(color, base.a);
    }
  `,
};
