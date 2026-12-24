import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const jsDir = resolve(__dirname, '../js');

/**
 * Loads `window.PixoSpritzSite.esc` from `site.js` in a minimal sandbox.
 * @returns {(value: any) => string}
 */
function loadSiteEscaper() {
  const source = readFileSync(resolve(jsDir, 'site.js'), 'utf8');
  const sandbox = {
    window: {
      location: { pathname: '/', search: '', hostname: 'localhost' },
      addEventListener: () => {},
      matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    },
    document: {
      documentElement: { setAttribute: () => {}, getAttribute: () => null },
      addEventListener: () => {},
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    localStorage: { getItem: () => null, setItem: () => {} },
    URLSearchParams,
    console,
  };
  vm.runInNewContext(source, sandbox);
  return sandbox.window.PixoSpritzSite.esc;
}

describe('website DOM sanitization regression guard', () => {
  it('escapes HTML special characters in PixoSpritzSite.esc', () => {
    const esc = loadSiteEscaper();
    const payload = `<script>alert("xss")</script><img src=x onerror='bad()'>&`;
    const escaped = esc(payload);
    expect(escaped).not.toContain('<script>');
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped).toContain('&amp;');
    expect(escaped).toContain('&quot;xss&quot;');
  });

  it('guards every innerHTML assignment in ecosystem.js and ecosystem-portal.js', () => {
    for (const file of ['ecosystem.js', 'ecosystem-portal.js']) {
      const source = readFileSync(resolve(jsDir, file), 'utf8');
      const lines = source.split('\n');
      const innerHtmlMatches = lines
        .map((line, idx) => ({ line, num: idx + 1 }))
        .filter(({ line }) => line.includes('.innerHTML ='));

      expect(innerHtmlMatches.length).toBeGreaterThan(0);

      for (const { line, num } of innerHtmlMatches) {
        const block = lines.slice(num - 1, Math.min(lines.length, num + 12)).join('\n');
        const hasDynamicTemplate = /\$\{/.test(block);
        if (!hasDynamicTemplate) continue;
        // Every dynamic template interpolation assigned to innerHTML must either escape
        // with esc(...), coerce via Number(...), or delegate to a known-safe card builder.
        const usesSafePattern =
          /\besc\(/.test(block) ||
          /Number\(/.test(block) ||
          /\bbuild(?:Game|Asset)Card\b/.test(block);
        expect(
          usesSafePattern,
          `${file}:${num} assigns a dynamic template to innerHTML without esc()/Number()/card builder`
        ).toBe(true);
      }
    }
  });
});
