/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Map Atmosphere, Lighting & Lens Panel
 * ---------------------------------------------------------------
 * Modular inspector for zone sun/hemisphere lighting, atmospheric
 * fog, look presets, bloom, 2.5HD tilt-shift depth-of-field, color
 * grading, and retro post-processing effects.
 */

import PropTypes from 'prop-types';
import { InputNumber } from '@pixospritz/ui';
import {
  ATMOSPHERE_PRESETS,
  resolveAtmosphereConfig,
} from 'pixospritz-core/engine/core/scene/atmospherePresets.js';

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

/**
 * @param {{ label: string, value: number, min: number, max: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function SliderField({ label, value, min, max, step = 0.05, suffix = '', onChange }) {
  const num = Number.isFinite(Number(value)) ? Number(value) : min;
  const formatted = step < 0.01 ? num.toFixed(3) : step < 0.1 ? num.toFixed(2) : num.toFixed(1);
  return (
    <label className="map-slider-field">
      <div className="map-slider-field__head">
        <span className="map-slider-field__label">{label}</span>
        <span className="map-slider-field__value">
          {formatted}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        className="map-slider-field__range"
        min={min}
        max={max}
        step={step}
        value={num}
        onChange={e => onChange(Number(e.target.value))}
      />
    </label>
  );
}

SliderField.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.number,
  min: PropTypes.number.isRequired,
  max: PropTypes.number.isRequired,
  step: PropTypes.number,
  suffix: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

/**
 * @param {{ label: string, value: Array<any>, fallback: string, onChange: Function }} props - Component props.
 * @returns {JSX.Element}
 */
function ColorSwatchField({ label, value, fallback, onChange }) {
  return (
    <label className="map-color-field">
      <input
        type="color"
        className="map-color-field__input"
        aria-label={label}
        value={normRgbToHex(value, fallback)}
        onChange={e => onChange(hexToNormRgb(e.target.value))}
      />
      <span className="map-color-field__label">{label}</span>
    </label>
  );
}

ColorSwatchField.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.array,
  fallback: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

