import { describe, it, expect } from 'vitest';
import {
  computeSnappedPlacement,
  snapPresetLabel,
  SURFACE_SNAP_PRESETS,
  ANIMATED_DECOR_KINDS,
  OBJECT_CONTACT_MODES,
} from '../model/placementSnap.js';
import { createMapGLState, emitMultiLevelStructure } from '../render/mapWebGLRenderer.js';

describe('placementSnap helpers', () => {
  it('snaps to floor center and floor overlay with anti-Z-fighting bias', () => {
    const center = computeSnappedPlacement({
      cellX: 3,
      cellY: 5,
      groundZ: 2,
      preset: 'floor_center',
    });
    expect(center.pos).toEqual([3, 5, 2]);
    expect(center.mountSurface).toBe('floor');

    const overlay = computeSnappedPlacement({
      cellX: 3,
      cellY: 5,
      groundZ: 2,
      preset: 'floor_overlay',
    });
    expect(overlay.pos[0]).toBe(3);
    expect(overlay.pos[1]).toBe(5);
    expect(overlay.pos[2]).toBeGreaterThan(2);
    expect(overlay.mountSurface).toBe('floor_overlay');
  });

  it('snaps to all 4 walls with anti-clipping clearance and auto-facing', () => {
    const north = computeSnappedPlacement({ cellX: 4, cellY: 4, groundZ: 1, preset: 'wall_north' });
    expect(north.pos).toEqual([4, 3.56, 1.02]);
    expect(north.facing).toBe('Down');
    expect(north.mountSurface).toBe('wall_n');

    const south = computeSnappedPlacement({ cellX: 4, cellY: 4, groundZ: 1, preset: 'wall_south' });
    expect(south.pos).toEqual([4, 4.44, 1.02]);
    expect(south.facing).toBe('Up');

    const west = computeSnappedPlacement({ cellX: 4, cellY: 4, groundZ: 1, preset: 'wall_west' });
    expect(west.pos).toEqual([3.56, 4, 1.02]);
    expect(west.facing).toBe('Right');

    const east = computeSnappedPlacement({ cellX: 4, cellY: 4, groundZ: 1, preset: 'wall_east' });
    expect(east.pos).toEqual([4.44, 4, 1.02]);
    expect(east.facing).toBe('Left');
  });

  it('does not drift across cells when re-snapping an already wall-snapped coordinate', () => {
    const first = computeSnappedPlacement({ cellX: 4, cellY: 4, groundZ: 0, preset: 'wall_north' });
    const second = computeSnappedPlacement({
      cellX: first.pos[0],
      cellY: first.pos[1],
      groundZ: 0,
      preset: 'wall_east',
    });
    expect(second.pos).toEqual([4.44, 4, 0.02]);
  });

  it('snaps to elevated overpass deck Z when present', () => {
    const deck = computeSnappedPlacement({
      cellX: 2,
      cellY: 3,
      groundZ: 0,
      upperZ: 2.5,
      preset: 'elevated_deck',
    });
    expect(deck.pos).toEqual([2, 3, 2.5]);
    expect(deck.mountSurface).toBe('elevated');
  });

  it('exposes labels and catalog metadata', () => {
    expect(snapPresetLabel('wall_north')).toBe('Wall N');
    expect(snapPresetLabel('wall_e')).toBe('Wall E');
    expect(SURFACE_SNAP_PRESETS.length).toBeGreaterThanOrEqual(7);
    expect(ANIMATED_DECOR_KINDS.some(k => k.id === 'wall_decor')).toBe(true);
    expect(OBJECT_CONTACT_MODES.some(m => m.id === 'walkable_top')).toBe(true);
  });
});

describe('emitMultiLevelStructure invisible walkway support', () => {
  const baseScene = {
    tiles: { WOOD_DECK: ['FLAT_ALL', 'wood', 0] },
    tileset: { tileSize: 16, sheetSize: [64, 64], textures: { wood: [0, 0] } },
  };

  it('skips solid deck mesh emission when attr.invisible is true', () => {
    const state = createMapGLState();
    const emitted = emitMultiLevelStructure(
      state,
      baseScene,
      2,
      2,
      0,
      { elevationType: 'overpass', upperZ: 1.5, invisible: true },
      'WOOD_DECK'
    );
    expect(emitted).toBe(0);
    expect(state.scratch.vertexCount).toBe(0);
  });

  it('emits solid deck geometry when attr.invisible is false', () => {
    const state = createMapGLState();
    const emitted = emitMultiLevelStructure(
      state,
      baseScene,
      2,
      2,
      0,
      { elevationType: 'overpass', upperZ: 1.5, invisible: false },
      'WOOD_DECK'
    );
    expect(emitted).toBe(36);
    expect(state.scratch.vertexCount).toBe(36);
  });
});
