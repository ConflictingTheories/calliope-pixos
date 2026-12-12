import { describe, it, expect } from 'vitest';
import { getTool, resolveToolForFile } from '../toolRegistry.js';
import { getPerspectiveForTool, PERSPECTIVES } from '../perspectives.js';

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

  it('registers world-overview directly without alias drift and places character tools in Craft', () => {
    expect(getTool('world-overview')?.title).toBe('World Overview');
    expect(getTool('rpg-database-editor')?.title).toBe('State & World Database');
    expect(getPerspectiveForTool('character-builder')).toBe('craft');
    expect(getPerspectiveForTool('avatar-viewer')).toBe('craft');
    const craft = PERSPECTIVES.find(p => p.id === 'craft');
    expect(craft.tools).toContain('character-builder');
    expect(craft.tools).toContain('avatar-viewer');
    expect(getPerspectiveForTool('nonexistent-tool')).toBeNull();
  });
});
