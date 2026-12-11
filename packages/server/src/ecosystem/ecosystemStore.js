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

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const DEFAULT_ANNOUNCEMENTS = [
  {
    id: 'ann-mana-rig-v2',
    date: '2026-12-08',
    tag: 'Release',
    title: 'Formalized 48×64 Modular Character Rig & Native Pixel-Art VFX Engine',
    summary:
      'All PixoSpritz Character Designer layers now share a formalized 48×64 (2× crisp) pixel-art rig with 4-tone hue-shifted ramps, alongside our zero-dependency dual-buffer pixel-art VFX & Transitions engine.',
  },
  {
    id: 'ann-ecosystem-launch',
    date: '2026-12-05',
    tag: 'Ecosystem',
    title: 'PixoSpritz Creator Accounts, Asset Store & Shared Universes Preview',
    summary:
      'Publish .pxz spritzes and .pxpack asset bundles directly from the Creator Dashboard, buy assets via Account or Guest Checkout, and collaborate inside Community Shared Universes.',
  },
  {
    id: 'ann-spritz-spec',
    date: '2026-11-28',
    tag: 'Spec',
    title: 'Introducing the .pxz Spritz Package & Unified State Database',
    summary:
      'Every PixoSpritz creation — games, visual novels, interactive movies, dioramas, and puzzles — is now a unified .pxz spritz backed by the universal State & World Database and portable .pxa avatars.',
  },
];

const DEFAULT_TUTORIALS = [
  {
    id: 'tut-first-spritz',
    level: 'Beginner',
    duration: '10 min',
    category: 'Mental Models & Studio',
    title: 'Build Your First Spritz & Link Two Zones with Portals',
    summary:
      'Learn the PixoSpritz mental model, paint two zones in the World perspective, wire a door portal, and playtest live with Ctrl+T.',
    href: 'docs.html?topic=zones-portals',
  },
  {
    id: 'tut-event-scripting',
    level: 'Beginner',
    duration: '12 min',
    category: 'PixoScript (.pxs)',
    title: 'Script NPC Events, Flags & Locked Gates in PixoScript',
    summary:
      'Use the State Database and clean Lua-style pixos.* commands to build dialogue choices, keys, quests, and gated portals.',
    href: 'docs.html?topic=scripting',
  },
  {
    id: 'tut-pixel-vfx',
    level: 'Intermediate',
    duration: '15 min',
    category: 'Cutscenes & VFX',
    title: 'Direct SpritzCut 2.0 Cutscenes & Native Pixel-Art VFX',
    summary:
      'Combine camera rails, dialogue beats, pixel-art spell bursts, hit flashes, and iris wipes in the Studio Cutscene & VFX editors.',
    href: 'docs.html?topic=cutscenes-vfx',
  },
  {
    id: 'tut-mana-avatars',
    level: 'Intermediate',
    duration: '15 min',
    category: 'Studio & Avatars',
    title: 'Design Modular Pixel Characters & Portable .pxa Avatars',
    summary:
      'Build modular characters in the Studio Character Designer and follow all five hands-on creator walkthroughs.',
    href: 'docs.html?topic=tutorials',
  },
];

const DEFAULT_UNIVERSES = [
  {
    id: 'uni-emberfall',
    name: 'Emberfall Chronicles',
    tagline: 'Lantern-lit frontier towns, ancient relics, and modular hero lineages.',
    curator: 'PixoSpritz Studio',
    license: 'CC-BY-SA Community Canon',
    memberCount: 184,
    spritzCount: 9,
    assetPackCount: 14,
    featuredSpritzId: 'game-emberfall-haven',
    tags: ['Fantasy', '16-Bit', 'RPG', 'BYOC Ready'],
  },
  {
    id: 'uni-verdant-isles',
    name: 'Verdant Sanctum Isles',
    tagline: 'Sunlit terraced gardens, bioluminescent grottos, and tactical spirit guardians.',
    curator: 'Calliope Collective',
    license: 'Open Shared Universe',
    memberCount: 126,
    spritzCount: 6,
    assetPackCount: 11,
    featuredSpritzId: 'game-verdant-sanctum',
    tags: ['Tactics', 'Diorama', 'Botanical', '3D-Pixel'],
  },
  {
    id: 'uni-aether-frontier',
    name: 'Aether Frontier',
    tagline: 'HD-2D sky ruins, crystalline obelisks, and collaborative episodic visual novels.',
    curator: 'Starlight Guild',
    license: 'Creator Revenue Share',
    memberCount: 92,
    spritzCount: 5,
    assetPackCount: 8,
    featuredSpritzId: 'game-aether-chronicles',
    tags: ['Sci-Fantasy', 'Visual Novel', 'Cutscenes'],
  },
];

