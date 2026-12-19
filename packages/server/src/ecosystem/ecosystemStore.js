/**
 * PixoSpritz Ecosystem Data Store
 *
 * Manages PixoSpritz Creator Accounts, Developer Profiles, Public Asset & Game
 * Storefronts, Account & Guest Checkout (with email receipts + download links),
 * Community Shared Universes, Announcements, and Tutorials.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEmailTransport } from './emailTransport.js';
import {
  hashPassword,
  verifyPassword,
  hashPasswordAsync,
  verifyPasswordAsync,
} from './passwordHash.js';

const require = createRequire(import.meta.url);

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
    const { DatabaseSync } = require('node:sqlite');
    if (this.filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    }
    this._db = new DatabaseSync(this.filePath);
    if (this.filePath !== ':memory:') {
      this._db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    }
    this._db.exec(`
      PRAGMA user_version = 1;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS catalog (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS download_tokens (
        token TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS universes (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cloud_saves (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        game_id TEXT NOT NULL,
        slot_id TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS memory_cards (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        card_id TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS challenge_runs (
        id TEXT PRIMARY KEY,
        challenge_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cloud_saves_user_game ON cloud_saves(user_id, game_id);
      CREATE INDEX IF NOT EXISTS idx_memory_cards_user ON memory_cards(user_id);
      CREATE INDEX IF NOT EXISTS idx_challenge_runs_challenge ON challenge_runs(challenge_id);
      CREATE INDEX IF NOT EXISTS idx_download_tokens_order ON download_tokens(order_id);
    `);

    const loadRows = table => this._db.prepare(`SELECT data FROM ${table}`).all();
    const dbUsers = loadRows('users');
    const dbCatalog = loadRows('catalog');
    const dbOrders = loadRows('orders');
    const dbTokens = loadRows('download_tokens');
    const dbUniverses = loadRows('universes');
    const dbCloudSaves = loadRows('cloud_saves');
    const dbMemoryCards = loadRows('memory_cards');
    const dbChallengeRuns = loadRows('challenge_runs');

    const hydrateTable = (rows, targetMap, keyField, tableName, transform = null) => {
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.data);
          if (parsed && parsed[keyField]) {
            targetMap.set(parsed[keyField], transform ? transform(parsed) : parsed);
          }
        } catch (err) {
          console.warn(
            `[EcosystemStore] Skipping corrupt SQLite row in ${tableName}:`,
            err.message
          );
        }
      }
    };
    hydrateTable(dbUsers, this.users, 'id', 'users');
    hydrateTable(dbCatalog, this.catalog, 'id', 'catalog');
    hydrateTable(dbOrders, this.orders, 'id', 'orders');
    hydrateTable(dbTokens, this.downloadTokens, 'token', 'download_tokens');
    hydrateTable(dbUniverses, this.universes, 'id', 'universes');
    hydrateTable(dbCloudSaves, this.cloudSaves, 'id', 'cloud_saves');
    // Keep binary .pxa payloads on disk in SQLite; only hydrate lightweight metadata in RAM
    hydrateTable(dbMemoryCards, this.memoryCards, 'id', 'memory_cards', rec => {
      const meta = { ...rec };
      delete meta.dataBase64;
      return meta;
    });
    hydrateTable(dbChallengeRuns, this.challengeRuns, 'id', 'challenge_runs');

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
    if (!this._db) return fn();
    this._db.exec('BEGIN');
    try {
      const res = fn();
      this._db.exec('COMMIT');
      return res;
    } catch (err) {
      try {
        this._db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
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
        input.pxzUrl || (type === 'game' ? input.downloadPath || input.manifestUrl || null : null),
      manifestUrl: input.manifestUrl || null,
      remixedFromId: input.remixedFromId ? String(input.remixedFromId).trim().slice(0, 80) : null,
      downloadPath:
        input.downloadPath || `/api/uploads/${id}${type === 'game' ? '.pxz' : '.pxpack'}`,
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

  /**
   * @param {{ itemIds?: Array, mode?: string, userId?: string, guestEmail?: string }} options - Options object.
   * @returns {Record<string, any>}
   */
  checkout({ itemIds = [], mode = 'guest', userId = null, guestEmail = '' }) {
    const uniqueIds = [...new Set(Array.isArray(itemIds) ? itemIds : [itemIds])].filter(Boolean);
    if (uniqueIds.length === 0) {
      throw httpError(400, 'At least one store item is required for checkout.');
    }
    const items = uniqueIds.map(id => {
      const item = this.catalog.get(id);
      if (!item) throw httpError(404, `Catalog item not found: ${id}`);
      return item;
    });

    const totalCents = items.reduce((sum, item) => sum + (item.priceCents || 0), 0);
    if (totalCents > 0) {
      throw httpError(403, 'Paid items must be purchased via Stripe Checkout.');
    }

    const isAccount = mode === 'account' && userId && this.users.has(userId);
    const cleanGuestEmail = String(guestEmail || '')
      .trim()
      .toLowerCase();
    if (!isAccount && (!cleanGuestEmail || !cleanGuestEmail.includes('@'))) {
      throw httpError(
        400,
        'Guest checkout requires a valid email address for receipt & download links.'
      );
    }

    const user = isAccount ? this.users.get(userId) : null;
    const recipientEmail = isAccount ? user.email : cleanGuestEmail;
    const orderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const mintedTokens = [];
    const downloadLinks = items.map(item => {
      const token = `dl_${crypto.randomBytes(12).toString('hex')}`;
      const tokenRecord = {
        token,
        orderId,
        itemId: item.id,
        title: item.title,
        format: item.format,
        downloadPath: item.downloadPath,
        ownerUserId: isAccount ? user.id : null,
        recipientEmail,
        downloadsUsed: 0,
        revoked: false,
        expiresAt,
        createdAt: now,
      };
      this.downloadTokens.set(token, tokenRecord);
      mintedTokens.push(tokenRecord);
      return {
        itemId: item.id,
        title: item.title,
        format: item.format,
        token,
        expiresAt,
        url: `/api/downloads/${token}`,
      };
    });

    if (isAccount) {
      const owned = new Set(user.purchasedItemIds || []);
      for (const item of items) owned.add(item.id);
      user.purchasedItemIds = [...owned];
    }

    const receipt = {
      receiptId: `rcpt-${orderId.slice(4)}`,
      to: recipientEmail,
      subject: `Your PixoSpritz Receipt & Download Links (${orderId})`,
      sentAt: null,
      deliveryStatus: 'dev-logged',
      deliveryMode: isAccount ? 'account-and-email' : 'guest-email',
      totalCents,
      downloadLinks,
      previewText: `Thank you for supporting PixoSpritz creators! Order ${orderId} includes ${items.map(i => i.title).join(', ')}.`,
    };

    const order = {
      id: orderId,
      status: 'paid',
      mode: isAccount ? 'account' : 'guest',
      userId: isAccount ? user.id : null,
      email: recipientEmail,
      items: items.map(i => ({
        id: i.id,
        type: i.type,
        title: i.title,
        priceCents: i.priceCents,
        format: i.format,
      })),
      totalCents,
      downloadLinks,
      receipt,
      createdAt: now,
    };

    this.orders.set(orderId, order);
    this._dispatchReceiptEmail(receipt, order);
    if (this._db) {
      this._runSqliteTransaction(() => {
        this._upsertSqliteOrder(order);
        for (const tok of mintedTokens) this._upsertSqliteToken(tok);
        if (user) this._upsertSqliteUser(user);
      });
    } else {
      this._persist();
    }
    return order;
  }

  /**
   * Creates a pending order for paid Stripe Checkout items. Entitlements and
   * download tokens are ONLY minted once `fulfillOrder()` is called from a
   * verified Stripe webhook.
   * @param {{ itemIds?: Array, mode?: string, userId?: string, guestEmail?: string }} options - Options object.
   * @returns {{ order: Record<string, any>, items: any }}
   */
  createPendingStripeOrder({ itemIds = [], mode = 'guest', userId = null, guestEmail = '' }) {
    const uniqueIds = [...new Set(Array.isArray(itemIds) ? itemIds : [itemIds])].filter(Boolean);
    if (uniqueIds.length === 0) {
      throw httpError(400, 'At least one store item is required for checkout.');
    }
    const items = uniqueIds.map(id => {
      const item = this.catalog.get(id);
      if (!item) throw httpError(404, `Catalog item not found: ${id}`);
      return item;
    });
    const isAccount = mode === 'account' && userId && this.users.has(userId);
    const user = isAccount ? this.users.get(userId) : null;
    const cleanGuestEmail = String(guestEmail || '')
      .trim()
      .toLowerCase();
    if (!isAccount && (!cleanGuestEmail || !cleanGuestEmail.includes('@'))) {
      throw httpError(
        400,
        'A valid email address is required for your receipt and download links.'
      );
    }
    const recipientEmail = isAccount ? user.email : cleanGuestEmail;
    const totalCents = items.reduce((sum, item) => sum + (item.priceCents || 0), 0);
    const orderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const order = {
      id: orderId,
      status: totalCents > 0 ? 'pending_payment' : 'paid',
      paymentProvider: totalCents > 0 ? 'stripe' : 'free',
      stripeSessionId: null,
      mode: isAccount ? 'account' : 'guest',
      userId: isAccount ? user.id : null,
      email: recipientEmail,
      items: items.map(i => ({
        id: i.id,
        type: i.type,
        title: i.title,
        priceCents: i.priceCents,
        format: i.format,
      })),
      totalCents,
      downloadLinks: [],
      receipt: null,
      createdAt: now,
    };
    this.orders.set(orderId, order);
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteOrder(order));
    } else {
      this._persist();
    }
    return { order, items };
  }

  /**
   * Marks a pending Stripe order as paid (idempotent) and issues signed
   * 24-hour download tokens + account entitlements.
   * @param {string} orderId - Order ID.
   * @param {Object} [stripeMeta] - Stripe meta.
   * @returns {Record<string, any>|null}
   */
  fulfillOrder(orderId, stripeMeta = {}) {
    const order = this.orders.get(orderId);
    if (!order) return null;
    if (order.status === 'paid' && order.downloadLinks?.length > 0) {
      return order;
    }
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const mintedTokens = [];
    const downloadLinks = order.items.map(line => {
      const catalogItem = this.catalog.get(line.id);
      const token = `dl_${crypto.randomBytes(16).toString('hex')}`;
      const tokenRecord = {
        token,
        orderId: order.id,
        itemId: line.id,
        title: line.title,
        format: line.format,
        downloadPath: catalogItem?.downloadPath || null,
        ownerUserId: order.userId || null,
        recipientEmail: order.email,
        downloadsUsed: 0,
        revoked: false,
        expiresAt,
        createdAt: now,
      };
      this.downloadTokens.set(token, tokenRecord);
      mintedTokens.push(tokenRecord);
      return {
        itemId: line.id,
        title: line.title,
        format: line.format,
        token,
        expiresAt,
        url: `/api/downloads/${token}`,
      };
    });
    let updatedUser = null;
    if (order.userId && this.users.has(order.userId)) {
      updatedUser = this.users.get(order.userId);
      const owned = new Set(updatedUser.purchasedItemIds || []);
      for (const line of order.items) owned.add(line.id);
      updatedUser.purchasedItemIds = [...owned];
    }
    order.status = 'paid';
    order.paidAt = now;
    if (stripeMeta.stripeSessionId) order.stripeSessionId = stripeMeta.stripeSessionId;
    if (stripeMeta.paymentIntentId) order.stripePaymentIntentId = stripeMeta.paymentIntentId;
    order.downloadLinks = downloadLinks;
    order.receipt = {
      receiptId: `rcpt-${order.id.slice(4)}`,
      to: order.email,
      subject: `Your PixoSpritz Receipt & Download Links (${order.id})`,
      sentAt: null,
      deliveryStatus: 'dev-logged',
      deliveryMode: order.userId ? 'account-and-email' : 'guest-email',
      totalCents: order.totalCents,
      downloadLinks,
      previewText: `Thank you for supporting PixoSpritz! Order ${order.id} includes ${order.items.map(i => i.title).join(', ')}.`,
    };
    this._dispatchReceiptEmail(order.receipt, order);

    if (this._db) {
      this._runSqliteTransaction(() => {
        this._upsertSqliteOrder(order);
        for (const tok of mintedTokens) this._upsertSqliteToken(tok);
        if (updatedUser) this._upsertSqliteUser(updatedUser);
      });
    } else {
      this._persist();
    }
    return order;
  }

  /**
   * Revokes a refunded or disputed order: marks order status, invalidates all
   * download tokens tied to the order, and removes entitlements unless granted
   * by another active paid order.
   * @param {string} orderId - Order ID.
   * @param {string} [reason] - Reason.
   * @returns {Record<string, any>|null}
   */
  revokeOrder(orderId, reason = 'refunded') {
    const order = this.orders.get(orderId);
    if (!order) return null;
    const now = new Date().toISOString();
    order.status = reason;
    order.revokedAt = now;

    const updatedTokens = [];
    for (const tok of this.downloadTokens.values()) {
      if (tok.orderId === order.id) {
        tok.revoked = true;
        tok.revokedAt = now;
        updatedTokens.push(tok);
      }
    }

    let updatedUser = null;
    if (order.userId && this.users.has(order.userId)) {
      updatedUser = this.users.get(order.userId);
      const stillOwnedByOtherOrders = new Set();
      for (const other of this.orders.values()) {
        if (other.id !== order.id && other.userId === order.userId && other.status === 'paid') {
          for (const line of other.items || []) stillOwnedByOtherOrders.add(line.id);
        }
      }
      const revokedIds = new Set((order.items || []).map(l => l.id));
      updatedUser.purchasedItemIds = (updatedUser.purchasedItemIds || []).filter(
        id => !revokedIds.has(id) || stillOwnedByOtherOrders.has(id)
      );
    }

    if (this._db) {
      this._runSqliteTransaction(() => {
        this._upsertSqliteOrder(order);
        for (const tok of updatedTokens) this._upsertSqliteToken(tok);
        if (updatedUser) this._upsertSqliteUser(updatedUser);
      });
    } else {
      this._persist();
    }
    return order;
  }

  /**
   * Marks an unpaid pending Stripe Checkout session as expired.
   * @param {string} orderId - Order ID.
   * @returns {Record<string, any>|null}
   */
  expireOrder(orderId) {
    const order = this.orders.get(orderId);
    if (!order || order.status === 'paid') return order || null;
    order.status = 'expired';
    order.expiredAt = new Date().toISOString();
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteOrder(order));
    } else {
      this._persist();
    }
    return order;
  }

  /**
   * Finds an order by Stripe payment intent ID or session ID.
   * @param {{ orderId?: string, paymentIntentId?: string, stripeSessionId?: string }} [options] - Options object.
   * @returns {Record<string, any>|null}
   */
  findOrderByStripeRef({ orderId = null, paymentIntentId = null, stripeSessionId = null } = {}) {
    if (orderId && this.orders.has(orderId)) return this.orders.get(orderId);
    for (const order of this.orders.values()) {
      if (paymentIntentId && order.stripePaymentIntentId === paymentIntentId) return order;
      if (stripeSessionId && order.stripeSessionId === stripeSessionId) return order;
    }
    return null;
  }

  /**
   * @param {string} token - Token.
   * @param {{ incrementCount?: boolean }} [options] - Options object.
   * @returns {Object|null}
   */
  resolveDownloadToken(token, { incrementCount = true } = {}) {
    const record = this.downloadTokens.get(token);
    if (!record || record.revoked) return null;
    if (record.expiresAt && Date.parse(record.expiresAt) < Date.now()) {
      return null;
    }
    const order = this.orders.get(record.orderId);
    if (order && (order.status === 'refunded' || order.status === 'expired')) {
      return null;
    }
    const item = this.catalog.get(record.itemId);
    if (incrementCount) {
      record.downloadsUsed += 1;
      if (item) item.downloads = (item.downloads || 0) + 1;
      if (this._db) {
        this._runSqliteTransaction(() => {
          this._upsertSqliteToken(record);
          if (item) this._upsertSqliteCatalog(item);
        });
      } else {
        this._persist();
      }
    }
    return {
      ...record,
      item: item
        ? {
            id: item.id,
            title: item.title,
            format: item.format,
            manifestUrl: item.manifestUrl || null,
            downloadPath: item.downloadPath || null,
          }
        : null,
    };
  }

  /**
   * Updates listing.
   * @param {string} userId - User ID.
   * @param {string} listingId - Listing ID.
   * @param {Object} [patch] - Patch.
   */
  updateListing(userId, listingId, patch = {}) {
    const user = this.users.get(userId);
    const listing = this.catalog.get(listingId);
    if (!listing) {
      const err = new Error('Listing not found.');
      err.statusCode = 404;
      throw err;
    }
    if (!user || (listing.creatorId !== user.id && user.role !== 'admin')) {
      const err = new Error('You do not have permission to edit this listing.');
      err.statusCode = 403;
      throw err;
    }
    if (typeof patch.title === 'string' && patch.title.trim()) {
      listing.title = patch.title.trim().slice(0, 100);
    }
    if (typeof patch.description === 'string') {
      listing.description = patch.description.trim();
    }
    if (typeof patch.category === 'string' && patch.category.trim()) {
      listing.category = patch.category.trim();
    }
    if (Array.isArray(patch.tags)) {
      listing.tags = patch.tags
        .map(t => String(t).trim())
        .filter(Boolean)
        .slice(0, 8);
    }
    listing.updatedAt = new Date().toISOString();
    if (this._db) this._upsertSqliteCatalog(listing);
    else this._persist();
    return listing;
  }

  /**
   * Deletes listing.
   * @param {string} userId - User ID.
   * @param {string} listingId - Listing ID.
   * @returns {{ ok: boolean, deletedId: any }}
   */
  deleteListing(userId, listingId) {
    const user = this.users.get(userId);
    const listing = this.catalog.get(listingId);
    if (!listing) {
      const err = new Error('Listing not found.');
      err.statusCode = 404;
      throw err;
    }
    if (!user || (listing.creatorId !== user.id && user.role !== 'admin')) {
      const err = new Error('You do not have permission to delete this listing.');
      err.statusCode = 403;
      throw err;
    }
    this.catalog.delete(listingId);
    let updatedUni = null;
    if (listing.universeId && this.universes.has(listing.universeId)) {
      updatedUni = this.universes.get(listing.universeId);
      if (listing.type === 'game') {
        updatedUni.spritzCount = Math.max(0, (updatedUni.spritzCount || 0) - 1);
      } else {
        updatedUni.assetPackCount = Math.max(0, (updatedUni.assetPackCount || 0) - 1);
      }
    }
    if (this._db) {
      this._runSqliteTransaction(() => {
        this._db.prepare('DELETE FROM catalog WHERE id = ?').run(listingId);
        if (updatedUni) this._upsertSqliteUniverse(updatedUni);
      });
    } else {
      this._persist();
    }
    return { ok: true, deletedId: listingId };
  }

  /**
   * Refreshes download token.
   * @param {string} userId - User ID.
   * @param {string} itemId - Item ID.
   * @returns {{ url: string, fileUrl: string }}
   */
  refreshDownloadToken(userId, itemId) {
    const user = this.users.get(userId);
    if (!user) {
      const err = new Error('Account not found.');
      err.statusCode = 404;
      throw err;
    }
    const ownsItem = (user.purchasedItemIds || []).includes(itemId);
    const item = this.catalog.get(itemId);
    if (!item || !ownsItem) {
      const err = new Error('Item not owned by this account.');
      err.statusCode = 403;
      throw err;
    }
    const token = crypto.randomBytes(20).toString('hex');
    const record = {
      token,
      orderId: null,
      ownerUserId: user.id,
      itemId: item.id,
      downloadPath: item.downloadPath || item.manifestUrl || null,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      downloadsUsed: 0,
      revoked: false,
    };
    this.downloadTokens.set(token, record);
    if (this._db) this._upsertSqliteToken(record);
    else this._persist();
    return {
      ...record,
      url: `/api/downloads/${token}`,
      fileUrl: `/api/downloads/${token}/file`,
    };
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

  /**
   * Builds a stable composite key for a cloud save slot.
   * @param {string} userId - User ID.
   * @param {string} gameId - Game ID.
   * @param {string} slotId - Slot ID.
   * @returns {string}
   */
  _cloudSaveKey(userId, gameId, slotId) {
    const cleanGame = String(gameId || '')
      .trim()
      .slice(0, 80);
    const cleanSlot = String(slotId || '')
      .trim()
      .slice(0, 64);
    if (!cleanGame || !cleanSlot) {
      throw httpError(400, 'Both gameId and slotId are required.');
    }
    return `${userId}:${cleanGame}:${cleanSlot}`;
  }

  /**
   * Stores or updates a cloud save slot for an authenticated user.
   * @param {string} userId - User ID.
   * @param {string} gameId - Game ID.
   * @param {string} slotId - Slot ID.
   * @param {any} data - Save payload.
   * @returns {Record<string, any>}
   */
  putCloudSave(userId, gameId, slotId, data) {
    if (!this.users.has(userId)) throw httpError(404, 'Account not found.');
    const id = this._cloudSaveKey(userId, gameId, slotId);
    if (!this.cloudSaves.has(id)) {
      let userSaveCount = 0;
      for (const s of this.cloudSaves.values()) {
        if (s.userId === userId) userSaveCount += 1;
      }
      if (userSaveCount >= 50) {
        throw httpError(413, 'Cloud save quota exceeded (maximum 50 slots per account).');
      }
    }
    const serialized = JSON.stringify(data ?? {});
    if (serialized.length > 512 * 1024) {
      throw httpError(413, 'Cloud save payload exceeds 512KB limit.');
    }
    const record = {
      id,
      userId,
      gameId: String(gameId).trim().slice(0, 80),
      slotId: String(slotId).trim().slice(0, 64),
      data: data ?? {},
      bytes: serialized.length,
      updatedAt: new Date().toISOString(),
    };
    this.cloudSaves.set(id, record);
    if (this._db) {
      this._runSqliteTransaction(() => this._upsertSqliteCloudSave(record));
    } else {
      this._persist();
    }
    return record;
  }

  /**
   * Lists cloud save metadata for a user and game.
   * @param {string} userId - User ID.
   * @param {string} gameId - Game ID.
   * @returns {Array<Record<string, any>>}
   */
  listCloudSaves(userId, gameId) {
    const cleanGame = String(gameId || '').trim();
    return [...this.cloudSaves.values()]
      .filter(s => s.userId === userId && s.gameId === cleanGame)
      .map(({ id, gameId: gid, slotId, bytes, updatedAt }) => ({
        id,
        gameId: gid,
        slotId,
        bytes,
        updatedAt,
      }));
  }

  /**
   * Retrieves a single cloud save slot for a user.
   * @param {string} userId - User ID.
   * @param {string} gameId - Game ID.
   * @param {string} slotId - Slot ID.
   * @returns {Record<string, any>|null}
   */
  getCloudSave(userId, gameId, slotId) {
    const id = this._cloudSaveKey(userId, gameId, slotId);
    return this.cloudSaves.get(id) || null;
  }

  /**
   * Deletes a cloud save slot for a user.
   * @param {string} userId - User ID.
   * @param {string} gameId - Game ID.
   * @param {string} slotId - Slot ID.
   * @returns {{ ok: boolean, deleted: boolean }}
   */
  deleteCloudSave(userId, gameId, slotId) {
    const id = this._cloudSaveKey(userId, gameId, slotId);
    const existed = this.cloudSaves.delete(id);
    if (existed) {
      if (this._db) {
        this._runSqliteTransaction(() => {
          this._db.prepare('DELETE FROM cloud_saves WHERE id = ?').run(id);
        });
      } else {
        this._persist();
      }
    }
    return { ok: true, deleted: existed };
  }

  /**
   * Builds a stable composite key for a cloud `.pxa` Memory Card.
   * @param {string} userId
   * @param {string} cardId
   * @returns {string}
   */
  _memoryCardKey(userId, cardId) {
    const clean = String(cardId || '')
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 64);
    if (!clean) throw httpError(400, 'cardId is required.');
    return `${userId}:${clean}`;
  }

  /**
   * Stores or updates a `.pxa` Memory Card ZIP archive for an authenticated user.
   * @param {string} userId
   * @param {string} cardId
   * @param {Buffer|Uint8Array} buffer
   * @param {Record<string, any>} [meta]
   * @returns {Record<string, any>}
   */
  putMemoryCard(userId, cardId, buffer, meta = {}) {
    if (!this.users.has(userId)) throw httpError(404, 'Account not found.');
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      throw httpError(400, 'Invalid .pxa Memory Card archive (expected ZIP payload).');
    }
    if (buf.length > 4 * 1024 * 1024) {
      throw httpError(413, 'Memory Card exceeds 4MB cloud sync limit.');
    }
    const id = this._memoryCardKey(userId, cardId);
    if (!this.memoryCards.has(id)) {
      let userCardCount = 0;
      for (const c of this.memoryCards.values()) {
        if (c.userId === userId) userCardCount += 1;
      }
      if (userCardCount >= 10) {
        throw httpError(413, 'Memory Card quota exceeded (maximum 10 cards per account).');
      }
    }
    const cleanCardId = id.slice(userId.length + 1);
    const summary = {
      id,
      userId,
      cardId: cleanCardId,
      name: String(meta.name || cleanCardId).slice(0, 64),
      activeAvatarId: meta.activeAvatarId ? String(meta.activeAvatarId).slice(0, 64) : null,
      avatarCount: Math.max(0, Number(meta.avatarCount) || 0),
      saveCount: Math.max(0, Number(meta.saveCount) || 0),
      bytes: buf.length,
      updatedAt: new Date().toISOString(),
    };
    const fullRecord = { ...summary, dataBase64: buf.toString('base64') };
    if (this._db) {
      // Keep only lightweight metadata in RAM; binary blob stays on disk in SQLite
      this.memoryCards.set(id, summary);
      this._runSqliteTransaction(() => this._upsertSqliteMemoryCard(fullRecord));
    } else {
      this.memoryCards.set(id, fullRecord);
      this._persist();
    }
    return summary;
  }

  /**
   * Lists `.pxa` Memory Card summaries for an authenticated user.
   * @param {string} userId
   * @returns {Array<Record<string, any>>}
   */
  listMemoryCards(userId) {
    return [...this.memoryCards.values()]
      .filter(c => c.userId === userId)
      .map(c => ({
        id: c.id,
        userId: c.userId,
        cardId: c.cardId,
        name: c.name,
        activeAvatarId: c.activeAvatarId,
        avatarCount: c.avatarCount,
        saveCount: c.saveCount,
        bytes: c.bytes,
        updatedAt: c.updatedAt,
      }));
  }

  /**
   * Retrieves a `.pxa` Memory Card including its binary ZIP buffer.
   * @param {string} userId
   * @param {string} cardId
   * @returns {(Record<string, any> & { buffer: Buffer })|null}
   */
  getMemoryCard(userId, cardId) {
    const id = this._memoryCardKey(userId, cardId);
    const record = this.memoryCards.get(id);
    if (!record) return null;
    let dataBase64 = record.dataBase64;
    if (!dataBase64 && this._db) {
      const row = this._db.prepare('SELECT data FROM memory_cards WHERE id = ?').get(id);
      if (row?.data) {
        try {
          dataBase64 = JSON.parse(row.data).dataBase64 || '';
        } catch {
          dataBase64 = '';
        }
      }
    }
    const summary = { ...record };
    delete summary.dataBase64;
    return { ...summary, buffer: Buffer.from(dataBase64 || '', 'base64') };
  }

  /**
   * Deletes a `.pxa` Memory Card for an authenticated user.
   * @param {string} userId
   * @param {string} cardId
   * @returns {{ ok: boolean, deleted: boolean }}
   */
  deleteMemoryCard(userId, cardId) {
    const id = this._memoryCardKey(userId, cardId);
    const existed = this.memoryCards.delete(id);
    if (existed) {
      if (this._db) {
        this._runSqliteTransaction(() => {
          this._db.prepare('DELETE FROM memory_cards WHERE id = ?').run(id);
        });
      } else {
        this._persist();
      }
    }
    return { ok: true, deleted: existed };
  }

  /**
   * Derives the deterministic FNV-1a 32-bit Daily Challenge seed and returns the
   * current top leaderboard for `(gameId, utcDate)`.
   * @param {string} gameId
   * @param {string} [utcDate]
   * @returns {{ challengeId: string, gameId: string, date: string, seed: number, leaderboard: Array<Record<string, any>> }}
   */
  getDailyChallenge(gameId, utcDate = new Date().toISOString().slice(0, 10)) {
    const cleanGame = String(gameId || 'default')
      .trim()
      .slice(0, 80);
    const cleanDate = String(utcDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const challengeId = `daily:${cleanGame}:${cleanDate}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < challengeId.length; i++) {
      h ^= challengeId.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    const seed = h >>> 0;
    const leaderboard = [...this.challengeRuns.values()]
      .filter(r => r.challengeId === challengeId)
      .sort((a, b) => b.score - a.score || a.durationMs - b.durationMs)
      .slice(0, 50)
      .map((r, idx) => ({
        rank: idx + 1,
        userId: r.userId,
        displayName: r.displayName,
        score: r.score,
        durationMs: r.durationMs,
        hasReplay: Boolean(r.replay),
        submittedAt: r.submittedAt,
      }));
    return { challengeId, gameId: cleanGame, date: cleanDate, seed, leaderboard };
  }

  /**
   * Submits a Daily Challenge run (keeping the player's highest score / fastest tiebreaker).
   * @param {string} userId
   * @param {{ gameId: string, date?: string, score: number, durationMs?: number, replay?: object|null }} input
   * @returns {{ run: Record<string, any>, rank: number, leaderboard: Array<Record<string, any>> }}
   */
  submitChallengeRun(userId, input = {}) {
    const user = this.users.get(userId);
    if (!user) throw httpError(404, 'Account not found.');
    const gameId = String(input.gameId || '')
      .trim()
      .slice(0, 80);
    if (!gameId) throw httpError(400, 'gameId is required.');
    const score = Number(input.score);
    if (!Number.isFinite(score) || score < 0) {
      throw httpError(400, 'A valid non-negative numeric score is required.');
    }
    const durationMs = Math.max(0, Math.round(Number(input.durationMs) || 0));
    const daily = this.getDailyChallenge(gameId, input.date);
    const id = `${daily.challengeId}:${userId}`;
    const existing = this.challengeRuns.get(id);
    const isBetter =
      !existing ||
      score > existing.score ||
      (score === existing.score && durationMs > 0 && durationMs < existing.durationMs);

    let replay = null;
    if (input.replay && typeof input.replay === 'object') {
      const serialized = JSON.stringify(input.replay);
      if (serialized.length > 256 * 1024) {
        throw httpError(413, 'Replay payload exceeds 256KB limit.');
      }
      replay = input.replay;
    }

    const record = isBetter
      ? {
          id,
          challengeId: daily.challengeId,
          gameId,
          userId,
          displayName: user.displayName || user.username,
          score,
          durationMs,
          replay,
          submittedAt: new Date().toISOString(),
        }
      : existing;

    if (isBetter) {
      this.challengeRuns.set(id, record);
      if (this._db) {
        this._runSqliteTransaction(() => this._upsertSqliteChallengeRun(record));
      } else {
        this._persist();
      }
    }
    const refreshed = this.getDailyChallenge(gameId, daily.date);
    const rank = refreshed.leaderboard.findIndex(entry => entry.userId === userId) + 1;
    return { run: record, rank, leaderboard: refreshed.leaderboard };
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
    if (!this._db || this.filePath === ':memory:') return false;
    this._db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    return true;
  }

  /**
   * Writes a consistent point-in-time SQLite snapshot to `destPath` using VACUUM INTO.
   * @param {string} destPath
   * @returns {string}
   */
  backupTo(destPath) {
    if (!this._db || this.filePath === ':memory:') {
      throw new Error('SQLite backup requires a file-backed database.');
    }
    const resolved = path.resolve(String(destPath || ''));
    if (!resolved) throw new Error('A valid backup destination path is required.');
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const escaped = resolved.replace(/'/g, "''");
    this._db.exec(`VACUUM INTO '${escaped}';`);
    return resolved;
  }
}

export default EcosystemStore;
