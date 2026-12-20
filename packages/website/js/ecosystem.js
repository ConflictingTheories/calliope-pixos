/**
 * PixoSpritz Ecosystem Portal Client
 *
 * Powers:
 * - Homepage live cartridge showcase, featured worlds, starter packs, and release notes
 * - Game Gallery & Community Shared Universes (games.html)
 * - Asset Library with direct `.pxpack` downloads & Studio imports (store.html)
 * - Creator Portal with live `pixospritz-server` API + local static preview fallback (creator.html)
 */
(function () {
  const SESSION_KEY = 'pixospritz_account_session';
  const PREVIEW_SESSION_KEY = 'pixospritz_creator_preview_session';
  const LOCAL_STATE_KEY = 'pixospritz_ecosystem_local_v1';

  const urlParams = new URLSearchParams(window.location.search);
  const initialUniverse = urlParams.get('universe') || 'all';

  const state = {
    apiAvailable: false,
    apiBase: window.PixoSpritzConfig?.current?.apiBase || window.PIXOS_API_BASE || '/api',
    session: loadSession(),
    dashboardStats: null,
    analytics: null,
    entitlements: [],
    cloudCards: [],
    announcements: [],
    tutorials: [],
    universes: [],
    catalog: [],
    cartridgeMetaById: new Map(),
    heroSelectedId: 'game-emberfall-haven',
    assetQuery: '',
    assetCategory: 'all',
    assetUniverse: initialUniverse,
    gameQuery: '',
    gameUniverse: initialUniverse,
  };

  /**
   * Returns the current site configuration.
   */
  function site() {
    return window.PixoSpritzSite;
  }

  /**
   * Loads session.
   * @returns {Record<string, any>|null}
   */
  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.token && parsed.token !== 'local-demo-token') return parsed;
      }
      const previewRaw = localStorage.getItem(PREVIEW_SESSION_KEY);
      return previewRaw ? JSON.parse(previewRaw) : null;
    } catch {
      return null;
    }
  }

  /**
   * Saves session.
   * @param {Object} session - Session.
   * @param {{ isPreview?: boolean }} [options] - Options object.
   */
  function saveSession(session, { isPreview = false } = {}) {
    state.session = session;
    try {
      if (!session) {
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(PREVIEW_SESSION_KEY);
      } else if (isPreview || session.isPreview) {
        localStorage.setItem(PREVIEW_SESSION_KEY, JSON.stringify({ ...session, isPreview: true }));
      } else {
        localStorage.removeItem(PREVIEW_SESSION_KEY);
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      }
    } catch {
      // ignore storage quota errors
    }
  }

  /**
   * Loads local overlay.
   * @returns {Record<string, any>|{ customListings: Array<any>, purchasedIds: Array<any> }}
   */
  function loadLocalOverlay() {
    try {
      const raw = localStorage.getItem(LOCAL_STATE_KEY);
      return raw ? JSON.parse(raw) : { customListings: [], purchasedIds: [] };
    } catch {
      return { customListings: [], purchasedIds: [] };
    }
  }

  /**
   * Saves local overlay.
   * @param {Object} overlay - Overlay.
   */
  function saveLocalOverlay(overlay) {
    try {
      localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(overlay));
    } catch {
      // ignore
    }
  }

  /**
   * @param {string} path - Path.
   * @param {{ headers?: any }} [options] - Options.
   * @returns {Promise<*>}
   */
  async function apiFetch(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (state.session?.token) {
      headers.Authorization = `Bearer ${state.session.token}`;
    }
    const res = await fetch(`${state.apiBase}${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  /**
   * Loads catalog metadata.
   * @returns {Promise<void>}
   */
  async function loadCatalogMetadata() {
    try {
      const res = await fetch('catalog.json');
      if (!res.ok) return;
      const data = await res.json();
      for (const c of data.cartridges || []) {
        state.cartridgeMetaById.set(`game-${c.id}`, c);
        if (c.id === 'example-spritz') {
          state.cartridgeMetaById.set('game-elemental-trials', c);
        }
      }
    } catch {
      // optional enrichment
    }
  }

  /**
   * Loads ecosystem data.
   * @returns {Promise<void>}
   */
  async function loadEcosystemData() {
    await loadCatalogMetadata();

    try {
      const [cat, uni, ann, tut] = await Promise.all([
        apiFetch('/store/catalog'),
        apiFetch('/community/universes'),
        apiFetch('/community/announcements'),
        apiFetch('/community/tutorials'),
      ]);
      state.apiAvailable = true;
      state.catalog = cat.items || [];
      state.universes = uni.universes || [];
      state.announcements = ann.announcements || [];
      state.tutorials = tut.tutorials || [];
      await refreshDashboardFromApi();
    } catch {
      state.apiAvailable = false;
      try {
        const res = await fetch('data/ecosystem.json');
        const fallback = await res.json();
        const local = loadLocalOverlay();
        state.catalog = [...(fallback.catalog || []), ...(local.customListings || [])];
        state.universes = fallback.universes || [];
        state.announcements = fallback.announcements || [];
        state.tutorials = fallback.tutorials || [];
      } catch (err) {
        console.warn('[Ecosystem] Failed to load fallback data:', err);
      }
    }
    renderAll();
  }

  /**
   * Gets owned ids.
   * @returns {Set}
   */
  function getOwnedIds() {
    const set = new Set();
    if (state.session?.user?.purchasedItemIds) {
      state.session.user.purchasedItemIds.forEach(id => set.add(id));
    }
    const local = loadLocalOverlay();
    (local.purchasedIds || []).forEach(id => set.add(id));
    return set;
  }

  /**
   * @param {string} universeId - Universe ID.
   * @returns {{ spritzCount: number, packCount: number }}
   */
  function universeStats(universeId) {
    let spritzCount = 0;
    let packCount = 0;
    for (const item of state.catalog) {
      if (item.universeId !== universeId) continue;
      if (item.type === 'game') spritzCount += 1;
      else if (item.type === 'asset') packCount += 1;
    }
    return { spritzCount, packCount };
  }

  /* ---------- Homepage Hero Cartridge Showcase ---------- */

  /**
   * Renders hero showcase.
   */
  function renderHeroShowcase() {
    const stage = document.getElementById('heroCartridgeStage');
    if (!stage) return;

    const { esc, consolePlayUrl, studioRemixUrl, worldArtworkUrl } = site();
    const games = state.catalog.filter(i => i.type === 'game');
    const picks = [
      'game-emberfall-haven',
      'game-astral-sanctum',
      'game-verdant-sanctum',
      'game-lantern-plaza-mp',
    ]
      .map(id => games.find(g => g.id === id))
      .filter(Boolean);

    if (picks.length === 0) return;
    const active = picks.find(p => p.id === state.heroSelectedId) || picks[0];
    const meta = state.cartridgeMetaById.get(active.id);
    const shortTitle = name => name.split('—')[0].split('(')[0].trim();

    stage.innerHTML = `
      <div class="cartridge-stage__bar">
        <span class="cartridge-stage__dots" aria-hidden="true">
          <span class="cartridge-stage__dot cartridge-stage__dot--ember"></span>
          <span class="cartridge-stage__dot cartridge-stage__dot--gold"></span>
          <span class="cartridge-stage__dot cartridge-stage__dot--teal"></span>
        </span>
        <span>SPRITZ // ${esc((active.id || '').replace(/^game-/, '').toUpperCase())}.PXZ</span>
      </div>
      <div class="cartridge-stage__cover">
        <img src="${esc(worldArtworkUrl(active))}" alt="${esc(active.title)} 2.5HD diorama showcase">
        <div class="cartridge-stage__cover-badges">
          <span class="badge badge--ember">${esc(active.previewBadge || active.category)}</span>
          <span class="badge">${esc(active.format || '.pxz')}</span>
        </div>
      </div>
      <div class="cartridge-stage__body">
        <div class="cartridge-stage__info">
          <h2 class="cartridge-stage__name">${esc(active.title)}</h2>
          <p class="cartridge-stage__desc">${esc(active.description)}</p>
          <div class="cartridge-stage__specs">
            ${meta ? `<span>${Number(meta.zones) || 0} zones</span>` : ''}
            ${meta ? `<span>${Number(meta.uncompressedMB) || 0} MB</span>` : ''}
            ${meta?.modes?.length ? `<span>modes: ${esc(meta.modes.join(', '))}</span>` : ''}
          </div>
          <div class="cartridge-stage__actions">
            <a class="btn btn-primary btn-sm" href="${esc(consolePlayUrl(active))}" target="_blank" rel="noopener">
              Play in Console
            </a>
            <a class="btn btn-secondary btn-sm" href="${esc(studioRemixUrl(active))}" target="_blank" rel="noopener">
              Remix in Studio
            </a>
          </div>
        </div>
        <div class="cartridge-switcher" role="tablist" aria-label="Featured cartridges">
          ${picks
            .map(
              p => `
            <button type="button"
                    class="cartridge-switcher__btn ${p.id === active.id ? 'is-active' : ''}"
                    data-hero-pick="${esc(p.id)}"
                    role="tab"
                    aria-selected="${p.id === active.id}">
              <img src="${esc(worldArtworkUrl(p))}" alt="">
              <span>${esc(shortTitle(p.title))}</span>
            </button>`
            )
            .join('')}
        </div>
      </div>`;

    stage.querySelectorAll('[data-hero-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.heroSelectedId = btn.getAttribute('data-hero-pick');
        renderHeroShowcase();
      });
    });
  }

  /* ---------- Shared Card Builders ---------- */

  /**
   * Builds game card.
   * @param {{ universeId?: string, id?: string, featured?: any, title?: string, [key: string]: any }} item - Item.
   * @returns {string}
   */
  function buildGameCard(item) {
    const { esc, formatPrice, consolePlayUrl, studioRemixUrl, resolveSitePath, worldArtworkUrl } =
      site();
    const uni = state.universes.find(u => u.id === item.universeId);
    const meta = state.cartridgeMetaById.get(item.id);

    return `
      <article class="catalog-card ${item.featured ? 'catalog-card--featured' : ''}">
        <div class="catalog-card__cover">
          <img src="${esc(worldArtworkUrl(item))}" alt="${esc(item.title)} 2.5HD artwork" loading="lazy">
          <div class="catalog-card__cover-badges">
            <span class="badge ${item.featured ? 'badge--ember' : 'badge--teal'}">${esc(item.previewBadge || item.category)}</span>
            <span class="badge">${esc(formatPrice(item.priceCents))}</span>
          </div>
        </div>
        <div class="catalog-card__body">
          <div class="catalog-card__head">
            <h3 class="catalog-card__title"><a href="games/${encodeURIComponent(String(item.id || '').toLowerCase())}/" class="catalog-card__title-link">${esc(item.title)}</a></h3>
            <p class="catalog-card__byline">
              ${esc(item.creatorName)}${uni ? ` · ${esc(uni.name)}` : ''}${meta ? ` · ${meta.zones} zones` : ''}
            </p>
          </div>
          <p class="catalog-card__desc">${esc(item.description)}</p>
          <div class="tag-row">
            ${(item.tags || [])
              .slice(0, 3)
              .map(t => `<span class="tag">${esc(t)}</span>`)
              .join('')}
          </div>
          <div class="catalog-card__actions">
            ${
              item.pxzUrl || item.manifestUrl
                ? `<a class="btn btn-primary btn-sm" href="${esc(consolePlayUrl(item))}" target="_blank" rel="noopener">
              Play in Console
            </a>
            <a class="btn btn-secondary btn-sm" href="${esc(studioRemixUrl(item))}" target="_blank" rel="noopener">
              Remix in Studio
            </a>`
                : '<span class="badge">Local Preview Only</span>'
            }
            ${
              item.downloadPath
                ? `<a class="btn btn-ghost btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>.pxz</a>`
                : ''
            }
          </div>
        </div>
      </article>`;
  }

  /**
   * Builds asset card.
   * @param {{ universeId?: string, title?: string, category?: any, priceCents?: any, [key: string]: any }} item - Item.
   * @returns {string}
   */
  function buildAssetCard(item) {
    const { esc, formatPrice, resolveSitePath, studioPackImportUrl, packArtworkUrl } = site();
    const uni = state.universes.find(u => u.id === item.universeId);
    const priceBadge =
      item.pricingMode === 'pwyw'
        ? `PWYW${item.suggestedPriceCents ? ` · Suggested ${formatPrice(item.suggestedPriceCents)}` : ''}`
        : formatPrice(item.priceCents);
    const canCheckout =
      state.apiAvailable && (item.pricingMode === 'pwyw' || Number(item.priceCents) > 0);

    return `
      <article class="catalog-card">
        <div class="catalog-card__cover">
          <img src="${esc(packArtworkUrl(item))}" alt="${esc(item.title)} pack preview" loading="lazy">
          <div class="catalog-card__cover-badges">
            <span class="badge badge--teal">${esc(item.category)}</span>
            <span class="badge badge--gold">${esc(priceBadge)}</span>
          </div>
        </div>
        <div class="catalog-card__body">
          <div class="catalog-card__head">
            <h3 class="catalog-card__title"><a href="store/${encodeURIComponent(String(item.id || '').toLowerCase())}/" class="catalog-card__title-link">${esc(item.title)}</a></h3>
            <p class="catalog-card__byline">
              ${esc(item.creatorName)} · <code>${esc(item.format || '.pxpack')}</code>${item.version ? ` · v${esc(item.version)}` : ''}${uni ? ` · ${esc(uni.name)}` : ''}
            </p>
          </div>
          <p class="catalog-card__desc">${esc(item.description)}</p>
          <div class="tag-row">
            ${(item.tags || [])
              .slice(0, 3)
              .map(t => `<span class="tag">${esc(t)}</span>`)
              .join('')}
          </div>
          <div class="catalog-card__actions">
            ${
              canCheckout
                ? `<button type="button" class="btn btn-primary btn-sm" data-checkout-item="${esc(item.id)}">${item.pricingMode === 'pwyw' ? 'Support / Claim' : `Buy ${esc(formatPrice(item.priceCents))}`}</button>`
                : ''
            }
            ${
              item.format === '.pxpack' && item.downloadPath
                ? `<a class="btn btn-teal btn-sm" href="${esc(studioPackImportUrl(item.downloadPath))}" target="_blank" rel="noopener">
                    Import in Studio
                  </a>`
                : ''
            }
            ${
              item.downloadPath
                ? `<a class="btn btn-secondary btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>
              Download ${esc(item.format || '.pxpack')}
            </a>`
                : ''
            }
          </div>
        </div>
      </article>`;
  }

  /* ---------- Homepage Featured Grids ---------- */

  /**
   * Renders home previews.
   */
  function renderHomePreviews() {
    const homeGames = document.getElementById('homeFeaturedGames');
    if (homeGames) {
      const allGames = state.catalog.filter(i => i.type === 'game');
      const featured = allGames.filter(i => i.featured);
      const picks = (featured.length >= 4 ? featured : allGames).slice(0, 6);
      homeGames.innerHTML = picks.map(buildGameCard).join('');
    }

    // Keep catalog counts on the homepage dynamic so they never rot.
    const gameCount = state.catalog.filter(i => i.type === 'game').length;
    const packCount = state.catalog.filter(i => i.type === 'asset').length;
    document.querySelectorAll('[data-home-game-count]').forEach(el => {
      el.textContent = String(gameCount);
    });
    document.querySelectorAll('[data-home-pack-count]').forEach(el => {
      el.textContent = String(packCount);
    });
    const gameCtaSection = document.getElementById('homeGameSectionCta');
    if (gameCtaSection) gameCtaSection.textContent = `All ${gameCount} Cartridges →`;
    const packCta = document.getElementById('homePackCtaLabel');
    if (packCta) packCta.textContent = `All ${packCount} Kits →`;

    const homePacks = document.getElementById('homeFeaturedPacks');
    if (homePacks) {
      const allPacks = state.catalog.filter(i => i.type === 'asset');
      const featuredPacks = allPacks.filter(i => i.featured);
      const picks = (featuredPacks.length >= 4 ? featuredPacks : allPacks).slice(0, 6);
      homePacks.innerHTML = picks.map(buildAssetCard).join('');
    }
  }

  /**
   * Renders announcements.
   */
  function renderAnnouncements() {
    const el = document.getElementById('announcementsGrid');
    if (!el) return;
    const { esc } = site();
    el.innerHTML = state.announcements
      .map(
        a => `
      <article class="info-card">
        <div class="info-card__meta">
          <span class="badge badge--ember">${esc(a.tag)}</span>
          <span>${esc(a.date)}</span>
        </div>
        <h3>${esc(a.title)}</h3>
        <p>${esc(a.summary)}</p>
      </article>`
      )
      .join('');
  }

  /**
   * Renders tutorials.
   */
  function safeLinkHref(rawHref) {
    const href = String(rawHref || '').trim();
    if (!href || /^(?:javascript|data|vbscript):/i.test(href)) return '#';
    return href;
  }

  function renderTutorials() {
    const el = document.getElementById('tutorialsGrid');
    if (!el) return;
    const { esc } = site();
    el.innerHTML = state.tutorials
      .map(
        t => `
      <article class="info-card">
        <div class="info-card__meta">
          <span class="badge badge--teal">${esc(t.level)}</span>
          <span>${esc(t.duration)} · ${esc(t.category)}</span>
        </div>
        <h3>${esc(t.title)}</h3>
        <p>${esc(t.summary)}</p>
        <a href="${esc(safeLinkHref(t.href))}" class="text-link">Read walkthrough →</a>
      </article>`
      )
      .join('');
  }

  /* ---------- Universes ---------- */

  /**
   * Renders universes.
   */
  function renderUniverses() {
    const el = document.getElementById('universesGrid');
    if (el) {
      const { esc } = site();
      el.innerHTML = state.universes
        .map(u => {
          const stats = universeStats(u.id);
          return `
        <article class="universe-card">
          <div class="universe-card__meta">
            <span class="badge badge--gold">${esc(u.license)}</span>
            <span class="badge">Curator: ${esc(u.curator)}</span>
          </div>
          <h3>${esc(u.name)}</h3>
          <p>${esc(u.tagline)}</p>
          <div class="tag-row">
            ${(u.tags || []).map(tag => `<span class="tag">${esc(tag)}</span>`).join('')}
          </div>
          <div class="universe-card__stats">
            <span>${stats.spritzCount} playable ${stats.spritzCount === 1 ? 'world' : 'worlds'}</span>
            <span>${stats.packCount} starter ${stats.packCount === 1 ? 'pack' : 'packs'}</span>
          </div>
          <div class="catalog-card__actions">
            <button type="button" class="btn btn-secondary btn-sm" data-filter-universe="${esc(u.id)}">
              Filter Worlds
            </button>
            <a class="btn btn-ghost btn-sm" href="store.html?universe=${encodeURIComponent(u.id)}">
              Universe Packs →
            </a>
          </div>
        </article>`;
        })
        .join('');

      el.querySelectorAll('[data-filter-universe]').forEach(btn => {
        btn.addEventListener('click', () => {
          const uid = btn.getAttribute('data-filter-universe');
          state.gameUniverse = uid;
          syncGameUniversePills();
          renderGameStore();
          document.getElementById('games')?.scrollIntoView({ behavior: 'smooth' });
        });
      });
    }

    // Sync universe selects across pages
    const selects = [
      document.getElementById('assetUniverseFilter'),
      document.getElementById('publishUniverse'),
    ].filter(Boolean);
    const { esc } = site();
    for (const sel of selects) {
      const isFilter = sel.id === 'assetUniverseFilter';
      const targetVal = isFilter ? state.assetUniverse : sel.value;
      sel.innerHTML =
        (isFilter
          ? '<option value="all">All Shared Universes</option>'
          : '<option value="">Standalone (No Universe)</option>') +
        state.universes.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('');
      if (targetVal) sel.value = targetVal;
    }

    syncGameUniversePills();
  }

  /**
   * Synchronizes game universe pills.
   */
  function syncGameUniversePills() {
    const pillsEl = document.getElementById('gameUniversePills');
    if (!pillsEl) return;
    const { esc } = site();
    const options = [{ id: 'all', name: 'All Worlds' }, ...state.universes];
    pillsEl.innerHTML = options
      .map(
        opt => `
      <button type="button"
              class="filter-pill ${state.gameUniverse === opt.id ? 'is-active' : ''}"
              data-universe-pill="${esc(opt.id)}">
        ${esc(opt.name)}
      </button>`
      )
      .join('');

    pillsEl.querySelectorAll('[data-universe-pill]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.gameUniverse = btn.getAttribute('data-universe-pill');
        syncGameUniversePills();
        renderGameStore();
      });
    });
  }

  /* ---------- Asset Library & Game Gallery ---------- */

  /**
   * Renders asset store.
   */
  function renderAssetStore() {
    const el = document.getElementById('assetStoreGrid');
    if (!el) return;

    const q = state.assetQuery.trim().toLowerCase();
    const assets = state.catalog.filter(item => {
      if (item.type !== 'asset') return false;
      if (state.assetCategory !== 'all' && item.category !== state.assetCategory) return false;
      if (state.assetUniverse !== 'all' && item.universeId !== state.assetUniverse) return false;
      if (q) {
        const hay =
          `${item.title} ${item.description} ${item.category} ${item.creatorName} ${(item.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const countEl = document.getElementById('assetResultCount');
    if (countEl) {
      countEl.textContent = `${assets.length} ${assets.length === 1 ? 'pack' : 'packs'}`;
    }

    if (assets.length === 0) {
      el.innerHTML =
        '<div class="empty-state">No asset packs match that filter. Try clearing your search or selecting another category.</div>';
      return;
    }

    el.innerHTML = assets.map(buildAssetCard).join('');
  }

  /**
   * Renders game store.
   */
  function renderGameStore() {
    const el = document.getElementById('gameStoreGrid');
    if (!el) return;

    const q = state.gameQuery.trim().toLowerCase();
    const games = state.catalog.filter(item => {
      if (item.type !== 'game') return false;
      if (state.gameUniverse !== 'all' && item.universeId !== state.gameUniverse) return false;
      if (q) {
        const hay =
          `${item.title} ${item.description} ${item.category} ${item.creatorName} ${(item.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const countEl = document.getElementById('gameResultCount');
    if (countEl) {
      countEl.textContent = `${games.length} playable ${games.length === 1 ? 'world' : 'worlds'}`;
    }

    if (games.length === 0) {
      el.innerHTML =
        '<div class="empty-state">No worlds match that search. Try clearing your query or switching to All Worlds.</div>';
      return;
    }

    el.innerHTML = games.map(buildGameCard).join('');
  }

  /* ---------- Creator Portal ---------- */

  /**
   * Renders creator dashboard.
   */
  function renderCreatorDashboard() {
    const navAccountBtn = document.getElementById('navAccountLink');
    if (navAccountBtn) {
      navAccountBtn.textContent = state.session?.user
        ? `@${state.session.user.username || state.session.user.displayName}`
        : 'Creator Portal';
    }

    const authBox = document.getElementById('creatorAuthView');
    const dashBox = document.getElementById('creatorDashboardView');
    if (!authBox || !dashBox) return;

    if (!state.session?.user) {
      authBox.style.display = 'grid';
      dashBox.style.display = 'none';
      return;
    }

    const { esc, formatPrice, consolePlayUrl, resolveSitePath } = site();
    const user = state.session.user;
    authBox.style.display = 'none';
    dashBox.style.display = 'block';

    const greeting = document.getElementById('creatorGreeting');
    if (greeting) {
      greeting.innerHTML = `Signed in as <strong>${esc(user.displayName)}</strong> (${esc(user.email)})${
        user.studioName ? ` · <strong>${esc(user.studioName)}</strong>` : ''
      } <span class="badge badge--teal">${state.apiAvailable ? 'Live Server' : 'Local Preview'}</span>`;
    }

    const profileDisplay = document.getElementById('profileDisplayName');
    const profileStudio = document.getElementById('profileStudioName');
    const profileBio = document.getElementById('profileBio');
    if (profileDisplay) profileDisplay.value = user.displayName || '';
    if (profileStudio) profileStudio.value = user.studioName || '';
    if (profileBio) profileBio.value = user.bio || '';

    const verifyBanner = document.getElementById('creatorVerifyBanner');
    if (verifyBanner) {
      verifyBanner.style.display =
        state.apiAvailable && !state.session?.isPreview && user.emailVerified === false
          ? 'flex'
          : 'none';
    }

    const statsEl = document.getElementById('creatorStatsBar');
    if (statsEl) {
      const s = state.analytics?.totals || state.dashboardStats;
      if (s) {
        const netDollars = ((s.netCreatorRevenueCents || 0) / 100).toFixed(2);
        const grossDollars = ((s.totalRevenueCents || 0) / 100).toFixed(2);
        const pwywDollars = ((s.pwywRevenueCents || 0) / 100).toFixed(2);
        const splitLabel = s.platformFeeBps
          ? `${Math.round((10000 - s.platformFeeBps) / 100)}/${Math.round(s.platformFeeBps / 100)} split`
          : '100% free gallery';
        statsEl.innerHTML =
          `<span class="badge">${Number(s.listingCount) || 0} listings</span>` +
          `<span class="badge">${Number(s.totalDownloads) || 0} downloads</span>` +
          `<span class="badge">${Number(s.totalEntitlements) || 0} owners</span>` +
          `<span class="badge">${Number(s.totalRemixes) || 0} remixes</span>` +
          `<span class="badge badge--teal">${esc(netDollars)} net (${esc(grossDollars)} gross · ${esc(splitLabel)})</span>` +
          (Number(s.pwywRevenueCents) > 0
            ? `<span class="badge badge--gold">${esc(pwywDollars)} PWYW tips</span>`
            : '');
      } else {
        statsEl.innerHTML = '';
      }
    }

    const analyticsById = new Map((state.analytics?.items || []).map(i => [i.id, i]));
    const myListings = state.catalog.filter(
      i => i.creatorId === user.id || i.creatorName === (user.studioName || user.displayName)
    );
    const listingsEl = document.getElementById('creatorListingsList');
    if (listingsEl) {
      listingsEl.innerHTML =
        myListings.length === 0
          ? '<p class="section-lead" style="font-size:0.88rem;">No published worlds yet. Use the form to stage your first .pxz release.</p>'
          : myListings
              .map(l => {
                const stat = analyticsById.get(l.id);
                const priceLabel =
                  l.pricingMode === 'pwyw'
                    ? `PWYW (min ${formatPrice(l.minPriceCents || 0)})`
                    : formatPrice(l.priceCents);
                return `
            <div class="list-row" data-listing-id="${esc(l.id)}">
              <div>
                <strong>${esc(l.title)}</strong>
                <span style="color:var(--text-muted);"> · v${esc(l.version || '1.0.0')} · ${esc(l.format || '.pxz')} · ${esc(priceLabel)}</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <span class="badge">${stat?.downloads ?? l.downloadCount ?? l.downloads ?? 0} downloads</span>
                ${stat ? `<span class="badge">${stat.entitlements || 0} owners</span>` : ''}
                ${
                  state.apiAvailable && state.session?.token && !state.session?.isPreview
                    ? `<button type="button" class="btn btn-ghost btn-xs" data-new-release="${esc(l.id)}">New Release</button>`
                    : ''
                }
                <button type="button" class="btn btn-ghost btn-xs" data-edit-listing="${esc(l.id)}">Edit</button>
                <button type="button" class="btn btn-ghost btn-xs" data-delete-listing="${esc(l.id)}">Delete</button>
              </div>
            </div>`;
              })
              .join('');
    }

    const ownedIds = getOwnedIds();
    const entitlementItems = (state.entitlements || []).map(e => ({
      id: e.itemId,
      title: e.title,
      format: e.format,
      version: e.version,
      creatorName: e.creatorName,
      type: e.type,
      source: e.source,
      downloadPath: state.catalog.find(c => c.id === e.itemId)?.downloadPath || null,
    }));
    const entIdSet = new Set(entitlementItems.map(i => i.id));
    const ownedItems = [
      ...entitlementItems,
      ...state.catalog.filter(i => ownedIds.has(i.id) && !entIdSet.has(i.id)),
    ];
    const purchasesEl = document.getElementById('creatorPurchasesList');
    if (purchasesEl) {
      purchasesEl.innerHTML =
        ownedItems.length === 0
          ? '<p class="section-lead" style="font-size:0.88rem;">All starter packs and worlds are freely downloadable from the Asset Library and Game Gallery.</p>'
          : ownedItems
              .map(
                item => `
            <div class="list-row">
              <div>
                <strong>${esc(item.title)}</strong>
                <span style="color:var(--text-muted);"> · ${esc(item.format || '.pxz')}${item.version ? ` · v${esc(item.version)}` : ''} · ${esc(item.creatorName || '')}</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${
                  item.type === 'game' && (item.pxzUrl || item.manifestUrl)
                    ? `<a class="btn btn-primary btn-xs" href="${esc(consolePlayUrl(item))}" target="_blank" rel="noopener">Play</a>`
                    : ''
                }
                ${
                  item.downloadPath
                    ? `<a class="btn btn-secondary btn-xs" href="${esc(resolveSitePath(item.downloadPath))}" download>Download</a>`
                    : ''
                }
                ${
                  state.apiAvailable && state.session?.token && !state.session?.isPreview
                    ? `<button type="button" class="btn btn-ghost btn-xs" data-refresh-token="${esc(item.id)}">Refresh Link</button>`
                    : ''
                }
              </div>
            </div>`
              )
              .join('');
    }

    const cardsEl = document.getElementById('creatorCloudCardsList');
    if (cardsEl) {
      if (!state.apiAvailable || !state.session?.token || state.session?.isPreview) {
        cardsEl.innerHTML =
          '<p class="section-lead" style="font-size:0.86rem;">Connect to a live PixoSpritz server to manage cloud-synced .pxa Memory Cards.</p>';
      } else if (!state.cloudCards.length) {
        cardsEl.innerHTML =
          '<p class="section-lead" style="font-size:0.86rem;">No cloud Memory Cards synced yet. Push your .pxa card from PixoSpritz Console.</p>';
      } else {
        cardsEl.innerHTML = state.cloudCards
          .map(
            c => `
            <div class="list-row" data-cloud-card-id="${esc(c.cardId)}">
              <div>
                <strong>${esc(c.name || c.cardId)}</strong>
                <span style="color:var(--text-muted);"> · ${Number(c.avatarCount) || 0} avatars · ${Number(c.saveCount) || 0} saves · ${Math.max(1, Math.round((Number(c.bytes) || 0) / 1024))} KB</span>
              </div>
              <button type="button" class="btn btn-ghost btn-xs" data-delete-cloud-card="${esc(c.cardId)}">Delete</button>
            </div>`
          )
          .join('');
      }
    }
  }

  /**
   * Renders all.
   */
  function renderAll() {
    renderHeroShowcase();
    renderHomePreviews();
    renderAnnouncements();
    renderTutorials();
    renderUniverses();
    renderAssetStore();
    renderGameStore();
    renderCreatorDashboard();
  }

  /**
   * Wires events.
   */
  function wireEvents() {
    document.getElementById('assetSearchInput')?.addEventListener('input', e => {
      state.assetQuery = e.target.value;
      renderAssetStore();
    });

    document.getElementById('assetCategoryFilter')?.addEventListener('change', e => {
      state.assetCategory = e.target.value;
      renderAssetStore();
    });

    document.getElementById('assetUniverseFilter')?.addEventListener('change', e => {
      state.assetUniverse = e.target.value;
      renderAssetStore();
    });

    document.getElementById('gameSearchInput')?.addEventListener('input', e => {
      state.gameQuery = e.target.value;
      renderGameStore();
    });

    document.getElementById('creatorLoginForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const email = (document.getElementById('loginEmail')?.value || '').trim();
      const password = document.getElementById('loginPassword')?.value || '';
      const statusEl = document.getElementById('creatorLoginStatus');
      if (statusEl) statusEl.textContent = '';

      try {
        if (!email || password.length < 6) {
          throw new Error('Enter your email/username and password (min 6 chars).');
        }
        const resp = await fetch(`${state.apiBase}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.user) {
          state.apiAvailable = true;
          saveSession({ user: data.user, token: data.token });
          renderAll();
          return;
        }
        if (resp.status === 401) {
          throw new Error(data.error || 'Invalid email/username or password.');
        }
        throw new Error('SERVER_UNAVAILABLE');
      } catch (err) {
        if (err.message === 'SERVER_UNAVAILABLE' || err instanceof TypeError) {
          if (statusEl) {
            statusEl.textContent =
              'No live account server detected in this static preview. Use the local demo dashboard button below.';
          }
          return;
        }
        if (statusEl) statusEl.textContent = err.message;
      }
    });

    document.getElementById('demoCreatorLoginBtn')?.addEventListener('click', async () => {
      const demoUser = {
        id: 'creator-demo',
        email: 'creator@pixospritz.dev',
        username: 'lanternkeeper',
        displayName: 'Lantern Keeper',
        studioName: 'Emberfall Workshop',
        bio: 'Local preview session — connect pixospritz-server for persistent accounts.',
        role: 'creator',
        verifiedCreator: true,
        purchasedItemIds: [],
      };
      if (state.apiAvailable) {
        try {
          const res = await apiFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'creator@pixospritz.dev', password: 'pixospritz' }),
          });
          saveSession({ user: res.user, token: res.token });
        } catch {
          saveSession({ user: demoUser, token: null, isPreview: true }, { isPreview: true });
        }
      } else {
        saveSession({ user: demoUser, token: null, isPreview: true }, { isPreview: true });
      }
      await refreshDashboardFromApi();
      renderAll();
    });

    document.getElementById('creatorRegisterForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const email = document.getElementById('regEmail')?.value || '';
      const password = document.getElementById('regPassword')?.value || '';
      const displayName = document.getElementById('regDisplayName')?.value || '';
      const studioName = document.getElementById('regStudioName')?.value || '';
      const statusEl = document.getElementById('creatorAuthStatus');
      try {
        if (!state.apiAvailable) {
          throw new Error(
            'Account registration requires a connected pixospritz-server. Use the local demo dashboard to preview.'
          );
        }
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, displayName, studioName }),
        });
        saveSession({ user: res.user, token: res.token });
        if (statusEl) statusEl.textContent = '';
        renderAll();
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message;
      }
    });

    document.getElementById('creatorLogoutBtn')?.addEventListener('click', async () => {
      if (state.apiAvailable && state.session?.token && !state.session?.isPreview) {
        await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
      }
      saveSession(null);
      renderAll();
    });

    document.getElementById('creatorProfileForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      if (!state.session?.user) return;
      const patch = {
        displayName:
          document.getElementById('profileDisplayName')?.value || state.session.user.displayName,
        studioName: document.getElementById('profileStudioName')?.value || '',
        bio: document.getElementById('profileBio')?.value || '',
      };
      if (state.apiAvailable) {
        try {
          const res = await apiFetch('/creator/profile', {
            method: 'PUT',
            body: JSON.stringify(patch),
          });
          state.session.user = res.profile;
        } catch {
          Object.assign(state.session.user, patch);
        }
      } else {
        Object.assign(state.session.user, patch);
      }
      saveSession(state.session);
      renderCreatorDashboard();
      const status = document.getElementById('profileSaveStatus');
      if (status) status.textContent = 'Profile saved.';
    });

    document.getElementById('publishPricingMode')?.addEventListener('change', e => {
      const fields = document.getElementById('publishPricingFields');
      if (fields) fields.style.display = e.target.value === 'free' ? 'none' : 'flex';
    });

    document.getElementById('creatorPublishForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      if (!state.session?.user) return;
      const statusEl = document.getElementById('publishStatus');
      if (statusEl) statusEl.textContent = '';
      const pricingMode = document.getElementById('publishPricingMode')?.value || 'free';
      const priceCents = Math.max(
        0,
        Math.round((Number(document.getElementById('publishPriceDollars')?.value) || 0) * 100)
      );
      const suggestedPriceCents = Math.max(
        priceCents,
        Math.round((Number(document.getElementById('publishSuggestedDollars')?.value) || 0) * 100)
      );
      const payload = {
        type: 'game',
        title: document.getElementById('publishTitle')?.value || '',
        category: document.getElementById('publishCategory')?.value || 'Adventure Spritz',
        pricingMode,
        priceCents: pricingMode === 'free' ? 0 : priceCents,
        minPriceCents: pricingMode === 'pwyw' ? priceCents : 0,
        suggestedPriceCents: pricingMode === 'pwyw' ? suggestedPriceCents : 0,
        version: (document.getElementById('publishVersion')?.value || '1.0.0').trim() || '1.0.0',
        changelog: (document.getElementById('publishChangelog')?.value || '').trim(),
        universeId: document.getElementById('publishUniverse')?.value || null,
        tags: document.getElementById('publishTags')?.value || 'Community, PixoSpritz',
        description: document.getElementById('publishDesc')?.value || '',
      };
      if (!payload.title.trim()) return;
      const pxzFile = document.getElementById('publishPxzFile')?.files?.[0] || null;

      let created = null;
      if (state.apiAvailable && state.session?.token) {
        try {
          if (pxzFile) {
            const form = new FormData();
            const tags = String(payload.tags)
              .split(',')
              .map(s => s.trim())
              .filter(Boolean);
            form.set('metadata', JSON.stringify({ ...payload, tags }));
            form.set('archive', pxzFile, pxzFile.name);
            const uploadRes = await fetch(`${state.apiBase}/catalog`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${state.session.token}` },
              body: form,
            });
            const res = await uploadRes.json().catch(() => ({}));
            if (!uploadRes.ok) throw new Error(res.error || `Upload failed (${uploadRes.status})`);
            created = res.listing || res.item;
            if (statusEl) statusEl.textContent = `Uploaded ${pxzFile.name} (v${payload.version}).`;
          } else {
            const res = await apiFetch('/creator/listings', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            created = res.listing;
            if (statusEl) statusEl.textContent = `Published v${payload.version} to Game Gallery.`;
          }
        } catch (err) {
          if (statusEl) statusEl.textContent = err.message || 'Upload failed.';
          return;
        }
      }
      if (!created) {
        created = {
          id: `game-${Date.now().toString(36)}`,
          ...payload,
          creatorId: state.session.user.id,
          creatorName: state.session.user.studioName || state.session.user.displayName,
          format: '.pxz',
          packageKind: 'spritz',
          featured: false,
          tags: payload.tags
            .split(',')
            .map(s => s.trim())
            .filter(Boolean),
          manifestUrl: null,
          pxzUrl: pxzFile ? URL.createObjectURL(pxzFile) : null,
          downloadPath: null,
          previewBadge: 'Local Preview',
          isLocalPreview: true,
          downloads: 0,
        };
        const local = loadLocalOverlay();
        local.customListings = [...(local.customListings || []), created];
        saveLocalOverlay(local);
        if (statusEl) statusEl.textContent = 'Saved local preview listing in this browser.';
      }

      state.catalog.unshift(created);
      e.target.reset();
      const pricingFields = document.getElementById('publishPricingFields');
      if (pricingFields) pricingFields.style.display = 'none';
      await refreshDashboardFromApi();
      renderAll();
    });

    /**
     * Renders an accessible in-page modal dialog (replaces native prompt/confirm/alert).
     * @param {{ title: string, message?: string, mode?: 'alert'|'confirm'|'prompt', initialValue?: string, confirmLabel?: string }} opts
     * @returns {Promise<string|boolean|null>}
     */
    function showPortalDialog({
      title,
      message = '',
      mode = 'alert',
      initialValue = '',
      confirmLabel = 'Confirm',
    }) {
      return new Promise(resolve => {
        const { esc } = site();
        const overlay = document.createElement('div');
        overlay.className = 'portal-dialog-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.innerHTML = `
          <div class="portal-dialog-card">
            <h3 class="portal-dialog-title">${esc(title)}</h3>
            ${message ? `<p class="portal-dialog-message">${esc(message)}</p>` : ''}
            ${mode === 'prompt' ? `<input type="text" data-dialog-input value="${esc(initialValue)}" class="input portal-dialog-input" />` : ''}
            <div class="portal-dialog-actions">
              ${mode !== 'alert' ? '<button type="button" class="btn btn-ghost btn-sm" data-dialog-cancel>Cancel</button>' : ''}
              <button type="button" class="btn btn-primary btn-sm" data-dialog-ok>${esc(mode === 'alert' ? 'OK' : confirmLabel)}</button>
            </div>
          </div>`;
        const close = val => {
          document.removeEventListener('keydown', onKey);
          overlay.remove();
          resolve(val);
        };
        const onKey = ev => {
          if (ev.key === 'Escape') close(mode === 'prompt' ? null : false);
        };
        document.addEventListener('keydown', onKey);
        overlay.addEventListener('click', ev => {
          if (ev.target === overlay) close(mode === 'prompt' ? null : false);
        });
        overlay
          .querySelector('[data-dialog-cancel]')
          ?.addEventListener('click', () => close(mode === 'prompt' ? null : false));
        overlay.querySelector('[data-dialog-ok]')?.addEventListener('click', () => {
          if (mode === 'prompt') {
            close(overlay.querySelector('[data-dialog-input]')?.value ?? '');
          } else {
            close(true);
          }
        });
        document.body.appendChild(overlay);
        const input = overlay.querySelector('[data-dialog-input]');
        if (input) {
          input.focus();
          input.select();
        } else {
          overlay.querySelector('[data-dialog-ok]')?.focus();
        }
      });
    }

    document.getElementById('assetStoreGrid')?.addEventListener('click', async e => {
      const checkoutBtn = e.target.closest('[data-checkout-item]');
      if (!checkoutBtn || !state.apiAvailable) return;
      const id = checkoutBtn.getAttribute('data-checkout-item');
      const item = state.catalog.find(i => i.id === id);
      if (!item) return;
      const customAmounts = {};
      if (item.pricingMode === 'pwyw') {
        const minDollars = ((item.minPriceCents || 0) / 100).toFixed(2);
        const suggestedDollars = (
          (item.suggestedPriceCents || item.minPriceCents || 0) / 100
        ).toFixed(2);
        const entered = await showPortalDialog({
          title: `Support “${item.title}”`,
          message: `Pay What You Want (minimum $${minDollars}, suggested $${suggestedDollars}):`,
          mode: 'prompt',
          initialValue: suggestedDollars,
          confirmLabel: 'Continue',
        });
        if (entered === null) return;
        const cents = Math.round(Number(entered) * 100);
        if (!Number.isFinite(cents) || cents < (item.minPriceCents || 0)) {
          await showPortalDialog({
            title: 'Invalid Amount',
            message: `Please enter at least $${minDollars}.`,
          });
          return;
        }
        customAmounts[item.id] = cents;
      }
      try {
        const res = await apiFetch('/orders', {
          method: 'POST',
          body: JSON.stringify({ itemIds: [item.id], customAmounts }),
        });
        if (res.checkoutUrl && /^(?:https:\/\/|\/)/i.test(String(res.checkoutUrl).trim())) {
          window.location.href = String(res.checkoutUrl).trim();
          return;
        }
        await refreshDashboardFromApi();
        await showPortalDialog({
          title: 'Added to Your Library',
          message: `“${item.title}” is now permanently unlocked in your library.`,
        });
      } catch (err) {
        await showPortalDialog({
          title: 'Checkout Error',
          message: err.message || 'Unable to process checkout.',
        });
      }
    });

    document.getElementById('creatorListingsList')?.addEventListener('click', async e => {
      const relBtn = e.target.closest('[data-new-release]');
      const editBtn = e.target.closest('[data-edit-listing]');
      const delBtn = e.target.closest('[data-delete-listing]');
      if (relBtn) {
        const id = relBtn.getAttribute('data-new-release');
        const current = state.catalog.find(i => i.id === id);
        if (!current) return;
        const nextVersion = await showPortalDialog({
          title: `New Release for “${current.title}”`,
          message: `Current version is v${current.version || '1.0.0'}. Enter new semantic version:`,
          mode: 'prompt',
          initialValue: current.version || '1.0.1',
          confirmLabel: 'Next',
        });
        if (!nextVersion || !String(nextVersion).trim()) return;
        const changelog = await showPortalDialog({
          title: `Changelog for v${String(nextVersion).trim()}`,
          message: 'Describe what changed in this release:',
          mode: 'prompt',
          initialValue: '',
          confirmLabel: 'Publish Release',
        });
        if (changelog === null) return;
        try {
          const res = await apiFetch(`/creator/listings/${encodeURIComponent(id)}/releases`, {
            method: 'POST',
            body: JSON.stringify({
              version: String(nextVersion).trim(),
              changelog: String(changelog).trim(),
            }),
          });
          if (res.listing) Object.assign(current, res.listing);
          await refreshDashboardFromApi();
          renderAll();
        } catch (err) {
          await showPortalDialog({
            title: 'Release Failed',
            message: err.message || 'Unable to publish release.',
          });
        }
      } else if (editBtn) {
        const id = editBtn.getAttribute('data-edit-listing');
        const current = state.catalog.find(i => i.id === id);
        if (!current) return;
        const nextTitle = await showPortalDialog({
          title: 'Rename Listing',
          message: 'Enter a new title for this Game Gallery listing:',
          mode: 'prompt',
          initialValue: current.title,
          confirmLabel: 'Save Title',
        });
        if (!nextTitle || !String(nextTitle).trim()) return;
        const cleanTitle = String(nextTitle).trim();
        if (state.apiAvailable && state.session?.token && !state.session?.isPreview) {
          try {
            const res = await apiFetch(`/creator/listings/${encodeURIComponent(id)}`, {
              method: 'PUT',
              body: JSON.stringify({ title: cleanTitle }),
            });
            if (res.listing) Object.assign(current, res.listing);
          } catch (err) {
            await showPortalDialog({
              title: 'Update Failed',
              message: err.message || 'Unable to update listing.',
            });
            return;
          }
        } else {
          current.title = cleanTitle;
          const local = loadLocalOverlay();
          local.customListings = (local.customListings || []).map(item =>
            item.id === id ? { ...item, title: current.title } : item
          );
          saveLocalOverlay(local);
        }
        renderAll();
      } else if (delBtn) {
        const id = delBtn.getAttribute('data-delete-listing');
        const confirmed = await showPortalDialog({
          title: 'Delete Listing',
          message: 'Remove this listing from the Game Gallery? This cannot be undone.',
          mode: 'confirm',
          confirmLabel: 'Delete',
        });
        if (!confirmed) return;
        if (state.apiAvailable && state.session?.token && !state.session?.isPreview) {
          try {
            await apiFetch(`/creator/listings/${encodeURIComponent(id)}`, { method: 'DELETE' });
          } catch (err) {
            await showPortalDialog({
              title: 'Delete Failed',
              message: err.message || 'Unable to delete listing.',
            });
            return;
          }
        } else {
          const local = loadLocalOverlay();
          local.customListings = (local.customListings || []).filter(item => item.id !== id);
          saveLocalOverlay(local);
        }
        state.catalog = state.catalog.filter(item => item.id !== id);
        await refreshDashboardFromApi();
        renderAll();
      }
    });

    document.getElementById('creatorPurchasesList')?.addEventListener('click', async e => {
      const btn = e.target.closest('[data-refresh-token]');
      if (!btn || !state.apiAvailable || !state.session?.token) return;
      const itemId = btn.getAttribute('data-refresh-token');
      btn.disabled = true;
      try {
        const res = await apiFetch('/downloads/refresh', {
          method: 'POST',
          body: JSON.stringify({ itemId }),
        });
        if (res?.download?.fileUrl) {
          const safeHref = safeLinkHref(res.download.fileUrl);
          if (safeHref === '#') return;
          const a = document.createElement('a');
          a.href = safeHref;
          a.download = '';
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } catch (err) {
        await showPortalDialog({
          title: 'Download Link Error',
          message: err.message || 'Failed to refresh download link.',
        });
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('creatorCloudCardsList')?.addEventListener('click', async e => {
      const delBtn = e.target.closest('[data-delete-cloud-card]');
      if (!delBtn || !state.apiAvailable || !state.session?.token) return;
      const cardId = delBtn.getAttribute('data-delete-cloud-card');
      const confirmed = await showPortalDialog({
        title: 'Delete Cloud Memory Card',
        message: `Permanently delete "${cardId}" from your cloud locker?`,
        mode: 'confirm',
        confirmLabel: 'Delete Card',
      });
      if (!confirmed) return;
      try {
        await apiFetch(`/cards/${encodeURIComponent(cardId)}`, { method: 'DELETE' });
        state.cloudCards = state.cloudCards.filter(c => c.cardId !== cardId);
        renderCreatorDashboard();
      } catch (err) {
        await showPortalDialog({
          title: 'Delete Failed',
          message: err.message || 'Unable to delete cloud Memory Card.',
        });
      }
    });

    document.getElementById('creatorChangePasswordForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const statusEl = document.getElementById('passwordChangeStatus');
      if (statusEl) statusEl.textContent = '';
      if (!state.apiAvailable || !state.session?.token || state.session?.isPreview) {
        if (statusEl) statusEl.textContent = 'Live server connection required.';
        return;
      }
      const currentPassword = document.getElementById('currentPasswordInput')?.value || '';
      const newPassword = document.getElementById('newPasswordInput')?.value || '';
      try {
        const res = await apiFetch('/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        if (res?.token) {
          saveSession({ ...state.session, token: res.token });
        }
        e.target.reset();
        if (statusEl) {
          statusEl.className = 'form-status form-status--ok';
          statusEl.textContent = 'Password updated and prior sessions revoked.';
        }
      } catch (err) {
        if (statusEl) {
          statusEl.className = 'form-status';
          statusEl.textContent = err.message || 'Password update failed.';
        }
      }
    });

    document.getElementById('creatorExportDataBtn')?.addEventListener('click', async () => {
      if (!state.apiAvailable || !state.session?.token || state.session?.isPreview) {
        await showPortalDialog({
          title: 'Live Server Required',
          message: 'Account data export requires a connected PixoSpritz server.',
        });
        return;
      }
      try {
        const data = await apiFetch('/auth/export');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pixospritz-account-${state.session.user?.username || 'export'}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (err) {
        await showPortalDialog({
          title: 'Export Failed',
          message: err.message || 'Unable to export account data.',
        });
      }
    });

    document.getElementById('creatorDeleteAccountBtn')?.addEventListener('click', async () => {
      if (!state.apiAvailable || !state.session?.token || state.session?.isPreview) {
        await showPortalDialog({
          title: 'Live Server Required',
          message: 'Account deletion requires a connected PixoSpritz server.',
        });
        return;
      }
      const confirmed = await showPortalDialog({
        title: 'Delete Account Permanently',
        message:
          'This permanently deletes your profile, cloud saves, Memory Cards, and published listings. This cannot be undone.',
        mode: 'confirm',
        confirmLabel: 'Delete Forever',
      });
      if (!confirmed) return;
      try {
        await apiFetch('/auth/me', { method: 'DELETE' });
        saveSession(null);
        state.cloudCards = [];
        renderAll();
      } catch (err) {
        await showPortalDialog({
          title: 'Deletion Failed',
          message: err.message || 'Unable to delete account.',
        });
      }
    });
  }

  /**
   * Refreshes dashboard from API.
   * @returns {Promise<void>}
   */
  async function refreshDashboardFromApi() {
    if (!state.apiAvailable || !state.session?.token || state.session?.isPreview) {
      state.dashboardStats = null;
      state.analytics = null;
      state.entitlements = [];
      state.cloudCards = [];
      return;
    }
    try {
      const [dash, analyticsRes, libRes, cardsRes] = await Promise.all([
        apiFetch('/creator/dashboard'),
        apiFetch('/creator/analytics').catch(() => null),
        apiFetch('/library').catch(() => ({ entitlements: [] })),
        apiFetch('/cards').catch(() => ({ cards: [] })),
      ]);
      if (dash?.profile) {
        state.session.user = dash.profile;
        saveSession(state.session);
      }
      if (dash?.stats) {
        state.dashboardStats = dash.stats;
      }
      state.analytics = analyticsRes || null;
      state.entitlements = Array.isArray(libRes?.entitlements) ? libRes.entitlements : [];
      if (Array.isArray(dash?.purchasedItems)) {
        const seen = new Set(state.catalog.map(i => i.id));
        for (const item of dash.purchasedItems) {
          if (item?.id && !seen.has(item.id)) state.catalog.push(item);
        }
      }
      state.cloudCards = Array.isArray(cardsRes?.cards) ? cardsRes.cards : [];
    } catch {
      // ignore if dashboard unavailable
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    wireEvents();
    loadEcosystemData();
  });
})();
