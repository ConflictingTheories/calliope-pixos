/**
 * Shared 2.5HD Atmosphere Presets and Aliases used by both `ZoneRenderer`
 * (`zone.applyAtmosphere` / `engine.setAtmosphere`) and `SpritzCut` (`@atmosphere`).
 */

export const ATMOSPHERE_PRESETS = {
  astral: {
    fogEnabled: true,
    fogColor: [0.06, 0.05, 0.16],
    fogNear: 8,
    fogFar: 28,
    bloom: 0.45,
    vignette: 0.3,
    focalY: 0.52,
    focalBlur: 1.4,
  },
  eclipse: {
    fogEnabled: true,
    fogColor: [0.16, 0.04, 0.08],
    fogNear: 6,
    fogFar: 22,
    bloom: 0.55,
    vignette: 0.42,
    focalY: 0.5,
    focalBlur: 1.8,
  },
  celestial: {
    fogEnabled: true,
    fogColor: [0.09, 0.14, 0.28],
    fogNear: 10,
    fogFar: 34,
    bloom: 0.5,
    vignette: 0.22,
    focalY: 0.48,
    focalBlur: 1.2,
  },
  clear: { fogEnabled: false, bloom: 0.22, vignette: 0.15, focalBlur: 0.0 },
  dawn: {
    fogEnabled: true,
    fogColor: [0.28, 0.2, 0.24],
    fogNear: 12,
    fogFar: 40,
    bloom: 0.38,
    vignette: 0.18,
    focalY: 0.5,
    focalBlur: 1.0,
  },
  dusk: {
    fogEnabled: true,
    fogColor: [0.24, 0.1, 0.18],
    fogNear: 10,
    fogFar: 32,
    bloom: 0.5,
    vignette: 0.32,
    focalY: 0.5,
    focalBlur: 1.5,
  },
  night: {
    fogEnabled: true,
    fogColor: [0.03, 0.04, 0.1],
    fogNear: 7,
    fogFar: 24,
    bloom: 0.6,
    vignette: 0.4,
    focalY: 0.52,
    focalBlur: 1.6,
  },
  storm: {
    fogEnabled: true,
    fogColor: [0.1, 0.12, 0.16],
    fogNear: 5,
    fogFar: 18,
    bloom: 0.35,
    vignette: 0.5,
    focalY: 0.5,
    focalBlur: 1.9,
    wetness: 0.55,
    windStrength: 0.85,
  },
  mist: {
    fogEnabled: true,
    fogColor: [0.55, 0.6, 0.66],
    fogNear: 4,
    fogFar: 20,
    bloom: 0.28,
    vignette: 0.12,
    focalY: 0.55,
    focalBlur: 2.2,
    wetness: 0.22,
    windStrength: 0.25,
  },
  noir: {
    fogEnabled: true,
    fogColor: [0.05, 0.05, 0.07],
    fogNear: 5,
    fogFar: 20,
    bloom: 0.3,
    vignette: 0.58,
    vignetteSoftness: 0.48,
    focalY: 0.5,
    focalBlur: 1.5,
    wetness: 0.45,
    windStrength: 0.3,
    saturation: 0.15,
    contrast: 1.28,
  },
};

export const ATMOSPHERE_ALIASES = {
  dark: 'night',
  sunset: 'dusk',
  sunrise: 'dawn',
  foggy: 'mist',
  calm: 'clear',
  holy: 'celestial',
  detective: 'noir',
  monochrome: 'noir',
};

function normalizeAtmosphereAliases(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = { ...obj };
  if (out.sunDirection === undefined && out.sunDir !== undefined) out.sunDirection = out.sunDir;
  if (out.skyAmbient === undefined && out.skyColor !== undefined) out.skyAmbient = out.skyColor;
  if (out.groundAmbient === undefined && out.groundColor !== undefined) {
    out.groundAmbient = out.groundColor;
  }
  if (out.rimLightColor === undefined && out.rimColor !== undefined) {
    out.rimLightColor = out.rimColor;
  }
  if (out.rimLightStrength === undefined && out.rimIntensity !== undefined) {
    out.rimLightStrength = out.rimIntensity;
  }
  return out;
}

/**
 * Resolves a preset name or atmosphere config object into normalized lighting, fog, and post-FX overrides.
 * Supports `map.schema.json` alias keys (`sunDir`, `skyColor`, `groundColor`, `rimColor`, `rimIntensity`).
 * @param {string|object|null|undefined} input
 * @returns {object}
 */
export function resolveAtmosphereConfig(input) {
  if (!input) return {};
  if (typeof input === 'string') {
    const key = input.trim().toLowerCase();
    const resolved = ATMOSPHERE_ALIASES[key] || key;
    return resolved && ATMOSPHERE_PRESETS[resolved] ? { ...ATMOSPHERE_PRESETS[resolved] } : {};
  }
  if (typeof input === 'object' && input.preset) {
    const key = String(input.preset).trim().toLowerCase();
    const resolved = ATMOSPHERE_ALIASES[key] || key;
    const base = resolved && ATMOSPHERE_PRESETS[resolved] ? ATMOSPHERE_PRESETS[resolved] : {};
    return normalizeAtmosphereAliases({ ...base, ...input });
  }
  return normalizeAtmosphereAliases(input);
}
