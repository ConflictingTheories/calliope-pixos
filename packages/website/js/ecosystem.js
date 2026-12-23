/**
 * PixoSpritz Ecosystem Portal Client
 *
 * Powers:
 * - Homepage live cartridge showcase, featured worlds, starter packs, and release notes
 * - Game Gallery & Community Shared Universes (games.html)
 * - Asset Library with direct `.pxpack` downloads & Studio imports (store.html)
 * - Creator Portal with live `PixoSpritz Edge` API + local static preview fallback (creator.html)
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
        if (parsed?.user) return { user: parsed.user, token: null };
      }
      const previewRaw = localStorage.getItem(PREVIEW_SESSION_KEY);
      return previewRaw ? JSON.parse(previewRaw) : null;
    } catch {
      return null;
    }
  }

  /**
   * Returns true when authenticated against a live Edge API (via HttpOnly cookie or in-memory token).
   * @returns {boolean}
   */
  function isLiveSession() {
    return Boolean(state.apiAvailable && state.session?.user && !state.session?.isPreview);
  }

  /**
   * Saves session (never persists raw Bearer JWTs to localStorage; relies on HttpOnly session cookies).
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
        localStorage.setItem(SESSION_KEY, JSON.stringify({ user: session.user || null }));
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
    const res = await fetch(`${state.apiBase}${path}`, {
      credentials: 'same-origin',
      ...options,
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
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
   * Loads ecosystem data from the canonical Edge API (`/api/catalog`, `/api/community/*`)
   * and restores HttpOnly cookie sessions via `/api/auth/me`. Falls back to static
   * `data/ecosystem.json` only when no live API server is mounted (e.g. offline preview).
   * @returns {Promise<void>}
   */
  async function loadEcosystemData() {
    await loadCatalogMetadata();

    try {
      const [cat, uni] = await Promise.all([
        apiFetch('/catalog'),
        apiFetch('/community/universes'),
      ]);
      state.apiAvailable = true;
      state.apiError = null;
      state.catalog = cat.items || [];
      state.universes = uni.universes || [];
      if (!state.session?.user || !state.session?.isPreview) {
        const me = await apiFetch('/auth/me').catch(() => null);
        if (me?.user) {
          saveSession({ user: me.user, token: state.session?.token || null });
        }
      }
      await refreshDashboardFromApi();
    } catch (apiErr) {
      state.apiAvailable = false;
      state.apiError = apiErr?.status >= 500 ? apiErr.message : null;
      if (state.apiError) {
        console.error('[Ecosystem] Live API returned server error:', state.apiError);
      }
      try {
        const res = await fetch('data/ecosystem.json');
        const fallback = await res.json();
        const local = loadLocalOverlay();
        state.catalog = [...(fallback.catalog || []), ...(local.customListings || [])];
        state.universes = fallback.universes || [];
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

  function safeLinkHref(rawHref) {
    const href = String(rawHref || '').trim();
    if (!href || /^(?:javascript|data|vbscript):/i.test(href)) return '#';
    return href;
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
                ? `<a class="btn btn-primary btn-sm" href="${esc(consolePlayUrl(item))}">
              Play in Console
            </a>
            <a class="btn btn-secondary btn-sm" href="${esc(studioRemixUrl(item))}">
              Remix in Studio
            </a>`
                : '<span class="badge">Local Preview Only</span>'
            }
            ${
              (item.priceCents > 0 || item.pricingMode === 'pwyw') && state.apiAvailable
                ? `<button type="button" class="btn btn-primary btn-sm" data-checkout-item="${esc(item.id)}">
              ${item.pricingMode === 'pwyw' ? 'Support / Buy' : `Buy ${esc(formatPrice(item.priceCents))}`}
            </button>`
                : ''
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
                ? `<a class="btn btn-teal btn-sm" href="${esc(studioPackImportUrl(item.downloadPath))}">
                    Import in Studio
                  </a>`
                : ''
            }
            ${
              (item.priceCents > 0 || item.pricingMode === 'pwyw') && state.apiAvailable
                ? `<button type="button" class="btn btn-primary btn-sm" data-checkout-item="${esc(item.id)}">
              ${item.pricingMode === 'pwyw' ? 'Support / Buy' : `Buy ${esc(formatPrice(item.priceCents))}`}
            </button>`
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
   * Renders creator dashboard via `window.PixoSpritzPortal`.
   */
  function renderCreatorDashboard() {
    if (window.PixoSpritzPortal?.renderCreatorDashboard) {
      window.PixoSpritzPortal.renderCreatorDashboard({ state, site, isLiveSession, getOwnedIds });
      return;
    }
    const navAccountBtn = document.getElementById('navAccountLink');
    if (navAccountBtn) {
      navAccountBtn.textContent = state.session?.user
        ? `@${state.session.user.username || state.session.user.displayName}`
        : 'Creator Portal';
    }
  }

  /**
   * Renders all.
   */
  function renderAll() {
    renderHomePreviews();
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
          credentials: 'same-origin',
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

    document.getElementById('creatorForgotToggle')?.addEventListener('click', () => {
      const form = document.getElementById('creatorForgotForm');
      if (!form) return;
      form.classList.toggle('is-hidden');
      if (!form.classList.contains('is-hidden')) {
        document.getElementById('forgotEmail')?.focus();
      }
    });

    document.getElementById('creatorForgotForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const email = (document.getElementById('forgotEmail')?.value || '').trim();
      const statusEl = document.getElementById('creatorForgotStatus');
      if (statusEl) {
        statusEl.className = 'form-status';
        statusEl.textContent = '';
      }
      if (!email) return;
      try {
        await apiFetch('/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        if (statusEl) {
          statusEl.className = 'form-status form-status--ok';
          statusEl.textContent = 'If an account exists for that email, a reset link has been sent.';
        }
        e.target.reset();
      } catch (err) {
        if (statusEl) {
          statusEl.textContent =
            err instanceof TypeError
              ? 'Password reset requires a live PixoSpritz account server.'
              : err.message || 'Unable to request password reset.';
        }
      }
    });

    document.querySelectorAll('[data-oauth-provider]').forEach(btn => {
      btn.addEventListener('click', () => {
        const provider = btn.getAttribute('data-oauth-provider');
        if (!provider) return;
        const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = `${state.apiBase}/auth/login/${encodeURIComponent(provider)}?returnTo=${returnTo}`;
      });
    });

    document.getElementById('demoCreatorLoginBtn')?.addEventListener('click', async () => {
      const demoUser = {
        id: 'creator-demo',
        email: 'creator@pixospritz.dev',
        username: 'lanternkeeper',
        displayName: 'Lantern Keeper',
        studioName: 'Emberfall Workshop',
        bio: 'Local preview session — connect PixoSpritz Edge for persistent accounts.',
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
            'Account registration requires a connected PixoSpritz Edge deployment. Use the local demo dashboard to preview.'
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
      if (isLiveSession()) {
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
      if (fields) fields.classList.toggle('is-hidden', e.target.value === 'free');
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
      const publishType =
        document.getElementById('publishType')?.value === 'asset' ? 'asset' : 'game';
      const payload = {
        type: publishType,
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
      if (isLiveSession()) {
        try {
          if (pxzFile) {
            const form = new FormData();
            const tags = String(payload.tags)
              .split(',')
              .map(s => s.trim())
              .filter(Boolean);
            form.set('metadata', JSON.stringify({ ...payload, tags }));
            form.set('archive', pxzFile, pxzFile.name);
            const uploadHeaders = state.session?.token
              ? { Authorization: `Bearer ${state.session.token}` }
              : {};
            const uploadRes = await fetch(`${state.apiBase}/catalog`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: uploadHeaders,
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
      if (pricingFields) pricingFields.classList.add('is-hidden');
      await refreshDashboardFromApi();
      renderAll();
    });

    window.PixoSpritzPortal?.wireCreatorPortalActions({
      state,
      isLiveSession,
      apiFetch,
      saveSession,
      loadLocalOverlay,
      saveLocalOverlay,
      safeLinkHref,
      refreshDashboardFromApi,
      renderAll,
      renderCreatorDashboard,
    });
  }

  /**
   * Refreshes dashboard from API.
   * @returns {Promise<void>}
   */
  async function refreshDashboardFromApi() {
    if (!isLiveSession()) {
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
