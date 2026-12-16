/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Runtime Capabilities & Offline Gate
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 *
 * Single source of truth for whether PixoSpritz Studio is running
 * in Offline Desktop Mode (Electron app, no account required) vs
 * Online Web Mode.
 *
 * In Offline Desktop Mode:
 *  - All local authoring, saving, modding, playtesting, and .pxz/.pxa
 *    exports work with zero account requirement.
 *  - Account-dependent online features (Store/Gallery publishing,
 *    Cloud Avatar Sync, and Cloud Integrations) are cleanly disabled.
 */

/**
 * Inspects the current host environment and returns capability flags.
 * @param {object} [env] - Optional override for testing ({ pixosDesktop, onLine })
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

  const isOffline = Boolean(desktopBridge?.offlineMode) || !navigatorOnline;
  const canUseAccountFeatures = !isOffline;

  const disabledReason = desktopBridge?.offlineMode
    ? 'Offline Desktop Mode: all local creation, editing, modding, and playtesting work without an account. Store publishing, cloud avatar sync, and cloud integrations require the online web platform.'
    : !navigatorOnline
      ? 'You are currently offline. Local editing and .pxz export remain available; cloud and store features will re-enable when online.'
      : null;

  return {
    isDesktop,
    isOffline,
    canUseAccountFeatures,
    canPublishToStore: canUseAccountFeatures,
    canSyncAvatars: canUseAccountFeatures,
    canUseCloudIntegrations: canUseAccountFeatures,
    modeLabel: desktopBridge?.offlineMode
      ? 'Desktop Offline'
      : !navigatorOnline
        ? 'Offline'
        : 'Online Studio',
    disabledReason,
  };
}

export default getRuntimeCapabilities;
