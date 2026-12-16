/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – ToolRegistry
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P3-12) Lazy tool capabilities.  Every tool panel loads via
 * React.lazy + dynamic import, so the initial shell bundle no
 * longer parses all 12 tool panels at boot.  Vite code-splits each
 * dynamic import automatically; heavy extras (Monaco workers /
 * languages, html2canvas export, audio analysis, 3D, AI generator)
 * land in their own chunks (see vite.config.js manualChunks).
 *
 * resolveToolForFile(name) centralizes the extension -> tool
 * dispatch that used to live inline in app.jsx.
 */

import React from 'react';

/**
 * Handles define tool.
 * @typedef {Object} ToolDefinition
 * @property {string} id
 * @property {string} title
 * @property {() => Promise<*>} load        dynamic importer (preloading)
 * @property {React.LazyExoticComponent} component
 * @property {(fileName: string) => boolean} matches
 * @property {string} [chunk]  vite chunk hint (documentation)
 * @param {*} def - Def.
 * @returns {{ component: any }}
 */

function defineTool(def) {
  const component = React.lazy(def.load);
  return { ...def, component };
}

/**
 * P6-10 — AI generator isolation.
 *
 * The AI generator is an optional, network-dependent tool. It is isolated
 * on three axes:
 *
 * 1. Build flag: `VITE_AI_GENERATOR=0` excludes the tool (and its chunk)
 *    from the editor build entirely — e.g. for offline/air-gapped builds.
 * 2. Capability gate: the entry carries `requiresProvider: true`; the shell
 *    must treat it as unavailable until a provider is configured. The tool
 *    UI itself renders a "configure API key" state with no key (it ships
 *    without provider config by default).
 * 3. No direct project writes: generation output flows through the shared
 *    validator and the host-supplied `writeFile` — the orchestrator never
 *    touches the project store itself.
 */
const AI_GENERATOR_ENABLED = (() => {
  try {
    return import.meta.env?.VITE_AI_GENERATOR !== '0';
  } catch {
    return true;
  }
})();

/**
 * File extensions opened directly in the Script Editor (code, shaders, data, and docs).
 */
export const SCRIPT_EDITOR_EXTENSIONS = [
  '.pxs',
  '.lua',
  '.md',
  '.markdown',
  '.txt',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.css',
  '.html',
  '.yml',
  '.yaml',
  '.xml',
  '.csv',
];

