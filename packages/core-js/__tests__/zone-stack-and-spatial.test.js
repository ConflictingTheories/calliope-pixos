// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import World from '../src/engine/core/scene/World.js';
import UiFocusManager from '../src/engine/core/ui/UiFocusManager.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import { activateZone, deactivateZone } from '../src/engine/core/scene/zone/ZoneLifecycle.js';
import PixoScriptInterpreter from '../src/engine/scripting/PixoScriptInterpreter.js';

function createMockZone(id, sprites = []) {
  const spriteList = sprites.map(s => ({ ...s }));
  const spriteDict = {};
  for (const s of spriteList) spriteDict[s.id] = s;
  return {
    id,
    loaded: true,
    _active: true,
    mode: 'explore',
    spriteList,
    spriteDict,
    objectList: [],
    audio: { playAudio: vi.fn(), pauseAudio: vi.fn() },
    activate: vi.fn(function () {
      this._active = true;
    }),
    deactivate: vi.fn(function () {
      this._active = false;
    }),
    getSpriteById(sid) {
      return this.spriteDict[sid] || null;
    },
    removeSprite(sid) {
      delete this.spriteDict[sid];
      this.spriteList = this.spriteList.filter(s => s.id !== sid);
    },
    removeAllSprites: vi.fn(function () {
      this.spriteList = [];
      this.spriteDict = {};
    }),
    runWhenDeleted: vi.fn(),
    loadMode: vi.fn(),
  };
}

describe('Genre-agnostic World Zone Stack (pushZone / popZone)', () => {
  it('preserves parent zone state, restores exact avatar pos/facing, removes consumed sprites, and disposes sub-zone', async () => {
    const modeSet = vi.fn();
    const emit = vi.fn();
    const bindTarget = vi.fn();
    const engine = {
      allocateObjId: () => 1,
      modeManager: {
        currentMode: { name: 'explore', handlers: {} },
        getMode: () => 'explore',
        set: modeSet,
      },
      _callbackManager: { emit },
      renderManager: { camera: { boundTargetId: 'avatar', bindTarget } },
    };
    const world = new World({ engine }, 'test_world');

    const parentZone = createMockZone('overworld', [
      { id: 'avatar', pos: [12.5, 7.25, 1.0], facing: 'NE', bindCamera: true },
      { id: 'encounter_foe', pos: [14, 7, 1.0], facing: 'W' },
    ]);
    const subZone = createMockZone('arena_subzone', [
      { id: 'avatar', pos: [4, 5, 0], facing: 'E', bindCamera: true },
    ]);

    world.zoneDict[parentZone.id] = parentZone;
    world.zoneList.push(parentZone);
    world.currentZoneId = parentZone.id;
    world._syncActiveZoneEntities(parentZone);

    world.loadZone = vi.fn(async (zoneId, _remotely, skipCache) => {
      const target = zoneId === 'arena_subzone' ? subZone : parentZone;
      if (skipCache || !world.zoneDict[zoneId]) {
        world.zoneDict[zoneId] = target;
        if (!world.zoneList.includes(target)) world.zoneList.push(target);
      }
      world._deactivateOtherZones(zoneId);
      world.currentZoneId = zoneId;
      target.activate();
      world._syncActiveZoneEntities(target);
      return target;
    });

    await world.pushZone('arena_subzone', { mode: 'battle', transition: null });

    expect(world.currentZoneId).toBe('arena_subzone');
    expect(world._zoneStack).toHaveLength(1);
    expect(parentZone._active).toBe(false);
    expect(modeSet).toHaveBeenCalledWith('battle', undefined);

    parentZone.getSpriteById('avatar').pos = [0, 0, 0];
    parentZone.getSpriteById('avatar').facing = 'S';

    await world.popZone({ removeSpriteIds: ['encounter_foe'], transition: null });

    expect(world.currentZoneId).toBe('overworld');
    expect(world._zoneStack).toHaveLength(0);
    expect(parentZone.getSpriteById('avatar').pos).toEqual([12.5, 7.25, 1.0]);
    expect(parentZone.getSpriteById('avatar').facing).toBe('NE');
    expect(parentZone.getSpriteById('encounter_foe')).toBeNull();
    expect(world.zoneDict['arena_subzone']).toBeUndefined();
    expect(subZone.removeAllSprites).toHaveBeenCalledTimes(1);
    expect(subZone.runWhenDeleted).toHaveBeenCalledTimes(1);
    expect(modeSet).toHaveBeenLastCalledWith('explore', undefined);
  });
});

