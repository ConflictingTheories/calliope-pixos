import { describe, it, expect } from 'vitest';
import { getTool, resolveToolForFile } from '../toolRegistry.js';
import {
  ALL_WORKSPACE_TOOL_IDS,
  PERSPECTIVES,
  STUDIO_WORKSPACES,
  getWorkspaceById,
  getWorkspaceForTool,
  getPerspectiveForTool,
  getDefaultToolForPerspective,
} from '../perspectives.js';

describe('toolRegistry canonical routing (ED-01 & ED-03)', () => {
  it('routes modes/<id>/mode.json and modes.json to mode-editor', () => {
    expect(resolveToolForFile('modes/explore/mode.json')?.id).toBe('mode-editor');
    expect(resolveToolForFile('modes/tactics/mode.json')?.id).toBe('mode-editor');
    expect(resolveToolForFile('modes/arcade.json')?.id).toBe('mode-editor');
    expect(resolveToolForFile('modes.json')?.id).toBe('mode-editor');
  });

  it('routes nested sprite JSON paths to sprite-editor', () => {
    expect(resolveToolForFile('sprites/characters/avatar.json')?.id).toBe('sprite-editor');
    expect(resolveToolForFile('sprites/npc/elder.json')?.id).toBe('sprite-editor');
    expect(resolveToolForFile('sprites/hero/sprite.json')?.id).toBe('sprite-editor');
    expect(resolveToolForFile('sprite.json')?.id).toBe('sprite-editor');
  });

  it('routes HUD and UI JSON paths to hud-editor', () => {
    expect(resolveToolForFile('hud.json')?.id).toBe('hud-editor');
    expect(resolveToolForFile('hud/tactical.json')?.id).toBe('hud-editor');
    expect(resolveToolForFile('ui/main-hud.json')?.id).toBe('hud-editor');
  });

  it('consolidates Studio into 7 always-visible workspaces with zero hidden tools', () => {
    expect(PERSPECTIVES.map(p => p.id)).toEqual(['world', 'story', 'craft', 'code']);
    expect(STUDIO_WORKSPACES).toHaveLength(7);
    expect(STUDIO_WORKSPACES.map(w => w.id)).toEqual([
      'world',
      'tilesets',
      'characters',
      'story',
      'systems',
      'ui',
      'code',
    ]);

    for (const ws of STUDIO_WORKSPACES) {
      expect(ws.hideViewbarModes).toBeUndefined();
      expect(ws.advancedTools).toBeUndefined();
      expect(ws.tools.length).toBeGreaterThanOrEqual(2);
      for (const tool of ws.tools) {
        expect(getWorkspaceForTool(tool.id)?.id).toBe(ws.id);
      }
    }

    expect(getTool('world-overview')?.title).toBe('World Overview');
    expect(getTool('game-database-editor')?.title).toBe('State & World Database');
    expect(ALL_WORKSPACE_TOOL_IDS).toContain('avatar-viewer');
    expect(ALL_WORKSPACE_TOOL_IDS).toContain('shader-editor');
    expect(ALL_WORKSPACE_TOOL_IDS).toContain('update-tracker');

    expect(getWorkspaceById('tilesets')?.defaultTool).toBe('tileset-editor');
    expect(getWorkspaceForTool('tileset-editor')?.id).toBe('tilesets');
    expect(getWorkspaceForTool('tile-editor')?.id).toBe('tilesets');
    expect(getWorkspaceForTool('geometry-editor')?.id).toBe('tilesets');
    expect(getWorkspaceForTool('character-builder')?.id).toBe('characters');
    expect(getWorkspaceForTool('avatar-viewer')?.id).toBe('characters');
    expect(getWorkspaceForTool('model-preview')?.id).toBe('characters');
    expect(getWorkspaceForTool('cutscene-tool')?.id).toBe('story');
    expect(getWorkspaceForTool('game-database-editor')?.id).toBe('systems');
    expect(getWorkspaceForTool('hud-editor')?.id).toBe('ui');
    expect(getWorkspaceForTool('menu-editor')?.id).toBe('ui');
    expect(getWorkspaceForTool('shader-editor')?.id).toBe('code');
    expect(getWorkspaceForTool('update-tracker')?.id).toBe('code');

    expect(getPerspectiveForTool('tileset-editor')).toBe('world');
    expect(getPerspectiveForTool('geometry-editor')).toBe('world');
    expect(getPerspectiveForTool('character-builder')).toBe('craft');
    expect(getPerspectiveForTool('hud-editor')).toBe('craft');
    expect(getPerspectiveForTool('game-database-editor')).toBe('story');
    expect(getPerspectiveForTool('shader-editor')).toBe('code');
    expect(getDefaultToolForPerspective('craft')).toBe('sprite-editor');
    expect(getDefaultToolForPerspective('tilesets')).toBe('tileset-editor');
    expect(getPerspectiveForTool('nonexistent-tool')).toBeNull();
  });

  it('routes markdown and script text files to script-editor and .pxsl shaders to shader-editor', () => {
    expect(resolveToolForFile('README.md')?.id).toBe('script-editor');
    expect(resolveToolForFile('docs/lore.markdown')?.id).toBe('script-editor');
    expect(resolveToolForFile('scripts/intro.pxs')?.id).toBe('script-editor');
    expect(resolveToolForFile('shaders/bloom.pxsl')?.id).toBe('shader-editor');
    expect(resolveToolForFile('shaders/water.glsl')?.id).toBe('shader-editor');
    expect(resolveToolForFile('notes.txt')?.id).toBe('script-editor');
  });
});
