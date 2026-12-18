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

const require = createRequire(import.meta.url);

/**
 * Handles HTTP error.
 * @param {number} statusCode - Status code.
 * @param {string} message - Message.
 * @returns {Error}
 */
function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Handles hash password.
 * @param {*} password - Password.
 * @param {string} [salt] - Salt.
 * @returns {string}
 */
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies password.
 * @param {*} password - Password.
 * @param {*} stored - Stored.
 * @returns {boolean}
 */
function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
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

export class EcosystemStore {
  /**
   * Creates a new EcosystemStore instance.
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
    this._db.exec(`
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
    `);

    const loadRows = table => this._db.prepare(`SELECT data FROM ${table}`).all();
    const dbUsers = loadRows('users');
    const dbCatalog = loadRows('catalog');
    const dbOrders = loadRows('orders');
    const dbTokens = loadRows('download_tokens');
    const dbUniverses = loadRows('universes');

    const hydrateTable = (rows, targetMap, keyField, tableName) => {
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.data);
          if (parsed && parsed[keyField]) {
            targetMap.set(parsed[keyField], parsed);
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
   * @returns {*}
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
   * Handles upsert sqlite user.
   * @param {*} user - User.
   */
  _upsertSqliteUser(user) {
    if (!this._db || !user) return;
    this._db
      .prepare('INSERT OR REPLACE INTO users (id, email, data) VALUES (?, ?, ?)')
      .run(user.id, user.email, JSON.stringify(user));
  }

  /**
   * Handles upsert sqlite catalog.
   * @param {{ id?: string }} item - Item.
   */
  _upsertSqliteCatalog(item) {
    if (!this._db || !item) return;
    this._db
      .prepare('INSERT OR REPLACE INTO catalog (id, data) VALUES (?, ?)')
      .run(item.id, JSON.stringify(item));
  }

  /**
   * Handles upsert sqlite order.
   * @param {*} order - Order.
   */
  _upsertSqliteOrder(order) {
    if (!this._db || !order) return;
    this._db
      .prepare('INSERT OR REPLACE INTO orders (id, data) VALUES (?, ?)')
      .run(order.id, JSON.stringify(order));
  }

  /**
   * Handles upsert sqlite token.
   * @param {*} tokenRecord - Token record.
   */
  _upsertSqliteToken(tokenRecord) {
    if (!this._db || !tokenRecord) return;
    this._db
      .prepare('INSERT OR REPLACE INTO download_tokens (token, order_id, data) VALUES (?, ?, ?)')
      .run(tokenRecord.token, tokenRecord.orderId || 'refresh', JSON.stringify(tokenRecord));
  }

  /**
   * Handles upsert sqlite universe.
   * @param {*} universe - Universe.
   */
  _upsertSqliteUniverse(universe) {
    if (!this._db || !universe) return;
    this._db
      .prepare('INSERT OR REPLACE INTO universes (id, data) VALUES (?, ?)')
      .run(universe.id, JSON.stringify(universe));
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

  /**
   * Handles seed defaults.
   */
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
    } catch (err) {
      console.warn('[EcosystemStore] Failed to load persisted state:', err.message);
    }
  }

  /**
   * Handles persist.
   */
  _persist() {
    if (!this.filePath) return;
    if (this.storage === 'sqlite' && this._db) {
      this._runSqliteTransaction(() => {
        for (const user of this.users.values()) this._upsertSqliteUser(user);
        for (const item of this.catalog.values()) this._upsertSqliteCatalog(item);
        for (const order of this.orders.values()) this._upsertSqliteOrder(order);
        for (const tok of this.downloadTokens.values()) this._upsertSqliteToken(tok);
        for (const uni of this.universes.values()) this._upsertSqliteUniverse(uni);
      });
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(
        this.filePath,
        JSON.stringify(
          {
            users: [...this.users.values()],
            catalog: [...this.catalog.values()],
            orders: [...this.orders.values()],
            downloadTokens: [...this.downloadTokens.values()],
            universes: [...this.universes.values()],
          },
          null,
          2
        )
      );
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
   * @returns {*}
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
   * Handles authenticate user.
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
   * Gets user by ID.
   * @param {string} userId - User ID.
   * @returns {*}
   */
  getUserById(userId) {
    return this._sanitizeUser(this.users.get(userId) || null);
  }

  /**
   * Updates creator profile.
   * @param {string} userId - User ID.
   * @param {Object} [patch] - Patch.
   * @returns {*}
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
   * Handles checkout.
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
   * Resolves download token.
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
   * @returns {*}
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
   * @returns {*}
   */
  listAnnouncements() {
    return this.announcements;
  }

  /**
   * Lists tutorials.
   * @returns {*}
   */
  listTutorials() {
    return this.tutorials;
  }
}

export default EcosystemStore;