describe('Input Isolation, Focus Locks & Zone Collision Restoration', () => {
  it('unlocks gameplay cleanly on reset_hud() after battleResults and suppresses movement/attack while action menu is open', async () => {
    const world = { _tacticalHudState: {}, isPaused: false };
    const engine = {
      world,
      spritz: { world },
      isGameplayLocked: () => engine.uiFocus.isGameplayLocked(),
    };
    engine.uiFocus = new UiFocusManager(engine);

    const interp = new PixoScriptInterpreter(engine);
    interp.initLibrary();

    await interp.run(`pixos.show_battle_results({ victory = true, title = 'WIN' })`);
    expect(engine.uiFocus.isGameplayLocked()).toBe(true);

    // reset_hud must wipe battleResults so gameplay never stays permanently locked
    await interp.run(`pixos.reset_hud()`);
    expect(engine.uiFocus.isGameplayLocked()).toBe(false);

    // Action menu open: suppress move_up / attack in InputManager while keeping switch_unit working
    const input = new InputManager(engine);
    input.setModeMappings('default', {
      actions: {
        move_up: { keyboard: 'w' },
        attack: { keyboard: 'j' },
        switch_unit: { keyboard: 'Tab' },
      },
    });
    input.keyboard.activeKeys = ['w', 'j'];
    input.keyboard.activeCodes = ['Tab'];

    engine.uiFocus.push('hud:action-menu', { blocksGameplay: false, blocksPicker: true });
    input.update();
    expect(input.isActionActive('move_up')).toBe(false);
    expect(input.isActionActive('attack')).toBe(false);
    expect(input.isActionActive('switch_unit')).toBe(true);
  });

  it('restores sprite bodies, solid object colliders, and trigger volumes when re-activating a cached zone', () => {
    const physicsManager = {
      addBody: vi.fn(),
      removeBody: vi.fn(),
      addStaticBody: vi.fn(),
      removeStaticBody: vi.fn(),
      addTriggerVolume: vi.fn(),
      removeTriggerVolumesByPrefix: vi.fn(),
    };
    const triggerSpec = { id: 'zone:keep:trap_1', pos: [4, 4, 0], size: [2, 2, 2] };
    const zone = {
      id: 'keep',
      engine: { physicsManager, renderManager: {} },
      lights: [],
      spriteList: [{ id: 'avatar', loaded: true }],
      objectList: [
        { id: 'wall_1', loaded: true, blocking: true, contactMode: 'solid' },
        { id: 'deco_1', loaded: true, blocking: false, contactMode: 'none' },
      ],
      _triggerVolumeSpecs: [triggerSpec],
    };

    deactivateZone(zone);
    expect(physicsManager.removeTriggerVolumesByPrefix).toHaveBeenCalledWith('zone:keep:');
    expect(physicsManager.removeBody).toHaveBeenCalledTimes(1);
    expect(physicsManager.removeStaticBody).toHaveBeenCalledTimes(2);

    activateZone(zone);
    expect(physicsManager.addBody).toHaveBeenCalledTimes(1);
    expect(physicsManager.addStaticBody).toHaveBeenCalledTimes(1);
    expect(physicsManager.addStaticBody).toHaveBeenCalledWith(zone.objectList[0]);
    expect(physicsManager.addTriggerVolume).toHaveBeenCalledWith(triggerSpec);
  });
});

describe('Genre-agnostic 3D Spatial Hit Queries (check_hit_cone / check_hit_radius)', () => {
  it('aligns hitboxes with sprite worldSize radii, facing cones, and Z-elevation tolerance', async () => {
    const sprites = {
      avatar: { id: 'avatar', pos: [5.0, 5.0, 0.0], facing: 'E', worldSize: [1.2, 1.6] },
      target_front: {
        id: 'target_front',
        pos: [6.8, 5.0, 0.2],
        facing: 'W',
        worldSize: [1.4, 1.8],
      },
      target_behind: {
        id: 'target_behind',
        pos: [3.2, 5.0, 0.0],
        facing: 'E',
        worldSize: [1.0, 1.4],
      },
      target_high: { id: 'target_high', pos: [6.0, 5.0, 2.4], facing: 'W', worldSize: [1.0, 1.4] },
    };
    const zone = {
      id: 'arena',
      spriteList: Object.values(sprites),
      getSpriteById: id => sprites[id] || null,
    };
    const world = {
      currentZoneId: 'arena',
      currentZone: zone,
      spriteDict: sprites,
      _zoneStack: [],
    };
    const engine = { world, spritz: { world } };

    const interp = new PixoScriptInterpreter(engine);
    interp.initLibrary();

    const frontHit = await interp.run(
      `local r = pixos.check_hit_cone('avatar', 'target_front', { range = 1.15, zTolerance = 0.9, minDot = 0.25 })\nreturn pixos.from(r, 'hit')`
    );
    expect(frontHit).toBe(true);

    const behindHit = await interp.run(
      `local r = pixos.check_hit_cone('avatar', 'target_behind', { range = 1.4, zTolerance = 0.9, minDot = 0.25, pointBlank = 0.5 })\nreturn pixos.from(r, 'hit')`
    );
    expect(behindHit).toBe(false);

    const highHit = await interp.run(
      `local r = pixos.check_hit_cone('avatar', 'target_high', { range = 2.0, zTolerance = 0.9 })\nreturn pixos.from(r, 'hit')`
    );
    expect(highHit).toBe(false);

    const radFront = await interp.run(
      `local r = pixos.check_hit_radius('avatar', 'target_front', { radius = 1.2, zTolerance = 1.0 })\nreturn pixos.from(r, 'hit')`
    );
    const radHigh = await interp.run(
      `local r = pixos.check_hit_radius('avatar', 'target_high', { radius = 2.0, zTolerance = 1.0 })\nreturn pixos.from(r, 'hit')`
    );
    expect(radFront).toBe(true);
    expect(radHigh).toBe(false);
  });
});
