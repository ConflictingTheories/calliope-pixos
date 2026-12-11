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
      'Storyteller — cutscenes, dialogue, character builder, RPG database, modes & menus',
    tools: [
      'cutscene-tool',
      'character-builder',
      'avatar-viewer',
      'rpg-database-editor',
      'mode-editor',
      'menu-editor',
      'hud-editor',
    ],
    defaultTool: 'cutscene-tool',
  },
  {
    id: 'craft',
    label: 'Craft',
    description: 'Craftsman — sprites, tilesets, tile composer, 3D blocks, VFX & models',
    tools: [
      'sprite-editor',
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

/** Normalize legacy/registry tool aliases onto canonical rail IDs. */
export function normalizeToolId(toolId) {
  if (toolId === 'project-overview') return 'world-overview';
  if (toolId === 'geometry-editor-3d') return 'geometry-editor';
  return toolId || 'world-overview';
}

/** Resolve the Studio Perspective that owns a given tool ID. */
export function getPerspectiveForTool(toolId) {
  const canonical = normalizeToolId(toolId);
  const found = PERSPECTIVES.find(
    p => p.tools.includes(canonical) || (p.advancedTools && p.advancedTools.includes(canonical))
  );
  return found ? found.id : 'world';
}

/** Get the default tool ID to activate when switching to a perspective. */
export function getDefaultToolForPerspective(perspectiveId) {
  const found = PERSPECTIVES.find(p => p.id === perspectiveId);
  return found ? found.defaultTool : 'world-overview';
}
