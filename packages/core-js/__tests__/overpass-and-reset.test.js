// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof globalThis.SpeechSynthesisUtterance === 'undefined') {
    globalThis.SpeechSynthesisUtterance = class {};
  }
  if (typeof globalThis.FontFace === 'undefined') {
    globalThis.FontFace = class {
      load() {
        return Promise.resolve(this);
      }
    };
  }
  if (typeof document !== 'undefined' && !document.fonts) {
    Object.defineProperty(document, 'fonts', {
      value: { add: () => {} },
      configurable: true,
    });
  }
  if (typeof globalThis.CanvasRenderingContext2D === 'undefined') {
    globalThis.CanvasRenderingContext2D = class {};
  }
});

import Zone from '../src/engine/core/scene/Zone.js';
import PixoScriptLibrary from '../src/engine/scripting/PixoScriptLibrary.js';
import GLEngine from '../src/engine/core/index.js';
import ResourceManager from '../src/engine/core/resource/ResourceManager.js';
import Hud from '../src/engine/core/hud/index.js';
import Store from '../src/engine/core/store/index.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import Keyboard from '../src/engine/core/input/Keyboard.js';

function createTestZone(width = 6, height = 6) {
  const mockEngine = {
    allocateZoneObjId: () => 1,
    debug: false,
  };
  const mockWorld = {
    id: 'test-world',
    engine: mockEngine,
    spriteDict: {},
    spriteList: [],
    objectDict: {},
    objectList: [],
  };
  const zone = new Zone('test-zone', mockWorld);
  zone.bounds = [0, 0, width, height];
  zone.size = [width, height];
  zone.cells = Array.from({ length: width * height }, () => [0, 0, 0]);
  zone.heights = Array.from({ length: height }, () => Array(width).fill(0));
  zone.walkability = new Uint16Array(width * height).fill(0xff);
  zone.tileset = {
    getTileWalkPoly: () => null,
  };
  zone.attributes = Array.from({ length: height }, () => Array.from({ length: width }, () => ({})));
  return zone;
}

