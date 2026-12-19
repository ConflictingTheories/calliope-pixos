import { describe, it, expect, vi } from 'vitest';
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

    // Parallel ray outside the AABB should miss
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

  it('recovers from localStorage QuotaExceededError by stripping thumbnails and emitting save:quota-warning', () => {
    const warnings = [];
    const fakeEngine = {
      spritz: { manifest: { id: 'quota-test' } },
      _callbackManager: {
        emit(event, payload) {
          warnings.push({ event, payload });
        },
      },
    };
    const sm = new SaveManager(fakeEngine);
    sm.slots = [
      {
        serialize: () => ({
          id: '1',
          name: 'Slot 1',
          thumbnail: 'data:image/jpeg;base64,' + 'A'.repeat(1000),
        }),
      },
    ];

    let calls = 0;
    let savedPayload = null;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((_k, v) => {
      calls += 1;
      if (calls === 1) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      savedPayload = JSON.parse(v);
    });

    try {
      sm.saveMetadata();
      expect(calls).toBe(2);
      expect(savedPayload).toHaveLength(1);
      expect(savedPayload[0].thumbnail).toBeNull();
      expect(warnings).toHaveLength(1);
      expect(warnings[0].event).toBe('save:quota-warning');
      expect(warnings[0].payload.recovered).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
