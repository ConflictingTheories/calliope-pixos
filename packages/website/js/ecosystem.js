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
  const LOCAL_STATE_KEY = 'pixospritz_ecosystem_local_v1';

  const urlParams = new URLSearchParams(window.location.search);
  const initialUniverse = urlParams.get('universe') || 'all';

  const state = {
    apiAvailable: false,
    apiBase: window.PixoSpritzConfig?.current?.apiBase || '/api',
    session: loadSession(),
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

  function site() {
    return window.PixoSpritzSite;
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    state.session = session;
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore storage quota errors
    }
  }

  function loadLocalOverlay() {
    try {
      const raw = localStorage.getItem(LOCAL_STATE_KEY);
      return raw ? JSON.parse(raw) : { customListings: [], purchasedIds: [] };
    } catch {
      return { customListings: [], purchasedIds: [] };
    }
  }

  function saveLocalOverlay(overlay) {
    try {
      localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(overlay));
    } catch {
      // ignore
    }
  }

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

  function getOwnedIds() {
    const set = new Set();
    if (state.session?.user?.purchasedItemIds) {
      state.session.user.purchasedItemIds.forEach(id => set.add(id));
    }
    const local = loadLocalOverlay();
    (local.purchasedIds || []).forEach(id => set.add(id));
    return set;
  }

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
        <span>CARTRIDGE // ${esc((active.id || '').replace(/^game-/, '').toUpperCase())}.PXZ</span>
      </div>
      <div class="cartridge-stage__body">
        <div class="cartridge-stage__featured">
          <div class="cartridge-art">
            <img src="${esc(worldArtworkUrl(active))}" alt="${esc(active.title)} cartridge art">
          </div>
          <div>
            <div class="cartridge-stage__meta">
              <span class="badge badge--ember">${esc(active.previewBadge || active.category)}</span>
              <span class="badge">${esc(active.format || '.pxz')}</span>
            </div>
            <h2 class="cartridge-stage__name">${esc(active.title)}</h2>
            <p class="cartridge-stage__desc">${esc(active.description)}</p>
            <div class="cartridge-stage__specs">
              ${meta ? `<span>${meta.zones} zones</span>` : ''}
              ${meta ? `<span>${meta.uncompressedMB} MB</span>` : ''}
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

  function buildGameCard(item) {
    const { esc, formatPrice, consolePlayUrl, studioRemixUrl, resolveSitePath, worldArtworkUrl } =
      site();
    const uni = state.universes.find(u => u.id === item.universeId);
    const meta = state.cartridgeMetaById.get(item.id);

    return `
      <article class="catalog-card ${item.featured ? 'catalog-card--featured' : ''}">
        <div class="catalog-card__media">
          <div class="catalog-card__art">
            <img src="${esc(worldArtworkUrl(item))}" alt="${esc(item.title)} artwork" loading="lazy">
          </div>
          <div class="catalog-card__head">
            <div class="catalog-card__badges">
              <span class="badge ${item.featured ? 'badge--ember' : 'badge--teal'}">${esc(item.previewBadge || item.category)}</span>
              <span class="badge">${esc(formatPrice(item.priceCents))}</span>
            </div>
            <h3 class="catalog-card__title">${esc(item.title)}</h3>
            <p class="catalog-card__byline">
              ${esc(item.creatorName)}${uni ? ` · ${esc(uni.name)}` : ''}${meta ? ` · ${meta.zones} zones` : ''}
            </p>
          </div>
        </div>
        <div class="catalog-card__body">
          <p class="catalog-card__desc">${esc(item.description)}</p>
          <div class="tag-row">
            ${(item.tags || [])
              .slice(0, 4)
              .map(t => `<span class="tag">${esc(t)}</span>`)
              .join('')}
          </div>
          <div class="catalog-card__actions">
            <a class="btn btn-primary btn-sm" href="${esc(consolePlayUrl(item))}" target="_blank" rel="noopener">
              Play in Console
            </a>
            <a class="btn btn-secondary btn-sm" href="${esc(studioRemixUrl(item))}" target="_blank" rel="noopener">
              Remix in Studio
            </a>
            ${
              item.downloadPath
                ? `<a class="btn btn-ghost btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>.pxz</a>`
                : ''
            }
          </div>
        </div>
      </article>`;
  }

  function buildAssetCard(item) {
    const { esc, formatPrice, resolveSitePath, studioPackImportUrl, packArtworkUrl } = site();
    const uni = state.universes.find(u => u.id === item.universeId);

    return `
      <article class="catalog-card">
        <div class="catalog-card__media">
          <div class="catalog-card__art">
            <img src="${esc(packArtworkUrl(item))}" alt="${esc(item.title)} pack artwork" loading="lazy">
          </div>
          <div class="catalog-card__head">
            <div class="catalog-card__badges">
              <span class="badge badge--teal">${esc(item.category)}</span>
              <span class="badge badge--gold">${esc(formatPrice(item.priceCents))}</span>
            </div>
            <h3 class="catalog-card__title">${esc(item.title)}</h3>
            <p class="catalog-card__byline">
              ${esc(item.creatorName)} · <code>${esc(item.format || '.pxpack')}</code>${uni ? ` · ${esc(uni.name)}` : ''}
            </p>
          </div>
        </div>
        <div class="catalog-card__body">
          <p class="catalog-card__desc">${esc(item.description)}</p>
          <div class="tag-row">
            ${(item.tags || [])
              .slice(0, 4)
              .map(t => `<span class="tag">${esc(t)}</span>`)
              .join('')}
          </div>
          <div class="catalog-card__actions">
            ${
              item.format === '.pxpack'
                ? `<a class="btn btn-teal btn-sm" href="${esc(studioPackImportUrl(item.downloadPath))}" target="_blank" rel="noopener">
                    Import in Studio
                  </a>`
                : ''
            }
            <a class="btn btn-secondary btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>
              Download ${esc(item.format || '.pxpack')}
            </a>
          </div>
        </div>
      </article>`;
  }

  /* ---------- Homepage Featured Grids ---------- */

  function renderHomePreviews() {
    const homeGames = document.getElementById('homeFeaturedGames');
    if (homeGames) {
      const featured = state.catalog.filter(i => i.type === 'game' && i.featured).slice(0, 3);
      homeGames.innerHTML = featured.map(buildGameCard).join('');
    }

    const homePacks = document.getElementById('homeFeaturedPacks');
    if (homePacks) {
      const packs = state.catalog.filter(i => i.type === 'asset' && i.featured).slice(0, 3);
      homePacks.innerHTML = packs.map(buildAssetCard).join('');
    }
  }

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
        <a href="${esc(t.href)}" class="text-link">Read walkthrough →</a>
      </article>`
      )
      .join('');
  }

  /* ---------- Universes ---------- */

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

    const myListings = state.catalog.filter(
      i => i.creatorId === user.id || i.creatorName === (user.studioName || user.displayName)
    );
    const listingsEl = document.getElementById('creatorListingsList');
    if (listingsEl) {
      listingsEl.innerHTML =
        myListings.length === 0
          ? '<p class="section-lead" style="font-size:0.88rem;">No published worlds yet. Use the form to stage your first .pxz release.</p>'
          : myListings
              .map(
                l => `
            <div class="list-row">
              <div>
                <strong>${esc(l.title)}</strong>
                <span style="color:var(--text-muted);"> · ${esc(l.format || '.pxz')} · ${esc(formatPrice(l.priceCents))}</span>
              </div>
              <span class="badge">${l.downloads || 0} downloads</span>
            </div>`
              )
              .join('');
    }

    const ownedIds = getOwnedIds();
    const ownedItems = state.catalog.filter(i => ownedIds.has(i.id));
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
                <span style="color:var(--text-muted);"> · ${esc(item.format)} · ${esc(item.creatorName)}</span>
              </div>
              <div style="display:flex;gap:8px;">
                ${
                  item.type === 'game'
                    ? `<a class="btn btn-primary btn-xs" href="${esc(consolePlayUrl(item))}" target="_blank" rel="noopener">Play</a>`
                    : ''
                }
                <a class="btn btn-secondary btn-xs" href="${esc(resolveSitePath(item.downloadPath))}" download>Download</a>
              </div>
            </div>`
              )
              .join('');
    }
  }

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
          saveSession({ user: demoUser, token: 'local-demo-token' });
        }
      } else {
        saveSession({ user: demoUser, token: 'local-demo-token' });
      }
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

    document.getElementById('creatorLogoutBtn')?.addEventListener('click', () => {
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

    document.getElementById('creatorPublishForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      if (!state.session?.user) return;
      const payload = {
        type: 'game',
        title: document.getElementById('publishTitle')?.value || '',
        category: document.getElementById('publishCategory')?.value || 'Adventure Spritz',
        priceCents: 0,
        universeId: document.getElementById('publishUniverse')?.value || null,
        tags: document.getElementById('publishTags')?.value || 'Community, PixoSpritz',
        description: document.getElementById('publishDesc')?.value || '',
      };
      if (!payload.title.trim()) return;

      let created = null;
      if (state.apiAvailable) {
        try {
          const res = await apiFetch('/creator/listings', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          created = res.listing;
        } catch {
          created = null;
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
          manifestUrl: '/demos/emberfall-haven/manifest.json',
          pxzUrl: '/demos/emberfall-haven/emberfall-haven.pxz',
          downloadPath: '/demos/emberfall-haven/emberfall-haven.pxz',
          previewBadge: 'Community Preview',
          downloads: 0,
        };
        const local = loadLocalOverlay();
        local.customListings = [...(local.customListings || []), created];
        saveLocalOverlay(local);
      }

      state.catalog.unshift(created);
      e.target.reset();
      renderAll();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    wireEvents();
    loadEcosystemData();
  });
})();
