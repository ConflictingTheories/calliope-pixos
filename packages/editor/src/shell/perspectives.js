/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Studio Perspectives
 * ---------------------------------------------------------------
 * Blender / Godot-inspired workspace perspectives tailored to the
 * PixoSpritz creator workflow:
 *   - World  (World Builder: zones, maps, portals, lighting)
 *   - Story  (Storyteller: cutscenes, RPG database, modes, menus)
 *   - Craft  (Craftsman: sprites, tilesets, tiles, 3D blocks, VFX, models)
 *   - Code   (Technician: PixoScript, shaders, network, AI, history)
 */

import { isAiGeneratorEnabled } from './toolRegistry.js';

export const PERSPECTIVES = [
  {
    id: 'world',
    label: 'World',
    description: 'World Builder — zones, 2.5D/3D maps, portals, lighting & triggers',
    tools: ['world-overview', 'map-editor'],
    defaultTool: 'world-overview',
  },
  {
    id: 'story',
    label: 'Story',
    description:
      'Story & Systems — cutscenes, dialogue, State & World Database, game modes, HUD & menus',
    tools: ['cutscene-tool', 'rpg-database-editor', 'mode-editor', 'menu-editor', 'hud-editor'],
    defaultTool: 'cutscene-tool',
  },
  {
    id: 'craft',
    label: 'Craft',
    description:
      'Craftsman — sprites, Character Designer & Avatars (.pxa), tilesets, tile composer, 3D blocks, VFX & models',
    tools: [
      'sprite-editor',
      'character-builder',
      'avatar-viewer',
      'sprite-baker',
      'tileset-editor',
      'tile-editor',
      'geometry-editor',
      'vfx-skill-editor',
      'model-preview',
    ],
    defaultTool: 'sprite-editor',
  },
  {
    id: 'code',
    label: 'Code',
    description: 'Technician — PixoScript & advanced runtime tools',
    tools: ['script-editor'],
    advancedTools: [
      'shader-editor',
      'network-editor',
      ...(isAiGeneratorEnabled() ? ['ai-generator'] : []),
      'update-tracker',
    ],
    defaultTool: 'script-editor',
  },
];

/** Tools tucked behind Progressive Disclosure (secondary tabs / Command Palette Ctrl+K). */
export const ADVANCED_TOOLS = new Set([
  'shader-editor',
  'network-editor',
  'ai-generator',
  'update-tracker',
]);

/** Tools that render their own built-in inspector/sidebars and suppress Shell's auto-inspector. */
export const TOOLS_WITH_OWN_INSPECTOR = new Set([
  'world-overview',
  'map-editor',
  'hud-editor',
  'sprite-editor',
  'sprite-baker',
  'tileset-editor',
  'tile-editor',
  'geometry-editor',
  'cutscene-tool',
  'character-builder',
  'rpg-database-editor',
  'vfx-skill-editor',
  'menu-editor',
  'mode-editor',
  'shader-editor',
  'network-editor',
]);

/** Canonical tool ID resolution (normalizes known legacy aliases). */
export function normalizeToolId(toolId) {
  if (!toolId) return 'world-overview';
  if (toolId === 'project-overview') return 'world-overview';
  if (toolId === 'geometry-editor-3d') return 'geometry-editor';
  return toolId;
}

/**
 * Resolve the Studio Perspective that owns a given tool ID.
 * Returns null for unknown tool IDs so callers can handle them explicitly.
 */
export function getPerspectiveForTool(toolId) {
  if (!toolId) return null;
  const canonical = normalizeToolId(toolId);
  const found = PERSPECTIVES.find(
    p => p.tools.includes(canonical) || (p.advancedTools && p.advancedTools.includes(canonical))
  );
  return found ? found.id : null;
}

/** Get the default tool ID to activate when switching to a perspective. */
export function getDefaultToolForPerspective(perspectiveId) {
  const found = PERSPECTIVES.find(p => p.id === perspectiveId);
  return found ? found.defaultTool : 'world-overview';
}
