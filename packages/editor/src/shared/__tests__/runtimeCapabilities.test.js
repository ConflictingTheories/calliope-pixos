import { describe, it, expect, beforeEach } from 'vitest';
import {
  LOCAL_STEALTH_STORAGE_KEY,
  getLocalStealthMode,
  getRuntimeCapabilities,
  setLocalStealthMode,
} from '../runtimeCapabilities.js';

describe('getRuntimeCapabilities', () => {
  beforeEach(() => {
    try {
      localStorage.removeItem(LOCAL_STEALTH_STORAGE_KEY);
    } catch {
      // ignore
    }
  });

  it('enables account and cloud features when online in browser', () => {
    const caps = getRuntimeCapabilities({ pixosDesktop: null, onLine: true, localStealth: false });
    expect(caps.isDesktop).toBe(false);
    expect(caps.isOffline).toBe(false);
    expect(caps.canUseAccountFeatures).toBe(true);
    expect(caps.canPublishToStore).toBe(true);
    expect(caps.canSyncAvatars).toBe(true);
    expect(caps.canUseCloudIntegrations).toBe(true);
    expect(caps.modeLabel).toBe('Cloud Studio');
    expect(caps.disabledReason).toBeNull();
  });

  it('disables account/cloud/store features in Desktop Offline Mode without blocking local Studio', () => {
    const caps = getRuntimeCapabilities({
      pixosDesktop: { isDesktop: true, offlineMode: true, mode: 'studio' },
      onLine: true,
      localStealth: false,
    });
    expect(caps.isDesktop).toBe(true);
    expect(caps.isOffline).toBe(true);
    expect(caps.canUseAccountFeatures).toBe(false);
    expect(caps.canPublishToStore).toBe(false);
    expect(caps.canSyncAvatars).toBe(false);
    expect(caps.canUseCloudIntegrations).toBe(false);
    expect(caps.modeLabel).toBe('Desktop Offline');
    expect(caps.disabledReason).toContain('Offline Desktop Mode');
  });

  it('falls back to offline mode when browser navigator.onLine is false', () => {
    const caps = getRuntimeCapabilities({ pixosDesktop: null, onLine: false, localStealth: false });
    expect(caps.isDesktop).toBe(false);
    expect(caps.isOffline).toBe(true);
    expect(caps.canUseAccountFeatures).toBe(false);
    expect(caps.modeLabel).toBe('Offline');
  });

  it('supports persisting Local / Self-Hosted (Stealth) mode toggle', () => {
    expect(getLocalStealthMode()).toBe(false);
    setLocalStealthMode(true);
    expect(getLocalStealthMode()).toBe(true);

    const caps = getRuntimeCapabilities({ pixosDesktop: null, onLine: true });
    expect(caps.isStealthMode).toBe(true);
    expect(caps.isOffline).toBe(true);
    expect(caps.canPublishToStore).toBe(false);
    expect(caps.modeLabel).toBe('Local / Self-Hosted');

    setLocalStealthMode(false);
    expect(getLocalStealthMode()).toBe(false);
  });
});
