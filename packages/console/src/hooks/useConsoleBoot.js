import { useEffect, useRef } from 'react';
import { PHASE, isPlayableCartridgeUrl } from './useCartridgeLoader.js';
import { resolveManifestUrl, resolvePxzUrl } from '../manifestUrl.js';
import { loadMountedCardFromVault } from '../memoryCardVault.js';

/**
 * Orchestrates Console boot, Tauri desktop file/bundled-game handoff,
 * IndexedDB `.pxa` Memory Card vault restoration, SSO/library session sync,
 * debounced community catalog discovery, and federated portal travel.
 *
 * @param {object} options
 */
export function useConsoleBoot({
  apiBase,
  localOnlyMode,
  hubAvailable,
  setHubAvailable,
  setStandaloneMode,
  setPhase,
  requestId,
  loadLocalPath,
  loadLocalAvatarPath,
  loadRemotePackage,
  loadManifest,
  loadDemoCatalog,
  fetchCommunityPage,
  demoCatalog,
  catalogTab,
  setCatalogTab,
  searchQuery,
  selectedMedium,
  selectedSort,
  pocketOnly,
  setAccountSession,
  persistentAvatarBytesRef,
  persistentAvatarNameRef,
  setActiveAvatarName,
  inspectCardBytes,
  setSaveNotice,
}) {
  useEffect(() => {
    let active = true;
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    const unsub = desktop?.onLoadGame ? desktop.onLoadGame(p => loadLocalPath(p)) : null;
    const unsubAvatar = desktop?.onLoadAvatar
      ? desktop.onLoadAvatar(p => loadLocalAvatarPath(p))
      : null;

    // Restore previously mounted .pxa Memory Card from IndexedDB vault
    loadMountedCardFromVault()
      .then(rec => {
        if (!active || !rec?.bytes || persistentAvatarBytesRef.current) return;
        persistentAvatarBytesRef.current = rec.bytes;
        if (rec.activeAvatarName) {
          persistentAvatarNameRef.current = rec.activeAvatarName;
          setActiveAvatarName(rec.activeAvatarName);
        }
        void inspectCardBytes(rec.bytes, rec.name || rec.activeAvatarName || null);
      })
      .catch(() => {});

    async function boot() {
      if (desktop?.getBundledGame) {
        try {
          const bundled = await desktop.getBundledGame();
          const bundledPath = typeof bundled === 'string' ? bundled : bundled?.path;
          if (active && bundledPath) {
            setStandaloneMode(true);
            await loadLocalPath(bundledPath);
            return;
          }
        } catch {
          // Fall through to normal launcher boot
        }
      }
      if (desktop?.getPendingFiles) {
        try {
          const pending = await desktop.getPendingFiles();
          if (active && pending?.avatar) {
            await loadLocalAvatarPath(pending.avatar);
          }
          if (active && pending?.game) {
            await loadLocalPath(pending.game);
            return;
          }
        } catch {
          // Fall through to normal launcher boot
        }
      }
      const pxzUrl = resolvePxzUrl();
      if (!active) return;
      if (pxzUrl) {
        await loadRemotePackage(pxzUrl);
        return;
      }
      const url = resolveManifestUrl();
      if (!active) return;
      if (url) {
        if (isPlayableCartridgeUrl(url)) {
          await loadRemotePackage(url);
        } else {
          await loadManifest(url);
        }
      } else {
        setPhase(PHASE.READY);
      }
    }

    loadDemoCatalog(() => active);

    (async () => {
      if (localOnlyMode) {
        if (active) {
          setHubAvailable(false);
          setCatalogTab('official');
        }
        return;
      }
      const result = await fetchCommunityPage({ isActive: () => active });
      if (active) {
        if (result.available) {
          setHubAvailable(true);
          if (result.count === 0) {
            setCatalogTab('official');
          }
        } else {
          setCatalogTab('official');
        }
      }

      // Restore session via HttpOnly cookie SSO (Website) or Tauri Bearer token and sync /api/library
      try {
        const raw = localStorage.getItem('pixospritz_account_session');
        const parsed = raw ? JSON.parse(raw) : null;
        const isDesktop = Boolean(typeof window !== 'undefined' && window.pixosDesktop);
        const hasBearer = Boolean(
          isDesktop && parsed?.token && parsed.token !== 'local-demo-token'
        );
        const authHeaders = hasBearer ? { Authorization: `Bearer ${parsed.token}` } : undefined;
        const [meRes, libRes] = await Promise.all([
          fetch(`${apiBase}/auth/me`, { credentials: 'same-origin', headers: authHeaders }),
          fetch(`${apiBase}/library`, { credentials: 'same-origin', headers: authHeaders }).catch(
            () => null
          ),
        ]);
        if (active && meRes.status === 401) {
          if (parsed?.token !== 'local-demo-token') {
            localStorage.removeItem('pixospritz_account_session');
            setAccountSession(null);
          }
        } else if (active && meRes.ok) {
          const meData = await meRes.json().catch(() => null);
          const libData = libRes && libRes.ok ? await libRes.json().catch(() => null) : null;
          if (meData?.user) {
            const entitlementIds = Array.isArray(libData?.entitlements)
              ? libData.entitlements.map(e => e.itemId).filter(Boolean)
              : [];
            const mergedOwned = Array.from(
              new Set([...(meData.user.purchasedItemIds || []), ...entitlementIds])
            );
            const refreshed = {
              user: { ...meData.user, purchasedItemIds: mergedOwned },
              token: isDesktop && hasBearer ? parsed.token : null,
            };
            localStorage.setItem('pixospritz_account_session', JSON.stringify(refreshed));
            setAccountSession(refreshed);
          }
        }
      } catch {
        // Offline or unreachable — keep cached session until server responds
      }
    })();

    boot();
    return () => {
      active = false;
      requestId.current += 1;
      if (typeof unsub === 'function') unsub();
      if (typeof unsubAvatar === 'function') unsubAvatar();
    };
  }, [
    apiBase,
    fetchCommunityPage,
    inspectCardBytes,
    loadDemoCatalog,
    loadLocalAvatarPath,
    loadLocalPath,
    loadManifest,
    loadRemotePackage,
    localOnlyMode,
    persistentAvatarBytesRef,
    persistentAvatarNameRef,
    requestId,
    setAccountSession,
    setActiveAvatarName,
    setCatalogTab,
    setHubAvailable,
    setPhase,
    setStandaloneMode,
  ]);

  const hasMountedDiscoveryRef = useRef(false);
  useEffect(() => {
    if (!hasMountedDiscoveryRef.current) {
      hasMountedDiscoveryRef.current = true;
      return undefined;
    }
    if (localOnlyMode || !hubAvailable || catalogTab !== 'community') return undefined;
    let active = true;
    const timer = setTimeout(() => {
      void fetchCommunityPage({
        q: searchQuery,
        medium: selectedMedium,
        sort: selectedSort,
        pocketReady: pocketOnly,
        isActive: () => active,
      });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    catalogTab,
    fetchCommunityPage,
    hubAvailable,
    localOnlyMode,
    pocketOnly,
    searchQuery,
    selectedMedium,
    selectedSort,
  ]);

  useEffect(() => {
    const onFederatedPortal = event => {
      const detail = event?.detail;
      if (!detail || !detail.worldId) return;
      if (detail.avatarBytes instanceof Uint8Array && detail.avatarBytes.length > 0) {
        persistentAvatarBytesRef.current = detail.avatarBytes;
        const avatarLabel =
          detail.avatarName || persistentAvatarNameRef.current || 'Portable Avatar';
        persistentAvatarNameRef.current = avatarLabel;
        setActiveAvatarName(avatarLabel);
      }
      const worldKey = String(detail.worldId).trim().toLowerCase();
      const catalogMatch = demoCatalog.find(
        d =>
          String(d.id || '').toLowerCase() === worldKey ||
          String(d.slug || '').toLowerCase() === worldKey ||
          (Array.isArray(d.aliases) && d.aliases.some(a => String(a).toLowerCase() === worldKey)) ||
          (typeof d.pxzUrl === 'string' && d.pxzUrl.toLowerCase().includes(`/${worldKey}/`))
      );
      const targetUrl =
        detail.packageUrl ||
        catalogMatch?.pxzUrl ||
        `../demos/${encodeURIComponent(detail.worldId)}/${encodeURIComponent(detail.worldId)}.pxz`;
      setSaveNotice(`Traveling through federated portal to ${detail.worldId}…`);
      loadRemotePackage(targetUrl);
    };
    window.addEventListener('pixos:federated-portal', onFederatedPortal);
    return () => window.removeEventListener('pixos:federated-portal', onFederatedPortal);
  }, [
    demoCatalog,
    loadRemotePackage,
    persistentAvatarBytesRef,
    persistentAvatarNameRef,
    setActiveAvatarName,
    setSaveNotice,
  ]);
}
