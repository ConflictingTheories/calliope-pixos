import { describe, it, expect } from 'vitest';
import PhysicsManager from '../src/engine/core/physics/PhysicsManager.js';
import SaveManager from '../src/engine/core/persistence/SaveManager.js';
import { AABB } from '../src/engine/utils/math/collision.js';
import { Vector } from '../src/engine/utils/math/vector.js';

describe('PhysicsManager collision & raycast regressions', () => {
  it('does not push a body back into a second collider after the first resolution separates them', () => {
    const pm = new PhysicsManager(null);
    const body = {
      position: new Vector(0.8, 0, 0),
      velocity: new Vector(0, 0, 0),
      getAABB() {
        return new AABB(
          new Vector(this.position.x, this.position.y, this.position.z),
          new Vector(this.position.x + 1, this.position.y + 1, this.position.z + 1)
        );
      },
    };
    const separatedWall = {
      getAABB: () => new AABB(new Vector(5, 0, 0), new Vector(6, 1, 1)),
    };

    const beforeX = body.position.x;
    pm._resolveAABBCollision(body, body.getAABB(), separatedWall, separatedWall.getAABB());
    expect(body.position.x).toBe(beforeX);
  });

  it('handles axis-aligned raycasts lying on an AABB boundary without NaN', () => {
    const pm = new PhysicsManager(null);
    const box = {
      id: 'wall',
      getAABB: () => new AABB(new Vector(4, 2, 0), new Vector(6, 4, 2)),
    };
    pm.addStaticBody(box);

    // Ray along +X with y == aabb.min.y and z == aabb.min.z (0/0 hazard in naive slab test)
    const hit = pm.raycast(new Vector(0, 2, 0), new Vector(1, 0, 0));
    expect(hit).not.toBeNull();
    expect(hit.body).toBe(box);
    expect(hit.distance).toBeCloseTo(4, 5);

    // Parallel ray outside the AABB should miss cleanly
    const miss = pm.raycast(new Vector(0, 5, 0), new Vector(1, 0, 0));
    expect(miss).toBeNull();
  });
});

describe('SaveManager manifest saveConfig enforcement', () => {
  it('enforces saveEnabled, quicksaveEnabled, and includeFlags from manifest saveConfig', async () => {
    const storedRows = [];
    const fakeEngine = {
      spritz: {
        manifest: { id: 'test-game', version: '1.0.0' },
        world: {
          currentZoneId: 'plaza',
          avatarManager: { avatar: { id: 'hero', pos: { x: 1, y: 2, z: 0 }, facing: 0 } },
          zoneDict: {},
        },
      },
      store: {
        all: () => ({ quest_done: true }),
      },
      database: {
        db: {
          saves: {
            where: () => ({ anyOf: () => ({ toArray: async () => [] }) }),
          },
        },
        dbAdd: async (_table, row) => {
          storedRows.push(row);
        },
      },
    };

    const sm = new SaveManager(fakeEngine);
    sm.configureFromManifest({ enabled: false, quicksave: false, includeFlags: false });
    expect(await sm.saveGame(1, 'Blocked', { captureScreenshot: false })).toBe(false);
    expect(await sm.quickSave()).toBe(false);
    expect(storedRows.length).toBe(0);

    sm.configureFromManifest({ enabled: true, quicksave: false, includeFlags: false });
    expect(await sm.quickSave()).toBe(false);
    expect(await sm.saveGame(1, 'NoFlags', { captureScreenshot: false })).toBe(true);
    expect(storedRows.length).toBe(1);
    expect(storedRows[0].data.flags).toEqual({});
  });
});
