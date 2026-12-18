import { describe, expect, it } from 'vitest';
import { pickInspectTarget, projectWorldToCanvas } from '../../playtest/sceneTestInspect.js';

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

describe('sceneTestInspect', () => {
  it('projects world origin to canvas center under identity matrices', () => {
    const pt = projectWorldToCanvas({ x: 0, y: 0, z: 0 }, IDENTITY, IDENTITY, 800, 600);
    expect(pt).toEqual({ x: 400, y: 300 });
  });

  it('picks an NPC script when Alt+Clicking near a scripted sprite', () => {
    const engine = {
      renderManager: { uProjMat: IDENTITY, camera: { uViewMat: IDENTITY } },
      spritz: {
        world: {
          currentZone: {
            id: 'town_square',
            spriteList: [
              {
                id: 'elder',
                name: 'Village Elder',
                pos: { x: 0, y: 0, z: 0 },
                interactScript: 'scripts/sprite/elder_talk.pxs',
              },
            ],
            portals: [],
          },
        },
      },
    };

    const target = pickInspectTarget(engine, 405, 298, 800, 600, 'town_square');
    expect(target).toEqual({
      kind: 'script',
      label: 'Village Elder',
      entityId: 'elder',
      zoneId: 'town_square',
      path: 'scripts/sprite/elder_talk.pxs',
    });
  });

  it('picks a portal when Alt+Clicking near a zone portal', () => {
    const engine = {
      renderManager: { uProjMat: IDENTITY, camera: { uViewMat: IDENTITY } },
      spritz: {
        world: {
          currentZone: {
            id: 'town_square',
            spriteList: [],
            portals: [{ id: 'north_gate', name: 'North Gate', pos: { x: 0.5, y: 0, z: 0 } }],
          },
        },
      },
    };

    // x=0.5 in NDC maps to (0.5 * 0.5 + 0.5) * 800 = 600
    const target = pickInspectTarget(engine, 595, 302, 800, 600, 'town_square');
    expect(target).toEqual({
      kind: 'portal',
      label: 'North Gate',
      entityId: 'north_gate',
      zoneId: 'town_square',
      path: 'maps/town_square/map.json',
    });
  });

  it('falls back to the current zone map.json when Alt+Clicking empty terrain', () => {
    const engine = {
      renderManager: { uProjMat: IDENTITY, camera: { uViewMat: IDENTITY } },
      spritz: {
        world: {
          currentZone: { id: 'courtyard', spriteList: [], portals: [] },
        },
      },
    };

    const target = pickInspectTarget(engine, 120, 120, 800, 600, 'courtyard');
    expect(target).toEqual({
      kind: 'map',
      label: 'Zone: courtyard',
      entityId: 'courtyard',
      zoneId: 'courtyard',
      path: 'maps/courtyard/map.json',
    });
  });
});
