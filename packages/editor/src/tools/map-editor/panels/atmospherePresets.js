/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Atmosphere & Look Presets + Color Utils
 * ---------------------------------------------------------------
 */

import { ATMOSPHERE_PRESETS } from 'pixospritz-core/engine/core/scene/atmospherePresets.js';

export const ENGINE_ATMOSPHERE_PRESETS = Object.entries(ATMOSPHERE_PRESETS).map(([id, cfg]) => ({
  id,
  label: id.charAt(0).toUpperCase() + id.slice(1),
  config: cfg,
}));

export const ATMOSPHERE_LOOK_PRESETS = [
  {
    id: 'hd2d_sunlit',
    label: '2.5HD Sunlit',
    swatch: 'linear-gradient(135deg, #6ba3e8 0%, #f5deb3 55%, #5b7f4b 100%)',
    atmosphere: {
      sunColor: [1.0, 0.95, 0.84],
      sunIntensity: 1.25,
      sunDirection: [0.45, -0.55, 0.72],
      skyAmbient: [0.72, 0.78, 0.9],
      groundAmbient: [0.38, 0.36, 0.4],
      rimLightStrength: 0.32,
      rimLightColor: [1.0, 0.95, 0.82],
      fogColor: [0.16, 0.22, 0.3],
      fogDensity: 0.22,
      fogHeightFalloff: 0.28,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.55,
        softness: 1.4,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.76, intensity: 0.42, radius: 1.9 },
      focalShift: {
        enabled: true,
        focusY: 0.5,
        focusRange: 0.22,
        blurAmount: 1.5,
        bokehBoost: 0.5,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 1.04,
        contrast: 1.06,
        saturation: 1.12,
        tint: [1.0, 0.99, 0.96],
      },
      vignette: { enabled: true, intensity: 0.22, softness: 0.68 },
    },
  },
  {
    id: 'golden_hour',
    label: 'Golden Hour',
    swatch: 'linear-gradient(135deg, #531f71 0%, #e96859 52%, #ffd48b 100%)',
    atmosphere: {
      sunColor: [1.0, 0.72, 0.42],
      sunIntensity: 1.45,
      sunDirection: [0.78, -0.35, 0.42],
      skyAmbient: [0.68, 0.55, 0.62],
      groundAmbient: [0.32, 0.22, 0.25],
      rimLightStrength: 0.45,
      rimLightColor: [1.0, 0.8, 0.48],
      fogColor: [0.28, 0.18, 0.16],
      fogDensity: 0.32,
      fogHeightFalloff: 0.35,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.62,
        softness: 1.8,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.7, intensity: 0.58, radius: 2.2 },
      focalShift: {
        enabled: true,
        focusY: 0.52,
        focusRange: 0.24,
        blurAmount: 1.2,
        bokehBoost: 0.65,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 1.05,
        contrast: 1.1,
        saturation: 1.18,
        tint: [1.04, 0.96, 0.88],
      },
      vignette: { enabled: true, intensity: 0.28, softness: 0.65 },
    },
  },
  {
    id: 'moonlit_grotto',
    label: 'Moonlit Grotto',
    swatch: 'linear-gradient(135deg, #0b1530 0%, #1d4e89 55%, #4de1ff 100%)',
    atmosphere: {
      sunColor: [0.58, 0.78, 1.0],
      sunIntensity: 0.75,
      sunDirection: [-0.35, 0.45, 0.8],
      skyAmbient: [0.3, 0.42, 0.62],
      groundAmbient: [0.14, 0.18, 0.28],
      rimLightStrength: 0.42,
      rimLightColor: [0.45, 0.92, 1.0],
      fogColor: [0.06, 0.1, 0.2],
      fogDensity: 0.45,
      fogHeightFalloff: 0.4,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.48,
        softness: 2.2,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.62, intensity: 0.72, radius: 2.4 },
      focalShift: {
        enabled: true,
        focusY: 0.5,
        focusRange: 0.2,
        blurAmount: 1.6,
        bokehBoost: 0.7,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 0.98,
        contrast: 1.12,
        saturation: 1.15,
        tint: [0.92, 0.98, 1.08],
      },
      vignette: { enabled: true, intensity: 0.38, softness: 0.6 },
    },
  },
  {
    id: 'lantern_dusk',
    label: 'Lantern Dusk',
    swatch: 'linear-gradient(135deg, #1b1030 0%, #7a3f5c 55%, #ffb45e 100%)',
    atmosphere: {
      sunColor: [1.0, 0.8, 0.55],
      sunIntensity: 0.9,
      sunDirection: [0.3, -0.4, 0.8],
      skyAmbient: [0.36, 0.3, 0.48],
      groundAmbient: [0.2, 0.15, 0.18],
      rimLightStrength: 0.5,
      rimLightColor: [1.0, 0.72, 0.4],
      fogColor: [0.14, 0.1, 0.18],
      fogDensity: 0.38,
      fogHeightFalloff: 0.32,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.55,
        softness: 2.0,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.6, intensity: 0.85, radius: 2.6 },
      focalShift: {
        enabled: true,
        focusY: 0.52,
        focusRange: 0.2,
        blurAmount: 1.8,
        bokehBoost: 0.8,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 1.02,
        contrast: 1.08,
        saturation: 1.12,
        tint: [1.06, 0.98, 0.9],
      },
      vignette: { enabled: true, intensity: 0.34, softness: 0.62 },
      filmGrain: { enabled: true, intensity: 0.08 },
    },
  },
  {
    id: 'noir_rain',
    label: 'Noir Rain',
    swatch: 'linear-gradient(135deg, #090b10 0%, #2c3444 60%, #8b99ad 100%)',
    atmosphere: {
      sunColor: [0.72, 0.78, 0.9],
      sunIntensity: 0.6,
      sunDirection: [-0.3, -0.5, 0.75],
      skyAmbient: [0.42, 0.46, 0.55],
      groundAmbient: [0.18, 0.18, 0.22],
      rimLightStrength: 0.38,
      rimLightColor: [0.8, 0.88, 1.0],
      fogColor: [0.08, 0.09, 0.12],
      fogDensity: 0.5,
      fogHeightFalloff: 0.28,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.6,
        softness: 2.4,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.68, intensity: 0.45, radius: 2.0 },
      focalShift: {
        enabled: true,
        focusY: 0.5,
        focusRange: 0.18,
        blurAmount: 2.0,
        bokehBoost: 0.6,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 0.96,
        contrast: 1.22,
        saturation: 0.72,
        tint: [0.94, 0.98, 1.06],
      },
      vignette: { enabled: true, intensity: 0.42, softness: 0.55 },
      filmGrain: { enabled: true, intensity: 0.16 },
    },
  },
  {
    id: 'cyber_neon',
    label: 'Cyber Neon',
    swatch: 'linear-gradient(135deg, #12002b 0%, #b025a8 55%, #29f0f0 100%)',
    atmosphere: {
      sunColor: [0.85, 0.55, 1.0],
      sunIntensity: 1.1,
      sunDirection: [0.35, -0.4, 0.75],
      skyAmbient: [0.3, 0.18, 0.5],
      groundAmbient: [0.12, 0.16, 0.26],
      rimLightStrength: 0.65,
      rimLightColor: [0.2, 0.95, 1.0],
      fogColor: [0.1, 0.04, 0.16],
      fogDensity: 0.42,
      fogHeightFalloff: 0.3,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.5,
        softness: 1.6,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.55, intensity: 0.95, radius: 2.8 },
      focalShift: {
        enabled: true,
        focusY: 0.5,
        focusRange: 0.22,
        blurAmount: 1.4,
        bokehBoost: 0.75,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 1.05,
        contrast: 1.15,
        saturation: 1.3,
        tint: [1.05, 0.94, 1.1],
      },
      vignette: { enabled: true, intensity: 0.32, softness: 0.6 },
      chromaticAberration: { enabled: true, amount: 0.006 },
    },
  },
  {
    id: 'candlelit_library',
    label: 'Candlelit Library',
    swatch: 'linear-gradient(135deg, #1a0f08 0%, #6d3b1e 60%, #ffc978 100%)',
    atmosphere: {
      sunColor: [1.0, 0.82, 0.55],
      sunIntensity: 0.8,
      sunDirection: [0.25, -0.45, 0.8],
      skyAmbient: [0.4, 0.32, 0.26],
      groundAmbient: [0.24, 0.18, 0.14],
      rimLightStrength: 0.4,
      rimLightColor: [1.0, 0.76, 0.45],
      fogColor: [0.16, 0.1, 0.08],
      fogDensity: 0.3,
      fogHeightFalloff: 0.35,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.58,
        softness: 2.0,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.58, intensity: 0.8, radius: 2.3 },
      focalShift: {
        enabled: true,
        focusY: 0.5,
        focusRange: 0.24,
        blurAmount: 1.6,
        bokehBoost: 0.65,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 1.03,
        contrast: 1.05,
        saturation: 1.1,
        tint: [1.08, 1.0, 0.9],
      },
      vignette: { enabled: true, intensity: 0.36, softness: 0.6 },
    },
  },
  {
    id: 'alpine_mist',
    label: 'Alpine Mist',
    swatch: 'linear-gradient(135deg, #dfe9f3 0%, #9fb6c9 55%, #5f7d8f 100%)',
    atmosphere: {
      sunColor: [0.85, 0.92, 1.0],
      sunIntensity: 1.1,
      sunDirection: [0.5, -0.6, 0.6],
      skyAmbient: [0.72, 0.8, 0.9],
      groundAmbient: [0.4, 0.44, 0.5],
      rimLightStrength: 0.3,
      rimLightColor: [0.9, 0.96, 1.0],
      fogColor: [0.62, 0.7, 0.8],
      fogDensity: 0.55,
      fogHeightFalloff: 0.5,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.4,
        softness: 2.6,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.78, intensity: 0.35, radius: 1.8 },
      focalShift: {
        enabled: true,
        focusY: 0.46,
        focusRange: 0.3,
        blurAmount: 1.2,
        bokehBoost: 0.4,
        tiltAngle: 0.0,
      },
      colorGrade: {
        enabled: true,
        exposure: 1.06,
        contrast: 1.02,
        saturation: 0.92,
        tint: [0.96, 1.0, 1.06],
      },
      vignette: { enabled: true, intensity: 0.2, softness: 0.7 },
    },
  },
  {
    id: 'retro_ps1',
    label: 'Retro PS1 / CRT',
    swatch: 'repeating-linear-gradient(0deg, #161822 0px, #161822 3px, #2b3248 4px)',
    atmosphere: {
      sunColor: [0.96, 0.94, 0.9],
      sunIntensity: 1.0,
      sunDirection: [0.45, -0.55, 0.7],
      skyAmbient: [0.62, 0.65, 0.74],
      groundAmbient: [0.32, 0.3, 0.36],
      rimLightStrength: 0.15,
      rimLightColor: [0.85, 0.9, 1.0],
      fogColor: [0.1, 0.1, 0.16],
      fogDensity: 0.3,
      fogHeightFalloff: 0.1,
      shadows: {
        enabled: true,
        spriteShadowMode: 'pixel-vfx',
        strength: 0.58,
        softness: 1.0,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
        pixelVfx: { resolution: 32, dither: true, pulse: true, maxStretch: 1.65 },
      },
    },
    postProcessing: {
      bloom: { enabled: false, threshold: 0.8, intensity: 0.3, radius: 1.5 },
      focalShift: {
        enabled: false,
        focusY: 0.5,
        focusRange: 0.25,
        blurAmount: 0,
        bokehBoost: 0,
        tiltAngle: 0,
      },
      crt: { enabled: true, curvature: 0.12, scanlines: 0.42, vignette: 0.28 },
      filmGrain: { enabled: true, intensity: 0.18 },
    },
  },
  {
    id: 'clean_neutral',
    label: 'Clean Neutral',
    swatch: 'linear-gradient(135deg, #334155 0%, #64748b 100%)',
    atmosphere: {
      sunColor: [1.0, 0.98, 0.94],
      sunIntensity: 1.0,
      sunDirection: [0.45, -0.55, 0.72],
      skyAmbient: [0.68, 0.74, 0.86],
      groundAmbient: [0.36, 0.34, 0.42],
      rimLightStrength: 0.22,
      rimLightColor: [0.9, 0.94, 1.0],
      fogColor: [0.12, 0.14, 0.2],
      fogDensity: 0.0,
      fogHeightFalloff: 0.0,
      shadows: {
        enabled: true,
        spriteShadowMode: 'directional',
        strength: 0.52,
        softness: 1.5,
        castFromTerrain: true,
        castFromObjects: true,
        castFromSprites: true,
      },
    },
    postProcessing: {
      bloom: { enabled: false, threshold: 0.78, intensity: 0.4, radius: 1.8 },
      focalShift: {
        enabled: false,
        focusY: 0.5,
        focusRange: 0.22,
        blurAmount: 1.4,
        bokehBoost: 0.45,
        tiltAngle: 0,
      },
      colorGrade: {
        enabled: false,
        exposure: 1.0,
        contrast: 1.0,
        saturation: 1.0,
        tint: [1, 1, 1],
      },
      vignette: { enabled: false, intensity: 0.24, softness: 0.65 },
      chromaticAberration: { enabled: false, amount: 0.004 },
      filmGrain: { enabled: false, intensity: 0.2 },
      crt: { enabled: false, curvature: 0.1, scanlines: 0.35, vignette: 0.25 },
    },
  },
];

/**
 * @param {*} rgb - RGB.
 * @param {string} [fallback] - Fallback.
 * @returns {string}
 */
export function normRgbToHex(rgb, fallback = '#ffffff') {
  if (!Array.isArray(rgb) || rgb.length < 3) return fallback;
  return `#${rgb
    .slice(0, 3)
    .map(c =>
      Math.round(Math.max(0, Math.min(1, Number(c) || 0)) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/**
 * @param {*} hex - Hex.
 * @returns {number[]}
 */
export function hexToNormRgb(hex) {
  const clean = String(hex || '#ffffff').replace('#', '');
  if (clean.length !== 6) return [1, 1, 1];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

