import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import {
  escapeHtml,
  generateCatalogSeoPages,
  renderCatalogDetailHtml,
  toSafeSlug,
} from '../scripts/generate-seo-pages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootPkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'package.json'), 'utf8')
);
const SITE_ORIGIN = String(rootPkg.homepage || '').replace(/\/+$/, '');

describe('Static catalog SEO detail page generator', () => {
  it('escapes HTML special characters and sanitizes slugs', () => {
    expect(escapeHtml('<script>"x" & \'y\'</script>')).toBe(
      '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;'
    );
    expect(toSafeSlug('Game: Astral / Sanctum!')).toBe('game-astral-sanctum');
  });

  it('renders VideoGame JSON-LD and Console/Studio CTAs for game cartridges', () => {
    const { routePath, html } = renderCatalogDetailHtml(
      {
        id: 'game-emberfall-haven',
        type: 'game',
        title: 'Emberfall Haven',
        category: '2.5HD RPG',
        creatorName: 'PixoSpritz Studio',
        priceCents: 0,
        format: '.pxz',
        downloadPath: 'demos/emberfall-haven/emberfall-haven.pxz',
        description: 'Lantern-lit 2.5HD frontier village.',
        tags: ['2.5HD', 'RPG'],
      },
      { siteOrigin: SITE_ORIGIN }
    );

    expect(routePath).toBe('/games/game-emberfall-haven/');
    expect(html).toContain('"@type": "VideoGame"');
    expect(html).toContain(`${SITE_ORIGIN}/games/game-emberfall-haven/`);
    expect(html).toContain('Play in Console');
    expect(html).toContain('Remix in Studio');
    expect(html).not.toContain('HD-2D');
  });

  it('writes detail pages into dist/games/<slug>/ and dist/store/<slug>/', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixos-seo-'));
    try {
      const routes = generateCatalogSeoPages(
        tmpDir,
        [
          {
            id: 'game-demo',
            type: 'game',
            title: 'Demo World',
            featured: true,
          },
          {
            id: 'asset-hero-pack',
            type: 'asset',
            title: 'Hero Pack',
            archiveUrl: '/packs/hero-rig-pack.pxpack',
            priceCents: 499,
          },
        ],
        { siteOrigin: SITE_ORIGIN }
      );

      expect(routes).toHaveLength(2);
      expect(fs.existsSync(path.join(tmpDir, 'games', 'game-demo', 'index.html'))).toBe(true);
      const packHtml = fs.readFileSync(
        path.join(tmpDir, 'store', 'asset-hero-pack', 'index.html'),
        'utf8'
      );
      expect(packHtml).toContain('"@type": "Product"');
      expect(packHtml).toContain('$4.99 USD');
      expect(packHtml).toContain('Download .pxpack');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
