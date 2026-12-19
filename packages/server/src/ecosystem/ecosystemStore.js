/**
 * PixoSpritz Ecosystem Data Store
 *
 * Manages PixoSpritz Creator Accounts, Developer Profiles, Public Asset & Game
 * Storefronts, Account & Guest Checkout (with email receipts + download links),
 * Community Shared Universes, Announcements, and Tutorials.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEmailTransport } from './emailTransport.js';
import {
  openEcosystemSqlite,
  runSqliteTransaction,
  hydrateSqliteMap,
  checkpointSqliteWal,
  backupSqliteDatabase,
} from './ecosystemSqlite.js';
import {
  buildCloudSaveKey,
  putCloudSaveOp,
  listCloudSavesOp,
  getCloudSaveOp,
  deleteCloudSaveOp,
  buildMemoryCardKey,
  putMemoryCardOp,
  listMemoryCardsOp,
  getMemoryCardOp,
  deleteMemoryCardOp,
  getDailyChallengeOp,
  submitChallengeRunOp,
} from './playerDataOps.js';
import {
  checkoutOp,
  createPendingStripeOrderOp,
  fulfillOrderOp,
  revokeOrderOp,
  expireOrderOp,
  findOrderByStripeRefOp,
  resolveDownloadTokenOp,
  updateListingOp,
  deleteListingOp,
  refreshDownloadTokenOp,
} from './commerceOps.js';
import {
  hashPassword,
  verifyPassword,
  hashPasswordAsync,
  verifyPasswordAsync,
} from './passwordHash.js';

/**
 * @param {number} statusCode - Status code.
 * @param {string} message - Message.
 * @returns {Error}
 */
function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHARED_ECOSYSTEM_JSON = path.resolve(
  __dirname,
  '..',
  '..',
  '..',
  'website',
  'data',
  'ecosystem.json'
);

/**
 * Loads shared ecosystem seed.
 * @returns {{ announcements: Array<any>, tutorials: Array<any>, universes: Array<any>, catalog: Array<any> }}
 */
function loadSharedEcosystemSeed() {
  try {
    if (fs.existsSync(SHARED_ECOSYSTEM_JSON)) {
      const parsed = JSON.parse(fs.readFileSync(SHARED_ECOSYSTEM_JSON, 'utf8'));
      return {
        announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
        tutorials: Array.isArray(parsed.tutorials) ? parsed.tutorials : [],
        universes: Array.isArray(parsed.universes) ? parsed.universes : [],
        catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
      };
    }
  } catch (err) {
    console.warn('[EcosystemStore] Failed to load shared ecosystem.json:', err.message);
  }
  return { announcements: [], tutorials: [], universes: [], catalog: [] };
}

const SHARED_SEED = loadSharedEcosystemSeed();
const DEFAULT_ANNOUNCEMENTS = SHARED_SEED.announcements;
const DEFAULT_TUTORIALS = SHARED_SEED.tutorials;
const DEFAULT_UNIVERSES = SHARED_SEED.universes;
const DEFAULT_CATALOG = SHARED_SEED.catalog;

/**
 * EcosystemStore class.
 */
export class EcosystemStore {
  /**
   * @param {{ filePath?: string, storage?: any, seedDemo?: any, emailTransport?: any }} [options] - Options.
   */
  constructor(options = {}) {
    this.filePath = options.filePath || null;
    this.storage =
      options.storage ||
      (this.filePath && /\.(sqlite|sqlite3|db)$/i.test(this.filePath) ? 'sqlite' : 'json');
    this.seedDemo = options.seedDemo ?? process.env.PIXOS_SEED_DEMO === '1';
    this.emailTransport = options.emailTransport || createEmailTransport();
    this._db = null;

    this.users = new Map();
    this.catalog = new Map();
    this.orders = new Map();
    this.downloadTokens = new Map();
    this.universes = new Map();
    this.cloudSaves = new Map();
    this.memoryCards = new Map();
    this.challengeRuns = new Map();
    this.announcements = [...DEFAULT_ANNOUNCEMENTS];
    this.tutorials = [...DEFAULT_TUTORIALS];

    this._seedDefaults();
    if (this.storage === 'sqlite' && this.filePath) {
      this._initSqlite();
    } else {
      this._loadFromDisk();
    }
  }

  /**
   * Initializes sqlite.
   */
  _initSqlite() {
    this._db = openEcosystemSqlite(this.filePath);

    const loadRows = table => this._db.prepare(`SELECT data FROM ${table}`).all();
    hydrateSqliteMap(loadRows('users'), this.users, 'id', 'users');
    hydrateSqliteMap(loadRows('catalog'), this.catalog, 'id', 'catalog');
    hydrateSqliteMap(loadRows('orders'), this.orders, 'id', 'orders');
    hydrateSqliteMap(loadRows('download_tokens'), this.downloadTokens, 'token', 'download_tokens');
    hydrateSqliteMap(loadRows('universes'), this.universes, 'id', 'universes');
    hydrateSqliteMap(loadRows('cloud_saves'), this.cloudSaves, 'id', 'cloud_saves');
    // Keep binary .pxa payloads on disk in SQLite; only hydrate lightweight metadata in RAM
    hydrateSqliteMap(loadRows('memory_cards'), this.memoryCards, 'id', 'memory_cards', rec => {
      const meta = { ...rec };
      delete meta.dataBase64;
      return meta;
    });
    hydrateSqliteMap(loadRows('challenge_runs'), this.challengeRuns, 'id', 'challenge_runs');

    // Ensure seeded defaults are persisted on first boot
    this._runSqliteTransaction(() => {
      const insCat = this._db.prepare('INSERT OR IGNORE INTO catalog (id, data) VALUES (?, ?)');
      for (const item of this.catalog.values()) {
        insCat.run(item.id, JSON.stringify(item));
      }
      const insUni = this._db.prepare('INSERT OR IGNORE INTO universes (id, data) VALUES (?, ?)');
      for (const uni of this.universes.values()) {
        insUni.run(uni.id, JSON.stringify(uni));
      }
      const insUser = this._db.prepare(
        'INSERT OR IGNORE INTO users (id, email, data) VALUES (?, ?, ?)'
      );
      for (const user of this.users.values()) {
        insUser.run(user.id, user.email, JSON.stringify(user));
      }
    });
  }