export const TOOLS = [
  defineTool({
    id: 'world-overview',
    title: 'World Overview',
    load: () => import('../components/ProjectOverview.jsx'),
    matches: () => false,
    chunk: 'tool-overview',
  }),
  defineTool({
    id: 'script-editor',
    title: 'Script Editor',
    load: () => import('../script-editor/ScriptEditorTool.jsx'),
    matches: n => SCRIPT_EDITOR_EXTENSIONS.some(ext => n.endsWith(ext)),
    chunk: 'tool-script',
  }),
  defineTool({
    id: 'cutscene-tool',
    title: 'Cutscene Tool',
    load: () => import('../cutscene-tool/index.jsx'),
    matches: n =>
      n.endsWith('.pxc') ||
      /(?:^|\/)cutscenes\/[^/]+\.json$/i.test(n) ||
      /(?:^|\/)cutscene\.json$/i.test(n),
    chunk: 'tool-cutscene',
  }),
  defineTool({
    id: 'image-preview',
    title: 'Image Preview',
    load: () => import('../image-preview/index.jsx'),
    matches: n => ['.png', '.gif', '.jpg', '.jpeg', '.bmp'].some(e => n.endsWith(e)),
    chunk: 'tool-image',
  }),
  defineTool({
    id: 'audio-preview',
    title: 'Audio Preview',
    load: () => import('../audio-preview/index.jsx'),
    matches: n => ['.mp3', '.wav', '.ogg'].some(e => n.endsWith(e)),
    chunk: 'tool-audio',
  }),
  defineTool({
    id: 'vfx-skill-editor',
    title: 'VFX & Skill Timeline Editor',
    load: () => import('../vfx-skill-editor/VFXSkillEditor.jsx'),
    matches: n => n.endsWith('.vfx.json'),
    chunk: 'tool-vfx',
  }),
  defineTool({
    id: 'rpg-database-editor',
    title: 'State & World Database',
    load: () => import('../rpg-database/RPGDatabaseEditor.jsx'),
    matches: n =>
      n.endsWith('.json') &&
      /(?:^|\/)data\/(?:flags|objects|state-schema|factions|classes|skills|items|bills|stages|senators|statuses|outfits)\.json$/i.test(
        n
      ),
    chunk: 'tool-rpg-db',
  }),
  defineTool({
    id: 'character-builder',
    title: 'Character Designer',
    load: () => import('../character-builder/index.jsx'),
    matches: n =>
      n.endsWith('.json') &&
      !/(?:^|\/)sprites\//i.test(n) &&
      (/(?:^|\/)characters\/[^/]+\.json$/i.test(n) ||
        /(?:^|\/)data\/character-schema\.json$/i.test(n)),
    chunk: 'tool-character-builder',
  }),
  defineTool({
    id: 'avatar-viewer',
    title: 'Universal Avatar (.pxa) Viewer',
    load: () => import('../character-builder/AvatarArchiveViewer.jsx'),
    matches: n => n.endsWith('.pxa'),
    chunk: 'tool-character-builder',
  }),
  defineTool({
    id: 'model-preview',
    title: '3D Model Preview',
    load: () => import('../model-preview/index.jsx'),
    matches: n => ['.obj', '.mtl', '.gltf', '.glb'].some(e => n.endsWith(e)),
    chunk: 'tool-3d',
  }),
  defineTool({
    id: 'sprite-baker',
    title: '3D Sprite Baker',
    load: () => import('../model-preview/SpriteBaker.jsx'),
    matches: () => false,
    chunk: 'tool-3d',
  }),
  defineTool({
    id: 'map-editor',
    title: 'Map Editor',
    load: () => import('../map-editor/UnifiedMapEditor.jsx'),
    matches: n =>
      /(?:^|\/)maps\/[^/]+\/(?:map|cells|heights|attributes)\.json$/i.test(n) ||
      /(?:^|\/)map\.json$/i.test(n),
    chunk: 'tool-map',
  }),
  defineTool({
    id: 'tileset-editor',
    title: 'Tileset Atlas',
    load: () => import('../tileset-editor/TilesetEditor.jsx'),
    matches: n =>
      /(?:^|\/)tileset\.json$/i.test(n) || /(?:^|\/)tilesets\/[^/]+\/tileset\.json$/i.test(n),
    chunk: 'tool-tileset',
  }),
  defineTool({
    id: 'tile-editor',
    title: 'Tile Editor',
    load: () => import('../tile-editor/index.jsx'),
    matches: n => n === 'tiles.json' || n.endsWith('/tiles.json') || n.endsWith('.tile'),
    chunk: 'tool-tile',
  }),
  defineTool({
    id: 'geometry-editor',
    title: '3D Block Geometry',
    load: () => import('../geometry-editor/GeometryEditor3D.jsx'),
    matches: n =>
      /(?:^|\/)geometry\.json$/i.test(n) || /(?:^|\/)tilesets\/[^/]+\/geometry\.json$/i.test(n),
    chunk: 'tool-geometry',
  }),
  defineTool({
    id: 'sprite-editor',
    title: 'Sprite Editor',
    load: () => import('../sprite-editor/index.jsx'),
    matches: n => /(?:^|\/)sprites\/.+\.json$/i.test(n) || /(?:^|\/)sprite\.json$/i.test(n),
    chunk: 'tool-sprite',
  }),
  defineTool({
    id: 'menu-editor',
    title: 'Menu Editor',
    load: () => import('../menu-editor/MenuEditorTool.jsx'),
    matches: n => /(?:^|\/)menus\/.+\.json$/i.test(n) || /(?:^|\/)menus?\.json$/i.test(n),
    chunk: 'tool-menu',
  }),
  defineTool({
    id: 'mode-editor',
    title: 'Mode Editor',
    load: () => import('../components/ModeEditor.jsx'),
    matches: n =>
      /(?:^|\/)modes\/(?:[^/]+\/)?[^/]+\.json$/i.test(n) || /(?:^|\/)modes\.json$/i.test(n),
    chunk: 'tool-mode',
  }),
  defineTool({
    id: 'skybox-editor',
    title: 'Skybox Presets',
    load: () => import('../components/SkyboxEditor.jsx'),
    matches: () => false,
    chunk: 'tool-skybox',
  }),
  defineTool({
    id: 'hud-editor',
    title: 'HUD & UI Studio',
    load: () => import('../hud-editor/index.jsx'),
    matches: n => /(?:^|\/)hud\.json$/i.test(n) || /(?:^|\/)(?:hud|ui)\/.+\.json$/i.test(n),
    chunk: 'tool-hud',
  }),
  defineTool({
    id: 'shader-editor',
    title: 'Shader Editor',
    load: () => import('../components/ShaderEditor.jsx'),
    matches: n => /\.(?:pxsl|glsl|vert|frag)$/i.test(n),
    chunk: 'tool-shader',
  }),
  defineTool({
    id: 'network-editor',
    title: 'Network Editor',
    load: () => import('../components/NetworkEditor.jsx'),
    matches: n => /(?:^|\/)network\.json$/i.test(n),
    chunk: 'tool-network',
  }),
  defineTool({
    id: 'update-tracker',
    title: 'Update Tracker',
    load: () => import('../components/UpdateTracker.jsx'),
    matches: () => false,
    chunk: 'tool-updates',
  }),
  defineTool({
    id: 'ai-generator',
    title: 'AI Generator',
    load: () => import('../ai-generator/index.jsx'),
    matches: () => false, // panel, opened explicitly
    chunk: 'tool-ai',
    // P6-10: optional tool. Excluded from the build when
    // VITE_AI_GENERATOR=0; requires a configured provider at runtime.
    optional: true,
    requiresProvider: true,
    enabled: AI_GENERATOR_ENABLED,
  }),
].filter(t => t.enabled !== false);

