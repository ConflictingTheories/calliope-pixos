import { describe, it, expect, vi } from 'vitest';
import World from '../World.js';
import Zone from '../Zone.js';
import PhysicsManager from '../../physics/PhysicsManager.js';
import { Camera } from '../../render/camera/CameraManager.js';
import { isWalkable } from '../zone/ZoneData.js';
import { drawZone } from '../zone/ZoneRenderer.js';
import { createStateSaveBindings } from '../../../scripting/bindings/stateSaveBindings.js';

function createMockEngine() {
  const lights = new Map();
  const emitters = new Map();
  const removedLightIds = [];
  const removedEmitterPrefixes = [];
  const removedLightPrefixes = [];

  const renderManager = {
    uProjMat: new Float32Array(16),
    uModelMat: new Float32Array(16),
    modelViewMatrixStack: [],
    mvPushMatrix() {
      this.modelViewMatrixStack.push([
        new Float32Array(this.uModelMat),
        new Float32Array(this.camera.uViewMat),
      ]);
    },
    mvPopMatrix() {
      const [m, v] = this.modelViewMatrixStack.pop();
      this.uModelMat = m;
      this.camera.uViewMat = v;
    },
    lightManager: {
      lights,
      addLight: vi.fn(id => {
        lights.set(id, { id });
        return id;
      }),
      removeLight: vi.fn(id => {
        removedLightIds.push(id);
        lights.delete(id);
      }),
      removeByPrefix: vi.fn(prefix => {
        removedLightPrefixes.push(prefix);
        for (const k of Array.from(lights.keys())) {
          if (k.startsWith(prefix)) lights.delete(k);
        }
      }),
    },
    particleManager: {
      particles: [{ pos: [5, 5, 1] }],
      emitters,
      addEmitter: vi.fn((id, cfg) => emitters.set(id, cfg)),
      removeByPrefix: vi.fn(prefix => {
        removedEmitterPrefixes.push(prefix);
        for (const k of Array.from(emitters.keys())) {
          if (k.startsWith(prefix)) emitters.delete(k);
        }
      }),
    },
    cameraEffects: {
      stopShake: vi.fn(),
      resetZoom: vi.fn(),
      getTotalOffset: () => ({ x: 0, y: 0, z: 0 }),
      getZoomScale: () => 1.0,
    },
    shaderProgram: {
      aVertexPosition: 0,
      aTextureCoord: 1,
      setMatrixUniforms: vi.fn(),
    },
    effectPrograms: {
      picker: { aVertexPosition: 0, aTextureCoord: 1, setMatrixUniforms: vi.fn() },
    },
    bindBuffer: vi.fn(),
  };

  const storeMap = new Map();
  const events = [];
  const engine = {
    gl: {
      drawArrays: vi.fn(),
      disableVertexAttribArray: vi.fn(),
      vertexAttrib3f: vi.fn(),
      vertexAttrib1f: vi.fn(),
      uniform1f: vi.fn(),
      TRIANGLES: 4,
    },
    frameCount: 0,
    renderManager,
    physicsManager: null,
    hud: { damagePopups: { clear: vi.fn() } },
    store: {
      has: k => storeMap.has(k),
      get: k => storeMap.get(k),
      set: (k, v) => {
        storeMap.set(k, v);
        return v;
      },
      all: () => Object.fromEntries(storeMap.entries()),
    },
    spritz: {
      manifest: {
        trophies: [{ id: 'sky_relic', title: 'Sun Jewel Raider', points: 25 }],
      },
    },
    _callbackManager: {
      emit: (name, payload) => events.push({ name, payload }),
    },
    _events: events,
    _removedLightIds: removedLightIds,
    _removedEmitterPrefixes: removedEmitterPrefixes,
    _removedLightPrefixes: removedLightPrefixes,
  };

  renderManager.engine = engine;
  renderManager.camera = new Camera(renderManager);
  engine.physicsManager = new PhysicsManager(engine);
  return engine;
}

