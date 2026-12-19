// PixoSpritz Platform Configuration
// Works identically when hosted locally via `npm start`, or published as a static bundle (`packages/website/dist`)

const apiBaseDefault =
  typeof window !== 'undefined' && window.PIXOS_API_BASE ? window.PIXOS_API_BASE : '/api';

const sharedUrls = {
  home: 'index.html',
  docs: 'docs.html',
  store: 'store.html',
  games: 'games.html',
  creator: 'creator.html',
  console: 'console/index.html',
  editor: 'editor/index.html',
  editorDemo: 'editor/index.html?mode=demo',
  demo: 'console/index.html?pxz=../demos/emberfall-haven/emberfall-haven.pxz',
  apiBase: apiBaseDefault,
};

const config = {
  environment: (() => {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.includes('local')
    ) {
      return 'local';
    } else if (
      hostname.includes('staging') ||
      hostname.includes('pages.dev') ||
      hostname.includes('github.io') ||
      hostname.includes('netlify.app')
    ) {
      return 'staging';
    }
    return 'production';
  })(),

  urls: {
    local: { ...sharedUrls },
    staging: { ...sharedUrls },
    production: { ...sharedUrls },
  },

  /**
   * Returns the active environment URL table.
   * @returns {Record<string, string>}
   */
  get current() {
    return this.urls[this.environment];
  },
};

if (typeof window !== 'undefined') {
  window.PixoSpritzConfig = config;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = config;
}