/** JSON files fall back to the script editor when no specialist matches. */
export const FALLBACK_TOOL_ID = 'script-editor';

const TOOL_ID_ALIASES = {
  'project-overview': 'world-overview',
  'geometry-editor-3d': 'geometry-editor',
};

/**
 * Gets tool.
 * @param {string} id - ID.
 * @returns {null}
 */
export function getTool(id) {
  const canonical = TOOL_ID_ALIASES[id] || id;
  return TOOLS.find(t => t.id === canonical) || null;
}

/**
 * P6-10 — capability gate for optional tools.
 *
 * Returns false for tools excluded at build time (`enabled: false`) or
 * requiring a provider that isn't configured. `isProviderConfigured` is
 * injected by the shell (which owns the ai-service import) to avoid a
 * registry -> service dependency cycle.
 * @param {string} id - ID.
 * @param {{ isProviderConfigured?: boolean }} [options] - Options object.
 * @returns {boolean}
 */
export function isToolAvailable(id, { isProviderConfigured = false } = {}) {
  const tool = getTool(id);
  if (!tool) return false;
  if (tool.enabled === false) return false;
  if (tool.requiresProvider && !isProviderConfigured) return false;
  return true;
}

/**
 * Build-time flag, exported for tests and the shell.
 * @returns {*}
 */
export function isAiGeneratorEnabled() {
  return AI_GENERATOR_ENABLED;
}

/**
 * Resolve the tool for a file name (lowercased).  Mirrors the legacy
 * app.jsx dispatch order: specialists first, script editor as JSON fallback.
 * @param {string} fileName
 * @returns {ToolDefinition|null}
 */
export function resolveToolForFile(fileName) {
  const name = (fileName || '').toLowerCase();
  for (const tool of TOOLS) {
    if (tool.matches(name)) return tool;
  }
  if (name.endsWith('.json')) return getTool(FALLBACK_TOOL_ID);
  return null;
}

/**
 * Preload a tool's chunk (e.g. on hover) without rendering it. Best-effort.
 * @param {string} id - ID.
 * @returns {*}
 */
export function preloadTool(id) {
  const tool = getTool(id);
  if (!tool) return Promise.resolve();
  return tool.load().catch(() => {});
}
