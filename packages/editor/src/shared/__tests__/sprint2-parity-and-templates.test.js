// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BUILT_IN_BEHAVIORS as SHARED_BEHAVIORS } from '../builtInBehaviors.js';
import { BUILT_IN_BEHAVIORS as MAP_BEHAVIORS } from '../../tools/map-editor/render/mapWebGLRenderer.js';
import { BUILT_IN_BEHAVIORS as EDITOR_BEHAVIORS } from '../../tools/world-inspectors/BehaviorEditor.jsx';
import { DEMO_CATALOG, findDemoEntry } from '../hooks/useDemoLoader.js';

const templatesIndexPath = path.resolve(__dirname, '../../data/templates-index.json');
const templatesIndex = JSON.parse(fs.readFileSync(templatesIndexPath, 'utf8'));

describe('Sprint 2 — Studio Render/Behavior Parity & Starter Template Balance', () => {
  it('shares one canonical BUILT_IN_BEHAVIORS registry (including patrol) across Map Editor and BehaviorEditor', () => {
    const sharedIds = SHARED_BEHAVIORS.map(b => b.id);
    expect(sharedIds).toContain('patrol');
    expect(sharedIds).toContain('wander');
    expect(MAP_BEHAVIORS.map(b => b.id)).toEqual(sharedIds);
    expect(EDITOR_BEHAVIORS.map(b => b.id)).toEqual(sharedIds);
  });

  it('guarantees every Studio format mode has at least one Core Starter template', () => {
    const starters = (templatesIndex.templates || []).filter(t => t.tier === 'starter');
    const modes = new Set(starters.map(t => t.formatMode || 'game'));
    expect(modes.has('game')).toBe(true);
    expect(modes.has('visual-novel')).toBe(true);
    expect(modes.has('cinema')).toBe(true);
    expect(modes.has('podcast')).toBe(true);
    expect(starters.map(t => t.id)).toEqual(
      expect.arrayContaining([
        'hello-world',
        'tactical-grid-rpg',
        'souls-lite',
        'action-platformer',
        'point-and-click',
        'life-sim',
        'spatial-puzzle',
        'dialogue-sequence',
        'cinema-short',
        'animated-podcast',
      ])
    );
  });

  it('keeps DEMO_CATALOG scoped to the 21 public original demos', () => {
    expect(DEMO_CATALOG).toHaveLength(21);
    expect(findDemoEntry('ashen-cathedral-souls')?.fileName).toBe('ashen-cathedral-souls.pxz');
    expect(findDemoEntry('clockwork-manor-pnc')?.fileName).toBe('clockwork-manor-pnc.pxz');
  });
});
