import { useState, useRef, useCallback } from 'react';
import { AvatarBundleManager } from 'pixospritz-core';
import {
  saveMountedCardToVault,
  clearMountedCardFromVault,
  pushCardToCloud,
  pullCardFromCloud,
  listCloudCards,
} from '../memoryCardVault.js';
import { basenameOf } from './useCartridgeLoader.js';

/**
 * Manages the Console's mounted `.pxa` Memory Card (BYOC avatars + save slots),
 * IndexedDB vault persistence, `.pxa` export, and Cloud Locker push/pull.
 *
 * @param {object} options
 * @param {import('react').MutableRefObject<any>} options.engineRef
 * @param {object|null} options.accountSession
 * @param {() => string} options.getApiBase
 * @param {(notice: object|null) => void} options.setLauncherNotice
 * @param {(open: boolean) => void} options.setShowSaveDrawer
 */
export function useMemoryCardVault({
  engineRef,
  accountSession,
  getApiBase,
  setLauncherNotice,
  setShowSaveDrawer,
}) {
  const [activeAvatarName, setActiveAvatarName] = useState(null);
  const [cardName, setCardName] = useState(null);
  const [cardAvatars, setCardAvatars] = useState([]);
  const [cardSaves, setCardSaves] = useState([]);
  const [activeAvatarId, setActiveAvatarId] = useState(null);
  const [saveSlots, setSaveSlots] = useState([]);
  const [cloudCards, setCloudCards] = useState([]);
  const [saveNotice, setSaveNotice] = useState('');
  const avatarInputRef = useRef(null);
  const persistentAvatarBytesRef = useRef(null);
  const persistentAvatarNameRef = useRef(null);
  const cloudCardEtagRef = useRef(null);

  /**
   * Inspects raw `.pxa` bytes off-engine so the Console Launcher can immediately
   * display the card's avatars and stored game saves before launching a cartridge.
   */
  const inspectCardBytes = useCallback(async (bytes, fallbackName = null) => {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return;
    try {
      const mgr = new AvatarBundleManager();
      await mgr.loadFromBytes(bytes);
      const avatars = typeof mgr.listAvatars === 'function' ? mgr.listAvatars() : [];
      const saves =
        mgr.saves instanceof Map
          ? Array.from(mgr.saves.entries()).map(([key, s]) => ({
              key,
              gameId: s?.gameId || key.split(':')[1] || 'unknown',
              slot: s?.slot ?? s?.slotId ?? key.split(':')[2] ?? 0,
              label: s?.label || s?.name || (s?.slot === 0 ? 'Autosave' : `Slot ${s?.slot ?? 1}`),
              zone: s?.zone || s?.mapId || s?.currentZone || '',
              savedAt: s?.savedAt || s?.timestamp || s?.updatedAt || null,
            }))
          : [];
      setCardName(mgr.cardDoc?.name || fallbackName || 'PixoSpritz Memory Card');
      setCardAvatars(avatars);
      setCardSaves(saves);
      setActiveAvatarId(mgr.activeAvatarId || mgr.avatarDoc?.id || null);
      if (mgr.avatarDoc?.name) {
        persistentAvatarNameRef.current = mgr.avatarDoc.name;
        setActiveAvatarName(mgr.avatarDoc.name);
      }
    } catch {
      // Best-effort inspection; keep fallback name
      if (fallbackName) setCardName(fallbackName);
    }
  }, []);

  const refreshSaveSlots = useCallback(
    engineOverride => {
      const engine = engineOverride || engineRef.current;
      if (!engine?.saveManager) {
        setSaveSlots([]);
        return;
      }
      try {
        engine.saveManager.loadMetadata?.();
        setSaveSlots(engine.saveManager.getSlots?.() || []);
      } catch {
        setSaveSlots([]);
      }
    },
    [engineRef]
  );

  const syncCardStateFromEngine = useCallback(async engine => {
    const mgr = engine?.avatarBundleManager;
    if (!mgr) return;
    const list = typeof mgr.listAvatars === 'function' ? mgr.listAvatars() : [];
    setCardAvatars(list);
    setActiveAvatarId(mgr.activeAvatarId || mgr.avatarDoc?.id || null);
    const activeName = mgr.avatarDoc?.name || persistentAvatarNameRef.current || null;
    if (activeName) {
      persistentAvatarNameRef.current = activeName;
      setActiveAvatarName(activeName);
    }
    if (typeof mgr.exportToBytes === 'function') {
      try {
        const bytes = await mgr.exportToBytes();
        if (bytes instanceof Uint8Array && bytes.length > 0) {
          persistentAvatarBytesRef.current = bytes;
          await saveMountedCardToVault(bytes, {
            cardId: mgr.cardDoc?.cardId || 'default-card',
            name: mgr.cardDoc?.name || 'PixoSpritz Memory Card',
            activeAvatarName: activeName,
          });
        }
      } catch {
        // Non-blocking vault persistence
      }
    }
  }, []);

  const applyAvatarToEngine = useCallback(
    async (engine, bytes, fallbackName = 'Portable Avatar') => {
      if (!engine?.loadByocAvatar || !(bytes instanceof Uint8Array) || bytes.length === 0) return;
      try {
        const res = await engine.loadByocAvatar(bytes);
        const mgr = engine.avatarBundleManager;
        const list = typeof mgr?.listAvatars === 'function' ? mgr.listAvatars() : [];
        setCardAvatars(list);
        setActiveAvatarId(mgr?.activeAvatarId || res.loaded?.avatarDoc?.id || null);
        if (res?.projection?.compatible) {
          const name = res.loaded?.avatarDoc?.name || fallbackName;
          persistentAvatarNameRef.current = name;
          setActiveAvatarName(name);
          setSaveNotice(`Loaded BYOC avatar: ${name}`);
        } else if (res.loaded?.saveCount > 0 && !res.loaded?.avatarDoc) {
          setSaveNotice(`Loaded Memory Card (${res.loaded.saveCount} save slots)`);
        } else {
          setSaveNotice(res?.projection?.reasons?.[0] || 'Avatar incompatible with this spritz.');
        }
        refreshSaveSlots(engine);
      } catch (err) {
        setSaveNotice(`Avatar load failed: ${err?.message || err}`);
      }
    },
    [refreshSaveSlots]
  );

  const loadAvatarBytes = useCallback(
    async (bytes, fallbackName = 'Portable Avatar') => {
      if (!(bytes instanceof Uint8Array) || bytes.length === 0) return;
      const cleanName = String(fallbackName || 'Portable Avatar').replace(/\.pxa$/i, '');
      persistentAvatarBytesRef.current = bytes;
      persistentAvatarNameRef.current = cleanName;
      setActiveAvatarName(cleanName);
      saveMountedCardToVault(bytes, { activeAvatarName: cleanName }).catch(() => {});
      void inspectCardBytes(bytes, cleanName);

      const engine = engineRef.current;
      if (!engine?.loadByocAvatar) {
        setLauncherNotice({
          kind: 'info',
          message: `Avatar Memory Card "${cleanName}" (.pxa) inserted — it will carry into your next .pxz cartridge.`,
        });
        setSaveNotice(`Queued ${cleanName} (.pxa) — launch a spritz to apply.`);
        return;
      }
      await applyAvatarToEngine(engine, bytes, cleanName);
    },
    [applyAvatarToEngine, engineRef, setLauncherNotice]
  );

  const ejectAvatar = useCallback(() => {
    persistentAvatarBytesRef.current = null;
    persistentAvatarNameRef.current = null;
    setActiveAvatarName(null);
    setCardName(null);
    setCardAvatars([]);
    setCardSaves([]);
    setActiveAvatarId(null);
    clearMountedCardFromVault().catch(() => {});
    setLauncherNotice({
      kind: 'info',
      message: 'Ejected .pxa Avatar Memory Card.',
    });
  }, [setLauncherNotice]);

  const loadLocalAvatarPath = useCallback(
    async filePath => {
      const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
      if (!desktop?.readLocalFile || !filePath) return;
      try {
        const raw = await desktop.readLocalFile(filePath);
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        await loadAvatarBytes(bytes, basenameOf(filePath));
      } catch (error) {
        setSaveNotice(`Desktop avatar read failed: ${error?.message || error}`);
      }
    },
    [loadAvatarBytes]
  );

  const handleLoadAvatarFile = async file => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await loadAvatarBytes(bytes, file.name);
    } catch (err) {
      setSaveNotice(`Avatar load failed: ${err?.message || err}`);
    }
  };

  const handleSelectAvatarSlot = async avatarId => {
    const engine = engineRef.current;
    const mgr = engine?.avatarBundleManager;
    if (!mgr?.selectAvatar?.(avatarId)) return;
    const projection =
      typeof engine.applyActiveByocToWorld === 'function'
        ? await engine.applyActiveByocToWorld()
        : mgr.projectForGame(
            engine.spritz?.manifest || { byoc: { enabled: true, policy: 'base-only' } }
          );
    if (projection?.compatible && projection.character) {
      setSaveNotice(`Switched active BYOC avatar to ${projection.character.name}`);
    } else {
      setSaveNotice(projection?.reasons?.[0] || `Selected ${avatarId} on Memory Card`);
    }
    await syncCardStateFromEngine(engine);
  };

  const handleQuickSaveSlot = async (slotId, isOverwrite = false, opts = {}) => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    if (isOverwrite && !opts.confirmed) {
      setShowSaveDrawer(true);
      setSaveNotice(`Confirm overwrite in the Saves drawer to replace Slot ${slotId}.`);
      return;
    }
    const ok = await engine.saveManager.saveGame(slotId, `Slot ${slotId}`);
    refreshSaveSlots(engine);
    if (ok) {
      await syncCardStateFromEngine(engine);
      if (accountSession?.user && accountSession?.token !== 'local-demo-token') {
        handlePushCloudCard({ silent: true }).catch(() => {});
      }
    }
    setSaveNotice(ok ? `Saved to Slot ${slotId} (.pxa Memory Card)` : 'Save failed');
  };

  const handleLoadSaveSlot = async slotId => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return false;
    const ok = await engine.saveManager.loadGame(slotId);
    const label = slotId === 0 ? 'Autosave (Slot 0)' : `Slot ${slotId}`;
    setSaveNotice(ok ? `Loaded ${label}` : `No valid save in ${label}`);
    return ok;
  };

  const handleDeleteSaveSlot = async slotId => {
    const engine = engineRef.current;
    if (!engine?.saveManager) return;
    const ok = await engine.saveManager.deleteSave(slotId);
    refreshSaveSlots(engine);
    if (ok) await syncCardStateFromEngine(engine);
    const label = slotId === 0 ? 'Autosave (Slot 0)' : `Slot ${slotId}`;
    setSaveNotice(ok ? `Deleted ${label}` : `Failed to delete ${label}`);
  };

  const handleExportUpdatedPxa = async () => {
    const mgr = engineRef.current?.avatarBundleManager;
    if (!mgr?.exportToBytes) return;
    const bytes = await mgr.exportToBytes();
    persistentAvatarBytesRef.current = bytes;
    await saveMountedCardToVault(bytes, {
      cardId: mgr.cardDoc?.cardId || 'default-card',
      name: mgr.cardDoc?.name || 'PixoSpritz Memory Card',
      activeAvatarName: mgr.avatarDoc?.name || activeAvatarName,
    });
    const fileId = mgr.avatarDoc?.id || mgr.cardDoc?.cardId || 'memory-card';
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    if (desktop?.writeAvatar) {
      try {
        await desktop.writeAvatar(fileId, bytes, 'pxa');
        setSaveNotice(`Saved updated ${fileId}.pxa to Desktop Library`);
        return;
      } catch {
        // Fall back to browser download
      }
    }
    const blob = new Blob([bytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileId}.pxa`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setSaveNotice(`Exported updated ${fileId}.pxa`);
  };

  const handlePushCloudCard = async ({ silent = false } = {}) => {
    const isSignedIn = Boolean(
      accountSession?.user && accountSession?.token !== 'local-demo-token'
    );
    const token = accountSession?.token || null;
    const mgr = engineRef.current?.avatarBundleManager;
    if (!isSignedIn || !mgr?.exportToBytes) return;
    const apiBase = getApiBase();
    try {
      const bytes = await mgr.exportToBytes();
      const cardId = mgr.cardDoc?.cardId || 'default-card';
      const res = await pushCardToCloud(apiBase, token, cardId, bytes, {
        name: mgr.cardDoc?.name || 'PixoSpritz Memory Card',
        activeAvatarId: mgr.activeAvatarId,
        avatarCount: mgr.avatars?.size || 0,
        saveCount: mgr.saves?.size || 0,
        etag: cloudCardEtagRef.current,
      });
      if (res.ok && res.etag) {
        cloudCardEtagRef.current = res.etag;
      }
      if (res.conflict) {
        setSaveNotice('Cloud conflict: newer .pxa found in Cloud Locker. Pull before pushing.');
        return;
      }
      if (!silent) {
        setSaveNotice(res.ok ? `Synced ${cardId}.pxa to Cloud` : res.error || 'Cloud sync failed');
      }
    } catch (err) {
      if (!silent) setSaveNotice(err?.message || 'Cloud sync failed');
    }
  };

  const refreshCloudCards = useCallback(async () => {
    const isSignedIn = Boolean(
      accountSession?.user && accountSession?.token !== 'local-demo-token'
    );
    if (!isSignedIn) {
      setCloudCards([]);
      return [];
    }
    const res = await listCloudCards(getApiBase(), accountSession?.token || null);
    if (res.ok && Array.isArray(res.cards)) {
      setCloudCards(res.cards);
      return res.cards;
    }
    return [];
  }, [accountSession, getApiBase]);

  const handlePullCloudCard = async (cardIdOverride = null) => {
    const isSignedIn = Boolean(
      accountSession?.user && accountSession?.token !== 'local-demo-token'
    );
    const token = accountSession?.token || null;
    if (!isSignedIn) return;
    const apiBase = getApiBase();
    let cardId = cardIdOverride || engineRef.current?.avatarBundleManager?.cardDoc?.cardId || null;
    if (!cardId) {
      const listed = await refreshCloudCards();
      cardId = listed[0]?.cardId || listed[0]?.id || 'default-card';
    }
    try {
      const res = await pullCardFromCloud(apiBase, token, cardId);
      if (!res.ok || !res.bytes) {
        setSaveNotice(res.error || 'No cloud Memory Card found');
        return;
      }
      if (res.etag) {
        cloudCardEtagRef.current = res.etag;
      }
      await loadAvatarBytes(res.bytes, `${cardId}.pxa`);
      setSaveNotice(`Pulled ${cardId}.pxa from Cloud`);
    } catch (err) {
      setSaveNotice(err?.message || 'Cloud pull failed');
    }
  };

  return {
    activeAvatarName,
    setActiveAvatarName,
    cardName,
    cardAvatars,
    cardSaves,
    activeAvatarId,
    saveSlots,
    setSaveSlots,
    cloudCards,
    refreshCloudCards,
    saveNotice,
    setSaveNotice,
    avatarInputRef,
    persistentAvatarBytesRef,
    persistentAvatarNameRef,
    inspectCardBytes,
    refreshSaveSlots,
    applyAvatarToEngine,
    loadAvatarBytes,
    ejectAvatar,
    loadLocalAvatarPath,
    handleLoadAvatarFile,
    handleSelectAvatarSlot,
    handleQuickSaveSlot,
    handleLoadSaveSlot,
    handleDeleteSaveSlot,
    handleExportUpdatedPxa,
    handlePushCloudCard,
    handlePullCloudCard,
  };
}
