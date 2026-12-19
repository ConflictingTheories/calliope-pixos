/**
 * Console Memory Card Vault & Cloud Sync
 *
 * Persists the player's mounted `.pxa` Memory Card binary archive in IndexedDB
 * so avatars, earned shareable loot, and game saves survive browser reloads,
 * and syncs the `.pxa` card with `/api/cards/:cardId` when signed in.
 */

import Dexie from 'dexie';

const VAULT_DB_NAME = 'pixospritz_console_vault';
const DEFAULT_CARD_KEY = 'active-card';

let _vaultDb = null;

/**
 * Returns the shared Dexie instance for the Console Memory Card Vault,
 * or null in non-browser/SSR environments without IndexedDB.
 * @returns {Dexie|null}
 */
function getVaultDb() {
  if (typeof indexedDB === 'undefined') return null;
  if (!_vaultDb) {
    _vaultDb = new Dexie(VAULT_DB_NAME);
    _vaultDb.version(1).stores({
      cards: 'id',
    });
  }
  return _vaultDb;
}

/**
 * Loads the persisted `.pxa` Memory Card record from IndexedDB via Dexie.
 * @returns {Promise<{ cardId: string, name: string, activeAvatarName: string|null, bytes: Uint8Array, updatedAt: string }|null>}
 */
export async function loadMountedCardFromVault() {
  try {
    const db = getVaultDb();
    if (!db) return null;
    const rec = await db.table('cards').get(DEFAULT_CARD_KEY);
    if (!rec?.bytes) return null;
    const bytes = rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes);
    return bytes.length > 0 ? { ...rec, bytes } : null;
  } catch {
    return null;
  }
}

/**
 * Persists the mounted `.pxa` Memory Card archive bytes into IndexedDB via Dexie.
 * @param {Uint8Array} bytes
 * @param {{ cardId?: string, name?: string, activeAvatarName?: string|null }} [meta]
 * @returns {Promise<boolean>}
 */
export async function saveMountedCardToVault(bytes, meta = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return false;
  try {
    const db = getVaultDb();
    if (!db) return false;
    await db.table('cards').put({
      id: DEFAULT_CARD_KEY,
      cardId: meta.cardId || 'default-card',
      name: meta.name || 'PixoSpritz Memory Card',
      activeAvatarName: meta.activeAvatarName || null,
      bytes,
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears the persisted `.pxa` Memory Card from IndexedDB when ejected.
 * @returns {Promise<boolean>}
 */
export async function clearMountedCardFromVault() {
  try {
    const db = getVaultDb();
    if (!db) return false;
    await db.table('cards').delete(DEFAULT_CARD_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Uploads the `.pxa` Memory Card binary archive to the signed-in user's Cloud Locker.
 * Supports optimistic concurrency via `meta.etag` (`If-Match`) to prevent multi-device overwrites.
 * @param {string} apiBase
 * @param {string} token
 * @param {string} cardId
 * @param {Uint8Array} bytes
 * @param {{ name?: string, activeAvatarId?: string|null, avatarCount?: number, saveCount?: number, etag?: string|null }} [meta]
 * @returns {Promise<{ ok: boolean, conflict?: boolean, card?: object, etag?: string|null, revision?: number|null, currentEtag?: string|null, error?: string }>}
 */
export async function pushCardToCloud(apiBase, token, cardId, bytes, meta = {}) {
  if (!token || !(bytes instanceof Uint8Array) || bytes.length === 0) {
    return { ok: false, error: 'Sign in and mount a Memory Card first.' };
  }
  const params = new URLSearchParams();
  if (meta.name) params.set('name', meta.name);
  if (meta.activeAvatarId) params.set('activeAvatarId', meta.activeAvatarId);
  if (meta.avatarCount !== undefined) params.set('avatarCount', String(meta.avatarCount));
  if (meta.saveCount !== undefined) params.set('saveCount', String(meta.saveCount));
  const qs = params.toString() ? `?${params.toString()}` : '';
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/octet-stream',
  };
  if (meta.name) headers['X-Pixos-Card-Label'] = String(meta.name).slice(0, 80);
  if (meta.etag) headers['If-Match'] = meta.etag;

  try {
    const res = await fetch(
      `${apiBase}/cards/${encodeURIComponent(cardId || 'default-card')}${qs}`,
      {
        method: 'PUT',
        headers,
        body: bytes,
      }
    );
    const json = await res.json().catch(() => ({}));
    if (res.status === 412) {
      return {
        ok: false,
        conflict: true,
        currentEtag: json.currentEtag || null,
        revision: json.currentRevision || null,
        error: json.error || 'Cloud Memory Card is newer. Pull before pushing.',
      };
    }
    if (!res.ok) return { ok: false, error: json.error || `Cloud sync failed (${res.status})` };
    const etag = res.headers?.get?.('etag') || json.etag || null;
    const revision = Number(json.revision) || null;
    return { ok: true, card: json.card || json, etag, revision };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error syncing Memory Card to cloud.' };
  }
}

/**
 * Downloads a `.pxa` Memory Card binary archive from the signed-in user's Cloud Locker.
 * @param {string} apiBase
 * @param {string} token
 * @param {string} [cardId='default-card']
 * @returns {Promise<{ ok: boolean, bytes?: Uint8Array, updatedAt?: string|null, etag?: string|null, revision?: number|null, error?: string }>}
 */
export async function pullCardFromCloud(apiBase, token, cardId = 'default-card') {
  if (!token) return { ok: false, error: 'Sign in to pull your Cloud Memory Card.' };
  try {
    const res = await fetch(`${apiBase}/cards/${encodeURIComponent(cardId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return { ok: false, error: json.error || `Cloud pull failed (${res.status})` };
    }
    const updatedAt = res.headers?.get?.('x-card-updated-at') || null;
    const etag = res.headers?.get?.('etag') || null;
    const revHeader = res.headers?.get?.('x-pixos-revision');
    const revision = revHeader ? Number(revHeader) : null;
    const buf = await res.arrayBuffer();
    return { ok: true, bytes: new Uint8Array(buf), updatedAt, etag, revision };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error pulling Memory Card from cloud.' };
  }
}

/**
 * Lists cloud-synced `.pxa` Memory Cards for the signed-in user.
 * @param {string} apiBase
 * @param {string} token
 * @returns {Promise<{ ok: boolean, cards?: Array<object>, error?: string }>}
 */
export async function listCloudCards(apiBase, token) {
  if (!token) return { ok: false, error: 'Sign in to list Cloud Memory Cards.' };
  try {
    const res = await fetch(`${apiBase}/cards`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || `Failed to list cards (${res.status})` };
    return { ok: true, cards: Array.isArray(json.cards) ? json.cards : [] };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error listing Cloud Memory Cards.' };
  }
}