const DEFAULT_CATALOG = [
  // --- ASSET STORE FRONT ---
  {
    id: 'asset-mana-hero-pack',
    type: 'asset',
    title: 'Modular Hero Overlay Pack (48×64)',
    category: 'Characters & Avatars',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-emberfall',
    priceCents: 0,
    format: '.pxpack',
    featured: true,
    tags: ['16-Bit', '48x64', 'BYOC', 'Overlays'],
    description:
      'Formalized 48×64 (2× crisp) base hero rig plus 14 pixel-aligned hair, eye, outfit, hat, cloak, wing, lantern, sword, and aura sheets.',
    downloadPath: '/demos/emberfall-haven/emberfall-haven.pxz',
    previewBadge: '48×64 Modular Rig',
    downloads: 1240,
  },
  {
    id: 'asset-pixel-vfx-grimoire',
    type: 'asset',
    title: 'Elemental Pixel-Art VFX & Transitions Grimoire',
    category: 'VFX & Shaders',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-emberfall',
    priceCents: 900,
    format: '.pxpack',
    featured: true,
    tags: ['VFX', 'Transitions', 'Native Engine', 'Pixel Art'],
    description:
      '24 native PixoSpritz dual-buffer pixel-art VFX presets (fire bursts, arcane rings, radiant slashes, iris & diamond wipes) ready for SpritzCut 2.0.',
    downloadPath: '/demos/emberfall-haven/emberfall-haven.pxz',
    previewBadge: '24 Native VFX',
    downloads: 865,
  },
  {
    id: 'asset-verdant-terrace-tiles',
    type: 'asset',
    title: 'Verdant Sanctum Terrace & Grotto Tileset',
    category: 'Tilesets & Props',
    creatorId: 'creator-calliope',
    creatorName: 'Calliope Collective',
    universeId: 'uni-verdant-isles',
    priceCents: 1200,
    format: '.pxpack',
    featured: true,
    tags: ['Tileset', '3D Props', 'Fantasy', 'Botanical'],
    description:
      'Sunlit stonework, mossy arches, bioluminescent flora, and modular 3D-pixel bridge props tuned for PixoSpritz isometric & 2.5D zones.',
    downloadPath: '/demos/verdant-sanctum/verdant-sanctum.pxz',
    previewBadge: '160+ Tiles & Props',
    downloads: 540,
  },
  {
    id: 'asset-hearth-chiptune-ost',
    type: 'asset',
    title: 'Emberfall Hearth & Tavern Audio Pack',
    category: 'Audio & SFX',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-emberfall',
    priceCents: 0,
    format: '.pxpack',
    featured: false,
    tags: ['Free', 'Audio', 'OGG', 'Fantasy', 'SFX'],
    description:
      '12 seamless fantasy OGG loops plus 40 retro-crisp UI chimes, spell impacts, and dialogue voice blips — free launch pack.',
    downloadPath: '/demos/skyward-citadel/skyward-citadel.pxz',
    previewBadge: 'Free · 12 Loops + 40 SFX',
    downloads: 412,
  },
  {
    id: 'asset-vn-dialogue-frames',
    type: 'asset',
    title: 'Storybook Spritz UI & Dialogue Frames',
    category: 'UI & Themes',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-aether-frontier',
    priceCents: 0,
    format: '.pxpack',
    featured: false,
    tags: ['Free', 'UI', 'Visual Novel', 'Themes', '9-Slice'],
    description:
      'Gold-filigree parchment, starlight glass, and retro handheld 9-slice dialogue themes for visual novels and RPGs — free launch pack.',
    downloadPath: '/demos/aether-chronicles/aether-chronicles.pxz',
    previewBadge: 'Free · 6 UI Themes',
    downloads: 318,
  },

  // --- GAME / SPRITZ STORE FRONT ---
  {
    id: 'game-emberfall-haven',
    type: 'game',
    title: 'Emberfall Haven',
    category: 'Fantasy RPG Spritz',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-emberfall',
    priceCents: 0,
    format: '.pxz',
    featured: true,
    tags: ['Flagship', 'BYOC', '16-Bit Art', 'VFX'],
    description:
      'Explore a warm lantern-lit village, customize your modular pixel hero live in the Character Designer, and experience native pixel-art VFX & cutscenes.',
    manifestUrl: '/demos/emberfall-haven/manifest.json',
    pxzUrl: '/demos/emberfall-haven/emberfall-haven.pxz',
    downloadPath: '/demos/emberfall-haven/emberfall-haven.pxz',
    previewBadge: 'Free Flagship',
    downloads: 3420,
  },
  {
    id: 'game-skyward-citadel',
    type: 'game',
    title: 'Skyward Citadel',
    category: 'Action Platformer Spritz',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-emberfall',
    priceCents: 0,
    format: '.pxz',
    featured: true,
    tags: ['2.5D Physics', 'Platformer', 'Castle Kit', 'Free'],
    description:
      'High-altitude 2.5D platforming across stone battlements and sky bridges with Kenney Castle Kit landmarks and studio OGG soundscapes.',
    manifestUrl: '/demos/skyward-citadel/manifest.json',
    pxzUrl: '/demos/skyward-citadel/skyward-citadel.pxz',
    downloadPath: '/demos/skyward-citadel/skyward-citadel.pxz',
    previewBadge: 'Free Platformer',
    downloads: 1750,
  },
  {
    id: 'game-verdant-sanctum',
    type: 'game',
    title: 'Verdant Sanctum',
    category: 'Tactical RPG Spritz',
    creatorId: 'creator-calliope',
    creatorName: 'Calliope Collective',
    universeId: 'uni-verdant-isles',
    priceCents: 0,
    format: '.pxz',
    featured: true,
    tags: ['Tactics', '3D Garden', 'Free'],
    description:
      '3D terraced garden and tactical RPG showcase featuring sunlit plateaus, a hidden bioluminescent grotto, and grid-based tactical battles.',
    manifestUrl: '/demos/verdant-sanctum/manifest.json',
    pxzUrl: '/demos/verdant-sanctum/verdant-sanctum.pxz',
    downloadPath: '/demos/verdant-sanctum/verdant-sanctum.pxz',
    previewBadge: 'Free Showcase',
    downloads: 2180,
  },
  {
    id: 'game-elemental-trials',
    type: 'game',
    title: 'The Elemental Trials',
    category: 'Adventure Spritz',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-emberfall',
    priceCents: 0,
    format: '.pxz',
    featured: false,
    tags: ['RPG', 'Cutscenes', 'Multi-Zone'],
    description:
      'Multi-zone adventure blending exploration, tactics, SpritzCut 2.0 cutscenes, custom shaders, and PixoScript world triggers.',
    manifestUrl: '/demos/example-spritz/manifest.json',
    pxzUrl: '/demos/example-spritz/elemental-trials.pxz',
    downloadPath: '/demos/example-spritz/elemental-trials.pxz',
    previewBadge: 'Free Demo',
    downloads: 1890,
  },
  {
    id: 'game-aether-chronicles',
    type: 'game',
    title: 'Aether Chronicles: Eco Bastion',
    category: 'Sci-Fantasy Spritz',
    creatorId: 'creator-starlight',
    creatorName: 'Starlight Guild',
    universeId: 'uni-aether-frontier',
    priceCents: 0,
    format: '.pxz',
    featured: true,
    tags: ['HD-2D', 'Tactics', 'Free'],
    description:
      'HD-2D sci-fantasy tactical mini-RPG with Geo Chains, crystalline obelisk props, and multi-character branching cutscenes.',
    manifestUrl: '/demos/aether-chronicles/manifest.json',
    pxzUrl: '/demos/aether-chronicles/aether-chronicles.pxz',
    downloadPath: '/demos/aether-chronicles/aether-chronicles.pxz',
    previewBadge: 'Free Showcase',
    downloads: 940,
  },
  {
    id: 'game-lantern-plaza-mp',
    type: 'game',
    title: 'Lantern Plaza: Co-Op Commons (Multiplayer)',
    category: 'Multiplayer Co-Op Spritz',
    creatorId: 'creator-studio',
    creatorName: 'PixoSpritz Studio',
    universeId: 'uni-emberfall',
    priceCents: 0,
    format: '.pxz',
    featured: true,
    tags: ['Multiplayer', 'WebSocket', 'Co-Op', 'Free'],
    description:
      'Real-time networked multiplayer showcase featuring live avatar sync, zone travel, emotes, and a shared lantern-beacon co-op ritual.',
    manifestUrl: '/demos/lantern-plaza-mp/manifest.json',
    pxzUrl: '/demos/lantern-plaza-mp/lantern-plaza-mp.pxz',
    downloadPath: '/demos/lantern-plaza-mp/lantern-plaza-mp.pxz',
    previewBadge: 'Free · Live Multiplayer',
    downloads: 615,
  },
];

