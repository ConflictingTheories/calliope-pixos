/**
 * PixoSpritz Website — Core UI & Shared URL Helpers
 * Zero dependencies. Attaches `window.PixoSpritzSite` for page scripts.
 */
(function () {
  const WORLD_ART_BY_ID = {
    'game-aether-chronicles': 'assets/worlds/aether-chronicles.jpg',
    'game-astral-sanctum': 'assets/worlds/astral-sanctum.jpg',
    'game-emberfall-haven': 'assets/worlds/emberfall-haven.jpg',
    'game-elemental-trials': 'assets/worlds/example-spritz.jpg',
    'game-lantern-plaza-mp': 'assets/worlds/lantern-plaza-mp.jpg',
    'game-skyward-citadel': 'assets/worlds/skyward-citadel.jpg',
    'game-verdant-sanctum': 'assets/worlds/verdant-sanctum.jpg',
    'game-yuletide-nocturne': 'assets/worlds/yuletide-nocturne.jpg',
  };

  const PACK_ART_BY_ID = {
    'asset-ancient-colossus-ruins': 'assets/packs/ancient-colossus-ruins.jpg',
    'asset-celestial-sanctuary': 'assets/packs/celestial-sanctuary.jpg',
    'asset-hearth-chiptune-ost': 'assets/packs/hearth-chiptune-ost.jpg',
    'asset-hero-rig-pack': 'assets/packs/hero-rig-pack.jpg',
    'asset-jungle-mana-overworld': 'assets/packs/jungle-mana-overworld.jpg',
    'asset-magitek-precursor-foundry': 'assets/packs/magitek-precursor-foundry.jpg',
    'asset-medieval-twilight-citadel': 'assets/packs/medieval-twilight-citadel.jpg',
    'asset-pixel-vfx-grimoire': 'assets/packs/pixel-vfx-grimoire.jpg',
    'asset-quest-journal': 'assets/packs/quest-journal.jpg',
    'asset-rpg-props-interactables': 'assets/packs/rpg-props-interactables.jpg',
    'asset-space-opera-station': 'assets/packs/space-opera-station.jpg',
    'asset-turn-battle': 'assets/packs/turn-battle.jpg',
    'asset-verdant-terrace-tiles': 'assets/packs/verdant-terrace-tiles.jpg',
    'asset-vn-dialogue-frames': 'assets/packs/vn-dialogue-frames.jpg',
    'asset-world-clock': 'assets/packs/world-clock.jpg',
  };

  /**
   * Escapes HTML special characters in a string.
   * @param {string} str - Str.
   * @returns {string}
   */
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Blocks dangerous URI schemes (javascript:, data:, vbscript:) before placing URLs in href/src.
   * @param {string} rawUrl
   * @returns {string}
   */
  function isUnsafeScheme(rawUrl) {
    return /^(?:javascript|data|vbscript):/i.test(String(rawUrl || '').trim());
  }

  /**
   * Formats price.
   * @param {number} cents - Cents.
   * @returns {string}
   */
  function formatPrice(cents) {
    if (!cents || cents <= 0) return 'Free';
    return `$${(cents / 100).toFixed(2)}`;
  }

  /**
   * @param {string} rawPath - Raw path.
   * @returns {string}
   */
  function resolveSitePath(rawPath) {
    const val = String(rawPath || '').trim();
    if (!val || isUnsafeScheme(val)) return '';
    if (/^(?:https?:)?\/\//i.test(val)) return val;
    if (val.startsWith('/packages/demos/')) return `demos/${val.slice('/packages/demos/'.length)}`;
    if (val.startsWith('/demos/')) return `demos/${val.slice('/demos/'.length)}`;
    if (val.startsWith('/packs/')) return `packs/${val.slice('/packs/'.length)}`;
    return val.replace(/^\/+/, '');
  }

  /**
   * @param {string} rawPath - Raw path.
   * @returns {string}
   */
  function resolveConsoleDemoPath(rawPath) {
    const val = String(rawPath || '').trim();
    if (!val || isUnsafeScheme(val)) return '../demos/emberfall-haven/emberfall-haven.pxz';
    if (/^(?:https?:)?\/\//i.test(val) || val.startsWith('../') || val.startsWith('./')) return val;
    if (val.startsWith('/packages/demos/')) {
      return `../demos/${val.slice('/packages/demos/'.length)}`;
    }
    if (val.startsWith('/demos/')) return `../demos/${val.slice('/demos/'.length)}`;
    if (val.startsWith('demos/')) return `../${val}`;
    return val;
  }

  /**
   * @param {string} itemOrPath - Item or path.
   * @returns {string}
   */
  function consolePlayUrl(itemOrPath) {
    const base = window.PixoSpritzConfig?.current?.console || 'console/index.html';
    if (itemOrPath && typeof itemOrPath === 'object') {
      if (itemOrPath.pxzUrl) {
        return `${base}?pxz=${encodeURIComponent(resolveConsoleDemoPath(itemOrPath.pxzUrl))}`;
      }
      if (itemOrPath.manifestUrl) {
        return `${base}?manifest=${encodeURIComponent(resolveConsoleDemoPath(itemOrPath.manifestUrl))}`;
      }
    }
    const raw = resolveConsoleDemoPath(
      itemOrPath || '../demos/emberfall-haven/emberfall-haven.pxz'
    );
    const param = /\.pxz(\?.*)?$/i.test(raw) ? 'pxz' : 'manifest';
    return `${base}?${param}=${encodeURIComponent(raw)}`;
  }

  /**
   * @param {{ pxzUrl?: string }} item - Item.
   * @returns {string}
   */
  function studioRemixUrl(item) {
    const base = window.PixoSpritzConfig?.current?.editor || 'editor/index.html';
    if (item?.pxzUrl) {
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}pxz=${encodeURIComponent(resolveConsoleDemoPath(item.pxzUrl))}&remix=1`;
    }
    return window.PixoSpritzConfig?.current?.editorDemo || 'editor/index.html?mode=demo';
  }

  /**
   * @param {string} downloadPath - Download path.
   * @returns {string}
   */
  function studioPackImportUrl(downloadPath) {
    const sitePath = resolveSitePath(downloadPath);
    const relativeFromEditor = sitePath.startsWith('http') ? sitePath : `../${sitePath}`;
    const base = window.PixoSpritzConfig?.current?.editor || 'editor/index.html';
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}pack=${encodeURIComponent(relativeFromEditor)}`;
  }

  /**
   * @param {{ id?: string }} item - Item.
   * @returns {string}
   */
  function worldArtworkUrl(item) {
    if (!item) return 'assets/worlds/placeholder.svg';
    return WORLD_ART_BY_ID[item.id] || 'assets/worlds/placeholder.svg';
  }

  /**
   * Packs artwork URL.
   * @param {{ id?: string }} item - Item.
   * @returns {string}
   */
  function packArtworkUrl(item) {
    if (!item) return 'assets/packs/placeholder.svg';
    return PACK_ART_BY_ID[item.id] || 'assets/packs/placeholder.svg';
  }

  /**
   * Initializes header nav.
   */
  function initHeaderNav() {
    const header = document.querySelector('.site-header');
    const toggle = document.getElementById('navToggle');
    if (!header || !toggle) return;

    toggle.addEventListener('click', () => {
      const open = header.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
    });

    header.querySelectorAll('.nav-links a').forEach(link => {
      link.addEventListener('click', () => {
        header.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /**
   * Initializes config links.
   */
  function initConfigLinks() {
    const cfg = window.PixoSpritzConfig?.current;
    if (!cfg) return;

    const editorLink = document.getElementById('editor-link');
    if (editorLink) editorLink.href = cfg.editorDemo;

    const consoleForm = document.getElementById('dynamic-console-form');
    if (consoleForm) {
      consoleForm.action = cfg.console;
      consoleForm.addEventListener('submit', e => {
        const input = consoleForm.querySelector('input[name="manifest"], input[name="pxz"]');
        if (!input) return;
        const val = input.value.trim();
        if (!val) {
          e.preventDefault();
          return;
        }
        input.name = /\.(pxz|zip)(\?.*)?$/i.test(val) ? 'pxz' : 'manifest';
      });
    }
  }

  /**
   * Initializes code proof tabs.
   */
  function wireTabKeyboard(tabs, activateFn) {
    const tabList = Array.from(tabs);
    tabList.forEach((tab, idx) => {
      tab.addEventListener('keydown', e => {
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabList.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabList.length) % tabList.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabList.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          tabList[nextIdx].focus();
          activateFn(tabList[nextIdx]);
        }
      });
    });
  }

  function initCodeProofTabs() {
    const container = document.querySelector('[data-code-tabs]');
    if (!container) return;

    const tabs = container.querySelectorAll('[data-tab-target]');
    const panels = container.querySelectorAll('[data-tab-panel]');
    const activate = tab => {
      const target = tab.getAttribute('data-tab-target');
      tabs.forEach(t => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
        t.setAttribute('tabindex', active ? '0' : '-1');
      });
      panels.forEach(p => {
        p.classList.toggle('is-active', p.getAttribute('data-tab-panel') === target);
      });
    };
    tabs.forEach(tab => tab.addEventListener('click', () => activate(tab)));
    wireTabKeyboard(tabs, activate);
  }

  /**
   * Initializes interactive product showcase tabs.
   */
  function initShowcaseTabs() {
    document.querySelectorAll('[data-showcase-tabs]').forEach(container => {
      const tabs = container.querySelectorAll('[data-showcase-target]');
      const panels = container.querySelectorAll('[data-showcase-panel]');
      const activate = tab => {
        const target = tab.getAttribute('data-showcase-target');
        tabs.forEach(t => {
          const active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', String(active));
          t.setAttribute('tabindex', active ? '0' : '-1');
        });
        panels.forEach(p => {
          p.classList.toggle('is-active', p.getAttribute('data-showcase-panel') === target);
        });
      };
      tabs.forEach(tab => tab.addEventListener('click', () => activate(tab)));
      wireTabKeyboard(tabs, activate);
    });
  }

  window.PixoSpritzSite = {
    esc,
    formatPrice,
    resolveSitePath,
    resolveConsoleDemoPath,
    consolePlayUrl,
    studioRemixUrl,
    studioPackImportUrl,
    worldArtworkUrl,
    packArtworkUrl,
  };

  /**
   * Initializes interactive 2.5HD before/after comparison sliders.
   */
  function initBeforeAfterCompare() {
    document.querySelectorAll('[data-compare-stage]').forEach(stage => {
      const slider = stage.querySelector('[data-compare-slider]');
      if (!slider) return;
      const sync = () => {
        const val = Math.max(0, Math.min(100, Number(slider.value) || 50));
        stage.style.setProperty('--compare-pos', `${val}%`);
      };
      slider.addEventListener('input', sync);
      sync();
    });
  }

  function initCarousels() {
    document.querySelectorAll('[data-carousel-prev], [data-carousel-next]').forEach(btn => {
      const prevId = btn.getAttribute('data-carousel-prev');
      const nextId = btn.getAttribute('data-carousel-next');
      const trackId = prevId || nextId;
      const dir = prevId ? -1 : 1;
      btn.addEventListener('click', () => {
        const track = document.getElementById(trackId);
        if (!track) return;
        const card = track.querySelector('.catalog-card');
        const step = card ? card.getBoundingClientRect().width + 20 : 340;
        track.scrollBy({ left: dir * step, behavior: 'smooth' });
      });
    });
  }

  function initHeroShowcase() {
    const stage = document.querySelector('[data-hero-showcase]');
    if (!stage) return;
    const img = document.getElementById('heroShowcaseImg');
    const title = document.getElementById('heroShowcaseTitle');
    const desc = document.getElementById('heroShowcaseDesc');
    const playLink = document.getElementById('heroShowcasePlay');
    const tabs = stage.querySelectorAll('[data-hero-scene]');
    if (!tabs.length) return;

    const activate = tab => {
      tabs.forEach(t => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
        t.setAttribute('tabindex', active ? '0' : '-1');
      });
      const nextImg = tab.getAttribute('data-hero-img');
      const nextTitle = tab.getAttribute('data-hero-title');
      const nextDesc = tab.getAttribute('data-hero-desc');
      const nextPlay = tab.getAttribute('data-hero-play');
      if (img && nextImg && !isUnsafeScheme(nextImg)) img.src = nextImg;
      if (title && nextTitle) title.textContent = nextTitle;
      if (desc && nextDesc) desc.textContent = nextDesc;
      if (playLink && nextPlay && !isUnsafeScheme(nextPlay)) playLink.href = nextPlay;
    };

    tabs.forEach(tab => tab.addEventListener('click', () => activate(tab)));
    wireTabKeyboard(tabs, activate);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initHeaderNav();
    initConfigLinks();
    initHeroShowcase();
    initCodeProofTabs();
    initShowcaseTabs();
    initBeforeAfterCompare();
    initCarousels();
  });
})();