  /**
   * Runs sqlite transaction.
   * @param {Function} fn - Fn.
   */
  _runSqliteTransaction(fn) {
    return runSqliteTransaction(this._db, fn);
  }

  /**
   * @param {*} user - User.
   */
  _upsertSqliteUser(user) {
    if (!this._db || !user) return;
    this._db
      .prepare('INSERT OR REPLACE INTO users (id, email, data) VALUES (?, ?, ?)')
      .run(user.id, user.email, JSON.stringify(user));
  }

  /**
   * @param {{ id?: string }} item - Item.
   */
  _upsertSqliteCatalog(item) {
    if (!this._db || !item) return;
    this._db
      .prepare('INSERT OR REPLACE INTO catalog (id, data) VALUES (?, ?)')
      .run(item.id, JSON.stringify(item));
  }

  /**
   * @param {*} order - Order.
   */
  _upsertSqliteOrder(order) {
    if (!this._db || !order) return;
    this._db
      .prepare('INSERT OR REPLACE INTO orders (id, data) VALUES (?, ?)')
      .run(order.id, JSON.stringify(order));
  }

  /**
   * Persists a single order update without rewriting unrelated tables.
   * @param {Record<string, any>} order
   */
  saveOrder(order) {
    if (!order) return;
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteOrder(order));
    } else {
      this._persist();
    }
  }

  /**
   * @param {*} tokenRecord - Token record.
   */
  _upsertSqliteToken(tokenRecord) {
    if (!this._db || !tokenRecord) return;
    this._db
      .prepare('INSERT OR REPLACE INTO download_tokens (token, order_id, data) VALUES (?, ?, ?)')
      .run(tokenRecord.token, tokenRecord.orderId || 'refresh', JSON.stringify(tokenRecord));
  }

  /**
   * @param {*} universe - Universe.
   */
  _upsertSqliteUniverse(universe) {
    if (!this._db || !universe) return;
    this._db
      .prepare('INSERT OR REPLACE INTO universes (id, data) VALUES (?, ?)')
      .run(universe.id, JSON.stringify(universe));
  }

  /**
   * @param {Record<string, any>} save - Cloud save record.
   */
  _upsertSqliteCloudSave(save) {
    if (!this._db || !save) return;
    this._db
      .prepare(
        'INSERT OR REPLACE INTO cloud_saves (id, user_id, game_id, slot_id, data) VALUES (?, ?, ?, ?, ?)'
      )
      .run(save.id, save.userId, save.gameId, save.slotId, JSON.stringify(save));
  }

  /**
   * @param {Record<string, any>} card - Memory card record.
   */
  _upsertSqliteMemoryCard(card) {
    if (!this._db || !card) return;
    this._db
      .prepare(
        'INSERT OR REPLACE INTO memory_cards (id, user_id, card_id, data) VALUES (?, ?, ?, ?)'
      )
      .run(card.id, card.userId, card.cardId, JSON.stringify(card));
  }

  /**
   * @param {Record<string, any>} run - Challenge run record.
   */
  _upsertSqliteChallengeRun(run) {
    if (!this._db || !run) return;
    this._db
      .prepare(
        'INSERT OR REPLACE INTO challenge_runs (id, challenge_id, user_id, data) VALUES (?, ?, ?, ?)'
      )
      .run(run.id, run.challengeId, run.userId, JSON.stringify(run));
  }

  /**
   * Direct indexed SQLite lookup for a user by ID.
   * @param {string} userId
   * @returns {Record<string, any>|null}
   */
  _getSqliteUserById(userId) {
    if (!this._db || !userId) return null;
    const row = this._db.prepare('SELECT data FROM users WHERE id = ?').get(userId);
    if (!row?.data) return null;
    try {
      return JSON.parse(row.data);
    } catch {
      return null;
    }
  }

  /**
   * Direct indexed SQLite lookup for a user by email or username.
   * @param {string} cleanEmailOrUsername
   * @returns {Record<string, any>|null}
   */
  _getSqliteUserByEmailOrUsername(cleanEmailOrUsername) {
    if (!this._db || !cleanEmailOrUsername) return null;
    const byEmail = this._db
      .prepare('SELECT data FROM users WHERE email = ?')
      .get(cleanEmailOrUsername);
    if (byEmail?.data) {
      try {
        return JSON.parse(byEmail.data);
      } catch {
        return null;
      }
    }
    const byUsername = this._db
      .prepare("SELECT data FROM users WHERE json_extract(data, '$.username') = ?")
      .get(cleanEmailOrUsername);
    if (byUsername?.data) {
      try {
        return JSON.parse(byUsername.data);
      } catch {
        return null;
      }
    }
    return null;
  }

  /**
   * Direct SQLite catalog query backed by json_extract filters.
   * @param {{ type?: string, q?: string, category?: string, universe?: string, featured?: string }} filters
   * @returns {Array<Record<string, any>>|null}
   */
  _searchSqliteCatalog({ type = '', q = '', category = '', universe = '', featured = '' } = {}) {
    if (!this._db) return null;
    const clauses = [];
    const params = [];
    if (type) {
      clauses.push("json_extract(data, '$.type') = ?");
      params.push(type);
    }
    if (featured === 'true') {
      clauses.push("json_extract(data, '$.featured') = 1");
    }
    if (category && category.toLowerCase() !== 'all') {
      clauses.push("LOWER(json_extract(data, '$.category')) = ?");
      params.push(category.toLowerCase());
    }
    if (universe && universe.toLowerCase() !== 'all') {
      clauses.push("LOWER(COALESCE(json_extract(data, '$.universeId'), '')) = ?");
      params.push(universe.toLowerCase());
    }
    if (q) {
      const like = `%${q.toLowerCase()}%`;
      clauses.push(
        "(LOWER(COALESCE(json_extract(data, '$.title'), '')) LIKE ? OR " +
          "LOWER(COALESCE(json_extract(data, '$.description'), '')) LIKE ? OR " +
          "LOWER(COALESCE(json_extract(data, '$.category'), '')) LIKE ? OR " +
          "LOWER(COALESCE(json_extract(data, '$.creatorName'), '')) LIKE ? OR " +
          "LOWER(COALESCE(json_extract(data, '$.tags'), '')) LIKE ?)"
      );
      params.push(like, like, like, like, like);
    }
    const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
    const rows = this._db.prepare(`SELECT data FROM catalog${where}`).all(...params);
    const out = [];
    for (const row of rows) {
      try {
        out.push(JSON.parse(row.data));
      } catch {
        // skip corrupt row
      }
    }
    return out;
  }

  /**
   * Lightweight, non-sensitive store statistics for the /metrics endpoint.
   * Uses SQL COUNT(*) when backed by SQLite so metrics stay exact without full-table scans.
   * @returns {{ storage: string, sqliteOpen: boolean, users: number, catalog: number, orders: number, downloadTokens: number, universes: number, cloudSaves: number, memoryCards: number, challengeRuns: number }}
   */
  getStorageStats() {
    const countTable = (table, fallback) => {
      if (!this._db) return fallback;
      const row = this._db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get();
      return Number(row?.cnt ?? fallback);
    };
    return {
      storage: this.storage,
      sqliteOpen: Boolean(this._db),
      users: countTable('users', this.users.size),
      catalog: countTable('catalog', this.catalog.size),
      orders: countTable('orders', this.orders.size),
      downloadTokens: countTable('download_tokens', this.downloadTokens.size),
      universes: countTable('universes', this.universes.size),
      cloudSaves: countTable('cloud_saves', this.cloudSaves.size),
      memoryCards: countTable('memory_cards', this.memoryCards.size),
      challengeRuns: countTable('challenge_runs', this.challengeRuns.size),
    };
  }

  /**
   * Closes and cleans up resources.
   */
  close() {
    if (this._db) {
      this._db.close();
      this._db = null;
    }
  }

  _seedDefaults() {
    for (const item of DEFAULT_CATALOG) {
      this.catalog.set(item.id, { ...item });
    }
    for (const uni of DEFAULT_UNIVERSES) {
      this.universes.set(uni.id, { ...uni });
    }
    // Demo creator account is only seeded when explicitly opted in via PIXOS_SEED_DEMO=1
    if (this.seedDemo && !this.users.has('creator-demo')) {
      this.users.set('creator-demo', {
        id: 'creator-demo',
        email: 'creator@pixospritz.dev',
        username: 'lanternkeeper',
        displayName: 'Lantern Keeper',
        studioName: 'Emberfall Workshop',
        bio: 'Crafting painterly 16-bit fantasy spritzes, modular .pxa avatars, and crisp pixel VFX.',
        role: 'creator',
        verifiedCreator: true,
        passwordHash: hashPassword('pixospritz'),
        purchasedItemIds: ['asset-hero-rig-pack', 'game-emberfall-haven'],
        createdAt: '2026-12-01T00:00:00.000Z',
      });
    }
  }

  /**
   * Loads from disk.
   */
  _loadFromDisk() {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (Array.isArray(raw.users)) {
        for (const u of raw.users) this.users.set(u.id, u);
      }
      if (Array.isArray(raw.catalog)) {
        for (const item of raw.catalog) this.catalog.set(item.id, item);
      }
      if (Array.isArray(raw.orders)) {
        for (const o of raw.orders) this.orders.set(o.id, o);
      }
      if (Array.isArray(raw.downloadTokens)) {
        for (const t of raw.downloadTokens) this.downloadTokens.set(t.token, t);
      }
      if (Array.isArray(raw.universes)) {
        for (const u of raw.universes) this.universes.set(u.id, u);
      }
      if (Array.isArray(raw.cloudSaves)) {
        for (const s of raw.cloudSaves) this.cloudSaves.set(s.id, s);
      }
      if (Array.isArray(raw.memoryCards)) {
        for (const c of raw.memoryCards) this.memoryCards.set(c.id, c);
      }
      if (Array.isArray(raw.challengeRuns)) {
        for (const r of raw.challengeRuns) this.challengeRuns.set(r.id, r);
      }
    } catch (err) {
      console.warn('[EcosystemStore] Failed to load persisted state:', err.message);
    }
  }

  _persist() {
    if (!this.filePath) return;
    if (this.storage === 'sqlite' && this._db) {
      this._runSqliteTransaction(() => {
        for (const user of this.users.values()) this._upsertSqliteUser(user);
        for (const item of this.catalog.values()) this._upsertSqliteCatalog(item);
        for (const order of this.orders.values()) this._upsertSqliteOrder(order);
        for (const tok of this.downloadTokens.values()) this._upsertSqliteToken(tok);
        for (const uni of this.universes.values()) this._upsertSqliteUniverse(uni);
        for (const save of this.cloudSaves.values()) this._upsertSqliteCloudSave(save);
        for (const card of this.memoryCards.values()) this._upsertSqliteMemoryCard(card);
        for (const run of this.challengeRuns.values()) this._upsertSqliteChallengeRun(run);
      });
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(
        tmpPath,
        JSON.stringify(
          {
            users: [...this.users.values()],
            catalog: [...this.catalog.values()],
            orders: [...this.orders.values()],
            downloadTokens: [...this.downloadTokens.values()],
            universes: [...this.universes.values()],
            cloudSaves: [...this.cloudSaves.values()],
            memoryCards: [...this.memoryCards.values()],
            challengeRuns: [...this.challengeRuns.values()],
          },
          null,
          2
        )
      );
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.warn('[EcosystemStore] Failed to persist state:', err.message);
    }
  }

  /**
   * Sanitizes user.
   * @param {*} user - User.
   * @returns {Record<string, any>|null}
   */
  _sanitizeUser(user) {
    if (!user) return null;
    const safe = { ...user };
    delete safe.passwordHash;
    return safe;
  }

  /**
   * Dispatches receipt email.
   * @param {*} receipt - Receipt.
   * @param {*} [order] - Order.
   */
  _dispatchReceiptEmail(receipt, order = null) {
    if (!this.emailTransport || typeof this.emailTransport.send !== 'function') {
      return;
    }
    Promise.resolve(
      this.emailTransport.send({
        to: receipt.to,
        subject: receipt.subject,
        text: receipt.previewText,
      })
    )
      .then(result => {
        if (result && typeof result === 'object') {
          receipt.deliveryStatus = result.deliveryStatus || receipt.deliveryStatus;
          if (result.sentAt) receipt.sentAt = result.sentAt;
          if (order && this._db) {
            this._runSqliteTransaction(() => this._upsertSqliteOrder(order));
          } else if (order) {
            this._persist();
          }
        }
      })
      .catch(() => {});
  }

  /**
   * Registers user.
   * @param {{ email: any, password: any, username: any, displayName: string, studioName?: string }} options - Options object.
   */
  registerUser({ email, password, username, displayName, studioName = '' }) {
    const cleanEmail = String(email || '')
      .trim()
      .toLowerCase();
    const cleanUser = String(username || cleanEmail.split('@')[0] || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw httpError(400, 'A valid email address is required.');
    }
    if (!password || String(password).length < 6) {
      throw httpError(400, 'Password must be at least 6 characters.');
    }
    if (String(password).length > 128) {
      throw httpError(400, 'Password must be 128 characters or fewer.');
    }
    for (const existing of this.users.values()) {
      if (existing.email === cleanEmail) {
        throw httpError(400, 'An account with this email already exists.');
      }
      if (cleanUser && existing.username === cleanUser) {
        throw httpError(400, 'This username is already taken.');
      }
    }
    const id = `user-${crypto.randomUUID().slice(0, 8)}`;
    const record = {
      id,
      email: cleanEmail,
      username: cleanUser || id,
      displayName: String(displayName || cleanUser || 'PixoSpritz Creator').trim(),
      studioName: String(studioName || '').trim(),
      bio: '',
      role: 'creator',
      verifiedCreator: false,
      passwordHash: hashPassword(password),
      purchasedItemIds: ['asset-hero-rig-pack', 'game-emberfall-haven'],
      createdAt: new Date().toISOString(),
    };
    this.users.set(id, record);
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteUser(record));
    } else {
      this._persist();
    }
    return this._sanitizeUser(record);
  }

  /**
   * @param {{ email: any, password: any }} options - Options object.
   * @returns {Record<string, any>|null}
   */
  authenticateUser({ email, password }) {
    const cleanEmail = String(email || '')
      .trim()
      .toLowerCase();
    if (this._db) {
      const user = this._getSqliteUserByEmailOrUsername(cleanEmail);
      return user && verifyPassword(password, user.passwordHash) ? this._sanitizeUser(user) : null;
    }
    for (const user of this.users.values()) {
      if (user.email === cleanEmail || user.username === cleanEmail) {
        if (verifyPassword(password, user.passwordHash)) {
          return this._sanitizeUser(user);
        }
        break;
      }
    }
    return null;
  }

  /**
   * Non-blocking registration using thread-pool async scrypt.
   * @param {{ email: any, password: any, username: any, displayName: string, studioName?: string }} options - Options object.
   * @returns {Promise<Record<string, any>|null>}
   */
  async registerUserAsync({ email, password, username, displayName, studioName = '' }) {
    const cleanEmail = String(email || '')
      .trim()
      .toLowerCase();
    const cleanUser = String(username || cleanEmail.split('@')[0] || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw httpError(400, 'A valid email address is required.');
    }
    if (!password || String(password).length < 6) {
      throw httpError(400, 'Password must be at least 6 characters.');
    }
    if (String(password).length > 128) {
      throw httpError(400, 'Password must be 128 characters or fewer.');
    }
    const passwordHash = await hashPasswordAsync(password);
    for (const existing of this.users.values()) {
      if (existing.email === cleanEmail) {
        throw httpError(400, 'An account with this email already exists.');
      }
      if (cleanUser && existing.username === cleanUser) {
        throw httpError(400, 'This username is already taken.');
      }
    }
    const id = `user-${crypto.randomUUID().slice(0, 8)}`;
    const record = {
      id,
      email: cleanEmail,
      username: cleanUser || id,
      displayName: String(displayName || cleanUser || 'PixoSpritz Creator').trim(),
      studioName: String(studioName || '').trim(),
      bio: '',
      role: 'creator',
      verifiedCreator: false,
      passwordHash,
      purchasedItemIds: ['asset-hero-rig-pack', 'game-emberfall-haven'],
      createdAt: new Date().toISOString(),
    };
    this.users.set(id, record);
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteUser(record));
    } else {
      this._persist();
    }
    return this._sanitizeUser(record);
  }

  /**
   * Non-blocking authentication using thread-pool async scrypt.
   * @param {{ email: any, password: any }} options - Options object.
   * @returns {Promise<Record<string, any>|null>}
   */
  async authenticateUserAsync({ email, password }) {
    const cleanEmail = String(email || '')
      .trim()
      .toLowerCase();
    if (this._db) {
      const user = this._getSqliteUserByEmailOrUsername(cleanEmail);
      return user && (await verifyPasswordAsync(password, user.passwordHash))
        ? this._sanitizeUser(user)
        : null;
    }
    for (const user of this.users.values()) {
      if (user.email === cleanEmail || user.username === cleanEmail) {
        if (await verifyPasswordAsync(password, user.passwordHash)) {
          return this._sanitizeUser(user);
        }
        break;
      }
    }
    return null;
  }

  /**
   * Gets user by ID.
   * @param {string} userId - User ID.
   */
  getUserById(userId) {
    if (this._db) {
      return this._sanitizeUser(this._getSqliteUserById(userId));
    }
    return this._sanitizeUser(this.users.get(userId) || null);
  }

  /**
   * Updates creator profile.
   * @param {string} userId - User ID.
   * @param {Object} [patch] - Patch.
   */
  updateCreatorProfile(userId, patch = {}) {
    const user = this.users.get(userId);
    if (!user) throw httpError(404, 'Account not found.');
    if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
      user.displayName = patch.displayName.trim().slice(0, 64);
    }
    if (typeof patch.studioName === 'string') {
      user.studioName = patch.studioName.trim().slice(0, 80);
    }
    if (typeof patch.bio === 'string') {
      user.bio = patch.bio.trim().slice(0, 280);
    }
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteUser(user));
    } else {
      this._persist();
    }
    return this._sanitizeUser(user);
  }

  /**
   * Searches catalog.
   * @param {{ type?: string, q?: string, category?: string, universe?: string, featured?: string }} [options] - Options object.
   * @returns {Array}
   */
  searchCatalog({ type = '', q = '', category = '', universe = '', featured = '' } = {}) {
    if (this._db) {
      return this._searchSqliteCatalog({ type, q, category, universe, featured });
    }
    const query = String(q || '')
      .trim()
      .toLowerCase();
    const cat = String(category || '')
      .trim()
      .toLowerCase();
    const uni = String(universe || '')
      .trim()
      .toLowerCase();
    return [...this.catalog.values()].filter(item => {
      if (type && item.type !== type) return false;
      if (featured === 'true' && !item.featured) return false;
      if (cat && cat !== 'all' && item.category.toLowerCase() !== cat) return false;
      if (uni && uni !== 'all' && (item.universeId || '').toLowerCase() !== uni) return false;
      if (query) {
        const hay =
          `${item.title} ${item.description} ${item.category} ${item.creatorName} ${(item.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  /**
   * Creates listing.
   * @param {string} userId - User ID.
   * @param {Record<string, any>} [input] - Input.
   * @returns {Record<string, any>}
   */
  createListing(userId, input = {}) {
    const user = this.users.get(userId);
    if (!user) throw httpError(401, 'Creator account required to publish listings.');
    const type = input.type === 'game' ? 'game' : 'asset';
    const title = String(input.title || '').trim();
    if (!title) throw httpError(400, 'Listing title is required.');

    const requestedPrice = Math.max(0, Math.round(Number(input.priceCents ?? 0) || 0));
    const isAdmin = user.role === 'admin';

    if (type === 'game' && requestedPrice > 0) {
      const err = new Error(
        'All Game Gallery submissions are free at launch. Creator monetization arrives in a post-launch update.'
      );
      err.statusCode = 403;
      throw err;
    }
    if (type === 'asset' && !isAdmin) {
      const err = new Error(
        'Creator asset pack sales are not enabled at launch. Creators can freely publish games to the Game Gallery today.'
      );
      err.statusCode = 403;
      throw err;
    }

    const id = `${type}-${crypto.randomUUID().slice(0, 8)}`;
    const priceCents = type === 'game' ? 0 : requestedPrice;
    const defaultDownloadPath = `/api/uploads/${id}${type === 'game' ? '.pxz' : '.pxpack'}`;
    const rawDownloadPath = typeof input.downloadPath === 'string' ? input.downloadPath.trim() : '';
    const isSafeDownloadPath =
      rawDownloadPath &&
      !rawDownloadPath.includes('..') &&
      !rawDownloadPath.includes('\\') &&
      (/^(?:\/api\/uploads\/|\/demos\/)/.test(rawDownloadPath) ||
        /^https:\/\//i.test(rawDownloadPath));
    const safeDownloadPath = isSafeDownloadPath ? rawDownloadPath : defaultDownloadPath;

    const listing = {
      id,
      type,
      title: title.slice(0, 100),
      category: String(input.category || (type === 'game' ? 'Indie Spritz' : 'Asset Pack')).trim(),
      creatorId: user.id,
      creatorName: user.studioName || user.displayName,
      universeId: input.universeId || null,
      priceCents,
      format: input.format || (type === 'game' ? '.pxz' : '.pxpack'),
      featured: false,
      tags: Array.isArray(input.tags)
        ? input.tags
            .map(t => String(t).trim())
            .filter(Boolean)
            .slice(0, 8)
        : String(input.tags || '')
            .split(',')
            .map(t => t.trim())
            .filter(Boolean)
            .slice(0, 8),
      description: String(
        input.description || 'Published via the PixoSpritz Creator Dashboard.'
      ).trim(),
      pxzUrl:
        input.pxzUrl || (type === 'game' ? safeDownloadPath || input.manifestUrl || null : null),
      manifestUrl: input.manifestUrl || null,
      remixedFromId: input.remixedFromId ? String(input.remixedFromId).trim().slice(0, 80) : null,
      downloadPath: safeDownloadPath,
      previewBadge: priceCents === 0 ? 'Free Community' : `$${(priceCents / 100).toFixed(2)}`,
      downloads: 0,
      createdAt: new Date().toISOString(),
    };
    this.catalog.set(id, listing);

    let updatedUni = null;
    if (listing.universeId && this.universes.has(listing.universeId)) {
      updatedUni = this.universes.get(listing.universeId);
      if (type === 'game') updatedUni.spritzCount = (updatedUni.spritzCount || 0) + 1;
      else updatedUni.assetPackCount = (updatedUni.assetPackCount || 0) + 1;
    }

    if (this._db) {
      this._runSqliteTransaction(() => {
        this._upsertSqliteCatalog(listing);
        if (updatedUni) this._upsertSqliteUniverse(updatedUni);
      });
    } else {
      this._persist();
    }
    return listing;
  }

  checkout(opts) {
    return checkoutOp(this, opts);
  }

  createPendingStripeOrder(opts) {
    return createPendingStripeOrderOp(this, opts);
  }

  fulfillOrder(orderId, stripeMeta = {}) {
    return fulfillOrderOp(this, orderId, stripeMeta);
  }

  revokeOrder(orderId, reason = 'refunded') {
    return revokeOrderOp(this, orderId, reason);
  }

  expireOrder(orderId) {
    return expireOrderOp(this, orderId);
  }

  findOrderByStripeRef(refs = {}) {
    return findOrderByStripeRefOp(this, refs);
  }

  resolveDownloadToken(token, opts = {}) {
    return resolveDownloadTokenOp(this, token, opts);
  }

  updateListing(userId, listingId, patch = {}) {
    return updateListingOp(this, userId, listingId, patch);
  }

  deleteListing(userId, listingId) {
    return deleteListingOp(this, userId, listingId);
  }

  refreshDownloadToken(userId, itemId) {
    return refreshDownloadTokenOp(this, userId, itemId);
  }

  /**
   * Gets creator dashboard.
   * @param {string} userId - User ID.
   * @returns {Record<string, any>}
   */
  getCreatorDashboard(userId) {
    const user = this.users.get(userId);
    if (!user) throw httpError(404, 'Account not found.');
    const listings = [...this.catalog.values()].filter(i => i.creatorId === userId);
    const orders = [...this.orders.values()].filter(o => o.userId === userId);
    const purchasedItems = (user.purchasedItemIds || [])
      .map(id => this.catalog.get(id))
      .filter(Boolean)
      .map(item => {
        const existingToken = [...this.downloadTokens.values()].find(
          t =>
            !t.revoked &&
            t.ownerUserId === userId &&
            t.itemId === item.id &&
            (!t.expiresAt || Date.parse(t.expiresAt) > Date.now())
        );
        return {
          ...item,
          redownloadUrl: existingToken
            ? `/api/downloads/${existingToken.token}`
            : item.downloadPath,
        };
      });

    const PLATFORM_FEE_BPS = 1000; // 10% platform fee, 90% net creator share
    const PAID_STATUSES = new Set(['paid', 'fulfilled', 'completed']);
    const totalRevenueCents = [...this.orders.values()].reduce((sum, order) => {
      if (!PAID_STATUSES.has(order.status)) return sum;
      for (const line of order.items) {
        const item = this.catalog.get(line.id);
        if (item && item.creatorId === userId) sum += line.priceCents || 0;
      }
      return sum;
    }, 0);
    const platformFeeCents = Math.round((totalRevenueCents * PLATFORM_FEE_BPS) / 10000);
    const netCreatorRevenueCents = Math.max(0, totalRevenueCents - platformFeeCents);

    return {
      profile: this._sanitizeUser(user),
      listings,
      orders,
      purchasedItems,
      stats: {
        listingCount: listings.length,
        totalDownloads: listings.reduce((s, l) => s + (l.downloads || 0), 0),
        totalRevenueCents,
        platformFeeBps: PLATFORM_FEE_BPS,
        platformFeeCents,
        netCreatorRevenueCents,
        ownedCount: purchasedItems.length,
      },
    };
  }

  /**
   * Lists universes.
   * @returns {Array<any>}
   */
  listUniverses() {
    return [...this.universes.values()];
  }

  /**
   * Creates universe.
   * @param {string} userId - User ID.
   * @param {Record<string, any>} [input] - Input.
   * @returns {Record<string, any>}
   */
  createUniverse(userId, input = {}) {
    const user = this.users.get(userId);
    if (!user) throw httpError(401, 'Creator account required to found a shared universe.');
    const name = String(input.name || '').trim();
    if (!name) throw httpError(400, 'Universe name is required.');
    const id = `uni-${crypto.randomUUID().slice(0, 8)}`;
    const universe = {
      id,
      name: name.slice(0, 80),
      tagline: String(input.tagline || 'A community-built PixoSpritz shared universe.').trim(),
      curator: user.studioName || user.displayName,
      license: String(input.license || 'Open Shared Universe').trim(),
      memberCount: 1,
      spritzCount: 0,
      assetPackCount: 0,
      featuredSpritzId: null,
      tags: Array.isArray(input.tags) ? input.tags.slice(0, 6) : ['Community', 'Shared Universe'],
      createdAt: new Date().toISOString(),
    };
    this.universes.set(id, universe);
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteUniverse(universe));
    } else {
      this._persist();
    }
    return universe;
  }

  /**
   * Lists announcements.
   */
  listAnnouncements() {
    return this.announcements;
  }

  /**
   * Lists tutorials.
   */
  listTutorials() {
    return this.tutorials;
  }

  /**
   * Changes an authenticated user's password after verifying the current password.
   * @param {string} userId - User ID.
   * @param {{ currentPassword?: string, newPassword?: string }} [input] - Password payload.
   * @returns {{ ok: boolean }}
   */
  changePassword(userId, { currentPassword, newPassword } = {}) {
    const user = this.users.get(userId);
    if (!user) throw httpError(404, 'Account not found.');
    if (!verifyPassword(currentPassword, user.passwordHash)) {
      throw httpError(403, 'Current password is incorrect.');
    }
    const next = String(newPassword || '');
    if (next.length < 6) {
      throw httpError(400, 'New password must be at least 6 characters.');
    }
    if (next.length > 128) {
      throw httpError(400, 'New password must be 128 characters or fewer.');
    }
    user.passwordHash = hashPassword(next);
    user.passwordUpdatedAt = new Date().toISOString();
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteUser(user));
    } else {
      this._persist();
    }
    return { ok: true };
  }

  /**
   * Non-blocking password change using thread-pool async scrypt.
   * @param {string} userId - User ID.
   * @param {{ currentPassword?: string, newPassword?: string }} [input] - Password payload.
   * @returns {Promise<{ ok: boolean }>}
   */
  async changePasswordAsync(userId, { currentPassword, newPassword } = {}) {
    const user = this.users.get(userId);
    if (!user) throw httpError(404, 'Account not found.');
    if (!(await verifyPasswordAsync(currentPassword, user.passwordHash))) {
      throw httpError(403, 'Current password is incorrect.');
    }
    const next = String(newPassword || '');
    if (next.length < 6) {
      throw httpError(400, 'New password must be at least 6 characters.');
    }
    if (next.length > 128) {
      throw httpError(400, 'New password must be 128 characters or fewer.');
    }
    user.passwordHash = await hashPasswordAsync(next);
    user.passwordUpdatedAt = new Date().toISOString();
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteUser(user));
    } else {
      this._persist();
    }
    return { ok: true };
  }

  /**
   * Exports all stored data belonging to a user (GDPR-style portability).
   * @param {string} userId - User ID.
   * @returns {Record<string, any>}
   */
  exportUserData(userId) {
    const user = this.users.get(userId);
    if (!user) throw httpError(404, 'Account not found.');
    return {
      exportedAt: new Date().toISOString(),
      profile: this._sanitizeUser(user),
      listings: [...this.catalog.values()].filter(i => i.creatorId === userId),
      orders: [...this.orders.values()].filter(o => o.userId === userId),
      cloudSaves: [...this.cloudSaves.values()].filter(s => s.userId === userId),
      memoryCards: this.listMemoryCards(userId),
    };
  }

  /**
   * Permanently deletes a user account, its cloud saves, memory cards, and revokes its download tokens.
   * @param {string} userId - User ID.
   * @returns {{ ok: boolean, deletedUserId: string, deletedCloudSaves: number, deletedMemoryCards: number }}
   */
  deleteAccount(userId) {
    const user = this.users.get(userId);
    if (!user) throw httpError(404, 'Account not found.');
    this.users.delete(userId);

    const removedSaveIds = [];
    for (const [id, save] of this.cloudSaves) {
      if (save.userId === userId) {
        this.cloudSaves.delete(id);
        removedSaveIds.push(id);
      }
    }

    const removedCardIds = [];
    for (const [id, card] of this.memoryCards) {
      if (card.userId === userId) {
        this.memoryCards.delete(id);
        removedCardIds.push(id);
      }
    }

    const removedListingIds = [];
    for (const [id, item] of this.catalog) {
      if (item.creatorId === userId) {
        this.catalog.delete(id);
        removedListingIds.push(id);
      }
    }

    const removedRunIds = [];
    for (const [id, run] of this.challengeRuns) {
      if (run.userId === userId) {
        this.challengeRuns.delete(id);
        removedRunIds.push(id);
      }
    }

    // Anonymize historical order PII while preserving financial audit records
    const anonymizedOrders = [];
    for (const order of this.orders.values()) {
      if (order.userId === userId) {
        order.userId = null;
        order.email = '[deleted]';
        if (order.receipt) order.receipt.to = '[deleted]';
        anonymizedOrders.push(order);
      }
    }

    const updatedTokens = [];
    const now = new Date().toISOString();
    for (const tok of this.downloadTokens.values()) {
      if (tok.ownerUserId === userId) {
        tok.revoked = true;
        tok.revokedAt = now;
        updatedTokens.push(tok);
      }
    }

    if (this._db) {
      this._runSqliteTransaction(() => {
        this._db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        this._db.prepare('DELETE FROM cloud_saves WHERE user_id = ?').run(userId);
        this._db.prepare('DELETE FROM memory_cards WHERE user_id = ?').run(userId);
        this._db.prepare('DELETE FROM challenge_runs WHERE user_id = ?').run(userId);
        for (const lid of removedListingIds) {
          this._db.prepare('DELETE FROM catalog WHERE id = ?').run(lid);
        }
        for (const ord of anonymizedOrders) this._upsertSqliteOrder(ord);
        for (const tok of updatedTokens) this._upsertSqliteToken(tok);
      });
    } else {
      this._persist();
    }
    return {
      ok: true,
      deletedUserId: userId,
      deletedCloudSaves: removedSaveIds.length,
      deletedMemoryCards: removedCardIds.length,
      deletedListings: removedListingIds.length,
      deletedChallengeRuns: removedRunIds.length,
      anonymizedOrders: anonymizedOrders.length,
    };
  }

  _cloudSaveKey(userId, gameId, slotId) {
    return buildCloudSaveKey(userId, gameId, slotId);
  }

  putCloudSave(userId, gameId, slotId, data) {
    return putCloudSaveOp(this, userId, gameId, slotId, data);
  }

  listCloudSaves(userId, gameId) {
    return listCloudSavesOp(this, userId, gameId);
  }

  getCloudSave(userId, gameId, slotId) {
    return getCloudSaveOp(this, userId, gameId, slotId);
  }

  deleteCloudSave(userId, gameId, slotId) {
    return deleteCloudSaveOp(this, userId, gameId, slotId);
  }

  _memoryCardKey(userId, cardId) {
    return buildMemoryCardKey(userId, cardId);
  }

  putMemoryCard(userId, cardId, buffer, meta = {}) {
    return putMemoryCardOp(this, userId, cardId, buffer, meta);
  }

  listMemoryCards(userId) {
    return listMemoryCardsOp(this, userId);
  }

  getMemoryCard(userId, cardId) {
    return getMemoryCardOp(this, userId, cardId);
  }

  deleteMemoryCard(userId, cardId) {
    return deleteMemoryCardOp(this, userId, cardId);
  }

  getDailyChallenge(gameId, utcDate = new Date().toISOString().slice(0, 10)) {
    return getDailyChallengeOp(this, gameId, utcDate);
  }

  submitChallengeRun(userId, input = {}) {
    return submitChallengeRunOp(this, userId, input);
  }

  /**
   * Purges expired download tokens and stale expired orders from memory and SQLite.
   * @param {{ nowMs?: number, orderRetentionDays?: number }} [options]
   * @returns {{ prunedTokens: number, prunedOrders: number }}
   */
  pruneExpiredRecords({ nowMs = Date.now(), orderRetentionDays = 30 } = {}) {
    const expiredTokens = [];
    for (const [token, rec] of this.downloadTokens) {
      const expMs = rec.expiresAt ? Date.parse(rec.expiresAt) : NaN;
      if (rec.revoked || (Number.isFinite(expMs) && expMs < nowMs)) {
        expiredTokens.push(token);
      }
    }
    for (const token of expiredTokens) this.downloadTokens.delete(token);

    const orderCutoffMs = nowMs - orderRetentionDays * 24 * 60 * 60 * 1000;
    const expiredOrders = [];
    for (const [id, ord] of this.orders) {
      if (ord.status === 'expired') {
        const ts = Date.parse(ord.expiredAt || ord.createdAt || '');
        if (Number.isFinite(ts) && ts < orderCutoffMs) {
          expiredOrders.push(id);
        }
      }
    }
    for (const id of expiredOrders) this.orders.delete(id);

    if (expiredTokens.length > 0 || expiredOrders.length > 0) {
      if (this._db) {
        this._runSqliteTransaction(() => {
          const delTok = this._db.prepare('DELETE FROM download_tokens WHERE token = ?');
          for (const t of expiredTokens) delTok.run(t);
          const delOrd = this._db.prepare('DELETE FROM orders WHERE id = ?');
          for (const o of expiredOrders) delOrd.run(o);
        });
      } else {
        this._persist();
      }
    }
    return { prunedTokens: expiredTokens.length, prunedOrders: expiredOrders.length };
  }

  /**
   * Runs a passive SQLite WAL checkpoint to keep the WAL file bounded on disk.
   * No-op for JSON or in-memory SQLite stores.
   * @returns {boolean}
   */
  checkpointWal() {
    return checkpointSqliteWal(this._db, this.filePath);
  }

  /**
   * Writes a consistent point-in-time SQLite snapshot to `destPath` using VACUUM INTO.
   * @param {string} destPath
   * @returns {string}
   */
  backupTo(destPath) {
    return backupSqliteDatabase(this._db, this.filePath, destPath);
  }
}

export default EcosystemStore;