export class EcosystemStore {
  constructor(options = {}) {
    this.filePath = options.filePath || null;
    this.users = new Map();
    this.catalog = new Map();
    this.orders = new Map();
    this.downloadTokens = new Map();
    this.universes = new Map();
    this.announcements = [...DEFAULT_ANNOUNCEMENTS];
    this.tutorials = [...DEFAULT_TUTORIALS];

    this._seedDefaults();
    this._loadFromDisk();
  }

  _seedDefaults() {
    for (const item of DEFAULT_CATALOG) {
      this.catalog.set(item.id, { ...item });
    }
    for (const uni of DEFAULT_UNIVERSES) {
      this.universes.set(uni.id, { ...uni });
    }
    // Seed a demo creator account for immediate exploration
    if (!this.users.has('creator-demo')) {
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
        purchasedItemIds: ['asset-mana-hero-pack', 'game-emberfall-haven'],
        createdAt: '2026-12-01T00:00:00.000Z',
      });
    }
  }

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

  _persist() {
    if (!this.filePath) return;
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

  _sanitizeUser(user) {
    if (!user) return null;
    const safe = { ...user };
    delete safe.passwordHash;
    return safe;
  }

  registerUser({ email, password, username, displayName, studioName = '' }) {
    const cleanEmail = String(email || '')
      .trim()
      .toLowerCase();
    const cleanUser = String(username || cleanEmail.split('@')[0] || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('A valid email address is required.');
    }
    if (!password || String(password).length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    for (const existing of this.users.values()) {
      if (existing.email === cleanEmail) {
        throw new Error('An account with this email already exists.');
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
      purchasedItemIds: ['asset-mana-hero-pack', 'game-emberfall-haven'],
      createdAt: new Date().toISOString(),
    };
    this.users.set(id, record);
    this._persist();
    return this._sanitizeUser(record);
  }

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

  getUserById(userId) {
    return this._sanitizeUser(this.users.get(userId) || null);
  }

  updateCreatorProfile(userId, patch = {}) {
    const user = this.users.get(userId);
    if (!user) throw new Error('Account not found.');
    if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
      user.displayName = patch.displayName.trim().slice(0, 64);
    }
    if (typeof patch.studioName === 'string') {
      user.studioName = patch.studioName.trim().slice(0, 80);
    }
    if (typeof patch.bio === 'string') {
      user.bio = patch.bio.trim().slice(0, 280);
    }
    this._persist();
    return this._sanitizeUser(user);
  }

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

  createListing(userId, input = {}) {
    const user = this.users.get(userId);
    if (!user) throw new Error('Creator account required to publish listings.');
    const type = input.type === 'game' ? 'game' : 'asset';
    const title = String(input.title || '').trim();
    if (!title) throw new Error('Listing title is required.');

    const requestedPrice = Math.max(0, Math.round(Number(input.priceCents ?? 0) || 0));
    const isAdmin = user.role === 'admin';

    // Launch policy: creators can freely publish games to the Game Gallery.
    // No creator selling at launch — only platform admin may list official .pxpack assets.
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
      manifestUrl: input.manifestUrl || null,
      downloadPath:
        input.downloadPath || `/community/uploads/${id}${type === 'game' ? '.pxz' : '.pxpack'}`,
      previewBadge: priceCents === 0 ? 'Free Community' : `$${(priceCents / 100).toFixed(2)}`,
      downloads: 0,
      createdAt: new Date().toISOString(),
    };
    this.catalog.set(id, listing);

    if (listing.universeId && this.universes.has(listing.universeId)) {
      const uni = this.universes.get(listing.universeId);
      if (type === 'game') uni.spritzCount += 1;
      else uni.assetPackCount += 1;
    }

    this._persist();
    return listing;
  }

  checkout({ itemIds = [], mode = 'guest', userId = null, guestEmail = '' }) {
    const uniqueIds = [...new Set(Array.isArray(itemIds) ? itemIds : [itemIds])].filter(Boolean);
    if (uniqueIds.length === 0) {
      throw new Error('At least one store item is required for checkout.');
    }
    const items = uniqueIds.map(id => {
      const item = this.catalog.get(id);
      if (!item) throw new Error(`Catalog item not found: ${id}`);
      return item;
    });

    const isAccount = mode === 'account' && userId && this.users.has(userId);
    const cleanGuestEmail = String(guestEmail || '')
      .trim()
      .toLowerCase();
    if (!isAccount && (!cleanGuestEmail || !cleanGuestEmail.includes('@'))) {
      throw new Error(
        'Guest checkout requires a valid email address for receipt & download links.'
      );
    }

    const user = isAccount ? this.users.get(userId) : null;
    const recipientEmail = isAccount ? user.email : cleanGuestEmail;
    const totalCents = items.reduce((sum, item) => sum + (item.priceCents || 0), 0);
    const orderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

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
        createdAt: now,
      };
      this.downloadTokens.set(token, tokenRecord);
      return {
        itemId: item.id,
        title: item.title,
        format: item.format,
        token,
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
      sentAt: now,
      deliveryMode: isAccount ? 'account-and-email' : 'guest-email',
      totalCents,
      downloadLinks,
      previewText: `Thank you for supporting PixoSpritz creators! Order ${orderId} includes ${items.map(i => i.title).join(', ')}.`,
    };

    const order = {
      id: orderId,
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
    this._persist();
    return order;
  }

  /**
   * Creates a pending order for paid Stripe Checkout items. Entitlements and
   * download tokens are ONLY minted once `fulfillOrder()` is called from a
   * verified Stripe webhook.
   */
  createPendingStripeOrder({ itemIds = [], mode = 'guest', userId = null, guestEmail = '' }) {
    const uniqueIds = [...new Set(Array.isArray(itemIds) ? itemIds : [itemIds])].filter(Boolean);
    if (uniqueIds.length === 0) {
      throw new Error('At least one store item is required for checkout.');
    }
    const items = uniqueIds.map(id => {
      const item = this.catalog.get(id);
      if (!item) throw new Error(`Catalog item not found: ${id}`);
      return item;
    });
    const isAccount = mode === 'account' && userId && this.users.has(userId);
    const user = isAccount ? this.users.get(userId) : null;
    const cleanGuestEmail = String(guestEmail || '')
      .trim()
      .toLowerCase();
    if (!isAccount && (!cleanGuestEmail || !cleanGuestEmail.includes('@'))) {
      throw new Error('A valid email address is required for your receipt and download links.');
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
    this._persist();
    return { order, items };
  }

  /**
   * Marks a pending Stripe order as paid (idempotent) and issues signed
   * 24-hour download tokens + account entitlements.
   */
  fulfillOrder(orderId, stripeMeta = {}) {
    const order = this.orders.get(orderId);
    if (!order) return null;
    if (order.status === 'paid' && order.downloadLinks?.length > 0) {
      return order;
    }
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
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
        expiresAt,
        createdAt: now,
      };
      this.downloadTokens.set(token, tokenRecord);
      return {
        itemId: line.id,
        title: line.title,
        format: line.format,
        token,
        expiresAt,
        url: `/api/downloads/${token}`,
      };
    });
    if (order.userId && this.users.has(order.userId)) {
      const user = this.users.get(order.userId);
      const owned = new Set(user.purchasedItemIds || []);
      for (const line of order.items) owned.add(line.id);
      user.purchasedItemIds = [...owned];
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
      sentAt: now,
      deliveryMode: order.userId ? 'account-and-email' : 'guest-email',
      totalCents: order.totalCents,
      downloadLinks,
      previewText: `Thank you for supporting PixoSpritz! Order ${order.id} includes ${order.items.map(i => i.title).join(', ')}.`,
    };
    this._persist();
    return order;
  }

  resolveDownloadToken(token) {
    const record = this.downloadTokens.get(token);
    if (!record) return null;
    if (record.expiresAt && Date.parse(record.expiresAt) < Date.now()) {
      return null;
    }
    record.downloadsUsed += 1;
    const item = this.catalog.get(record.itemId);
    if (item) item.downloads = (item.downloads || 0) + 1;
    this._persist();
    return {
      ...record,
      item: item
        ? {
            id: item.id,
            title: item.title,
            format: item.format,
            manifestUrl: item.manifestUrl || null,
          }
        : null,
    };
  }

  getCreatorDashboard(userId) {
    const user = this.users.get(userId);
    if (!user) throw new Error('Account not found.');
    const listings = [...this.catalog.values()].filter(i => i.creatorId === userId);
    const orders = [...this.orders.values()].filter(o => o.userId === userId);
    const purchasedItems = (user.purchasedItemIds || [])
      .map(id => this.catalog.get(id))
      .filter(Boolean)
      .map(item => {
        const existingToken = [...this.downloadTokens.values()].find(
          t => t.ownerUserId === userId && t.itemId === item.id
        );
        return {
          ...item,
          redownloadUrl: existingToken
            ? `/api/downloads/${existingToken.token}`
            : item.downloadPath,
        };
      });

    const totalRevenueCents = [...this.orders.values()].reduce((sum, order) => {
      for (const line of order.items) {
        const item = this.catalog.get(line.id);
        if (item && item.creatorId === userId) sum += line.priceCents || 0;
      }
      return sum;
    }, 0);

    return {
      profile: this._sanitizeUser(user),
      listings,
      orders,
      purchasedItems,
      stats: {
        listingCount: listings.length,
        totalDownloads: listings.reduce((s, l) => s + (l.downloads || 0), 0),
        totalRevenueCents,
        ownedCount: purchasedItems.length,
      },
    };
  }

  listUniverses() {
    return [...this.universes.values()];
  }

  createUniverse(userId, input = {}) {
    const user = this.users.get(userId);
    if (!user) throw new Error('Creator account required to found a shared universe.');
    const name = String(input.name || '').trim();
    if (!name) throw new Error('Universe name is required.');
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
    this._persist();
    return universe;
  }

  listAnnouncements() {
    return this.announcements;
  }

  listTutorials() {
    return this.tutorials;
  }
}

export default EcosystemStore;
