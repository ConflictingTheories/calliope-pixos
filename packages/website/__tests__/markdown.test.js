import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(__dirname, '../js/markdown.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox);
const { renderMarkdown } = sandbox.window.PixoSpritzMarkdown;

describe('website zero-dependency markdown renderer', () => {
  it('renders headings with stable IDs and populates TOC for h2/h3', () => {
    const md = '# Title\n\n## First Section\n\n### Sub Topic\n\nBody text.';
    const { html, toc } = renderMarkdown(md);
    expect(html).toContain('<h1 id="title">Title</h1>');
    expect(html).toContain('<h2 id="first-section">First Section</h2>');
    expect(html).toContain('<h3 id="sub-topic">Sub Topic</h3>');
    expect(toc).toEqual([
      { id: 'first-section', level: 2, text: 'First Section' },
      { id: 'sub-topic', level: 3, text: 'Sub Topic' },
    ]);
  });

  it('escapes raw HTML and blocks javascript: URLs', () => {
    const md = '<script>alert(1)</script> [bad](javascript:alert(2))';
    const { html } = renderMarkdown(md);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('javascript:');
  });

  it('renders fenced code blocks, tables, and rewrites relative markdown links', () => {
    const md = [
      '```lua',
      'pixos.say("Keeper", "Hello")',
      '```',
      '',
      '| Key | Value |',
      '| --- | --- |',
      '| Format | `.pxz` |',
      '',
      'See [Tutorial 1](tutorials/01-first-world.md).',
    ].join('\n');

    const { html } = renderMarkdown(md, {
      rewriteDocLink: href => `docs.html?doc=${encodeURIComponent(href)}`,
    });

    expect(html).toContain(
      '<pre><code class="language-lua">pixos.say(&quot;Keeper&quot;, &quot;Hello&quot;)</code></pre>'
    );
    expect(html).toContain('<table><thead><tr><th>Key</th><th>Value</th></tr></thead>');
    expect(html).toContain('<td><code>.pxz</code></td>');
    expect(html).toContain('href="docs.html?doc=tutorials%2F01-first-world.md"');
  });

  it('preserves escaped \\| and inline-code pipes inside Markdown table cells', () => {
    const md = [
      '| Signature | Notes |',
      '| --- | --- |',
      '| `pixos.focus(target: string \\| table)` | Accepts `a | b` |',
    ].join('\n');
    const { html } = renderMarkdown(md);
    expect(html).toContain('<td><code>pixos.focus(target: string | table)</code></td>');
    expect(html).toContain('<td>Accepts <code>a | b</code></td>');
  });
});
