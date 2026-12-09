// PixoSpritz Website Configuration
// Environment-specific settings for local, staging, and production

const config = {
  // Environment detection
  environment: (() => {
    const hostname = window.location.hostname;
    if (!hostname || hostname === 'localhost' || hostname === '127.0.0.1' || hostname.includes('local')) {
      return 'local';
    } else if (hostname.includes('staging') || hostname.includes('netlify.app')) {
      return 'staging';
    } else {
      return 'production';
    }
  })(),

  // Base URLs for different environments
  urls: {
    local: {
      console: 'console/index.html',
      editor: 'editor/index.html',
      editorDemo: 'editor/index.html?mode=demo',
      demo: 'console/index.html?manifest=/packages/demos/emberfall-haven/manifest.json',
      docs: 'docs.html',
      apiBase: 'http://localhost:8080/api',
    },
    staging: {
      console: '/packages/console/build/index.html',
      editor: '/packages/editor/build/index.html',
      editorDemo: '/packages/editor/build/index.html?mode=demo',
      demo: '/packages/console/build/index.html?manifest=/packages/demos/emberfall-haven/manifest.json',
      docs: 'docs.html',
      apiBase: '/api',
    },
    production: {
      console: '/packages/console/build/index.html',
      editor: '/packages/editor/build/index.html',
      editorDemo: '/packages/editor/build/index.html?mode=demo',
      demo: '/packages/console/build/index.html?manifest=/packages/demos/emberfall-haven/manifest.json',
      docs: 'docs.html',
      apiBase: '/api',
    },
  },

  // Get current environment URLs
  get current() {
    return this.urls[this.environment];
  },

  // Feature flags
  features: {
    enableAnalytics: false,
    enableEasterEgg: true,
    enableDynamicGames: true,
    enableEcosystemPortal: true,
  },

  // API endpoints
  api: {
    games: 'data/games.json',
    ecosystem: 'data/ecosystem.json',
    docs: 'docs/',
  },
};

// Make config globally available
window.PixoSpritzConfig = config;

// Export for modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = config;
}
