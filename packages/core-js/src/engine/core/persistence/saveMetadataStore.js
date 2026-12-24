/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import SaveSlot from './SaveSlot';
import { debugError, debugWarn } from '../../utils/debugLogger.js';

export function loadSaveMetadata(mgr) {
  if (typeof localStorage === 'undefined') {
    mgr.slots = [];
    return;
  }
  try {
    const gameId = mgr._getGameId();
    const scoped = localStorage.getItem(mgr._getMetadataStorageKey());
    const raw = scoped ?? localStorage.getItem(mgr.metadataKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const filtered = scoped ? parsed : parsed.filter(s => !s?.gameId || s.gameId === gameId);
        mgr.slots = filtered.map(s => new SaveSlot(String(s.id), s));
        return;
      }
    }
    mgr.slots = [];
  } catch (e) {
    debugError('SaveManager', 'Failed to load save metadata:', e);
    mgr.slots = [];
  }
}

export async function reconcileMetadataFromDbForManager(mgr) {
  const db = mgr.engine?.database || mgr.engine?.db;
  if (!db?.db?.saves) return mgr.slots;
  try {
    const gameId = mgr._getGameId();
    const rows = await db.db.saves.where('gameId').equals(gameId).toArray();
    if (!rows.length) return mgr.slots;
    const bySlot = new Map(mgr.slots.map(s => [String(s.id), s]));
    let added = false;
    for (const row of rows) {
      const key = String(row.slotId);
      if (!bySlot.has(key) && row.data) {
        const d = row.data;
        bySlot.set(
          key,
          new SaveSlot(key, {
            name: d.slotName || `Slot ${key}`,
            timestamp: row.timestamp || Date.parse(d.timestamp) || Date.now(),
            zone: d.player?.zone || 'unknown',
            gameId: d.gameId || gameId,
            version: d.version,
            namespace: d.namespace,
            branch: d.branch,
            parentId: d.parentId,
            label: d.label,
          })
        );
        added = true;
      }
    }
    if (added) {
      mgr.slots = Array.from(bySlot.values());
      mgr.saveMetadata();
    }
  } catch {
    // Keep existing slots if IndexedDB query is unavailable
  }
  return mgr.slots;
}

export function isQuotaExceededError(err) {
  if (!err || typeof err !== 'object') return false;
  const e = /** @type {{ name?: string, code?: number }} */ (err);
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

export function saveMetadataForManager(mgr) {
  if (typeof localStorage === 'undefined') return;
  const key = mgr._getMetadataStorageKey();
  const serialized = mgr.slots.map(s => {
    const item = s.serialize();
    if (typeof item.thumbnail === 'string' && item.thumbnail.length > 32768) {
      item.thumbnail = null;
    }
    return item;
  });
  try {
    localStorage.setItem(key, JSON.stringify(serialized));
  } catch (e) {
    if (mgr._isQuotaExceededError(e)) {
      // Retry without thumbnails so save slot indices remain intact on tight mobile/Safari quotas
      const compact = serialized.map(item => ({ ...item, thumbnail: null }));
      try {
        localStorage.setItem(key, JSON.stringify(compact));
        mgr.engine?._callbackManager?.emit?.('save:quota-warning', {
          gameId: mgr._getGameId(),
          recovered: true,
          reason: 'Thumbnails omitted to fit localStorage quota',
        });
        return;
      } catch (retryErr) {
        mgr.engine?._callbackManager?.emit?.('save:quota-warning', {
          gameId: mgr._getGameId(),
          recovered: false,
          reason: retryErr?.message || 'localStorage quota exceeded',
        });
        debugError(
          'SaveManager',
          'Failed to save compact save metadata after quota error:',
          retryErr
        );
        return;
      }
    }
    debugError('SaveManager', 'Failed to save save metadata:', e);
  }
}

export async function captureScreenshotForManager(mgr) {
  try {
    const canvas = mgr.engine.canvas;
    if (!canvas) return null;

    const encodeCanvas = sourceCanvas => {
      // Downscale to a compact thumbnail (240x135) so it stays well under the 32 KB
      // localStorage metadata budget instead of being generated at full-res and discarded.
      if (typeof document !== 'undefined' && sourceCanvas.width > 240) {
        const thumbW = 240;
        const thumbH = Math.max(
          1,
          Math.round((sourceCanvas.height / Math.max(1, sourceCanvas.width)) * thumbW)
        );
        const off = document.createElement('canvas');
        off.width = thumbW;
        off.height = thumbH;
        const ctx = off.getContext?.('2d');
        if (ctx) {
          ctx.drawImage(sourceCanvas, 0, 0, thumbW, thumbH);
          const jpeg = off.toDataURL('image/jpeg', 0.72);
          if (jpeg && jpeg.startsWith('data:image/')) return jpeg;
        }
      }
      return sourceCanvas.toDataURL('image/png');
    };

    // Prefer zero-hitch post-frame capture on the live render loop (includes post-FX).
    if (typeof mgr.engine.requestFrameCapture === 'function') {
      const liveShot = await mgr.engine.requestFrameCapture(encodeCanvas, 120);
      if (liveShot) return liveShot;
    }

    // Fallback when paused/stopped/headless: render once synchronously if needed.
    if (
      mgr.engine.gl &&
      mgr.engine.spritz?.loaded &&
      typeof mgr.engine.spritz?.render === 'function'
    ) {
      try {
        mgr.engine.renderManager?.clearScreen?.();
        mgr.engine.spritz.render(mgr.engine, performance.now());
      } catch {
        // Fall back to direct readback if synchronous draw is unavailable
      }
    }

    return encodeCanvas(canvas);
  } catch (e) {
    debugWarn('SaveManager', 'Failed to capture screenshot:', e);
    return null;
  }
}

export async function generateChecksumForData(data) {
  try {
    const encoder = new TextEncoder();
    const dataStr = JSON.stringify(data);
    const dataBuffer = encoder.encode(dataStr);
    const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return `sha256:${hashHex}`;
  } catch (e) {
    debugWarn('SaveManager', 'Failed to generate checksum:', e);
    return null;
  }
}
