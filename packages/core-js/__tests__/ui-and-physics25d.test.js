import { describe, it, expect, vi } from 'vitest';
import PixoScriptInterpreter from '../src/engine/scripting/PixoScriptInterpreter.js';
import DeclarativeHudManager from '../src/engine/core/ui/DeclarativeHudManager.js';
import PhysicsManager from '../src/engine/core/physics/PhysicsManager.js';
import { Vector } from '../src/engine/utils/math/vector.js';
import { AABB } from '../src/engine/utils/math/collision.js';

describe('M1-05: Declarative pixos.ui HUD Layer', () => {
  it('creates meters, counters, panels, toasts, and resolves async radial/grid menus from Lua', async () => {
    const flags = new Map();
    const engine = {
      store: {
        has: k => flags.has(k),
        get: k => flags.get(k),
        set: (k, v) => {
          flags.set(k, v);
          return v;
        },
        all: () => Object.fromEntries(flags.entries()),
      },
    };
    engine.uiManager = new DeclarativeHudManager(engine);

    const snapshots = [];
    engine.uiManager.subscribe(snap => snapshots.push(snap));

    const interpreter = new PixoScriptInterpreter(engine);
    const runPromise = interpreter.run(`
      pixos.ui.meter('stamina', { label = 'Stamina', value = 65, max = 100, color = '#22c55e' })
      pixos.ui.counter('gil', { label = 'Gil', value = 1250, icon = '🪙' })
      pixos.ui.panel('quest', { title = 'SeeD Exam', lines = { 'Enter Fire Cavern', 'Defeat Ifrit' } })
      pixos.ui.toast('Entered Balamb Garden', { kind = 'success', durationMs = 0 })
      local picked = pixos.ui.menu('quick_ring', {
        layout = 'radial',
        title = 'Quick Wheel',
        items = { 'Potion', 'Map', 'Save' }
      })
      pixos.set_flag('picked_item', picked)
    `);

    // Allow microtasks to open the menu
    await new Promise(r => setTimeout(r, 15));
    const snapBeforeSelect = engine.uiManager.getSnapshot();
    expect(snapBeforeSelect.meters).toHaveLength(1);
    expect(snapBeforeSelect.meters[0]).toMatchObject({ id: 'stamina', value: 65, max: 100 });
    expect(snapBeforeSelect.counters[0]).toMatchObject({ id: 'gil', value: 1250 });
    expect(snapBeforeSelect.panels[0].lines).toEqual(['Enter Fire Cavern', 'Defeat Ifrit']);
    expect(snapBeforeSelect.toasts[0]).toMatchObject({
      message: 'Entered Balamb Garden',
      kind: 'success',
    });
    expect(snapBeforeSelect.menus).toHaveLength(1);
    expect(snapBeforeSelect.menus[0].layout).toBe('radial');

    // Simulate player clicking item index 1 ('Map')
    engine.uiManager.selectMenuItem('quick_ring', 1);
    await runPromise;

    expect(flags.get('picked_item')).toBe('Map');
    expect(engine.uiManager.getSnapshot().menus).toHaveLength(0);
    expect(snapshots.length).toBeGreaterThanOrEqual(5);

    engine.uiManager.clear();
    expect(engine.uiManager.getSnapshot().meters).toHaveLength(0);
    expect(engine.uiManager.getSnapshot().toasts).toHaveLength(0);
  });
});

