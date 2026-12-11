/**
 * PixoSpritz Ecosystem Portal Client
 *
 * Powers the 5-pillar PixoSpritz web experience:
 * 1. Announcements & Tutorials
 * 2. Public Asset Store Front (Account Checkout + Guest Checkout w/ Email Receipt & Download Link)
 * 3. Game Store Front, Featured Promotions & Community Shared Universes
 * 4. Creator Dashboard (PixoSpritz Account Login/Register, Profile, Listings, Purchase History)
 * 5. Cross-app session sync via localStorage (`pixospritz_account_session`) for Online Editor & Console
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
    assetQuery: '',
    assetCategory: 'all',
    assetUniverse: initialUniverse,
    gameQuery: '',
    gameUniverse: initialUniverse,
    activeCheckoutItem: null,
    lastReceipt: null,
  };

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
      return raw ? JSON.parse(raw) : { customListings: [], orders: [], purchasedIds: [] };
    } catch {
      return { customListings: [], orders: [], purchasedIds: [] };
    }
  }

  function saveLocalOverlay(overlay) {
    try {
      localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(overlay));
    } catch {
      // ignore
    }
  }

  function formatPrice(cents) {
    if (!cents || cents <= 0) return 'Free';
    return `$${(cents / 100).toFixed(2)}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function resolveSitePath(rawPath) {
    const val = String(rawPath || '').trim();
    if (!val) return '';
    if (/^(?:https?:)?\/\//i.test(val)) return val;
    if (val.startsWith('/packages/demos/')) return `demos/${val.slice('/packages/demos/'.length)}`;
    if (val.startsWith('/demos/')) return `demos/${val.slice('/demos/'.length)}`;
    if (val.startsWith('/packs/')) return `packs/${val.slice('/packs/'.length)}`;
    return val.replace(/^\/+/, '');
  }

  function studioPackImportUrl(downloadPath) {
    const sitePath = resolveSitePath(downloadPath);
    const relativeFromEditor = sitePath.startsWith('http') ? sitePath : `../${sitePath}`;
    const base = window.PixoSpritzConfig?.current?.editor || 'editor/index.html';
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}pack=${encodeURIComponent(relativeFromEditor)}`;
  }

  function resolveConsoleDemoPath(rawPath) {
    const val = String(rawPath || '').trim();
    if (!val) return '../demos/emberfall-haven/emberfall-haven.pxz';
    if (/^(?:https?:)?\/\//i.test(val) || val.startsWith('../') || val.startsWith('./')) return val;
    if (val.startsWith('/packages/demos/'))
      return `../demos/${val.slice('/packages/demos/'.length)}`;
    if (val.startsWith('/demos/')) return `../demos/${val.slice('/demos/'.length)}`;
    if (val.startsWith('demos/')) return `../${val}`;
    return val;
  }

  function consolePlayUrl(itemOrManifest) {
    const base = window.PixoSpritzConfig?.current?.console || 'console/index.html';
    if (itemOrManifest && typeof itemOrManifest === 'object') {
      if (itemOrManifest.pxzUrl) {
        return `${base}?pxz=${encodeURIComponent(resolveConsoleDemoPath(itemOrManifest.pxzUrl))}`;
      }
      if (itemOrManifest.manifestUrl) {
        return `${base}?manifest=${encodeURIComponent(resolveConsoleDemoPath(itemOrManifest.manifestUrl))}`;
      }
    }
    const raw = resolveConsoleDemoPath(
      itemOrManifest || '../demos/emberfall-haven/emberfall-haven.pxz'
    );
    const param = /\.pxz(\?.*)?$/i.test(raw) ? 'pxz' : 'manifest';
    return `${base}?${param}=${encodeURIComponent(raw)}`;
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

  async function loadEcosystemData() {
    // Try live pixospritz-server API first; seamlessly fall back to static data/ecosystem.json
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

  function renderAnnouncements() {
    const el = document.getElementById('announcementsGrid');
    if (!el) return;
    el.innerHTML = state.announcements
      .map(
        a => `
      <article class="eco-card">
        <div class="eco-meta">
          <span class="eco-badge eco-badge-primary">${esc(a.tag)}</span>
          <span class="eco-date">${esc(a.date)}</span>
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
    el.innerHTML = state.tutorials
      .map(
        t => `
      <article class="eco-card">
        <div class="eco-meta">
          <span class="eco-badge eco-badge-secondary">${esc(t.level)}</span>
          <span class="eco-date">${esc(t.duration)} · ${esc(t.category)}</span>
        </div>
        <h3>${esc(t.title)}</h3>
        <p>${esc(t.summary)}</p>
        <a href="${esc(t.href)}" class="doc-link">Open Tutorial →</a>
      </article>`
      )
      .join('');
  }

  function renderUniverses() {
    const el = document.getElementById('universesGrid');
    if (!el) return;
    el.innerHTML = state.universes
      .map(
        u => `
      <article class="eco-card eco-universe-card">
        <div class="eco-meta">
          <span class="eco-badge eco-badge-accent">${esc(u.license)}</span>
          <span class="eco-date">${u.memberCount} creators</span>
        </div>
        <h3>${esc(u.name)}</h3>
        <p>${esc(u.tagline)}</p>
        <div class="eco-tags">
          ${(u.tags || []).map(tag => `<span class="eco-tag">${esc(tag)}</span>`).join('')}
        </div>
        <div class="eco-stats-row">
          <span>🎮 ${u.spritzCount} Spritzes</span>
          <span>📦 ${u.assetPackCount} Packs</span>
          <span>Curator: ${esc(u.curator)}</span>
        </div>
        <div class="eco-actions">
          <button type="button" class="btn btn-outline btn-sm" data-filter-universe="${esc(u.id)}">
            Filter Spritzes
          </button>
          <a class="btn btn-secondary btn-sm" href="store.html?universe=${encodeURIComponent(u.id)}">
            Universe Assets →
          </a>
        </div>
      </article>`
      )
      .join('');

    el.querySelectorAll('[data-filter-universe]').forEach(btn => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-filter-universe');
        state.assetUniverse = uid;
        state.gameUniverse = uid;
        const assetSelect = document.getElementById('assetUniverseFilter');
        if (assetSelect) assetSelect.value = uid;
        renderAssetStore();
        renderGameStore();
        document.getElementById('games')?.scrollIntoView({ behavior: 'smooth' });
      });
    });

    // Sync universe dropdowns
    const uniSelects = [
      document.getElementById('assetUniverseFilter'),
      document.getElementById('publishUniverse'),
    ].filter(Boolean);
    for (const sel of uniSelects) {
      const current = sel.value;
      const isFilter = sel.id === 'assetUniverseFilter';
      sel.innerHTML =
        (isFilter
          ? '<option value="all">All Shared Universes</option>'
          : '<option value="">Standalone (No Universe)</option>') +
        state.universes.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('');
      if (current) sel.value = current;
    }
  }

  function renderAssetStore() {
    const el = document.getElementById('assetStoreGrid');
    if (!el) return;
    const owned = getOwnedIds();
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

    if (assets.length === 0) {
      el.innerHTML =
        '<div class="loading">No assets match that filter. Try clearing your search.</div>';
      return;
    }

    el.innerHTML = assets
      .map(item => {
        const isOwned = Boolean(state.session && owned.has(item.id));
        const uni = state.universes.find(u => u.id === item.universeId);
        return `
      <article class="eco-card">
        <div class="eco-meta">
          <span class="eco-badge eco-badge-secondary">${esc(item.category)}</span>
          <span class="eco-price">${formatPrice(item.priceCents)}</span>
        </div>
        <h3>${esc(item.title)}</h3>
        <p class="eco-creator">by <strong>${esc(item.creatorName)}</strong> · <code>${esc(item.format)}</code>${uni ? ` · 🌐 ${esc(uni.name)}` : ''}</p>
        <p>${esc(item.description)}</p>
        <div class="eco-tags">
          <span class="eco-tag">${esc(item.previewBadge || item.format)}</span>
          ${(item.tags || [])
            .slice(0, 3)
            .map(t => `<span class="eco-tag">${esc(t)}</span>`)
            .join('')}
        </div>
        <div class="eco-actions">
          ${
            isOwned
              ? `<a class="btn btn-secondary btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>⬇ Redownload (Owned)</a>`
              : `<button type="button" class="btn btn-outline btn-sm" data-checkout-item="${esc(item.id)}">
                  ${item.priceCents > 0 ? `Preview ${formatPrice(item.priceCents)}` : 'Get Free Asset'}
                </button>`
          }
          ${
            (item.priceCents === 0 || isOwned) && item.format === '.pxpack'
              ? `<a class="btn btn-primary btn-sm" href="${esc(studioPackImportUrl(item.downloadPath))}" target="_blank">Import into Studio</a>`
              : ''
          }
        </div>
      </article>`;
      })
      .join('');

    el.querySelectorAll('[data-checkout-item]').forEach(btn => {
      btn.addEventListener('click', () =>
        openCheckoutModal(btn.getAttribute('data-checkout-item'))
      );
    });
  }

  function renderGameStore() {
    const el = document.getElementById('gameStoreGrid');
    if (!el) return;
    const owned = getOwnedIds();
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

    el.innerHTML = games
      .map(item => {
        const isOwned = item.priceCents === 0 || Boolean(state.session && owned.has(item.id));
        const uni = state.universes.find(u => u.id === item.universeId);
        return `
      <article class="eco-card ${item.featured ? 'eco-featured-card' : ''}">
        <div class="eco-meta">
          <span class="eco-badge ${item.featured ? 'eco-badge-primary' : 'eco-badge-secondary'}">${esc(item.previewBadge || item.category)}</span>
          <span class="eco-price">${formatPrice(item.priceCents)}</span>
        </div>
        <h3>${esc(item.title)}</h3>
        <p class="eco-creator">by <strong>${esc(item.creatorName)}</strong>${uni ? ` · 🌐 ${esc(uni.name)}` : ''}</p>
        <p>${esc(item.description)}</p>
        <div class="eco-tags">
          ${(item.tags || []).map(t => `<span class="eco-tag">${esc(t)}</span>`).join('')}
        </div>
        <div class="eco-actions">
          ${
            isOwned
              ? `<a class="btn btn-primary btn-sm" href="${esc(consolePlayUrl(item))}" target="_blank">▶ Play in Console</a>`
              : `<button type="button" class="btn btn-outline btn-sm" data-checkout-item="${esc(item.id)}">Preview Spritz (${formatPrice(item.priceCents)})</button>`
          }
          <a class="btn btn-outline btn-sm" href="${esc(
            item.pxzUrl
              ? `editor/index.html?pxz=${encodeURIComponent(resolveConsoleDemoPath(item.pxzUrl))}&remix=1`
              : window.PixoSpritzConfig?.current?.editorDemo || 'editor/index.html?mode=demo'
          )}" target="_blank">Remix in Studio</a>
        </div>
      </article>`;
      })
      .join('');

    el.querySelectorAll('[data-checkout-item]').forEach(btn => {
      btn.addEventListener('click', () =>
        openCheckoutModal(btn.getAttribute('data-checkout-item'))
      );
    });
  }

  function renderCreatorDashboard() {
    const navAccountBtn = document.getElementById('navAccountLink');
    if (navAccountBtn) {
      navAccountBtn.textContent = state.session?.user
        ? `@${state.session.user.username || state.session.user.displayName}`
        : 'Creator Login';
    }

    const authBox = document.getElementById('creatorAuthView');
    const dashBox = document.getElementById('creatorDashboardView');
    if (!authBox || !dashBox) return;

    if (!state.session?.user) {
      authBox.style.display = 'grid';
      dashBox.style.display = 'none';
      return;
    }

    const user = state.session.user;
    authBox.style.display = 'none';
    dashBox.style.display = 'block';

    const greeting = document.getElementById('creatorGreeting');
    if (greeting) {
      greeting.innerHTML = `Signed in as <strong>${esc(user.displayName)}</strong> (${esc(user.email)})${
        user.studioName ? ` · Studio: <strong>${esc(user.studioName)}</strong>` : ''
      } · <span class="eco-badge eco-badge-secondary">${state.apiAvailable ? 'Live Server Connected' : 'Local Session Synced'}</span>`;
    }

    const profileDisplay = document.getElementById('profileDisplayName');
    const profileStudio = document.getElementById('profileStudioName');
    const profileBio = document.getElementById('profileBio');
    if (profileDisplay) profileDisplay.value = user.displayName || '';
    if (profileStudio) profileStudio.value = user.studioName || '';
    if (profileBio) profileBio.value = user.bio || '';

    // My listings
    const myListings = state.catalog.filter(
      i => i.creatorId === user.id || i.creatorName === (user.studioName || user.displayName)
    );
    const listingsEl = document.getElementById('creatorListingsList');
    if (listingsEl) {
      listingsEl.innerHTML =
        myListings.length === 0
          ? '<p class="eco-muted">No published listings yet. Use the form to publish your first .pxpack asset or .pxz spritz!</p>'
          : myListings
              .map(
                l => `
            <div class="eco-list-row">
              <div>
                <strong>${esc(l.title)}</strong>
                <span class="eco-muted"> · ${esc(l.type.toUpperCase())} (${esc(l.format)}) · ${formatPrice(l.priceCents)}</span>
              </div>
              <span class="eco-badge eco-badge-secondary">${l.downloads || 0} downloads</span>
            </div>`
              )
              .join('');
    }

    // My purchases & easy redownloads
    const ownedIds = getOwnedIds();
    const ownedItems = state.catalog.filter(i => ownedIds.has(i.id));
    const purchasesEl = document.getElementById('creatorPurchasesList');
    if (purchasesEl) {
      purchasesEl.innerHTML = ownedItems
        .map(
          item => `
        <div class="eco-list-row">
          <div>
            <strong>${esc(item.title)}</strong>
            <span class="eco-muted"> · ${esc(item.format)} · ${esc(item.creatorName)}</span>
          </div>
          <div style="display:flex;gap:8px;">
            ${
              item.type === 'game'
                ? `<a class="btn btn-primary btn-xs" href="${esc(consolePlayUrl(item))}" target="_blank">▶ Play</a>`
                : ''
            }
            <a class="btn btn-outline btn-xs" href="${esc(resolveSitePath(item.downloadPath))}" download>⬇ Redownload</a>
          </div>
        </div>`
        )
        .join('');
    }
  }

  function openCheckoutModal(itemId) {
    const item = state.catalog.find(i => i.id === itemId);
    if (!item) return;
    state.activeCheckoutItem = item;
    state.lastReceipt = null;

    const modal = document.getElementById('checkoutModal');
    const titleEl = document.getElementById('checkoutItemSummary');
    const receiptEl = document.getElementById('checkoutReceiptBox');
    if (!modal) return;

    if (titleEl) {
      titleEl.innerHTML = `<strong>${esc(item.title)}</strong> (${esc(item.format)})`;
    }
    if (receiptEl) receiptEl.style.display = 'none';

    const options = document.getElementById('checkoutOptions') || document.createElement('div');
    options.id = 'checkoutOptions';
    if (item.priceCents <= 0) {
      options.innerHTML = `
      <div class="eco-panel">
        <p><strong>Free at Launch</strong> — download this ${esc(item.format)} package directly or play it right away.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;">
          ${
            item.type === 'game'
              ? `<a class="btn btn-primary btn-sm" href="${esc(consolePlayUrl(item))}" target="_blank">▶ Play in Console</a>`
              : ''
          }
          <a class="btn btn-secondary btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>⬇ Download Free (${esc(item.format)})</a>
        </div>
      </div>`;
    } else {
      const defaultEmail = state.session?.user?.email || '';
      options.innerHTML = `
      <div class="eco-panel">
        <p>Official PixoSpritz Asset Pack — <strong>${formatPrice(item.priceCents)}</strong> via secure Stripe Checkout.</p>
        <p class="eco-muted">Your download token unlocks immediately after payment confirmation.</p>
        <form id="stripeCheckoutForm" class="eco-form" style="margin-top:12px;">
          <input type="email" id="checkoutGuestEmail" class="eco-input"
            value="${esc(defaultEmail)}" placeholder="Receipt &amp; download email" required>
          <button type="submit" class="btn btn-primary btn-sm">Pay ${formatPrice(item.priceCents)} with Stripe →</button>
        </form>
      </div>`;
    }
    const existing = document.getElementById('checkoutOptions');
    if (existing) existing.replaceWith(options);
    else {
      const header = modal.querySelector('.eco-modal-header');
      header.after(options);
    }

    const checkoutForm = document.getElementById('stripeCheckoutForm');
    if (checkoutForm) {
      checkoutForm.addEventListener('submit', e => {
        e.preventDefault();
        submitCheckout();
      });
    }
    modal.classList.add('open');
  }

  async function submitCheckout() {
    const item = state.activeCheckoutItem;
    const receiptEl = document.getElementById('checkoutReceiptBox');
    if (!item || !receiptEl) return;

    const email = (
      document.getElementById('checkoutGuestEmail')?.value ||
      state.session?.user?.email ||
      ''
    ).trim();

    receiptEl.style.display = 'block';
    if (!state.apiAvailable) {
      receiptEl.innerHTML = `<p class="eco-muted">Checkout server is offline in this static preview. Connect <code>pixospritz-server</code> with Stripe configured to complete payment.</p>`;
      return;
    }

    receiptEl.innerHTML = `<p class="eco-muted">Creating secure Stripe Checkout session…</p>`;
    try {
      const data = await apiFetch('/store/stripe/create-checkout-session', {
        method: 'POST',
        body: JSON.stringify({
          itemId: item.id,
          guestEmail: email,
          successUrl: `${window.location.origin}${window.location.pathname}?checkout=success&item=${encodeURIComponent(item.id)}`,
          cancelUrl: `${window.location.origin}${window.location.pathname}?checkout=cancelled`,
        }),
      });
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      receiptEl.innerHTML = `<p class="eco-muted">Session created. Follow the Stripe redirect to finish checkout.</p>`;
    } catch (err) {
      receiptEl.innerHTML = `<p style="color:#ff6b9d;">${esc(err.message || 'Unable to start checkout.')}</p>`;
    }
  }

  function renderAll() {
    renderAnnouncements();
    renderTutorials();
    renderUniverses();
    renderAssetStore();
    renderGameStore();
    renderCreatorDashboard();
  }

  function wireEvents() {
    // Asset store filters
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

    // Checkout modal
    document.getElementById('closeCheckoutModal')?.addEventListener('click', () => {
      document.getElementById('checkoutModal')?.classList.remove('open');
    });

    // Creator Login / Demo Login / Register / Logout
    document.getElementById('creatorLoginForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const email = (document.getElementById('loginEmail')?.value || '').trim();
      const password = document.getElementById('loginPassword')?.value || '';
      const statusEl =
        document.getElementById('creatorLoginStatus') ||
        document.getElementById('creatorAuthStatus');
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
              'Account server is offline in this static preview. Click "Explore the demo dashboard (local only)" below to preview.';
          }
          return;
        }
        if (statusEl) statusEl.textContent = err.message;
      }
    });

    document.getElementById('demoCreatorLoginBtn')?.addEventListener('click', async () => {
      const demoUser = {
        id: 'creator-demo',
        email: 'demo@pixospritz.dev',
        username: 'lanternkeeper',
        displayName: 'Demo Creator',
        studioName: 'Demo Workshop',
        bio: 'Local preview dashboard — no real account server is connected.',
        role: 'creator',
        verifiedCreator: true,
        purchasedItemIds: [],
      };
      if (state.apiAvailable) {
        try {
          const res = await apiFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'demo@pixospritz.dev', password: 'demo' }),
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
        if (state.apiAvailable) {
          const res = await apiFetch('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email, password, displayName, studioName }),
          });
          saveSession({ user: res.user, token: res.token });
        } else {
          throw new Error(
            'Account registration requires a connected PixoSpritz server. Use "Explore the demo dashboard (local only)" to preview.'
          );
        }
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
    });

    document.getElementById('creatorPublishForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      if (!state.session?.user) return;
      const isPlatformAdmin = state.session.user.role === 'admin';
      const requestedType = document.getElementById('publishType')?.value || 'game';
      const type = isPlatformAdmin ? requestedType : 'game';
      const priceCents = isPlatformAdmin
        ? Math.round((Number(document.getElementById('publishPrice')?.value || 0) || 0) * 100)
        : 0;
      const payload = {
        type,
        title: document.getElementById('publishTitle')?.value || '',
        category: document.getElementById('publishCategory')?.value || 'Adventure Spritz',
        priceCents,
        universeId: document.getElementById('publishUniverse')?.value || null,
        tags: document.getElementById('publishTags')?.value || 'Community, PixoSpritz',
        description: document.getElementById('publishDesc')?.value || '',
      };
      if (!payload.title.trim()) return;

      let created;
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
        const isPack = payload.type !== 'game';
        created = {
          id: `${payload.type}-${Date.now().toString(36)}`,
          ...payload,
          creatorId: state.session.user.id,
          creatorName: state.session.user.studioName || state.session.user.displayName,
          format: isPack ? '.pxpack' : '.pxz',
          packageKind: isPack ? 'pack' : 'spritz',
          featured: false,
          tags: payload.tags
            .split(',')
            .map(s => s.trim())
            .filter(Boolean),
          ...(isPack
            ? {
                archiveUrl: '/packs/hero-rig-pack.pxpack',
                downloadPath: '/packs/hero-rig-pack.pxpack',
              }
            : {
                manifestUrl: '/packages/demos/emberfall-haven/manifest.json',
                downloadPath: '/packages/demos/emberfall-haven/emberfall-haven.pxz',
              }),
          previewBadge: payload.priceCents === 0 ? 'Free Gallery' : formatPrice(payload.priceCents),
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
