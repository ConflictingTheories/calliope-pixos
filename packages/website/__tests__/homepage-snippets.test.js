import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { parsePxcScript } from '../../core-js/src/engine/core/cutscene/PxcParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEBSITE_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WEBSITE_DIR, '..', '..');
const BINDINGS_DIR = path.resolve(REPO_ROOT, 'packages/core-js/src/engine/scripting/bindings');

function stripHtml(html) {
  return html
    .replace(/<[^>]+>/g, '')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"');
}

describe('Website code snippets, tutorial sync, and branding', () => {
  it('verifies homepage PixoScript snippet calls real snake_case core-js bindings', () => {
    const indexHtml = fs.readFileSync(path.join(WEBSITE_DIR, 'index.html'), 'utf8');
    const pxsMatch = indexHtml.match(
      /<pre[^>]*data-tab-panel="pxs"[^>]*><code>([\s\S]*?)<\/code><\/pre>/
    );
    expect(pxsMatch).toBeTruthy();

    const code = stripHtml(pxsMatch[1]);
    const calls = [...code.matchAll(/pixos\.([a-zA-Z0-9_]+)\s*\(/g)].map(m => m[1]);
    expect(calls.length).toBeGreaterThanOrEqual(4);

    const bindingsText = fs
      .readdirSync(BINDINGS_DIR)
      .filter(f => f.endsWith('.js'))
      .map(f => fs.readFileSync(path.join(BINDINGS_DIR, f), 'utf8'))
      .join('\n');

    for (const fnName of calls) {
      expect(fnName).not.toMatch(/[A-Z]/);
      expect(bindingsText).toMatch(new RegExp(`\\b${fnName}\\s*(?::|,|\\(|=)`));
    }
  });

  it('verifies homepage SpritzCut 2.0 snippet parses cleanly with PxcParser', () => {
    const indexHtml = fs.readFileSync(path.join(WEBSITE_DIR, 'index.html'), 'utf8');
    const pxcMatch = indexHtml.match(
      /<pre[^>]*data-tab-panel="pxc"[^>]*><code>([\s\S]*?)<\/code><\/pre>/
    );
    expect(pxcMatch).toBeTruthy();

    const code = stripHtml(pxcMatch[1]);
    const events = parsePxcScript(code);
    const types = events.map(e => e.type);
    expect(types).toContain('mode');
    expect(types).toContain('camera');
    expect(types).toContain('vfx');
    expect(types).toContain('dialogue');
    expect(types).toContain('transition');
    expect(types).toContain('end');
  });

  it('keeps all tutorials in docs/creator/tutorials/ synced to website docs and sidebar', () => {
    const srcTutorials = fs
      .readdirSync(path.join(REPO_ROOT, 'docs/creator/tutorials'))
      .filter(f => f.endsWith('.md'))
      .sort();
    const syncedDir = path.join(WEBSITE_DIR, 'docs/tutorials');
    const docsJs = fs.readFileSync(path.join(WEBSITE_DIR, 'js/docs.js'), 'utf8');
    const ecosystemJson = JSON.parse(
      fs.readFileSync(path.join(WEBSITE_DIR, 'data/ecosystem.json'), 'utf8')
    );

    expect(srcTutorials.length).toBeGreaterThanOrEqual(8);
    for (const file of srcTutorials) {
      expect(fs.existsSync(path.join(syncedDir, file))).toBe(true);
      expect(docsJs).toContain(`tutorials/${file}`);
    }
    expect(ecosystemJson.tutorials.length).toBeGreaterThanOrEqual(srcTutorials.length);
  });

  it('uses canonical 2.5HD and PXSL branding without HD-2D or Mushu Flow', () => {
    const indexHtml = fs.readFileSync(path.join(WEBSITE_DIR, 'index.html'), 'utf8');
    expect(indexHtml).not.toContain('HD-2D');
    expect(indexHtml).not.toContain('Mushu Flow');
    expect(indexHtml).toContain('2.5HD');
  });

  it('includes self-hosting sovereignty beat, visual genre strip, and 9 curated exemplar flagships', () => {
    const indexHtml = fs.readFileSync(path.join(WEBSITE_DIR, 'index.html'), 'utf8');
    const gamesHtml = fs.readFileSync(path.join(WEBSITE_DIR, 'games.html'), 'utf8');
    const catalog = JSON.parse(fs.readFileSync(path.join(WEBSITE_DIR, 'catalog.json'), 'utf8'));
    const eco = JSON.parse(fs.readFileSync(path.join(WEBSITE_DIR, 'data/ecosystem.json'), 'utf8'));

    // Self-hosting & data sovereignty proof beat
    expect(indexHtml).toContain('Cloud Connected or 100% Offline &amp; Self-Hosted.');
    expect(indexHtml).toContain('pixospritz-server');
    expect(indexHtml).toContain('Local Git Sync');

    // Visual genre breadth strip
    for (const label of [
      'Souls-like ARPGs',
      'Platformers',
      'Noir Mysteries',
      'Cozy Sims',
      'Puzzle Adventures',
    ]) {
      expect(indexHtml).toContain(label);
    }

    // Tier tabs in games.html
    expect(gamesHtml).toContain('Exemplar Flagships');
    expect(gamesHtml).toContain('Genre Prototypes &amp; Starter Sandboxes');

    // Exactly 10 curated flagships in both catalog.json and ecosystem.json
    const catFlagships = catalog.cartridges.filter(c => c.showcaseTier === 'flagship');
    const catPrototypes = catalog.cartridges.filter(c => c.showcaseTier === 'prototype');
    expect(catFlagships).toHaveLength(10);
    expect(catFlagships.every(c => c.featured === true)).toBe(true);
    expect(catPrototypes.every(c => c.featured === false)).toBe(true);

    for (const protoId of ['neon-breach-fps', 'starwing-corridor-rail', 'horizon-drift-infinite']) {
      expect(catalog.cartridges.find(c => c.id === protoId)?.showcaseTier).toBe('prototype');
      expect(eco.catalog.find(c => c.id === `game-${protoId}`)?.showcaseTier).toBe('prototype');
    }

    const ecoGames = eco.catalog.filter(i => i.type === 'game');
    expect(ecoGames.filter(g => g.showcaseTier === 'flagship')).toHaveLength(10);
    expect(ecoGames.filter(g => g.featured === true)).toHaveLength(10);
  });
});
