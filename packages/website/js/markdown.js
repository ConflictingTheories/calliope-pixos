/**
 * PixoSpritz Website — Zero-Dependency Markdown Renderer
 *
 * Converts synced creator Markdown docs into safe HTML with:
 * - Heading anchors + extracted table of contents entries
 * - Fenced code blocks, inline code, tables, blockquotes, lists, horizontal rules
 * - Automatic rewriting of relative `.md` links to `docs.html?doc=...`
 */
(function () {
  /**
   * Escapes special characters HTML.
   * @param {string} str - Str.
   * @returns {string}
   */
  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Converts a string into a URL-friendly slug.
   * @param {string} text - Text.
   * @returns {string}
   */
  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/`[^`]*`/g, s => s.slice(1, -1))
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }

  /**
   * @param {*} rawHref - Raw href.
   * @param {Function} rewriteDocLink - Rewrite doc link.
   * @returns {string}
   */
  function safeUrl(rawHref, rewriteDocLink) {
    const href = String(rawHref || '').trim();
    if (!href) return '#';
    if (/^(?:javascript|data|vbscript):/i.test(href)) return '#';
    if (typeof rewriteDocLink === 'function' && !/^(?:https?:|mailto:|#)/i.test(href)) {
      return rewriteDocLink(href);
    }
    return href;
  }

  /**
   * Renders inline.
   * @param {string} raw - Raw.
   * @param {*} rewriteDocLink - Rewrite doc link.
   * @returns {string}
   */
  function renderInline(raw, rewriteDocLink) {
    const codeSpans = [];
    let text = String(raw || '').replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeSpans.length;
      codeSpans.push(`<code>${escHtml(code)}</code>`);
      return `@@PXCODE_${idx}@@`;
    });

    text = escHtml(text);

    // Links: [label](url)
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_, label, url) => {
      const resolved = safeUrl(url, rewriteDocLink);
      const external = /^https?:\/\//i.test(resolved);
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escHtml(resolved)}"${attrs}>${label}</a>`;
    });

    // Strong, emphasis, strikethrough
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>');

    // Restore inline code spans
    text = text.replace(/@@PXCODE_(\d+)@@/g, (_, i) => codeSpans[Number(i)] || '');
    return text;
  }

  /**
   * Checks whether table divider.
   * @param {*} line - Line.
   * @returns {boolean}
   */
  function isTableDivider(line) {
    return /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
  }

  /**
   * Splits a Markdown table row on unescaped `|` delimiters outside inline backtick spans.
   * Unescapes `\|` to `|` in returned cell values.
   * @param {string} line - Line.
   * @returns {Array<string>}
   */
  function splitTableRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);

    const cells = [];
    let current = '';
    let inCode = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\\' && s[i + 1] === '|') {
        current += '|';
        i += 1;
        continue;
      }
      if (ch === '`') {
        inCode = !inCode;
        current += ch;
        continue;
      }
      if (ch === '|' && !inCode) {
        cells.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    }
    cells.push(current.trim());
    return cells;
  }

  /**
   * Renders markdown.
   * @param {string} markdown - Markdown.
   * @param {{ rewriteDocLink?: any }} [options] - Options.
   * @returns {{ html: string, toc: Array<any> }}
   */
  function renderMarkdown(markdown, options = {}) {
    const rewriteDocLink = options.rewriteDocLink || null;
    const lines = String(markdown || '')
      .replace(/\r\n?/g, '\n')
      .split('\n');
    const out = [];
    const toc = [];
    const slugCounts = new Map();

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      // Blank line
      if (/^\s*$/.test(line)) {
        i += 1;
        continue;
      }

      // Fenced code block
      const fence = line.match(/^\s*```([\w-]*)\s*$/);
      if (fence) {
        const lang = fence[1] || '';
        const codeLines = [];
        i += 1;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1; // consume closing fence
        const cls = lang ? ` class="language-${escHtml(lang)}"` : '';
        out.push(`<pre><code${cls}>${escHtml(codeLines.join('\n'))}</code></pre>`);
        continue;
      }

      // Horizontal rule
      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
        out.push('<hr>');
        i += 1;
        continue;
      }

      // Headings
      const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        const rawText = heading[2];
        const baseSlug = slugify(rawText) || `section-${toc.length + 1}`;
        const seen = slugCounts.get(baseSlug) || 0;
        slugCounts.set(baseSlug, seen + 1);
        const id = seen > 0 ? `${baseSlug}-${seen + 1}` : baseSlug;
        if (level === 2 || level === 3) {
          toc.push({ id, level, text: rawText.replace(/`([^`]+)`/g, '$1') });
        }
        out.push(
          `<h${level} id="${escHtml(id)}">${renderInline(rawText, rewriteDocLink)}</h${level}>`
        );
        i += 1;
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i += 1;
        }
        const inner = renderMarkdown(quoteLines.join('\n'), options).html;
        out.push(`<blockquote>${inner}</blockquote>`);
        continue;
      }

      // Table
      if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        const headers = splitTableRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|') && !/^\s*$/.test(lines[i])) {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        const thead = `<thead><tr>${headers.map(h => `<th>${renderInline(h, rewriteDocLink)}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${rows
          .map(
            r =>
              `<tr>${headers.map((_, idx) => `<td>${renderInline(r[idx] || '', rewriteDocLink)}</td>`).join('')}</tr>`
          )
          .join('')}</tbody>`;
        out.push(`<table>${thead}${tbody}</table>`);
        continue;
      }

      // Unordered or ordered list
      const listMatch = line.match(/^\s*([-*+]|\d+\.)\s+(.+)$/);
      if (listMatch) {
        const ordered = /\d+\./.test(listMatch[1]);
        const tag = ordered ? 'ol' : 'ul';
        const items = [];
        while (i < lines.length) {
          const m = lines[i].match(ordered ? /^\s*\d+\.\s+(.+)$/ : /^\s*[-*+]\s+(.+)$/);
          if (!m) break;
          items.push(`<li>${renderInline(m[1], rewriteDocLink)}</li>`);
          i += 1;
        }
        out.push(`<${tag}>${items.join('')}</${tag}>`);
        continue;
      }

      // Paragraph
      const paraLines = [];
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !/^\s*```/.test(lines[i]) &&
        !/^#{1,6}\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) &&
        !/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(lines[i])
      ) {
        paraLines.push(lines[i].trim());
        i += 1;
      }
      out.push(`<p>${renderInline(paraLines.join(' '), rewriteDocLink)}</p>`);
    }

    return { html: out.join('\n'), toc };
  }

  if (typeof window !== 'undefined') {
    window.PixoSpritzMarkdown = { renderMarkdown };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { renderMarkdown };
  }
})();
