/**
 * Static SEO detail page generator for PixoSpritz catalog items (games & .pxpack kits).
 * Generates crawlable HTML pages with OpenGraph, Twitter Cards, and JSON-LD structured data
 * under `dist/games/<id>/index.html` and `dist/store/<id>/index.html`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __seoDir = dirname(fileURLToPath(import.meta.url));
const WEBSITE_ROOT = resolve(__seoDir, '..');

function resolveCatalogCoverPath(item) {
  const explicit = item.thumbnail || item.cover || item.image;
  if (explicit && typeof explicit === 'string') return explicit;
  const slug = toSafeSlug(String(item.id || '').replace(/^(game|asset)-/, ''));
  const dir = item.type === 'game' ? 'worlds' : 'packs';
  const candidates = slug === 'elemental-trials' ? ['example-spritz', slug] : [slug];
  for (const name of candidates) {
    for (const ext of ['jpg', 'png', 'webp']) {
      const rel = `assets/${dir}/${name}.${ext}`;
      if (existsSync(resolve(WEBSITE_ROOT, rel))) return rel;
    }
  }
  return null;
}

function renderSiteHeader({ activeSection = '', depthPrefix = '../../' } = {}) {
  return `<header class="site-header">
    <div class="container site-header__inner">
      <a href="${depthPrefix}index.html" class="brand">
        <span class="brand__mark" aria-hidden="true"><img src="${depthPrefix}assets/brand-cube.png" alt="" class="brand__icon" /></span>
        <span>PixoSpritz</span>
        <span class="brand__tag">2.5HD</span>
      </a>
      <nav aria-label="Primary">
        <ul class="nav-links" id="navMenu">
          <li><a href="${depthPrefix}index.html">Home</a></li>
          <li><a href="${depthPrefix}games.html"${activeSection === 'games' ? ' class="is-active"' : ''}>Pixoverse</a></li>
          <li><a href="${depthPrefix}store.html"${activeSection === 'store' ? ' class="is-active"' : ''}>Remix Kits</a></li>
          <li><a href="${depthPrefix}docs.html"${activeSection === 'docs' ? ' class="is-active"' : ''}>Docs</a></li>
          <li><a href="${depthPrefix}creator.html"${activeSection === 'creator' ? ' class="is-active"' : ''}>Creators</a></li>
        </ul>
      </nav>
      <div class="nav-actions">
        <a href="${depthPrefix}console/index.html" class="btn btn-ghost btn-sm">Console</a>
        <a href="${depthPrefix}editor/index.html?mode=demo" class="btn btn-primary btn-sm">Open Studio</a>
      </div>
      <button type="button" class="nav-toggle" id="navToggle" aria-label="Toggle navigation" aria-expanded="false">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
    </div>
  </header>`;
}

/**
 * Escapes text for safe insertion into HTML text nodes and attributes.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Safely encodes a JSON-LD object for embedding inside a `<script type="application/ld+json">` tag.
 * @param {Record<string, unknown>} obj
 * @returns {string}
 */
function serializeJsonLd(obj) {
  return JSON.stringify(obj, null, 2).replaceAll('<', '\\u003c');
}

/**
 * Normalizes a safe slug segment from a catalog item ID.
 * @param {string} id
 * @returns {string}
 */
