const POST_EFFECT_MAPPERS = [
  [
    'focalShift',
    c => {
      const out = {
        uFocusY: c.focusY ?? 0.5,
        uFocusRange: c.focusRange ?? 0.22,
        uBlurAmount: c.blurAmount ?? 1.6,
        uBokehBoost: c.bokehBoost ?? 0.45,
        uTiltAngle: c.tiltAngle ?? 0.0,
      };
      if (c.useDepth !== undefined) out.uUseDepth = c.useDepth ? 1.0 : 0.0;
      if (c.focusDistance !== undefined) out.uFocusDistance = c.focusDistance;
      if (c.focusDepthRange !== undefined) out.uFocusDepthRange = c.focusDepthRange;
      return out;
    },
  ],
  [
    'lightShafts',
    c => ({
      uLightScreenPos: Array.isArray(c.lightScreenPos) ? c.lightScreenPos : [0.75, 0.85],
      uDensity: c.density ?? 0.85,
      uWeight: c.weight ?? 0.25,
      uDecay: c.decay ?? 0.94,
      uExposure: c.exposure ?? 0.45,
      uThreshold: c.threshold ?? 0.65,
      uColor: Array.isArray(c.color) ? c.color : [1.0, 0.94, 0.82],
    }),
  ],
  [
    'toneMap',
    c => ({
      uMode: c.mode === 'agx' || c.mode === 1 ? 1 : c.mode === 'reinhard' || c.mode === 2 ? 2 : 0,
      uExposure: c.exposure ?? 1.0,
      uGamma: c.gamma ?? 1.0,
      uContrast: c.contrast ?? 1.0,
      uSaturation: c.saturation ?? 1.0,
      uTint: Array.isArray(c.tint) ? c.tint : [1.0, 1.0, 1.0],
    }),
  ],
  [
    'fxaa',
    c => ({
      uSubpix: c.subpix ?? 0.75,
      uEdgeThreshold: c.edgeThreshold ?? 0.125,
      uEdgeThresholdMin: c.edgeThresholdMin ?? 0.0312,
    }),
  ],
  [
    'ssao',
    c => ({
      uIntensity: c.intensity ?? 0.45,
      uRadius: c.radius ?? 2.8,
      uBias: c.bias ?? 0.08,
      uMaxDistance: c.maxDistance ?? 4.5,
    }),
  ],
  [
    'colorGrade',
    c => ({
      uTint: Array.isArray(c.tint) ? c.tint : [1.0, 1.0, 1.0],
      uExposure: c.exposure ?? 1.0,
      uContrast: c.contrast ?? 1.0,
      uSaturation: c.saturation ?? 1.0,
      uFlash: c.flash ?? 0.0,
    }),
  ],
  ['chromaticAberration', c => ({ uAmount: c.amount ?? c.intensity ?? 0.004 })],
  ['filmGrain', c => ({ uIntensity: c.intensity ?? 0.25 })],
  [
    'crt',
    c => ({
      uCurvature: c.curvature ?? 0.12,
      uScanlines: c.scanlines ?? c.scanlineIntensity ?? 0.35,
      uVignette: c.vignette ?? 0.25,
    }),
  ],
  [
    'scanlines',
    c => ({ uIntensity: c.intensity ?? 0.25, uCount: c.count ?? 240.0, uSpeed: c.speed ?? 0.05 }),
  ],
  ['pixelate', c => ({ uPixelSize: c.pixelSize ?? c.size ?? 4.0 })],
  ['posterize', c => ({ uLevels: c.levels ?? 6.0 })],
  ['grayscale', c => ({ uIntensity: c.intensity ?? c.amount ?? 0.8 })],
  ['sepia', c => ({ uIntensity: c.intensity ?? c.amount ?? 0.8 })],
  ['thermal', c => ({ uIntensity: c.intensity ?? 0.8 })],
  [
    'radialBlur',
    c => ({
      uCenter: Array.isArray(c.center) ? c.center : [0.5, 0.5],
      uStrength: c.strength ?? 0.06,
      uEdgeDarken: c.edgeDarken ?? 0.35,
    }),
  ],
];

/**
 * Applies zone or manifest post-processing settings onto an EffectManager.
 * @param {*} em - EffectManager instance.
 * @param {*} pp - Post-processing config object.
 * @param {*} atm - Resolved atmosphere config object.
 * @param {boolean} hasOverride - Whether an atmosphere override is active.
 */
export function applyPostEffects(em, pp, atm, hasOverride) {
  if (!em || typeof em.clearEffects !== 'function' || typeof em.applyEffect !== 'function') return;
  const applyBloom = b => {
    if (b && typeof b === 'object') {
      em.applyEffect('bloom', {
        uThreshold: b.threshold ?? 0.92,
        uIntensity: b.intensity ?? 0.26,
        uRadius: b.radius ?? 1.6,
      });
    } else if (Number(b) > 0) em.applyEffect('bloom', { uIntensity: Number(b) });
  };
  const applyVig = v => {
    if (v && typeof v === 'object') {
      em.applyEffect('vignette', {
        uIntensity: v.intensity ?? 0.35,
        uSoftness: v.softness ?? v.radius ?? 0.65,
      });
    } else if (Number(v) > 0) em.applyEffect('vignette', { uIntensity: Number(v) });
  };
  if (hasOverride) {
    if (atm.bloom !== undefined) applyBloom(atm.bloom);
    if (atm.vignette !== undefined) applyVig(atm.vignette);
    if (atm.focalY !== undefined || atm.focalBlur !== undefined) {
      em.applyEffect('focalShift', {
        uFocusY: atm.focalY ?? 0.5,
        uBlurAmount: atm.focalBlur ?? 1.6,
      });
    }
    return;
  }

  em.clearEffects();
  if (pp && typeof pp === 'object') {
    if (
      pp.pipeline &&
      typeof pp.pipeline === 'object' &&
      typeof em.configurePipeline === 'function'
    ) {
      em.configurePipeline(pp.pipeline);
    }
    if (pp.bloom === true) applyBloom({});
    else if (typeof pp.bloom === 'number' && pp.bloom > 0) applyBloom(pp.bloom);
    else if (pp.bloom?.enabled) applyBloom(pp.bloom);
    if (pp.vignette === true) applyVig({});
    else if (typeof pp.vignette === 'number' && pp.vignette > 0) applyVig(pp.vignette);
    else if (pp.vignette?.enabled) applyVig(pp.vignette);
    for (const [key, mapUniforms] of POST_EFFECT_MAPPERS) {
      const val = pp[key];
      if (val === true) em.applyEffect(key, mapUniforms({}));
      else if (typeof val === 'number' && val > 0) {
        em.applyEffect(key, mapUniforms({ intensity: val, amount: val, strength: val }));
      } else if (val?.enabled) em.applyEffect(key, mapUniforms(val));
    }
  }
  if (pp?.focalShift === undefined && atm && Number(atm.focalBlur) > 0.01) {
    em.applyEffect('focalShift', {
      uFocusY: atm.focalY ?? 0.5,
      uFocusRange: atm.focalRange ?? 0.22,
      uBlurAmount: Number(atm.focalBlur),
      uBokehBoost: atm.bokehBoost ?? 0.55,
    });
  }
}
