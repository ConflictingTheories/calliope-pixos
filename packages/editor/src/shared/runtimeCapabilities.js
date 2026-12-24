/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Runtime Capabilities & Offline Gate
 * Single source of truth for whether PixoSpritz Studio is running
 * in Offline Desktop Mode (Tauri v2 desktop app, no account required) vs
 * Online Web Mode.
 * In Offline Desktop Mode:
 * - All local authoring, saving, modding, playtesting, and .pxz/.pxa
 * exports work with zero account requirement.
 * - Account-dependent online features (Store/Gallery publishing,
 * Cloud Avatar Sync, and Cloud Integrations) are disabled.
 */

export const LOCAL_STEALTH_STORAGE_KEY = 'pixos:local-stealth-mode';

/**
 * Reads whether the user toggled Local / Self-Hosted (Stealth) mode in Studio.
 * @returns {boolean}
 */
export function getLocalStealthMode() {
  try {
    return (
      typeof localStorage !== 'undefined' && localStorage.getItem(LOCAL_STEALTH_STORAGE_KEY) === '1'
    );
  } catch {
    return false;
  }
}

/**
 * Persists Local / Self-Hosted (Stealth) mode and broadcasts a runtime mode change event.
 * @param {boolean} enabled
 * @returns {boolean}
 */
export function setLocalStealthMode(enabled) {
  const next = Boolean(enabled);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_STEALTH_STORAGE_KEY, next ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent('px:runtime-mode-changed', { detail: { localStealth: next } })
    );
  }
  return next;
}

/**
 * Inspects the current host environment and returns capability flags.
 * @param {object} [env] - Optional override for testing ({ pixosDesktop, onLine, localStealth })
 * @returns {Record<string, any>}
 */
export function getRuntimeCapabilities(env = null) {
  const desktopBridge =
    env && 'pixosDesktop' in env
      ? env.pixosDesktop
      : typeof window !== 'undefined'
        ? window.pixosDesktop || window.pixosPlayer || null
        : null;

  const isDesktop = Boolean(desktopBridge?.isDesktop || desktopBridge?.offlineMode);
  const navigatorOnline =
    env && 'onLine' in env
      ? Boolean(env.onLine)
      : typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true;
  const isStealthMode =
    env && 'localStealth' in env ? Boolean(env.localStealth) : getLocalStealthMode();

  const isOffline = Boolean(desktopBridge?.offlineMode) || isStealthMode || !navigatorOnline;
  const canUseAccountFeatures = !isOffline;

  const disabledReason = desktopBridge?.offlineMode
    ? 'Offline Desktop Mode: all local creation, editing, modding, and playtesting work without an account. Store publishing, cloud avatar sync, and cloud integrations require the online web platform.'
    : isStealthMode
      ? 'Local / Self-Hosted Mode is active. Cloud publishing and account sync are paused; local authoring, LAN multiplayer, and .pxz export remain fully enabled.'
      : !navigatorOnline
        ? 'You are currently offline. Local editing and .pxz export remain available; cloud and store features will re-enable when online.'
        : null;

  return {
    isDesktop,
    isOffline,
    isStealthMode,
    canUseAccountFeatures,
    canPublishToStore: canUseAccountFeatures,
    canSyncAvatars: canUseAccountFeatures,
    canUseCloudIntegrations: canUseAccountFeatures,
    modeLabel: desktopBridge?.offlineMode
      ? 'Desktop Offline'
      : isStealthMode
        ? 'Local / Self-Hosted'
        : !navigatorOnline
          ? 'Offline'
          : 'Cloud Studio',
    disabledReason,
  };
}

export default getRuntimeCapabilities;