describe('M1-06: 2.5D Physics (Cylinders, One-Way Ledges, Moving Platforms & Trigger Volumes)', () => {
  it('supports elevation-aware cylinder colliders without colliding across different Z levels', () => {
    const pm = new PhysicsManager(null);

    const makeCyl = (id, x, y, z, radius = 0.5, depth = 1) => ({
      id,
      shape: 'cylinder',
      radius,
      position: new Vector(x, y, z),
      velocity: new Vector(0, 0, 0),
      getAABB() {
        return new AABB(
          new Vector(this.position.x - radius, this.position.y - radius, this.position.z),
          new Vector(this.position.x + radius, this.position.y + radius, this.position.z + depth)
        );
      },
      getCylinder() {
        return {
          x: this.position.x,
          y: this.position.y,
          zMin: this.position.z,
          zMax: this.position.z + depth,
          radius,
        };
      },
    });

    // Two cylinders at same XY but different Z elevations (0..1 vs 2..3) -> NO collision
    const low = makeCyl('low', 0, 0, 0);
    const high = makeCyl('high', 0, 0, 2);
    pm.addBody(low);
    pm.addStaticBody(high);
    pm.update(1 / 60);
    expect(low.position.x).toBe(0);
    expect(low.position.y).toBe(0);

    // Move high down to Z=0.2 (overlapping Z) -> horizontal cylinder push-out separates them
    high.position.z = 0.2;
    low.position.x = 0.3;
    pm.update(1 / 60);
    expect(Math.hypot(low.position.x - high.position.x, low.position.y - high.position.y)).toBeCloseTo(
      1.0,
      3
    );
  });

  it('allows jumping up through one-way ledges and lands cleanly when descending from above', () => {
    const pm = new PhysicsManager(null);

    const ledge = {
      id: 'ledge_1',
      isOneWay: true,
      oneWayAxis: 'z',
      getAABB: () => new AABB(new Vector(0, 0, 1.8), new Vector(5, 5, 2.0)),
    };
    pm.addStaticBody(ledge);

    const jumper = {
      id: 'hero',
      position: new Vector(2, 2, 1.2),
      velocity: new Vector(0, 0, 6), // jumping UP through z=2.0
      getAABB() {
        return new AABB(
          new Vector(this.position.x - 0.3, this.position.y - 0.3, this.position.z),
          new Vector(this.position.x + 0.3, this.position.y + 0.3, this.position.z + 1.0)
        );
      },
    };
    pm.addBody(jumper);

    // Rising through the ledge: passes right through!
    pm.update(0.1);
    expect(jumper.position.z).toBeCloseTo(1.8, 3);
    expect(jumper.velocity.z).toBe(6);

    // Now place above the ledge and fall downward: lands on top (z = 2.0)
    jumper.position.z = 2.05;
    jumper.velocity.z = -3;
    pm.update(0.05); // would move to 1.90, clamped to 2.0
    expect(jumper.position.z).toBeCloseTo(2.0, 4);
    expect(jumper.velocity.z).toBe(0);
  });

  it('carries standing bodies on moving platforms along waypoints', () => {
    const pm = new PhysicsManager(null);

    const plat = {
      id: 'lift_1',
      position: new Vector(0, 0, 0),
      waypoints: [new Vector(0, 0, 0), new Vector(4, 0, 0)],
      speed: 2,
      loop: 'pingpong',
      getAABB() {
        return new AABB(
          new Vector(this.position.x - 1, this.position.y - 1, this.position.z),
          new Vector(this.position.x + 1, this.position.y + 1, this.position.z + 0.5)
        );
      },
    };
    pm.addMovingPlatform(plat);

    const rider = {
      id: 'rider',
      position: new Vector(0, 0, 0.5), // standing right on plat max.z = 0.5
      velocity: new Vector(0, 0, 0),
      getAABB() {
        return new AABB(
          new Vector(this.position.x - 0.3, this.position.y - 0.3, this.position.z),
          new Vector(this.position.x + 0.3, this.position.y + 0.3, this.position.z + 1)
        );
      },
    };
    pm.addBody(rider);

    // Step 0.5s -> platform moves +1.0 along X and carries rider with it
    pm.update(0.5);
    expect(plat.position.x).toBeCloseTo(1.0, 4);
    expect(rider.position.x).toBeCloseTo(1.0, 4);
  });

  it('fires onEnter, onStay, and onExit for scriptable 2.5D trigger volumes', () => {
    const emitted = [];
    const mockEngine = {
      _callbackManager: {
        emit: (evt, data) => emitted.push({ evt, data }),
      },
    };
    const pm = new PhysicsManager(mockEngine);

    const onEnter = vi.fn();
    const onStay = vi.fn();
    const onExit = vi.fn();

    pm.addTriggerVolume({
      id: 'sanctum_gate',
      min: [2, 2, 0],
      max: [4, 4, 2],
      onEnter,
      onStay,
      onExit,
    });

    const hero = {
      id: 'hero',
      position: new Vector(0, 0, 0),
      velocity: new Vector(0, 0, 0),
      getAABB() {
        return new AABB(
          new Vector(this.position.x - 0.3, this.position.y - 0.3, this.position.z),
          new Vector(this.position.x + 0.3, this.position.y + 0.3, this.position.z + 1)
        );
      },
    };
    pm.addBody(hero);

    // Outside trigger
    pm.update(1 / 60);
    expect(onEnter).not.toHaveBeenCalled();

    // Enter trigger
    hero.position.x = 3;
    hero.position.y = 3;
    pm.update(1 / 60);
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(onStay).toHaveBeenCalledTimes(0);

    // Stay in trigger
    pm.update(1 / 60);
    expect(onStay).toHaveBeenCalledTimes(1);

    // Exit trigger
    hero.position.x = 10;
    pm.update(1 / 60);
    expect(onExit).toHaveBeenCalledTimes(1);

    expect(emitted.map(e => e.evt)).toEqual(['trigger:enter', 'trigger:stay', 'trigger:exit']);
  });
});
