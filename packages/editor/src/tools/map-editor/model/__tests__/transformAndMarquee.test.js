import { describe, expect, it } from 'vitest';
import { SNAP_MODES, snapEntityPosition, selectEntitiesInMarquee } from '../transformAndMarquee.js';

describe('2.5HD Map Editor Transform Gizmo Snapping & Multi-Select Marquee', () => {
  it('snaps entity positions to grid, half-grid, free, and elevation increments', () => {
    expect(
      snapEntityPosition([2.37, 4.82, 1.26], { snapMode: SNAP_MODES.GRID, elevationSnap: true })
    ).toEqual([2, 5, 1.5]);
    expect(
      snapEntityPosition([2.37, 4.82, 1.26], {
        snapMode: SNAP_MODES.HALF_GRID,
        elevationSnap: true,
      })
    ).toEqual([2.5, 5, 1.5]);
    expect(
      snapEntityPosition([2.37, 4.82, 1.26], { snapMode: SNAP_MODES.FREE, elevationSnap: false })
    ).toEqual([2.37, 4.82, 1.26]);
  });

  it('multi-selects sprites, objects, and lights inside a marquee rectangle', () => {
    const project = ([x, y]) => ({ x: x * 32, y: y * 32 });
    const hits = selectEntitiesInMarquee(
      { startX: 20, startY: 20, endX: 110, endY: 110 },
      {
        sprites: [
          { id: 'hero', pos: [1, 1, 0] },
          { id: 'far_npc', pos: [10, 10, 0] },
        ],
        objects: [{ id: 'crate_1', pos: [3, 2, 0] }],
        lights: [{ id: 'lantern_1', pos: [2, 3, 1] }],
      },
      project
    );

    expect(hits.map(h => `${h.kind}:${h.id}`)).toEqual([
      'sprite:hero',
      'object:crate_1',
      'light:lantern_1',
    ]);
  });
});