/**
 * @param {{ map: Record<string, any>, setMap: Function, setDirty: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export function AtmosphereAndLensPanel({ map, setMap, setDirty, selectedCell = null }) {
  const atmo = resolveAtmosphereConfig(map?.atmosphere);
  const pp = map?.postProcessing || {};

  const normalizeAtmoObject = prevAtmo => resolveAtmosphereConfig(prevAtmo);

  const patchAtmosphere = partial => {
    setMap(prev => ({
      ...(prev || {}),
      atmosphere: { ...normalizeAtmoObject(prev?.atmosphere), ...partial },
    }));
    setDirty(true);
  };

  const patchShadows = partial => {
    setMap(prev => {
      const baseAtmo = normalizeAtmoObject(prev?.atmosphere);
      const prevShadows =
        baseAtmo.shadows && typeof baseAtmo.shadows === 'object'
          ? baseAtmo.shadows
          : { enabled: baseAtmo.shadows !== false };
      return {
        ...(prev || {}),
        atmosphere: {
          ...baseAtmo,
          shadows: { ...prevShadows, ...partial },
        },
      };
    });
    setDirty(true);
  };

  const patchPixelVfx = partial => {
    setMap(prev => {
      const baseAtmo = normalizeAtmoObject(prev?.atmosphere);
      const prevShadows =
        baseAtmo.shadows && typeof baseAtmo.shadows === 'object'
          ? baseAtmo.shadows
          : { enabled: baseAtmo.shadows !== false };
      return {
        ...(prev || {}),
        atmosphere: {
          ...baseAtmo,
          shadows: {
            ...prevShadows,
            pixelVfx: { ...(prevShadows.pixelVfx || {}), ...partial },
          },
        },
      };
    });
    setDirty(true);
  };

  const patchPostEffect = (key, partial, defaults = {}) => {
    setMap(prev => ({
      ...(prev || {}),
      postProcessing: {
        ...(prev?.postProcessing || {}),
        [key]: {
          ...defaults,
          ...(prev?.postProcessing?.[key] || {}),
          ...partial,
        },
      },
    }));
    setDirty(true);
  };

  const applyPreset = preset => {
    setMap(prev => ({
      ...(prev || {}),
      atmosphere: { ...normalizeAtmoObject(prev?.atmosphere), ...preset.atmosphere },
      postProcessing: { ...(prev?.postProcessing || {}), ...preset.postProcessing },
    }));
    setDirty(true);
  };

  const applyEnginePreset = enginePreset => {
    const cfg = enginePreset.config || {};
    const nextAtmo = {
      fogColor: cfg.fogColor,
      fogDensity: cfg.fogEnabled === false ? 0 : (cfg.fogDensity ?? 0.35),
    };
    const nextPp = {};
    if (typeof cfg.bloom === 'number') {
      nextPp.bloom = { enabled: cfg.bloom > 0, threshold: 0.78, intensity: cfg.bloom, radius: 1.8 };
    }
    if (typeof cfg.vignette === 'number') {
      nextPp.vignette = { enabled: cfg.vignette > 0, intensity: cfg.vignette, softness: 0.65 };
    }
    if (typeof cfg.focalBlur === 'number') {
      nextPp.focalShift = {
        enabled: cfg.focalBlur > 0,
        focusY: cfg.focalY ?? 0.5,
        focusRange: 0.22,
        blurAmount: cfg.focalBlur,
        bokehBoost: 0.45,
        tiltAngle: 0,
      };
    }
    setMap(prev => ({
      ...(prev || {}),
      atmosphere: {
        ...normalizeAtmoObject(prev?.atmosphere),
        preset: enginePreset.id,
        ...(nextAtmo.fogColor ? { fogColor: nextAtmo.fogColor } : {}),
        fogDensity: nextAtmo.fogDensity,
      },
      postProcessing: {
        ...(prev?.postProcessing || {}),
        ...nextPp,
      },
    }));
    setDirty(true);
  };

  const sunDir = Array.isArray(atmo.sunDirection) ? atmo.sunDirection : [0.45, -0.55, 0.7];
  const shadows =
    typeof atmo.shadows === 'boolean'
      ? { enabled: atmo.shadows }
      : atmo.shadows && typeof atmo.shadows === 'object'
        ? atmo.shadows
        : {};
  const shadowsEnabled = shadows.enabled !== false;
  const spriteShadowMode = shadows.spriteShadowMode === 'pixel-vfx' ? 'pixel-vfx' : 'directional';
  const pixelVfx = shadows.pixelVfx || {};
  const bloom = pp.bloom || {};
  const ssao = pp.ssao || {};
  const focal = pp.focalShift || {};
  const grade = pp.colorGrade || {};
  const vignette = pp.vignette || {};
  const chromatic = pp.chromaticAberration || {};
  const grain = pp.filmGrain || {};
  const crt = pp.crt || {};
  const scanlines = pp.scanlines || {};
  const pixelate = pp.pixelate || {};
  const posterize = pp.posterize || {};
  const grayscale = pp.grayscale || {};
  const sepia = pp.sepia || {};
  const thermal = pp.thermal || {};
  const radialBlur = pp.radialBlur || {};

  // Visual preview coordinates for the 2.5HD tilt-shift focal band (0 = top, 1 = bottom)
  const focusY = Math.max(0, Math.min(1, focal.focusY ?? 0.5));
  const focusRange = Math.max(0.02, Math.min(0.8, focal.focusRange ?? 0.22));
  const bandTopPct = Math.max(0, (focusY - focusRange * 0.5) * 100);
  const bandHeightPct = Math.min(100 - bandTopPct, focusRange * 100);

  return (
    <div className="map-atmo-stack">
      {/* Quick Look Presets */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <span>Look Presets</span>
        </div>
        <div className="map-atmo-preset-grid">
          {ATMOSPHERE_LOOK_PRESETS.map(preset => (
            <button
              key={preset.id}
              type="button"
              className="map-atmo-preset-btn"
              onClick={() => applyPreset(preset)}
            >
              <span
                className="map-atmo-preset-btn__swatch"
                style={{ background: preset.swatch }}
                aria-hidden="true"
              />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
        <div className="map-editor__field ps-mt-md">
          <span className="map-editor__label">Engine Atmosphere Presets</span>
          <div className="map-atmo-preset-grid">
            {ENGINE_ATMOSPHERE_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                className="map-atmo-preset-btn"
                onClick={() => applyEnginePreset(preset)}
              >
                <span
                  className="map-atmo-preset-btn__swatch"
                  style={{
                    background: normRgbToHex(preset.config.fogColor, '#334155'),
                  }}
                  aria-hidden="true"
                />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Sun & Hemisphere Lighting */}
      <details className="map-atmo-card" open>
        <summary className="map-atmo-card__head">
          <span>Sun &amp; Hemisphere Lighting</span>
        </summary>
        <div className="map-atmo-card__body">
          <div className="map-atmo-color-row">
            <ColorSwatchField
              label="Sun"
              value={atmo.sunColor}
              fallback="#fff4db"
              onChange={sunColor => patchAtmosphere({ sunColor })}
            />
            <ColorSwatchField
              label="Sky"
              value={atmo.skyAmbient}
              fallback="#b0c2e0"
              onChange={skyAmbient => patchAtmosphere({ skyAmbient })}
            />
            <ColorSwatchField
              label="Ground"
              value={atmo.groundAmbient}
              fallback="#5c5868"
              onChange={groundAmbient => patchAtmosphere({ groundAmbient })}
            />
            <ColorSwatchField
              label="Rim"
              value={atmo.rimLightColor}
              fallback="#fff2d0"
              onChange={rimLightColor => patchAtmosphere({ rimLightColor })}
            />
          </div>

          <SliderField
            label="Sun Intensity"
            value={atmo.sunIntensity ?? 1.15}
            min={0}
            max={3}
            step={0.05}
            onChange={sunIntensity => patchAtmosphere({ sunIntensity })}
          />
          <SliderField
            label="Rim Light Strength"
            value={atmo.rimLightStrength ?? 0.25}
            min={0}
            max={1.5}
            step={0.05}
            onChange={rimLightStrength => patchAtmosphere({ rimLightStrength })}
          />
          <SliderField
            label="Indirect Bounce"
            value={atmo.bounceStrength ?? 0.18}
            min={0}
            max={1.0}
            step={0.02}
            onChange={bounceStrength => patchAtmosphere({ bounceStrength })}
          />
          <SliderField
            label="Surface Wetness"
            value={atmo.wetness ?? 0}
            min={0}
            max={1.0}
            step={0.02}
            onChange={wetness => patchAtmosphere({ wetness })}
          />
          <SliderField
            label="Wind Strength"
            value={atmo.windStrength ?? 0}
            min={0}
            max={1.5}
            step={0.05}
            onChange={windStrength => patchAtmosphere({ windStrength })}
          />

          <div className="map-editor__field">
            <span className="map-editor__label">Sun Direction (X / Y / Z)</span>
            <div className="map-atmo-xyz">
              {['X', 'Y', 'Z'].map((axisLabel, axisIdx) => (
                <label key={axisLabel} className="map-atmo-xyz__item">
                  <span>{axisLabel}</span>
                  <InputNumber
                    step={0.1}
                    value={sunDir[axisIdx] ?? 0}
                    onChange={v => {
                      const next = [...sunDir];
                      next[axisIdx] = Number(v) || 0;
                      patchAtmosphere({ sunDirection: next });
                    }}
                    aria-label={`Sun direction ${axisLabel}`}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </details>

      {/* Shadows & Sprite Shadow Pipeline */}
      <details className="map-atmo-card" open>
        <summary className="map-atmo-card__head">
          <span>Shadows</span>
        </summary>
        <div className="map-atmo-card__body">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={shadowsEnabled}
              onChange={e => patchShadows({ enabled: e.target.checked })}
            />
            <span>Enable Dynamic Shadows</span>
          </label>

          {shadowsEnabled && (
            <>
              <div className="map-editor__field">
                <span className="map-editor__label">Sprite Shadow Style</span>
                <div
                  className="map-atmo-segmented"
                  role="radiogroup"
                  aria-label="Sprite Shadow Style"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={spriteShadowMode === 'directional'}
                    className={`map-atmo-segmented__btn${spriteShadowMode === 'directional' ? ' is-active' : ''}`}
                    onClick={() => patchShadows({ spriteShadowMode: 'directional' })}
                  >
                    Directional Map
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={spriteShadowMode === 'pixel-vfx'}
                    className={`map-atmo-segmented__btn${spriteShadowMode === 'pixel-vfx' ? ' is-active' : ''}`}
                    onClick={() => patchShadows({ spriteShadowMode: 'pixel-vfx' })}
                  >
                    Pixel VFX
                  </button>
                </div>
                <span className="map-atmo-hint">
                  {spriteShadowMode === 'pixel-vfx'
                    ? 'Crisp pixelated ground shadows projected through the PixelVfxBuffer pipeline.'
                    : 'PCF directional shadow maps cast from sprite alpha silhouettes.'}
                </span>
              </div>

              <SliderField
                label="Shadow Strength"
                value={shadows.strength ?? 0.65}
                min={0}
                max={1}
                step={0.02}
                onChange={strength => patchShadows({ strength })}
              />
              <SliderField
                label="Ambient Occlusion"
                value={shadows.ambientOcclusion ?? 0.28}
                min={0}
                max={1}
                step={0.02}
                onChange={ambientOcclusion => patchShadows({ ambientOcclusion })}
              />
              <SliderField
                label="PCF Softness"
                value={shadows.softness ?? 1.0}
                min={0}
                max={4}
                step={0.1}
                onChange={softness => patchShadows({ softness })}
              />

              <div className="map-atmo-cast-row">
                <label className="map-editor__toggle">
                  <input
                    type="checkbox"
                    checked={shadows.castFromTerrain !== false}
                    onChange={e => patchShadows({ castFromTerrain: e.target.checked })}
                  />
                  <span>Terrain</span>
                </label>
                <label className="map-editor__toggle">
                  <input
                    type="checkbox"
                    checked={shadows.castFromObjects !== false}
                    onChange={e => patchShadows({ castFromObjects: e.target.checked })}
                  />
                  <span>3D Objects</span>
                </label>
                <label className="map-editor__toggle">
                  <input
                    type="checkbox"
                    checked={shadows.castFromSprites !== false}
                    onChange={e => patchShadows({ castFromSprites: e.target.checked })}
                  />
                  <span>Sprites</span>
                </label>
              </div>

              {spriteShadowMode === 'pixel-vfx' ? (
                <div className="map-atmo-subgroup">
                  <span className="map-editor__label">Pixel VFX Shadow</span>
                  <SliderField
                    label="Pixel Resolution"
                    value={pixelVfx.resolution ?? 32}
                    min={16}
                    max={64}
                    step={4}
                    suffix=" px"
                    onChange={resolution => patchPixelVfx({ resolution })}
                  />
                  <SliderField
                    label="Sun-Angle Max Stretch"
                    value={pixelVfx.maxStretch ?? 1.65}
                    min={1}
                    max={3}
                    step={0.05}
                    suffix="x"
                    onChange={maxStretch => patchPixelVfx({ maxStretch })}
                  />
                  <label className="map-editor__toggle">
                    <input
                      type="checkbox"
                      checked={pixelVfx.dither !== false}
                      onChange={e => patchPixelVfx({ dither: e.target.checked })}
                    />
                    <span>4×4 Bayer Ordered Dither</span>
                  </label>
                  <label className="map-editor__toggle">
                    <input
                      type="checkbox"
                      checked={pixelVfx.pulse !== false}
                      onChange={e => patchPixelVfx({ pulse: e.target.checked })}
                    />
                    <span>Animated Idle/Walk Pulse</span>
                  </label>
                </div>
              ) : (
                <div className="map-atmo-subgroup">
                  <span className="map-editor__label">Directional Shadow Map</span>
                  <div
                    className="map-atmo-segmented"
                    role="radiogroup"
                    aria-label="Shadow Map Resolution"
                  >
                    {[512, 1024, 2048].map(res => (
                      <button
                        key={res}
                        type="button"
                        role="radio"
                        aria-checked={(shadows.resolution ?? 2048) === res}
                        className={`map-atmo-segmented__btn${(shadows.resolution ?? 2048) === res ? ' is-active' : ''}`}
                        onClick={() => patchShadows({ resolution: res })}
                      >
                        {res}
                      </button>
                    ))}
                  </div>
                  <SliderField
                    label="Depth Bias"
                    value={shadows.bias ?? 0.0015}
                    min={0}
                    max={0.01}
                    step={0.0005}
                    onChange={bias => patchShadows({ bias })}
                  />
                  <SliderField
                    label="Normal Bias"
                    value={shadows.normalBias ?? 0.035}
                    min={0}
                    max={0.1}
                    step={0.005}
                    onChange={normalBias => patchShadows({ normalBias })}
                  />
                  <SliderField
                    label="Billboard Depth Offset"
                    value={shadows.billboardOffset ?? 0.45}
                    min={0}
                    max={1.0}
                    step={0.05}
                    onChange={billboardOffset => patchShadows({ billboardOffset })}
                  />
                  <SliderField
                    label="Shadow Frustum Half-Size"
                    value={shadows.frustumHalfSize ?? 24}
                    min={8}
                    max={64}
                    step={2}
                    onChange={frustumHalfSize => patchShadows({ frustumHalfSize })}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </details>

      {/* Atmospheric Fog */}
      <details className="map-atmo-card" open>
        <summary className="map-atmo-card__head">
          <span>Atmospheric Fog</span>
        </summary>
        <div className="map-atmo-card__body">
          <div className="map-atmo-color-row">
            <ColorSwatchField
              label="Fog Color"
              value={atmo.fogColor}
              fallback="#1e2838"
              onChange={fogColor => patchAtmosphere({ fogColor })}
            />
          </div>
          <SliderField
            label="Fog Density"
            value={atmo.fogDensity ?? 0.35}
            min={0}
            max={1}
            step={0.02}
            onChange={fogDensity => patchAtmosphere({ fogDensity })}
          />
          <SliderField
            label="Height Falloff"
            value={atmo.fogHeightFalloff ?? 0.25}
            min={0}
            max={2}
            step={0.05}
            onChange={fogHeightFalloff => patchAtmosphere({ fogHeightFalloff })}
          />
          <SliderField
            label="Fog Near Distance"
            value={atmo.fogNear ?? 18}
            min={0}
            max={100}
            step={1}
            onChange={fogNear => patchAtmosphere({ fogNear })}
          />
          <SliderField
            label="Fog Far Distance"
            value={atmo.fogFar ?? 75}
            min={5}
            max={200}
            step={1}
            onChange={fogFar => patchAtmosphere({ fogFar })}
          />
        </div>
      </details>

      {/* SSAO (Screen-Space Ambient Occlusion) */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(ssao.enabled)}
              onChange={e =>
                patchPostEffect(
                  'ssao',
                  { enabled: e.target.checked },
                  { intensity: 0.45, radius: 2.8, bias: 0.08, maxDistance: 4.5 }
                )
              }
            />
            <span>SSAO (Ambient Occlusion)</span>
          </label>
        </div>
        {ssao.enabled && (
          <div className="map-atmo-card__body">
            <SliderField
              label="AO Intensity"
              value={ssao.intensity ?? 0.45}
              min={0}
              max={1}
              step={0.05}
              onChange={intensity => patchPostEffect('ssao', { intensity })}
            />
            <SliderField
              label="Sample Radius"
              value={ssao.radius ?? 2.8}
              min={1}
              max={6}
              step={0.2}
              suffix=" px"
              onChange={radius => patchPostEffect('ssao', { radius })}
            />
          </div>
        )}
      </section>

      {/* Bloom */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(bloom.enabled)}
              onChange={e =>
                patchPostEffect(
                  'bloom',
                  { enabled: e.target.checked },
                  { threshold: 0.78, intensity: 0.45, radius: 1.8 }
                )
              }
            />
            <span>Bloom (Glow)</span>
          </label>
        </div>
        {bloom.enabled && (
          <div className="map-atmo-card__body">
            <SliderField
              label="Threshold"
              value={bloom.threshold ?? 0.78}
              min={0}
              max={1.5}
              step={0.02}
              onChange={threshold => patchPostEffect('bloom', { threshold })}
            />
            <SliderField
              label="Intensity"
              value={bloom.intensity ?? 0.45}
              min={0}
              max={2}
              step={0.05}
              onChange={intensity => patchPostEffect('bloom', { intensity })}
            />
            <SliderField
              label="Spread Radius"
              value={bloom.radius ?? 1.8}
              min={0.5}
              max={5}
              step={0.1}
              onChange={radius => patchPostEffect('bloom', { radius })}
            />
          </div>
        )}
      </section>

      {/* 2.5HD Lens Focal Shift (Tilt-Shift DoF) */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(focal.enabled)}
              onChange={e =>
                patchPostEffect(
                  'focalShift',
                  { enabled: e.target.checked },
                  { focusY: 0.5, focusRange: 0.22, blurAmount: 1.5, bokehBoost: 0.45, tiltAngle: 0 }
                )
              }
            />
            <span>Lens Focus (2.5HD DoF)</span>
          </label>
        </div>
        {focal.enabled && (
          <div className="map-atmo-card__body">
            <div className="map-dof-preview" aria-hidden="true">
              <div
                className="map-dof-preview__sharp"
                style={{ top: `${bandTopPct}%`, height: `${bandHeightPct}%` }}
              >
                <span>In Focus</span>
              </div>
            </div>
            <SliderField
              label="Focal Plane Y"
              value={focal.focusY ?? 0.5}
              min={0}
              max={1}
              step={0.02}
              onChange={v => patchPostEffect('focalShift', { focusY: v })}
            />
            <SliderField
              label="Sharp Band Width"
              value={focal.focusRange ?? 0.22}
              min={0.04}
              max={0.8}
              step={0.02}
              onChange={v => patchPostEffect('focalShift', { focusRange: v })}
            />
            <SliderField
              label="Out-of-Focus Blur"
              value={focal.blurAmount ?? 1.5}
              min={0}
              max={4}
              step={0.1}
              onChange={v => patchPostEffect('focalShift', { blurAmount: v })}
            />
            <SliderField
              label="Bokeh Highlight Boost"
              value={focal.bokehBoost ?? 0.45}
              min={0}
              max={2}
              step={0.05}
              onChange={v => patchPostEffect('focalShift', { bokehBoost: v })}
            />
            <SliderField
              label="Lens Tilt Angle"
              value={focal.tiltAngle ?? 0}
              min={-0.78}
              max={0.78}
              step={0.02}
              suffix=" rad"
              onChange={v => patchPostEffect('focalShift', { tiltAngle: v })}
            />
          </div>
        )}
      </section>

      {/* Color Grading */}
      <section className="map-atmo-card">
        <div className="map-atmo-card__head">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(grade.enabled)}
              onChange={e =>
                patchPostEffect(
                  'colorGrade',
                  { enabled: e.target.checked },
                  { exposure: 1.0, contrast: 1.0, saturation: 1.0, tint: [1, 1, 1] }
                )
              }
            />
            <span>Color Grading</span>
          </label>
        </div>
        {grade.enabled && (
          <div className="map-atmo-card__body">
            <div className="map-atmo-color-row">
              <ColorSwatchField
                label="Tint"
                value={grade.tint}
                fallback="#ffffff"
                onChange={tint => patchPostEffect('colorGrade', { tint })}
              />
            </div>
            <SliderField
              label="Exposure"
              value={grade.exposure ?? 1.0}
              min={0.2}
              max={2.5}
              step={0.05}
              onChange={exposure => patchPostEffect('colorGrade', { exposure })}
            />
            <SliderField
              label="Contrast"
              value={grade.contrast ?? 1.0}
              min={0.5}
              max={2.0}
              step={0.05}
              onChange={contrast => patchPostEffect('colorGrade', { contrast })}
            />
            <SliderField
              label="Saturation"
              value={grade.saturation ?? 1.0}
              min={0}
              max={2.5}
              step={0.05}
              onChange={saturation => patchPostEffect('colorGrade', { saturation })}
            />
          </div>
        )}
      </section>

      {/* Secondary & Retro Lens FX */}
      <details className="map-atmo-card">
        <summary className="map-atmo-card__head">
          <span>Vignette, Grain &amp; Retro FX</span>
        </summary>
        <div className="map-atmo-card__body">
          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(vignette.enabled)}
              onChange={e =>
                patchPostEffect(
                  'vignette',
                  { enabled: e.target.checked },
                  { intensity: 0.28, softness: 0.65 }
                )
              }
            />
            Vignette
          </label>
          {vignette.enabled && (
            <SliderField
              label="Vignette Strength"
              value={vignette.intensity ?? 0.28}
              min={0}
              max={1}
              step={0.02}
              onChange={intensity => patchPostEffect('vignette', { intensity })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(chromatic.enabled)}
              onChange={e =>
                patchPostEffect(
                  'chromaticAberration',
                  { enabled: e.target.checked },
                  { amount: 0.004 }
                )
              }
            />
            Chromatic Aberration
          </label>
          {chromatic.enabled && (
            <SliderField
              label="Aberration Shift"
              value={chromatic.amount ?? 0.004}
              min={0}
              max={0.02}
              step={0.001}
              onChange={amount => patchPostEffect('chromaticAberration', { amount })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(grain.enabled)}
              onChange={e =>
                patchPostEffect('filmGrain', { enabled: e.target.checked }, { intensity: 0.22 })
              }
            />
            Film Grain
          </label>
          {grain.enabled && (
            <SliderField
              label="Grain Intensity"
              value={grain.intensity ?? 0.22}
              min={0}
              max={1}
              step={0.02}
              onChange={intensity => patchPostEffect('filmGrain', { intensity })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(crt.enabled)}
              onChange={e =>
                patchPostEffect(
                  'crt',
                  { enabled: e.target.checked },
                  { curvature: 0.12, scanlines: 0.42, vignette: 0.28 }
                )
              }
            />
            CRT Scanlines
          </label>
          {crt.enabled && (
            <>
              <SliderField
                label="Scanline Intensity"
                value={crt.scanlines ?? 0.42}
                min={0}
                max={1}
                step={0.02}
                onChange={v => patchPostEffect('crt', { scanlines: v })}
              />
              <SliderField
                label="Screen Curvature"
                value={crt.curvature ?? 0.12}
                min={0}
                max={0.4}
                step={0.02}
                onChange={curvature => patchPostEffect('crt', { curvature })}
              />
            </>
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(scanlines.enabled)}
              onChange={e =>
                patchPostEffect(
                  'scanlines',
                  { enabled: e.target.checked },
                  { intensity: 0.35, count: 240 }
                )
              }
            />
            Scanlines
          </label>
          {scanlines.enabled && (
            <SliderField
              label="Scanlines Opacity"
              value={scanlines.intensity ?? 0.35}
              min={0}
              max={1}
              step={0.02}
              onChange={intensity => patchPostEffect('scanlines', { intensity })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(pixelate.enabled)}
              onChange={e =>
                patchPostEffect('pixelate', { enabled: e.target.checked }, { pixelSize: 4 })
              }
            />
            Pixelate (Mosaic)
          </label>
          {pixelate.enabled && (
            <SliderField
              label="Pixel Block Size"
              value={pixelate.pixelSize ?? 4}
              min={1}
              max={16}
              step={1}
              suffix=" px"
              onChange={pixelSize => patchPostEffect('pixelate', { pixelSize })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(posterize.enabled)}
              onChange={e =>
                patchPostEffect('posterize', { enabled: e.target.checked }, { levels: 8 })
              }
            />
            Posterize
          </label>
          {posterize.enabled && (
            <SliderField
              label="Color Levels"
              value={posterize.levels ?? 8}
              min={2}
              max={32}
              step={1}
              onChange={levels => patchPostEffect('posterize', { levels })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(grayscale.enabled)}
              onChange={e =>
                patchPostEffect('grayscale', { enabled: e.target.checked }, { amount: 1 })
              }
            />
            Grayscale
          </label>
          {grayscale.enabled && (
            <SliderField
              label="Grayscale Amount"
              value={grayscale.amount ?? 1}
              min={0}
              max={1}
              step={0.05}
              onChange={amount => patchPostEffect('grayscale', { amount })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(sepia.enabled)}
              onChange={e =>
                patchPostEffect('sepia', { enabled: e.target.checked }, { amount: 0.85 })
              }
            />
            Sepia
          </label>
          {sepia.enabled && (
            <SliderField
              label="Sepia Amount"
              value={sepia.amount ?? 0.85}
              min={0}
              max={1}
              step={0.05}
              onChange={amount => patchPostEffect('sepia', { amount })}
            />
          )}

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(thermal.enabled)}
              onChange={e =>
                patchPostEffect('thermal', { enabled: e.target.checked }, { intensity: 1 })
              }
            />
            Thermal Vision
          </label>

          <label className="map-editor__toggle">
            <input
              type="checkbox"
              checked={Boolean(radialBlur.enabled)}
              onChange={e =>
                patchPostEffect('radialBlur', { enabled: e.target.checked }, { strength: 0.15 })
              }
            />
            Radial Blur
          </label>
          {radialBlur.enabled && (
            <SliderField
              label="Radial Blur Strength"
              value={radialBlur.strength ?? 0.15}
              min={0}
              max={0.6}
              step={0.02}
              onChange={strength => patchPostEffect('radialBlur', { strength })}
            />
          )}
        </div>
      </details>

      {/* Chunk Streaming & Biome Layers (core-js ZoneRenderer) */}
      <details className="map-atmo-card">
        <summary className="map-atmo-card__head">
          <span>Chunk Streaming &amp; Biome Layers</span>
        </summary>
        <div className="map-atmo-card__body">
          <SliderField
            label="Chunk Stream Radius"
            value={map?.chunkStreamRadius ?? 0}
            min={0}
            max={64}
            step={2}
            suffix=" tiles"
            onChange={chunkStreamRadius => {
              setMap(prev => ({
                ...(prev || {}),
                chunkStreamRadius: chunkStreamRadius > 0 ? chunkStreamRadius : undefined,
              }));
              setDirty(true);
            }}
          />
          <span className="map-atmo-hint">
            0 = render full zone. Set &gt; 0 to enable radial chunk culling for large zones &amp;
            ARM handheld budgets.
          </span>
          <div className="map-editor__section-title">
            <span>Biome / State Layers ({(map?.biomeLayers || []).length})</span>
            <button
              type="button"
              className="map-atmo-preset-btn"
              onClick={() => {
                const list = Array.isArray(map?.biomeLayers) ? [...map.biomeLayers] : [];
                list.push({ id: `layer_${list.length + 1}`, visible: true });
                setMap(prev => ({ ...(prev || {}), biomeLayers: list }));
                setDirty(true);
              }}
            >
              + Add Layer
            </button>
          </div>
          {(map?.biomeLayers || []).map((layer, idx) => (
            <div key={layer.id || idx} className="map-editor__row map-editor__row--between">
              <label className="map-editor__toggle">
                <input
                  type="checkbox"
                  checked={layer.visible !== false}
                  onChange={e => {
                    const list = [...(map?.biomeLayers || [])];
                    list[idx] = { ...layer, visible: e.target.checked };
                    setMap(prev => ({ ...(prev || {}), biomeLayers: list }));
                    setDirty(true);
                  }}
                />
                <span>{layer.id}</span>
              </label>
              <button
                type="button"
                className="map-editor__icon-btn map-editor__icon-btn--danger"
                aria-label={`Remove biome layer ${layer.id}`}
                onClick={() => {
                  const list = (map?.biomeLayers || []).filter((_, i) => i !== idx);
                  setMap(prev => ({ ...(prev || {}), biomeLayers: list }));
                  setDirty(true);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </details>

      {/* Spatial Audio & Reverb Zones (core-js AudioSystem) */}
      <details className="map-atmo-card">
        <summary className="map-atmo-card__head">
          <span>Spatial Audio &amp; Reverb Zones</span>
        </summary>
        <div className="map-atmo-card__body">
          <label className="map-editor__field">
            <span className="map-editor__label">Default Zone Reverb Preset</span>
            <select
              className="ps-input"
              value={map?.reverbPreset || 'none'}
              onChange={e => {
                const preset = e.target.value;
                setMap(prev => ({
                  ...(prev || {}),
                  reverbPreset: preset === 'none' ? undefined : preset,
                }));
                setDirty(true);
              }}
            >
              {['none', 'outdoor', 'room', 'hall', 'cavern', 'cathedral'].map(p => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <div className="map-editor__section-title">
            <span>Reverb Zones ({(map?.reverbZones || []).length})</span>
            <button
              type="button"
              className="map-atmo-preset-btn"
              onClick={() => {
                const list = Array.isArray(map?.reverbZones) ? [...map.reverbZones] : [];
                list.push({
                  id: `reverb_${list.length + 1}`,
                  preset: 'hall',
                  x: selectedCell?.x ?? 8,
                  y: selectedCell?.y ?? 8,
                  radius: 6,
                });
                setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                setDirty(true);
              }}
            >
              {selectedCell
                ? `+ Place at (${selectedCell.x},${selectedCell.y})`
                : '+ Add Reverb Zone'}
            </button>
          </div>
          {(map?.reverbZones || []).map((rz, idx) => (
            <div key={rz.id || idx} className="map-tiles-panel__card">
              <div className="map-editor__row map-editor__row--between">
                <strong style={{ fontSize: 11 }}>{rz.id || `Zone ${idx + 1}`}</strong>
                <button
                  type="button"
                  className="map-editor__icon-btn map-editor__icon-btn--danger"
                  aria-label={`Remove reverb zone ${rz.id || idx + 1}`}
                  onClick={() => {
                    const list = (map?.reverbZones || []).filter((_, i) => i !== idx);
                    setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                    setDirty(true);
                  }}
                >
                  ×
                </button>
              </div>
              <select
                className="ps-input"
                aria-label="Reverb zone preset"
                value={rz.preset || 'hall'}
                onChange={e => {
                  const list = [...(map?.reverbZones || [])];
                  list[idx] = { ...rz, preset: e.target.value };
                  setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                  setDirty(true);
                }}
              >
                {['outdoor', 'room', 'hall', 'cavern', 'cathedral'].map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <div className="map-atmo-xyz">
                {[
                  ['X', 'x'],
                  ['Y', 'y'],
                  ['Radius', 'radius'],
                ].map(([lbl, key]) => (
                  <label key={key} className="map-atmo-xyz__item">
                    <span>{lbl}</span>
                    <InputNumber
                      step={1}
                      min={key === 'radius' ? 1 : 0}
                      value={rz[key] ?? (key === 'radius' ? 6 : 0)}
                      onChange={v => {
                        const list = [...(map?.reverbZones || [])];
                        list[idx] = { ...rz, [key]: Number(v) || 0 };
                        setMap(prev => ({ ...(prev || {}), reverbZones: list }));
                        setDirty(true);
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

AtmosphereAndLensPanel.propTypes = {
  map: PropTypes.object,
  setMap: PropTypes.func.isRequired,
  setDirty: PropTypes.func.isRequired,
  selectedCell: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
};

export default AtmosphereAndLensPanel;
