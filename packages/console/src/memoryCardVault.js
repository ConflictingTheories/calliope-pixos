/**
 * Console Memory Card Vault & Cloud Sync
 *
 * Persists the player's mounted `.pxa` Memory Card binary archive in IndexedDB
 * so avatars, earned shareable loot, and game saves survive browser reloads,
 * and syncs the `.pxa` card with `/api/cards/:cardId` when signed in.
 */

const VAULT_DB_NAME = 'pixospritz_console_vault';
const VAULT_STORE = 'cards';
const DEFAULT_CARD_KEY = 'active-card';

function openVaultDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VAULT_STORE)) {
        db.createObjectStore(VAULT_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Loads the persisted `.pxa` Memory Card record from IndexedDB (if present).
 * @returns {Promise<{ cardId: string, name: string, activeAvatarName: string|null, bytes: Uint8Array, updatedAt: string }|null>}
 */
export async function loadMountedCardFromVault() {
  try {
    const db = await openVaultDb();
    if (!db) return null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(VAULT_STORE, 'readonly');
      const req = tx.objectStore(VAULT_STORE).get(DEFAULT_CARD_KEY);
      req.onsuccess = () => {
        const rec = req.result;
        if (!rec?.bytes) {
          resolve(null);
          return;
        }
        const bytes = rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes);
        resolve(bytes.length > 0 ? { ...rec, bytes } : null);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

/**
 * Persists the mounted `.pxa` Memory Card archive bytes into IndexedDB.
 * @param {Uint8Array} bytes
 * @param {{ cardId?: string, name?: string, activeAvatarName?: string|null }} [meta]
 * @returns {Promise<boolean>}
 */
export async function saveMountedCardToVault(bytes, meta = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return false;
  try {
    const db = await openVaultDb();
    if (!db) return false;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(VAULT_STORE, 'readwrite');
      tx.objectStore(VAULT_STORE).put({
        id: DEFAULT_CARD_KEY,
        cardId: meta.cardId || 'default-card',
        name: meta.name || 'PixoSpritz Memory Card',
        activeAvatarName: meta.activeAvatarName || null,
        bytes,
        updatedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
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
    const db = await openVaultDb();
    if (!db) return false;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(VAULT_STORE, 'readwrite');
      tx.objectStore(VAULT_STORE).delete(DEFAULT_CARD_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    return false;
  }
}

/**
 * Uploads the `.pxa` Memory Card binary archive to the signed-in user's Cloud Locker.
 * @param {string} apiBase
 * @param {string} token
 * @param {string} cardId
 * @param {Uint8Array} bytes
 * @param {{ name?: string, activeAvatarId?: string|null, avatarCount?: number, saveCount?: number }} [meta]
 * @returns {Promise<{ ok: boolean, card?: object, error?: string }>}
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
  try {
    const res = await fetch(
      `${apiBase}/cards/${encodeURIComponent(cardId || 'default-card')}${qs}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
        },
        body: bytes,
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || `Cloud sync failed (${res.status})` };
    return { ok: true, card: json.card };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error syncing Memory Card to cloud.' };
  }
}

/**
 * Downloads a `.pxa` Memory Card binary archive from the signed-in user's Cloud Locker.
 * @param {string} apiBase
 * @param {string} token
 * @param {string} [cardId='default-card']
 * @returns {Promise<{ ok: boolean, bytes?: Uint8Array, error?: string }>}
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
    const buf = await res.arrayBuffer();
    return { ok: true, bytes: new Uint8Array(buf), updatedAt };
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