export function toSafeSlug(id) {
  return String(id || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Resolves an absolute asset URL for OpenGraph metadata.
 * @param {string} siteOrigin
 * @param {string|undefined} rawPath
 * @returns {string}
 */
function resolveOgImage(siteOrigin, rawPath) {
  const fallback = siteOrigin ? `${siteOrigin}/assets/og-card.png` : '../../assets/og-card.png';
  if (!rawPath || typeof rawPath !== 'string') return fallback;
  if (/^https?:\/\//i.test(rawPath)) return rawPath;
  const cleaned = rawPath.replace(/^\/+/, '');
  return siteOrigin ? `${siteOrigin}/${cleaned}` : `../../${cleaned}`;
}

/**
 * Renders a standalone static HTML detail page for a single catalog item.
 * @param {Record<string, any>} item
 * @param {{ siteOrigin?: string }} [options]
 * @returns {{ routePath: string, html: string }}
 */
export function renderCatalogDetailHtml(item, { siteOrigin = '' } = {}) {
  const isGame = item.type === 'game';
  const section = isGame ? 'games' : 'store';
  const slug = toSafeSlug(item.id);
  const routePath = `/${section}/${slug}/`;
  const canonicalUrl = siteOrigin ? `${siteOrigin}${routePath}` : routePath;
  const coverRel = resolveCatalogCoverPath(item);
  const ogImage = resolveOgImage(siteOrigin, coverRel);
  const title = `${item.title || slug} — PixoSpritz ${isGame ? '2.5HD Game' : 'Asset Pack'}`;
  const description =
    item.description ||
    (isGame
      ? `Play ${item.title || slug} in PixoSpritz Console or remix the .pxz cartridge in PixoSpritz Studio.`
      : `Download ${item.title || slug} (${item.format || '.pxpack'}) for PixoSpritz Studio.`);
  const priceDollars = ((Number(item.priceCents) || 0) / 100).toFixed(2);
  const priceLabel = Number(item.priceCents) > 0 ? `$${priceDollars} USD` : 'Free';
  const tags = Array.isArray(item.tags) ? item.tags.slice(0, 8) : [];

  const archivePath = item.downloadPath || item.archiveUrl || '';
  const relArchive = archivePath
    ? archivePath.startsWith('http')
      ? archivePath
      : `../../${archivePath.replace(/^\/+/, '')}`
    : '';
  const consolePlayUrl =
    isGame && archivePath
      ? `../../console/index.html?pxz=${encodeURIComponent(`../${archivePath.replace(/^\/+/, '')}`)}`
      : '../../console/index.html';
  const studioRemixUrl =
    isGame && archivePath
      ? `../../editor/index.html?pxz=${encodeURIComponent(`../${archivePath.replace(/^\/+/, '')}`)}&remix=1`
      : '../../editor/index.html?mode=demo';

  const jsonLd = isGame
    ? {
        '@context': 'https://schema.org',
        '@type': 'VideoGame',
        name: item.title || slug,
        description,
        url: canonicalUrl,
        image: ogImage,
        genre: item.category || '2.5HD Game',
        gamePlatform: ['Web Browser', 'Desktop'],
        author: { '@type': 'Organization', name: item.creatorName || 'PixoSpritz Studio' },
        offers: {
          '@type': 'Offer',
          price: priceDollars,
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: item.title || slug,
        description,
        url: canonicalUrl,
        image: ogImage,
        category: item.category || '2.5HD Asset Pack',
        brand: { '@type': 'Brand', name: item.creatorName || 'PixoSpritz Official' },
        offers: {
          '@type': 'Offer',
          price: priceDollars,
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
      };

  const coverHtml = coverRel
    ? `<img src="${escapeHtml(
        /^https?:\/\//i.test(coverRel) ? coverRel : `../../${coverRel.replace(/^\/+/, '')}`
      )}" alt="${escapeHtml(item.title || slug)} preview" />`
    : `<img src="../../assets/og-card.png" alt="${escapeHtml(item.title || slug)} preview" />`;

  const actionHtml = isGame
    ? `<a href="${escapeHtml(consolePlayUrl)}" target="_blank" rel="noopener" class="btn btn-primary">Play in Console</a>
       <a href="${escapeHtml(studioRemixUrl)}" target="_blank" rel="noopener" class="btn btn-secondary">Remix in Studio</a>`
    : `${
        relArchive
          ? `<a href="${escapeHtml(relArchive)}" download class="btn btn-primary">Download ${escapeHtml(item.format || '.pxpack')}</a>`
          : ''
      }
       <a href="../../editor/index.html?mode=demo" target="_blank" rel="noopener" class="btn btn-secondary">Open in Studio</a>`;

  const html = `<!doctype html>
<html lang="en">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="PixoSpritz" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="../../css/styles.css" />
  <link rel="icon" type="image/png" sizes="64x64" href="../../assets/favicon.png" />
  <script type="application/ld+json">
${serializeJsonLd(jsonLd)}
  </script>
</head>

<body>
  ${renderSiteHeader({ activeSection: section })}

  <main class="section">
    <div class="container">
      <p><a href="../../${section}.html" class="text-link">← Back to ${isGame ? 'Pixoverse' : 'Remix Kits'}</a></p>
      <div class="detail-hero">
        <div class="detail-hero__content">
          <div class="eyebrow">${escapeHtml(item.category || (isGame ? '2.5HD Cartridge' : 'Remix Kit'))} · ${escapeHtml(item.format || (isGame ? '.pxz' : '.pxpack'))}</div>
          <h1 class="detail-hero__title">${escapeHtml(item.title || slug)}</h1>
          <p class="detail-hero__lead">${escapeHtml(description)}</p>
          <div class="detail-hero__meta">
            <span><strong>Creator:</strong> ${escapeHtml(item.creatorName || 'PixoSpritz Studio')}</span>
            <span><strong>Price:</strong> ${escapeHtml(priceLabel)}</span>
            ${tags.length ? `<span><strong>Tags:</strong> ${escapeHtml(tags.join(', '))}</span>` : ''}
          </div>
          <div class="detail-hero__actions">
            ${actionHtml}
          </div>
        </div>
        <aside class="detail-card">
          <div class="detail-card__cover">
            ${coverHtml}
          </div>
        </aside>
      </div>
    </div>
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="site-footer__bottom">
        <span>© 2026 PixoSpritz. Creators own their worlds and keep 90% of hub sales.</span>
        <span>2.5HD Creative Platform · Open <code>.pxz</code> Spec</span>
      </div>
    </div>
  </footer>
  <script src="../../js/site.js"></script>
</body>

</html>
`;

  return { routePath, html };
}

/**
 * Generates static SEO detail pages for all items in `ecosystem.catalog`.
 * @param {string} distDir
 * @param {Array<Record<string, any>>} catalog
 * @param {{ siteOrigin?: string }} [options]
 * @returns {Array<{ path: string, freq: string, prio: string }>} Sitemap route entries
 */
export function generateCatalogSeoPages(distDir, catalog = [], { siteOrigin = '' } = {}) {
  const routes = [];
  for (const item of catalog) {
    if (!item || !item.id) continue;
    const slug = toSafeSlug(item.id);
    if (!slug) continue;
    const section = item.type === 'game' ? 'games' : 'store';
    const { routePath, html } = renderCatalogDetailHtml(item, { siteOrigin });
    const outDir = resolve(distDir, section, slug);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(resolve(outDir, 'index.html'), html);
    routes.push({
      path: routePath,
      freq: 'monthly',
      prio: item.featured ? '0.8' : '0.6',
    });
  }
  return routes;
}

export const FORMAT_LANDING_SPECS = [
  {
    slug: 'games',
    formatMode: 'game',
    defaultTemplate: 'hello-world',
    templateLabel: 'Interactive Diorama & RPG Starters',
    title: '2.5HD Games & RPGs',
    eyebrow: 'Format 01 · Interactive Worlds',
    description:
      'Build lit 2.5HD RPGs, tactics worlds, and co-op zones in PixoSpritz Studio with multi-elevation terrain, portable .pxa heroes, and single-file .pxz cartridges.',
    targets: ['Web Browser', 'Desktop Offline', 'itch.io', '.pxz Cartridge'],
    highlights: [
      'Turnkey WebGL2 lighting, PCF shadows, ACES tonemapping, tilt-shift DoF, and bloom',
      'Unified World Graph, 2.5D/3D tilemap editor, and 48×64 modular character rig studio',
      'Zero engine royalties and 100% creator ownership of original .pxz worlds',
    ],
    ctaLabel: 'Launch Game Studio',
  },
  {
    slug: 'visual-novels',
    formatMode: 'visual-novel',
    defaultTemplate: 'dialogue-sequence',
    templateLabel: 'Dialogue & Branching Story Starter',
    title: '2.5HD Visual Novels',
    eyebrow: 'Format 02 · Branching Stories',
    description:
      'Direct branching visual novels staged inside living, lit 2.5HD backdrops with SpritzCut 2.0 dialogue, expressive portraits, voice lines, and auto-advance.',
    targets: ['Web Console', 'Desktop App', 'Embeddable Player', '.pxz Archive'],
    highlights: [
      'Streamlined Visual Novel Studio mode focusing on Story, Characters, UI, and Scripts',
      'Live WebGL2 diorama backdrops with reactive lighting, weather, and camera pans',
      'Built-in Console MediaTransportBar for auto-advance, speed control, and voice replay',
    ],
    ctaLabel: 'Launch Visual Novel Studio',
  },
  {
    slug: 'movies',
    formatMode: 'cinema',
    defaultTemplate: 'cinema-short',
    templateLabel: '2.5HD Cinema Short Starter',
    title: '2.5HD Animated Films',
    eyebrow: 'Format 03 · Machinima & Shorts',
    description:
      'Choreograph camera rails, atmospheric fog, pixel VFX spells, and deterministic frame-by-frame WebCodecs MP4 exports in 16:9 widescreen or 9:16 vertical.',
    targets: ['16:9 Widescreen MP4', '9:16 Vertical Shorts', 'YouTube', '.pxz Master'],
    highlights: [
      'Includes the lantern-lit 2.5HD Cinema Short template with live SpritzCut 2.0 camera rails',
      'Frame-accurate WebCodecs H.264/MP4 capture with 16:9, 9:16, 1:1, and 4:5 framing',
      'Custom .pxsl post-processing shaders including god-rays and planar water reflections',
    ],
    ctaLabel: 'Launch Film Studio',
  },
  {
    slug: 'podcasts',
    formatMode: 'podcast',
    defaultTemplate: 'animated-podcast',
    templateLabel: '2.5HD Animated Podcast Starter',
    title: '2.5HD Animated Podcasts',
    eyebrow: 'Format 04 · Audio Dramas & Tabletop Shows',
    description:
      'Turn voice episodes, audio dramas, and tabletop RPG recaps into lit 2.5HD diorama shows with reactive portraits, crisp captions, and 9:16 social clips.',
    targets: ['YouTube Video Podcasts', 'TikTok / Reels / Shorts', 'Audio + Captions'],
    highlights: [
      'Includes the two-host 2.5HD Animated Podcast booth template with @subtitle captions',
      'Minimal 3-workspace Podcast Studio (Story, Characters, World) with zero RPG clutter',
      'Deterministic 16:9 and 9:16 clip export directly from the browser with no external renderer',
    ],
    ctaLabel: 'Launch Podcast Studio',
  },
];

/**
 * Generates static SEO format landing pages under `dist/formats/<slug>/index.html`.
 * @param {string} distDir
 * @param {{ siteOrigin?: string }} [options]
 * @returns {Array<{ path: string, freq: string, prio: string }>}
 */
export function generateFormatLandingPages(distDir, { siteOrigin = '' } = {}) {
  const routes = [];
  for (const spec of FORMAT_LANDING_SPECS) {
    const routePath = `/formats/${spec.slug}/`;
    const canonicalUrl = siteOrigin ? `${siteOrigin}${routePath}` : routePath;
    const ogImage = siteOrigin ? `${siteOrigin}/assets/og-card.png` : '../../assets/og-card.png';
    const pageTitle = `${spec.title} — PixoSpritz 2.5HD Platform`;
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: `PixoSpritz Studio — ${spec.title}`,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web, macOS, Windows, Linux',
      url: canonicalUrl,
      image: ogImage,
      description: spec.description,
    };

    const html = `<!doctype html>
<html lang="en">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="${escapeHtml(spec.description)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="PixoSpritz" />
  <meta property="og:title" content="${escapeHtml(pageTitle)}" />
  <meta property="og:description" content="${escapeHtml(spec.description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(spec.description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <title>${escapeHtml(pageTitle)}</title>
  <link rel="stylesheet" href="../../css/styles.css" />
  <link rel="icon" type="image/png" sizes="64x64" href="../../assets/favicon.png" />
  <script type="application/ld+json">
${serializeJsonLd(jsonLd)}
  </script>
</head>

<body>
  ${renderSiteHeader()}

  <main class="section">
    <div class="container">
      <p><a href="../../index.html" class="text-link">← Back to PixoSpritz Overview</a></p>
      <div class="detail-hero">
        <div class="detail-hero__content">
          <div class="eyebrow">${escapeHtml(spec.eyebrow)}</div>
          <h1 class="detail-hero__title">${escapeHtml(spec.title)}</h1>
          <p class="detail-hero__lead">${escapeHtml(spec.description)}</p>
          <div class="detail-hero__meta">
            <span><strong>Targets:</strong> ${escapeHtml(spec.targets.join(' · '))}</span>
          </div>
          <div class="detail-hero__actions">
            <a href="../../editor/index.html?mode=demo&amp;template=${escapeHtml(spec.defaultTemplate)}&amp;format=${escapeHtml(spec.formatMode)}" target="_blank" rel="noopener" class="btn btn-primary">${escapeHtml(spec.ctaLabel)}</a>
            <a href="../../console/index.html" target="_blank" rel="noopener" class="btn btn-secondary">Open Console</a>
          </div>
        </div>
        <aside class="detail-card">
          <div class="detail-card__cover">
            <img src="../../assets/worlds/emberfall-haven.jpg" alt="${escapeHtml(spec.title)} 2.5HD showcase" />
          </div>
          <div class="detail-card__body">
            <ul class="detail-card__list">
              ${spec.highlights.map(h => `<li>${escapeHtml(h)}</li>`).join('\n              ')}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="site-footer__bottom">
        <span>© 2026 PixoSpritz. Creators own their worlds and keep 90% of hub sales.</span>
        <span>2.5HD Creative Platform · Open <code>.pxz</code> Spec</span>
      </div>
    </div>
  </footer>
  <script src="../../js/site.js"></script>
</body>

</html>
`;
    const outDir = resolve(distDir, 'formats', spec.slug);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(resolve(outDir, 'index.html'), html);
    routes.push({ path: routePath, freq: 'monthly', prio: '0.85' });
  }
  return routes;
}
