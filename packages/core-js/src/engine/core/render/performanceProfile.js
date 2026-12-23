/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export const QUALITY_TIER_STORAGE_KEY = 'pixos:qualityTier';
export const QUALITY_TIERS = ['auto', 'mobile', 'balanced', 'high'];

/**
 * Reads the persisted quality tier preference from localStorage (if available).
 * @returns {'auto'|'mobile'|'balanced'|'high'}
 */
export function getSavedQualityTier() {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const saved = globalThis.localStorage.getItem(QUALITY_TIER_STORAGE_KEY);
      if (saved && QUALITY_TIERS.includes(saved)) return saved;
    }
  } catch {
    // Ignore storage access errors (private browsing, sandboxed iframes, etc.)
  }
  return 'auto';
}

/**
 * Persists a quality tier preference to localStorage (if available).
 * @param {'auto'|'mobile'|'balanced'|'high'} tier
 */
export function setSavedQualityTier(tier) {
  const normalized = QUALITY_TIERS.includes(tier) ? tier : 'auto';
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      if (normalized === 'auto') {
        globalThis.localStorage.removeItem(QUALITY_TIER_STORAGE_KEY);
      } else {
        globalThis.localStorage.setItem(QUALITY_TIER_STORAGE_KEY, normalized);
      }
    }
  } catch {
    // Ignore storage errors
  }
  return normalized;
}

/**
 * Builds the concrete tuning profile for a resolved tier.
 * @param {'mobile'|'balanced'|'high'} tier
 * @param {object} flags
 * @param {boolean} flags.isMobile
 * @param {boolean} flags.isIOS
 * @param {boolean} flags.isTauri
 * @param {number} [maxDprOverride]
 */
function buildProfileForTier(tier, flags, maxDprOverride) {
  const isMobile = Boolean(flags?.isMobile);
  const isIOS = Boolean(flags?.isIOS);
  const isTauri = Boolean(flags?.isTauri);

  if (tier === 'mobile') {
    return {
      tier: 'mobile',
      isMobile,
      isIOS,
      isTauri,
      maxDpr: typeof maxDprOverride === 'number' ? maxDprOverride : 1.5,
      maxPixels: 921_600,
      canvasAntialias: false,
      hdr: false,
      msaaSamples: 0,
      bloomMipLevels: 2,
      lazyDepthTexture: true,
      shadowResolution: 1024,
      shadowDepthFormat: '16',
      shadowUpdateInterval: 2,
      shadowPcfTaps: 1,
      shadowQuality: 0.0,
      focalShiftSamples: 8,
      ssaoSamples: 4,
      fuseFinalPass: true,
      skyboxQuality: 0.0,
      maxPixelVfxFps: 30,
    };
  }

  if (tier === 'balanced') {
    return {
      tier: 'balanced',
      isMobile,
      isIOS,
      isTauri,
      maxDpr: typeof maxDprOverride === 'number' ? maxDprOverride : 1.5,
      maxPixels: 1_440_000,
      canvasAntialias: false,
      hdr: true,
      msaaSamples: 0,
      bloomMipLevels: 3,
      lazyDepthTexture: false,
      shadowResolution: 1024,
      shadowDepthFormat: '24',
      shadowUpdateInterval: 1,
      shadowPcfTaps: 4,
      shadowQuality: 1.0,
      focalShiftSamples: 16,
      ssaoSamples: 4,
      fuseFinalPass: true,
      skyboxQuality: 1.0,
      maxPixelVfxFps: 60,
    };
  }

  return {
    tier: 'high',
    isMobile,
    isIOS,
    isTauri,
    maxDpr: typeof maxDprOverride === 'number' ? maxDprOverride : 1.5,
    maxPixels: 1_536_000,
    canvasAntialias: false,
    hdr: true,
    msaaSamples: 0,
    bloomMipLevels: 3,
    lazyDepthTexture: false,
    shadowResolution: 2048,
    shadowDepthFormat: '24',
    shadowUpdateInterval: 1,
    shadowPcfTaps: 4,
    shadowQuality: 1.0,
    focalShiftSamples: 24,
    ssaoSamples: 6,
    fuseFinalPass: true,
    skyboxQuality: 1.0,
    maxPixelVfxFps: 60,
  };
}

/**
 * Detects device capabilities and resolves the runtime performance profile.
 * Supports explicit overrides (`'mobile' | 'balanced' | 'high'`) or `'auto'`
 * (which falls back to persisted `localStorage['pixos:qualityTier']`).
 *
 * @param {object} [options]
 * @param {object} [options.env] - Optional environment stub for unit tests (`{ userAgent, platform, maxTouchPoints, innerWidth, isTauri, coarsePointer }`).
 * @param {'auto'|'mobile'|'balanced'|'high'} [options.overrideTier]
 * @param {number} [options.maxDpr]
 */
export function detectPerformanceProfile({ env, overrideTier, maxDpr } = {}) {
  const win = typeof window !== 'undefined' ? window : null;
  const nav = typeof navigator !== 'undefined' ? navigator : null;

  const ua = env?.userAgent ?? nav?.userAgent ?? '';
  const platform = env?.platform ?? nav?.platform ?? '';
  const maxTouchPoints = env?.maxTouchPoints ?? nav?.maxTouchPoints ?? 0;
  const innerWidth = env?.innerWidth ?? win?.innerWidth ?? 1280;
  const isTauri = env?.isTauri ?? Boolean(win?.pixosDesktop?.runtime === 'tauri-v2');

  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const coarsePointer =
    env?.coarsePointer ??
    Boolean(
      win && typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)')?.matches
    );
  const isMobile = Boolean(
    isIOS ||
    /Android|Mobile|Silk/i.test(ua) ||
    (coarsePointer && innerWidth > 0 && innerWidth <= 920)
  );

  let requestedTier = overrideTier;
  if (!requestedTier || requestedTier === 'auto') {
    const saved = env ? 'auto' : getSavedQualityTier();
    requestedTier = saved;
  }

  let resolvedTier;
  if (requestedTier === 'mobile' || requestedTier === 'balanced' || requestedTier === 'high') {
    resolvedTier = requestedTier;
  } else if (isMobile) {
    resolvedTier = 'mobile';
  } else if (isTauri) {
    resolvedTier = 'balanced';
  } else {
    resolvedTier = 'high';
  }

  return buildProfileForTier(resolvedTier, { isMobile, isIOS, isTauri }, maxDpr);
}

/**
 * Convenience alias that resolves a performance profile from an optional tier override.
 * @param {'auto'|'mobile'|'balanced'|'high'} [overrideTier]
 */
export function resolvePerformanceProfile(overrideTier) {
  return detectPerformanceProfile({ overrideTier });
}