describe('Engine runtime lifecycle fixes (zones, physics, walkability, camera, particles, trophies)', () => {
  it('deactivates ALL non-active zones (including non-overlapping) and tears down lights, emitters, and physics bodies', () => {
    const engine = createMockEngine();
    const world = new World({ engine, manifest: {} }, 'test-world');
    engine.world = world;
    engine.spritz.world = world;

    const z1 = new Zone('zone_a', world);
    z1.bounds = [0, 0, 10, 10];
    z1._active = true;
    z1.lights = [{ id: 'torch_a', pos: [2, 2, 1] }];
    const s1 = {
      id: 'avatar',
      pos: { x: 2, y: 2, z: 0 },
      loaded: true,
      zone: z1,
      bindCamera: true,
    };
    const o1 = { id: 'crate_a', pos: { x: 4, y: 4, z: 0 }, loaded: true, zone: z1 };
    z1.spriteList = [s1];
    z1.spriteDict = { avatar: s1 };
    z1.objectList = [o1];
    z1.objectDict = { crate_a: o1 };
    engine.physicsManager.addBody(s1);
    engine.physicsManager.addStaticBody(o1);
    engine.physicsManager.addTriggerVolume({
      id: 'zone:zone_a:portal',
      min: [0, 0, 0],
      max: [1, 1, 1],
    });
    engine.renderManager.lightManager.addLight('torch_a');
    engine.renderManager.particleManager.addEmitter('zone:zone_a:embers', {});

    const z2 = new Zone('zone_b', world);
    z2.bounds = [50, 50, 60, 60]; // Deliberately non-overlapping with zone_a
    z2._active = true;
    const s2 = {
      id: 'avatar',
      pos: { x: 52, y: 52, z: 0 },
      loaded: true,
      zone: z2,
      bindCamera: true,
    };
    z2.spriteList = [s2];
    z2.spriteDict = { avatar: s2 };

    world.zoneDict = { zone_a: z1, zone_b: z2 };
    world.zoneList = [z1, z2];
    world.currentZoneId = 'zone_b';

    world._deactivateOtherZones('zone_b');
    world._syncActiveZoneEntities(z2);
    world._bindCameraForZone(z2);

    expect(z1._active).toBe(false);
    expect(z2._active).toBe(true);
    expect(engine.physicsManager.bodies).not.toContain(s1);
    expect(engine.physicsManager.staticBodies).not.toContain(o1);
    expect(engine.physicsManager.triggerVolumes.has('zone:zone_a:portal')).toBe(false);
    expect(engine.renderManager.lightManager.lights.has('torch_a')).toBe(false);
    expect(engine.renderManager.particleManager.emitters.has('zone:zone_a:embers')).toBe(false);
    expect(world.spriteDict.avatar).toBe(s2);
    expect(engine.renderManager.camera.cameraPosition.x).toBe(52);
    expect(engine.renderManager.camera.cameraPosition.y).toBe(52);
  });

  it('unblocks tiles and removes physics bodies when sprites or 3D objects are removed or hidden', () => {
    const engine = createMockEngine();
    const world = new World({ engine, manifest: {} }, 'test-world');
    const zone = new Zone('keep', world);
    zone.bounds = [0, 0, 10, 10];
    zone.size = [10, 10];
    zone.walkability = new Uint16Array(100).fill(0xffff);

    const enemy = {
      id: 'iron_sentinel',
      pos: { x: 5, y: 5, z: 0 },
      blocking: true,
      walkable: false,
      visible: true,
      removed: false,
      removeAllActions: vi.fn(),
    };
    const coin = {
      id: 'coin_1',
      pos: { x: 6, y: 6, z: 0 },
      blocking: true,
      walkable: false,
      visible: true,
      removed: false,
      removeAllActions: vi.fn(),
    };

    zone.spriteDict.iron_sentinel = enemy;
    zone.spriteList.push(enemy);
    world.spriteDict.iron_sentinel = enemy;
    world.spriteList.push(enemy);
    engine.physicsManager.addBody(enemy);

    zone.objectDict.coin_1 = coin;
    zone.objectList.push(coin);
    world.objectDict.coin_1 = coin;
    world.objectList.push(coin);
    engine.physicsManager.addStaticBody(coin);

    expect(isWalkable(zone, 5.5, 5.5)).toBe(false);
    expect(isWalkable(zone, 6.5, 6.5)).toBe(false);

    zone.removeSprite('iron_sentinel');
    zone.removeObject('coin_1');

    expect(isWalkable(zone, 5.5, 5.5)).toBe(true);
    expect(isWalkable(zone, 6.5, 6.5)).toBe(true);
    expect(engine.physicsManager.bodies).not.toContain(enemy);
    expect(engine.physicsManager.staticBodies).not.toContain(coin);
  });

  it('clears stale followTarget on zone transition and tracks active zone avatar in follow mode', () => {
    const engine = createMockEngine();
    const world = new World({ engine, manifest: {} }, 'test-world');
    engine.world = world;
    engine.spritz.world = world;
    const cam = engine.renderManager.camera;

    const oldZone = new Zone('old', world);
    oldZone._active = true;
    const oldAvatar = { id: 'avatar', pos: { x: 2, y: 3, z: 0 }, zone: oldZone };
    cam.bindTarget(oldAvatar, { snap: true });
    expect(cam.cameraPosition.x).toBe(2);

    oldZone._active = false;
    const newZone = new Zone('new', world);
    newZone._active = true;
    const newHero = { id: 'kael', pos: { x: 14, y: 18, z: 0 }, zone: newZone, bindCamera: true };
    newZone.spriteList = [newHero];
    newZone.spriteDict = { kael: newHero };
    world.zoneDict = { old: oldZone, new: newZone };
    world.currentZoneId = 'new';

    cam.resetForZoneTransition();
    expect(cam.followTarget).toBeNull();
    cam.updateByMode();
    expect(cam.cameraPosition.x).toBe(14);
    expect(cam.cameraPosition.y).toBe(18);
  });

  it('keeps camera.uViewMat live after drawZone so world-space particles do not slide with the character', () => {
    const engine = createMockEngine();
    const world = new World({ engine, manifest: {} }, 'test-world');
    engine.world = world;
    engine.spritz.world = world;

    const zone = new Zone('plaza', world);
    zone.loaded = true;
    zone.bounds = [0, 0, 16, 16];
    zone.size = [16, 16];
    zone.tileset = { texture: { attach: vi.fn() } };
    zone.chunks = [{ vPos: {}, vTex: {}, numItems: 6 }];
    const hero = {
      id: 'avatar',
      pos: { x: 12, y: 9, z: 0 },
      zone,
      bindCamera: true,
      draw: vi.fn(),
    };
    zone.spriteList = [hero];
    zone.spriteDict = { avatar: hero };
    world.zoneDict = { plaza: zone };
    world.currentZoneId = 'plaza';

    const cam = engine.renderManager.camera;
    cam.bindTarget('avatar', { snap: true });
    const initialView = new Float32Array(cam.uViewMat);

    // Move hero far away and draw zone — uViewMat MUST reflect the new hero position after drawZone returns
    hero.pos.x = 30;
    hero.pos.y = 25;
    cam._snapNextFollow = true;
    drawZone(zone);

    const changed = Array.from(cam.uViewMat).some((v, i) => Math.abs(v - initialView[i]) > 1e-4);
    expect(changed).toBe(true);
    expect(cam.cameraPosition.x).toBe(30);
    expect(cam.cameraPosition.y).toBe(25);
  });

  it('persists trophies and emits trophy:unlocked via pixos.unlock_trophy', () => {
    const engine = createMockEngine();
    const bindings = createStateSaveBindings({
      engine,
      pixoscript: {},
      toPlainVal: v => v,
      toLuaVal: v => v,
    });

    expect(bindings.unlock_trophy('sky_relic')).toBe(true);
    expect(engine.store.get('sky_relic')).toBe(true);
    expect(engine.store.get('trophy_sky_relic')).toBe(true);
    expect(engine._events).toHaveLength(1);
    expect(engine._events[0]).toEqual({
      name: 'trophy:unlocked',
      payload: { id: 'sky_relic', title: 'Sun Jewel Raider', points: 25 },
    });

    // Idempotent second call should not emit duplicate toast event
    bindings.unlock_trophy('sky_relic');
    expect(engine._events).toHaveLength(1);
  });
});
