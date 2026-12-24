/**
 * PixoSpritz Website — Creator Documentation Portal
 * Loads synced Markdown docs from `docs/` using `window.PixoSpritzMarkdown`.
 */
(function () {
  const DOC_GROUPS = [
    {
      label: 'Start Here',
      items: [
        { topic: 'mental-models', title: 'Mental Models', file: 'MENTAL_MODELS.md' },
        { topic: 'getting-started', title: 'Getting Started', file: 'GETTING_STARTED.md' },
        { topic: 'editor-guide', title: 'PixoSpritz Studio IDE', file: 'STUDIO_IDE.md' },
        { topic: 'glossary', title: 'Glossary', file: 'GLOSSARY.md' },
      ],
    },
    {
      label: 'Worldbuilding & Code',
      items: [
        { topic: 'zones-portals', title: 'Zones & Portals', file: 'ZONES_AND_PORTALS.md' },
        { topic: 'scripting', title: 'PixoScript Guide', file: 'PIXOSCRIPT_GUIDE.md' },
        { topic: 'pixoscript-ref', title: 'PixoScript Reference', file: 'PIXOSCRIPT_REFERENCE.md' },
        { topic: 'stdlib', title: 'PixoScript Stdlib', file: 'stdlib.md' },
        { topic: 'cutscenes-vfx', title: 'Cutscenes & VFX', file: 'CUTSCENES_AND_VFX.md' },
        { topic: 'multiplayer', title: 'Multiplayer Guide', file: 'MULTIPLAYER_GUIDE.md' },
        { topic: 'modding-packs', title: 'Modding & Asset Packs', file: 'MODDING_AND_PACKS.md' },
        { topic: 'ai-local', title: 'Local-First AI Studio', file: 'ai-generator-local-first.md' },
      ],
    },
    {
      label: 'Tutorials',
      items: [
        { topic: 'tutorials', title: 'Tutorials Overview', file: 'TUTORIALS.md' },
        { topic: 'tut-01', title: '01 · Your First World', file: 'tutorials/01-first-world.md' },
        {
          topic: 'tut-02',
          title: '02 · NPCs & Dialogue',
          file: 'tutorials/02-npcs-and-dialogue.md',
        },
        {
          topic: 'tut-03',
          title: '03 · Cutscenes & VFX',
          file: 'tutorials/03-cutscenes-and-vfx.md',
        },
        {
          topic: 'tut-04',
          title: '04 · Modes & HUD',
          file: 'tutorials/04-custom-modes-and-hud.md',
        },
        {
          topic: 'tut-05',
          title: '05 · Multiplayer & BYOC',
          file: 'tutorials/05-multiplayer-and-byoc.md',
        },
        {
          topic: 'tut-06',
          title: '06 · Tilesets & 3D Blocks',
          file: 'tutorials/06-tileset-and-3d-blocks.md',
        },
        {
          topic: 'tut-07',
          title: '07 · Characters & Saves',
          file: 'tutorials/07-characters-database-and-saves.md',
        },
        {
          topic: 'tut-08',
          title: '08 · Triggers & Debugging',
          file: 'tutorials/08-triggers-behaviors-and-debugging.md',
        },
        {
          topic: 'tut-09',
          title: '09 · PixoFX (.pxfx) VFX',
          file: 'tutorials/09-pixofx-custom-pixel-vfx.md',
        },
      ],
    },
    {
      label: 'Reference & Desktop',
      items: [
        { topic: 'desktop-offline', title: 'Desktop & Offline', file: 'DESKTOP_AND_OFFLINE.md' },
        { topic: 'creator-economy', title: 'Creator Economy', file: 'CREATOR_ECONOMY.md' },
        { topic: 'faq', title: 'Creator FAQ', file: 'FAQ.md' },
      ],
    },
    {
      label: 'Advanced · Cartridge & Asset Specs',
      items: [
        { topic: 'spritz-format', title: 'Spritz (.pxz) Format', file: 'SPRITZ_FORMAT.md' },
        {
          topic: 'tileset-map-spec',
          title: 'Maps, Tilesets & 2.5HD',
          file: 'TILESET_AND_MAP_SPEC.md',
        },
        { topic: 'cutscenes-spec', title: 'SpritzCut (.pxc) Spec', file: 'cutscenes.md' },
        { topic: 'pxfx-spec', title: 'PixoFX (.pxfx) Spec', file: 'pxfx.md' },
        {
          topic: 'byoc-spec',
          title: 'Universal Avatar (.pxa)',
          file: 'UNIVERSAL_AVATAR_BYOC.md',
        },
        {
          topic: 'asset-style-spec',
          title: 'Asset Style & Rig Spec',
          file: 'ASSET_STYLE_AND_SPEC.md',
        },
        { topic: 'pxsl-spec', title: 'PXSL Shader Language', file: 'PXSL_SPEC.md' },
      ],
    },
    {
      label: 'Advanced · Engine Runtime & Conformance',
      items: [
        {
          topic: 'engine-runtime-spec',
          title: 'Engine Runtime Spec',
          file: 'ENGINE_RUNTIME_SPEC.md',
        },
        {
          topic: 'pixoscript-vm-spec',
          title: 'PixoScript VM & Sandbox',
          file: 'PIXOSCRIPT_VM_SPEC.md',
        },
        {
          topic: 'conformance-schemas',
          title: 'Schemas, Shaders & Conformance',
          file: 'CONFORMANCE_AND_SCHEMAS.md',
        },
      ],
    },
  ];

  const FLAT_DOCS = DOC_GROUPS.flatMap(g => g.items);

  const TOPIC_ALIASES = {
    format: 'spritz-format',
    api: 'pixoscript-ref',
    pxfx: 'pxfx-spec',
    'vfx-cutscenes': 'cutscenes-vfx',
    'character-designer': 'editor-guide',
    'state-database': 'mental-models',
  };

  /**
   * Finds doc by topic or file.
   * @param {*} rawTopic - Raw topic.
   * @param {*} rawFile - Raw file.
   * @returns {Record<string, any>|null}
   */
  function findDocByTopicOrFile(rawTopic, rawFile) {
    if (rawFile) {
      const clean = rawFile.replace(/^\/?docs\//i, '').replace(/^\.\//, '');
      const byFile = FLAT_DOCS.find(d => d.file.toLowerCase() === clean.toLowerCase());
      if (byFile) return byFile;
    }
    const key = TOPIC_ALIASES[rawTopic] || rawTopic || 'mental-models';
    return FLAT_DOCS.find(d => d.topic === key) || null;
  }

  /**
   * Rewrites doc link.
   * @param {string} href - Href.
   * @param {*} currentFile - Current file.
   * @returns {string}
   */
  function rewriteDocLink(href, currentFile) {
    const [pathPart, hashPart] = href.split('#');
    if (!pathPart) return href;

    // Resolve relative paths like `tutorials/01-first-world.md` or `specs/formats/map.schema.json`
    const baseDir = currentFile.includes('/')
      ? currentFile.slice(0, currentFile.lastIndexOf('/') + 1)
      : '';
    const segments = `${baseDir}${pathPart}`.split('/');
    const resolved = [];
    for (const seg of segments) {
      if (!seg || seg === '.') continue;
      if (seg === '..') resolved.pop();
      else resolved.push(seg);
    }
    const normalized = resolved.join('/');

    if (/^specs\/.+\.(?:json|glsl)$/i.test(normalized)) {
      return `docs.html?raw=${encodeURIComponent(normalized)}`;
    }
    if (!/\.md$/i.test(pathPart)) return href;

    const matched = FLAT_DOCS.find(
      d =>
        d.file.toLowerCase() === normalized.toLowerCase() ||
        d.file.toLowerCase() === pathPart.replace(/^\.\//, '').toLowerCase()
    );
    const hash = hashPart ? `#${hashPart}` : '';
    if (matched) return `docs.html?topic=${encodeURIComponent(matched.topic)}${hash}`;
    return `docs.html?doc=${encodeURIComponent(normalized)}${hash}`;
  }

  /**
   * Renders sidebar.
   * @param {*} activeTopic - Active topic.
   */
  function renderSidebar(activeTopic) {
    const navEl = document.getElementById('docsSidebar');
    if (!navEl) return;
    const esc = window.PixoSpritzSite.esc;
    navEl.innerHTML = DOC_GROUPS.map(
      group => `
      <div class="docs-sidebar__group">
        <h2 class="docs-sidebar__heading">${esc(group.label)}</h2>
        <ul class="docs-sidebar__list">
          ${group.items
            .map(
              item => `
            <li>
              <a href="docs.html?topic=${encodeURIComponent(item.topic)}"
                 class="${item.topic === activeTopic ? 'is-active' : ''}">
                ${esc(item.title)}
              </a>
            </li>`
            )
            .join('')}
        </ul>
      </div>`
    ).join('');
  }

  /**
   * Renders TOC.
   * @param {Array} toc - TOC.
   */
  function renderToc(toc) {
    const tocEl = document.getElementById('docsToc');
    if (!tocEl) return;
    const esc = window.PixoSpritzSite.esc;
    if (!toc || toc.length === 0) {
      tocEl.innerHTML = '';
      return;
    }
    tocEl.innerHTML = `
      <h2 class="docs-toc__title">On this page</h2>
      <ul class="docs-toc__list">
        ${toc
          .map(
            item => `
          <li class="${item.level === 3 ? 'is-sub' : ''}">
            <a href="#${esc(item.id)}">${esc(item.text)}</a>
          </li>`
          )
          .join('')}
      </ul>`;
  }

  /**
   * Renders pager.
   * @param {*} activeTopic - Active topic.
   */
  function renderPager(activeTopic) {
    const pagerEl = document.getElementById('docsPager');
    if (!pagerEl) return;
    const esc = window.PixoSpritzSite.esc;
    const idx = FLAT_DOCS.findIndex(d => d.topic === activeTopic);
    const prev = idx > 0 ? FLAT_DOCS[idx - 1] : null;
    const next = idx >= 0 && idx < FLAT_DOCS.length - 1 ? FLAT_DOCS[idx + 1] : null;
    pagerEl.innerHTML = `
      <div>${prev ? `<a class="btn btn-ghost btn-sm" href="docs.html?topic=${encodeURIComponent(prev.topic)}">← ${esc(prev.title)}</a>` : ''}</div>
      <div>${next ? `<a class="btn btn-secondary btn-sm" href="docs.html?topic=${encodeURIComponent(next.topic)}">${esc(next.title)} →</a>` : ''}</div>
    `;
  }

  /**
   * Initializes docs.
   * @returns {Promise<void>}
   */
  async function initDocs() {
    const contentEl = document.getElementById('doc-content');
    if (!contentEl) return;

    const params = new URLSearchParams(window.location.search);
    const rawPath = params.get('raw');
    const esc = window.PixoSpritzSite.esc;

    if (rawPath) {
      const safeRaw =
        rawPath.startsWith('specs/') &&
        !rawPath.includes('..') &&
        /\.(?:json|glsl)$/i.test(rawPath);
      renderSidebar('conformance-schemas');
      if (!safeRaw) {
        contentEl.innerHTML = `<h1>Invalid Spec Artifact</h1><p>Requested artifact path is not permitted.</p>`;
        return;
      }
      const fileName = rawPath.split('/').pop();
      document.title = `${fileName} — PixoSpritz Specs`;
      try {
        const res = await fetch(`docs/${rawPath}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        const lang = rawPath.endsWith('.glsl') ? 'glsl' : 'json';
        contentEl.innerHTML = `
          <p><a href="docs.html?topic=conformance-schemas">← Schemas, Shaders &amp; Conformance</a></p>
          <h1><code>${esc(fileName)}</code></h1>
          <p><code>${esc(rawPath)}</code> · <a class="btn btn-secondary btn-sm" href="docs/${esc(rawPath)}" download="${esc(fileName)}">Download raw file</a></p>
          <pre><code class="language-${esc(lang)}">${esc(text)}</code></pre>
        `;
        renderToc([]);
        const pagerEl = document.getElementById('docsPager');
        if (pagerEl) pagerEl.innerHTML = '';
      } catch (err) {
        contentEl.innerHTML = `<h1>Unable to Load Artifact</h1><p>Could not fetch <code>docs/${esc(rawPath)}</code> (${esc(err.message)}).</p>`;
      }
      return;
    }

    const docEntry = findDocByTopicOrFile(params.get('topic'), params.get('doc'));

    renderSidebar(docEntry?.topic || '');

    if (!docEntry) {
      contentEl.innerHTML = `
        <h1>Document Not Found</h1>
        <p>That documentation topic could not be found. Start with <a href="docs.html?topic=mental-models">Mental Models</a> or browse the sidebar.</p>
      `;
      return;
    }

    document.title = `${docEntry.title} — PixoSpritz Docs`;
    renderPager(docEntry.topic);

    try {
      const res = await fetch(`docs/${docEntry.file}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const markdown = await res.text();
      const rendered = window.PixoSpritzMarkdown.renderMarkdown(markdown, {
        rewriteDocLink: href => rewriteDocLink(href, docEntry.file),
      });
      contentEl.innerHTML = rendered.html;
      renderToc(rendered.toc);
    } catch (err) {
      contentEl.innerHTML = `
        <h1>Unable to Load Documentation</h1>
        <p>Could not fetch <code>docs/${esc(docEntry.file)}</code> (${esc(err.message)}).</p>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', initDocs);
})();