describe('Overpass, Stairs & 3D Bridge Traversal', () => {
  it('lets ground-level actors walk underneath an overpass while keeping elevated actors on top', () => {
    const zone = createTestZone();
    zone.attributes[2][2] = {
      elevationType: 'overpass',
      upperZ: 2,
      underpassWalkable: true,
    };

    // Walking underneath at ground level
    expect(zone.getHeight(2.5, 2.5, 0)).toBe(0);
    // Walking on top of the overpass
    expect(zone.getHeight(2.5, 2.5, 2)).toBe(2);
    // Stepping from lower stairs (upperZ = 1) onto overpass (upperZ = 2) must not fall through
    expect(zone.getHeight(2.5, 2.5, 0.95)).toBe(2);
    expect(zone.getHeight(2.5, 2.5, 1.0)).toBe(2);
  });

  it('promotes refZ when continuous move_sprite exits stairs onto an overpass', () => {
    const zone = createTestZone();
    // Stairs at (2, 1) climbing North (+Y) to upperZ = 1, adjacent to overpass at (2, 2) with upperZ = 2
    zone.attributes[1][2] = {
      elevationType: 'stairs',
      stairsDir: 'N',
      upperZ: 1,
    };
    zone.attributes[2][2] = {
      elevationType: 'overpass',
      upperZ: 2,
      underpassWalkable: true,
    };

    const avatar = {
      id: 'avatar',
      pos: { x: 2.5, y: 1.9, z: 0.9 },
      setFacing: vi.fn(),
      playAnimation: vi.fn(),
    };
    zone.spriteDict.avatar = avatar;
    zone.spriteList.push(avatar);

    const fakePixoscript = {
      Table: class {
        constructor(obj) {
          Object.assign(this, obj);
        }
      },
      utils: { ensureArray: v => v, coerceToNumber: Number },
    };
    const mockEngine = {
      spritz: { world: { currentZone: zone, spriteDict: zone.spriteDict } },
      time: 100,
    };
    const lib = new PixoScriptLibrary(fakePixoscript).getLibrary(mockEngine, { zone });

    // Cross from stairs (y = 1.9) onto overpass (y = 2.05) moving North (+dy)
    const moved = lib.move_sprite('avatar', 0, 0.15);
    expect(moved).toBe(true);
    expect(avatar.pos.y).toBeCloseTo(2.05, 5);
    expect(avatar.pos.z).toBe(2);

    // Continue walking further along the overpass
    lib.move_sprite('avatar', 0, 0.3);
    expect(avatar.pos.z).toBe(2);
  });

  it('aligns walkable_top 3D bridge contact bounds with ModelObject drawOffset (0.5, 0.5)', () => {
    const zone = createTestZone();
    const bridge = {
      id: 'wood-bridge',
      pos: { x: 2, y: 2, z: 0 },
      drawOffset: { x: 0.5, y: 0.5, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      userScale: [1, 1, 1],
      contactMode: 'walkable_top',
      contactFootprint: [1, 1, 2],
      underpassWalkable: true,
    };
    zone.objectDict[bridge.id] = bridge;
    zone.objectList.push(bridge);

    const bounds = zone._getObjectContactBounds(bridge);
    expect(bounds.minX).toBeCloseTo(2.0, 5);
    expect(bounds.maxX).toBeCloseTo(3.0, 5);
    expect(bounds.minY).toBeCloseTo(2.0, 5);
    expect(bounds.maxY).toBeCloseTo(3.0, 5);
    expect(bounds.topZ).toBeCloseTo(2.0, 5);

    // Actor walking across the far side of tile (2, 2) at (2.85, 2.85) stays on top of the bridge
    expect(zone.getHeight(2.85, 2.85, 2.0)).toBeCloseTo(2.0, 5);
    // Ground-level actor at z = 0 still walks underneath
    expect(zone.getHeight(2.5, 2.5, 0)).toBe(0);
  });

  it('keeps avatar on top of an overpass (upperZ = 2) when platformer/adventure scripts call pixos.get_cell_height', () => {
    const zone = createTestZone();
    // Raised ledge at (1, 2) height 2, overpass at (2, 2) upperZ = 2 with walkable underpass at z = 0
    zone.heights[2][1] = 2;
    zone.attributes[2][2] = {
      elevationType: 'overpass',
      upperZ: 2,
      underpassWalkable: true,
    };

    const avatar = {
      id: 'avatar',
      pos: { x: 1.85, y: 2.5, z: 2 },
      setFacing: vi.fn(),
      playAnimation: vi.fn(),
    };
    zone.spriteDict.avatar = avatar;
    zone.spriteList.push(avatar);

    const fakePixoscript = {
      Table: class {
        constructor(obj) {
          Object.assign(this, obj);
        }
      },
      utils: { ensureArray: v => v, coerceToNumber: Number },
    };
    const mockEngine = {
      spritz: { world: { currentZone: zone, spriteDict: zone.spriteDict } },
      time: 100,
    };
    const lib = new PixoScriptLibrary(fakePixoscript).getLibrary(mockEngine, { zone });

    // Walk from raised ledge (z = 2) onto overpass (2, 2)
    lib.move_sprite('avatar', 0.25, 0);
    expect(avatar.pos.x).toBeCloseTo(2.1, 5);
    expect(avatar.pos.z).toBe(2);

    // Platformer/Adventure loop queries get_cell_height(floor(px), floor(py)) with 2 args
    expect(lib.get_cell_height(Math.floor(avatar.pos.x), Math.floor(avatar.pos.y))).toBe(2);
    // Explicit 3rd argument overrides avatar Z
    expect(lib.get_cell_height(2, 2, 0)).toBe(0);
    expect(lib.get_cell_height(2, 2, 2)).toBe(2);

    // Simulate jumping onto the overpass from ground level (z = 0 -> rising -> landing on upperZ = 2)
    avatar.pos.x = 2.5;
    avatar.pos.y = 2.5;
    let pz = 0;
    let vz = 0.28;
    let grounded = false;
    const gravity = 0.018;
    avatar.pos.z = pz;

    for (let frame = 0; frame < 40; frame++) {
      const floorZ = lib.get_cell_height(Math.floor(avatar.pos.x), Math.floor(avatar.pos.y));
      if (!grounded || pz > floorZ) {
        pz += vz;
        vz -= gravity;
        if (pz <= floorZ) {
          pz = floorZ;
          vz = 0;
          grounded = true;
        }
        lib.set_sprite_pos('avatar', avatar.pos.x, avatar.pos.y, pz);
      }
    }
    expect(grounded).toBe(true);
    expect(avatar.pos.z).toBe(2);

    // Ground-level avatar walking underneath still gets floorZ = 0
    avatar.pos.z = 0;
    expect(lib.get_cell_height(2, 2)).toBe(0);
  });
});

describe('GLEngine Teardown & Playtest Reset Isolation', () => {
  it('resets Store, Hud, ModeManager, InputManager, Keyboard, PhysicsManager, and globals on destroy()', () => {
    // Reset singletons before test
    ResourceManager._instance = null;
    Hud._instance = null;
    Store._instance = null;
    InputManager._instance = null;
    Keyboard._instance = null;

    const canvas = document.createElement('canvas');
    const hudCanvas = document.createElement('canvas');
    const engine = new GLEngine(canvas, hudCanvas, null, null, null, 640, 480);

    // Populate state as if a full playtest ran
    engine.store.set('quest_started', true);
    engine.hud.registerElement('dialog', { render: vi.fn() });
    engine.hud.setBackdrop({ src: 'bg.png' });
    engine.hud.setCutouts([{ image: {}, position: 'left' }]);
    engine.inputManager.keyboard.addHook(() => {});
    engine.inputManager.setModeMappings('explore', { interact: ['KeyE'] });
    engine.inputManager.currentMode = 'explore';

    const teardownSpy = vi.fn();
    engine.modeManager.register('explore', { teardown: teardownSpy });
    engine.modeManager.currentMode = {
      name: 'explore',
      handlers: { teardown: teardownSpy },
      params: {},
    };

    const fakeWorld = {
      _pendingMessage: { text: 'Hello' },
      _pendingChoice: { items: ['Yes'] },
      _selectedMenuAction: 'attack',
      isPaused: true,
      zoneList: [],
    };
    engine.spritz = { world: fakeWorld };
    window.__pixosWorld = fakeWorld;
    window.__pixosSelectedMenuAction = 'attack';

    const clearPhysicsSpy = vi.spyOn(engine.physicsManager, 'clear');

    engine.destroy();

    expect(teardownSpy).toHaveBeenCalledTimes(1);
    expect(clearPhysicsSpy).toHaveBeenCalledTimes(1);
    expect(engine.store.has('quest_started')).toBe(false);
    expect(engine.store.size()).toBe(0);
    expect(engine.hud.activeElements.size).toBe(0);
    expect(engine.hud.backdropImage).toBeNull();
    expect(engine.hud.cutoutImages).toEqual([]);
    expect(engine.modeManager.getMode()).toBeNull();
    expect(Object.keys(engine.modeManager.registered)).toHaveLength(0);
    expect(engine.inputManager.keyboard.hooks).toHaveLength(0);
    expect(engine.inputManager.currentMode).toBe('default');
    expect(Object.keys(engine.inputManager.mappings)).toHaveLength(0);
    expect(fakeWorld._pendingMessage).toBeNull();
    expect(fakeWorld._pendingChoice).toBeNull();
    expect(fakeWorld.isPaused).toBe(false);
    expect(window.__pixosWorld).toBeNull();
    expect(window.__pixosSelectedMenuAction).toBeNull();
  });

  it('prevents a stale cancelled engine from wiping a newer active engine ResourceManager and Hud', () => {
    ResourceManager._instance = null;
    Hud._instance = null;
    InputManager._instance = null;
    Keyboard._instance = null;

    const canvas1 = document.createElement('canvas');
    const hudCanvas1 = document.createElement('canvas');
    const engine1 = new GLEngine(canvas1, hudCanvas1, null, null, null, 640, 480);
    engine1.gl = { deleteTexture: vi.fn() };
    engine1.resourceManager = new ResourceManager(engine1);

    // Engine 2 takes ownership of the singletons (simulating a fast restart / remount)
    const canvas2 = document.createElement('canvas');
    const hudCanvas2 = document.createElement('canvas');
    const engine2 = new GLEngine(canvas2, hudCanvas2, null, null, null, 640, 480);
    engine2.gl = { deleteTexture: vi.fn() };
    engine2.resourceManager = new ResourceManager(engine2);

    const activeTex = { dispose: vi.fn() };
    engine2.resourceManager.textures['tiles.png'] = activeTex;
    engine2.hud.registerElement('active-hud', { render: vi.fn() });

    // Stale engine1 finishes cancelling and calls destroy()
    engine1.destroy();

    // Engine2's textures and HUD elements must remain intact!
    expect(activeTex.dispose).not.toHaveBeenCalled();
    expect(engine2.resourceManager.textures['tiles.png']).toBe(activeTex);
    expect(engine2.hud.activeElements.has('active-hud')).toBe(true);
    expect(ResourceManager._instance).toBe(engine2.resourceManager);

    engine2.destroy();
  });
});
