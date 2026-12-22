// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import UiFocusManager from '../src/engine/core/ui/UiFocusManager.js';
import MenuManager from '../src/engine/core/ui/MenuManager.js';
import Keyboard from '../src/engine/core/input/Keyboard.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import SaveManager from '../src/engine/core/persistence/SaveManager.js';
import PixoScriptLibrary from '../src/engine/scripting/PixoScriptLibrary.js';
import { Vector } from '../src/engine/utils/math/vector.js';

function createFakeEngine({ title = 'Demo One', id = undefined, sprite = null } = {}) {
  const flags = new Map();
  const events = [];
  const savedRows = [];
  let rowId = 1;

  const zone = {
    id: 'start_zone',
    avatar: sprite?.id === 'avatar' ? sprite : null,
    spriteList: sprite ? [sprite] : [],
    getSpriteById(sid) {
      return this.spriteList.find(s => s.id === sid) || null;
    },
    isWalkable: () => true,
    getHeight: () => 0,
  };

  const world = {
    currentZoneId: 'start_zone',
    currentZone: zone,
    zoneDict: { start_zone: zone },
    spriteDict: sprite ? { [sprite.id]: sprite } : {},
    avatarManager: { avatar: sprite?.id === 'avatar' ? sprite : null },
    isPaused: false,
  };

  const engine = {
    time: 0,
    simTime: 1200,
    timer: { deltaTime: 16.67 },
    spritz: {
      manifest: { ...(id ? { id } : {}), title, version: '1.0.0' },
      world,
    },
    world,
    store: {
      all: () => Object.fromEntries(flags.entries()),
      get: k => flags.get(k),
      set: (k, v) => flags.set(k, v),
      clear: () => flags.clear(),
    },
    _callbackManager: {
      emit: (event, payload) => events.push({ event, payload }),
    },
    renderManager: {
      camera: {
        target: [0, 0, 0],
        setTarget(t) {
          this.target = t;
        },
      },
    },
    database: {
      db: {
        saves: {
          where: () => ({
            anyOf: (...vals) => {
              const set = new Set(vals.map(String));
              const matches = () => savedRows.filter(r => set.has(String(r.slotId)));
              return {
                toArray: async () => matches(),
                sortBy: async () => matches().sort((a, b) => a.timestamp - b.timestamp),
              };
            },
          }),
          bulkDelete: async ids => {
            const drop = new Set(ids);
            for (let i = savedRows.length - 1; i >= 0; i--) {
              if (drop.has(savedRows[i].id)) savedRows.splice(i, 1);
            }
          },
          delete: async delId => {
            const idx = savedRows.findIndex(r => r.id === delId);
            if (idx >= 0) savedRows.splice(idx, 1);
          },
        },
      },
      dbAdd: async (_table, row) => {
        savedRows.push({ ...row, id: rowId++ });
      },
    },
    getWorld() {
      return this.spritz.world;
    },
    isGameplayLocked() {
      return Boolean(this.uiFocus?.isGameplayLocked?.());
    },
    isPickerLocked() {
      return Boolean(this.uiFocus?.isPickerLocked?.());
    },
  };

  engine.uiFocus = new UiFocusManager(engine);
  engine.menuManager = new MenuManager(engine);
  engine.inputManager = new InputManager(engine);
  engine.inputManager.keyboard = new Keyboard(engine);
  engine.inputManager.init();
  engine.saveManager = new SaveManager(engine);

  return { engine, world, zone, flags, events, savedRows };
}

describe('Menu / Pause / Start Menu gameplay input locking', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('blocks PixoScript input_down, input_pressed, and move_sprite while Start Menu or Pause Menu is open', () => {
    const hero = {
      id: 'hero',
      pos: new Vector(5, 5, 0),
      facing: 'S',
      bindCamera: true,
      setFacing(dir) {
        this.facing = dir;
      },
      playAnimation: vi.fn(),
    };
    const { engine, world } = createFakeEngine({ title: 'Lock Test', sprite: hero });

    const pixoscriptMock = {
      Table: class Table {
        constructor(obj) {
          Object.assign(this, obj);
        }
      },
      utils: { ensureArray: v => (Array.isArray(v) ? v : []) },
    };
    const lib = new PixoScriptLibrary(pixoscriptMock).getLibrary(engine, {
      zone: world.currentZone,
    });

    // 1. Start Menu lock active (as pushed by Console PlayingView)
    engine.uiFocus.push('console:start-menu', { blocksGameplay: true, blocksPicker: true });
    expect(engine.isGameplayLocked()).toBe(true);

    // Simulate holding 'd' and 'ArrowRight'
    engine.inputManager.keyboard.activeKeys.push('d');
    engine.inputManager.keyboard.justPressedKeys.push('d');
    engine.inputManager.actionStates.move_right = true;
    engine.inputManager.actionPressed.move_right = true;

    expect(lib.input_down('d')).toBe(false);
    expect(lib.input_pressed('d')).toBe(false);
    expect(lib.is_action_active('move_right')).toBe(false);
    expect(lib.is_action_pressed('move_right')).toBe(false);
    expect(lib.move_sprite('hero', 1, 0)).toBe(false);
    expect(hero.pos.x).toBe(5);

    // 2. Dismiss Start Menu -> input and movement resume cleanly
    engine.uiFocus.pop('console:start-menu');
    expect(engine.isGameplayLocked()).toBe(false);

    engine.inputManager.keyboard.activeKeys.push('d');
    expect(lib.input_down('d')).toBe(true);
    expect(lib.move_sprite('hero', 1, 0)).toBe(true);
    expect(hero.pos.x).toBe(6);

    engine.inputManager.keyboard.dispose();
  });

  it('syncs world.isPaused and routes keyboard navigation to active MenuManager overlays', () => {
    const { engine, world } = createFakeEngine({ title: 'Menu Nav Test' });
    const onSave = vi.fn();
    engine.menuManager.register({
      id: 'pause',
      title: 'PAUSE',
      items: [
        { id: 'resume', label: 'Resume', action: 'resume' },
        { id: 'save', label: 'Save', action: 'custom', onSelect: onSave },
      ],
    });

    expect(world.isPaused).toBe(false);
    engine.menuManager.show('pause');
    expect(world.isPaused).toBe(true);
    expect(engine.isGameplayLocked()).toBe(true);
    expect(engine.menuManager.getActive().selection).toBe(0);

    // ArrowDown moves selection inside MenuManager even though gameplay is locked
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(engine.menuManager.getActive().selection).toBe(1);

    // Enter activates selected item
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onSave).toHaveBeenCalledTimes(1);

    // Escape closes the pause menu and unpauses the world
    window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(engine.menuManager.getActive()).toBeNull();
    expect(engine.isGameplayLocked()).toBe(false);
    expect(world.isPaused).toBe(false);

    engine.inputManager.keyboard.dispose();
  });
});

describe('SaveManager cross-demo isolation, custom-sprite & avatar-less saves', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('derives unique slugged gameIds from manifest.title so demos without manifest.id never collide', async () => {
    const a = createFakeEngine({
      title: 'Velvet Alibi',
      sprite: { id: 'detective', pos: new Vector(3, 4, 0), facing: 'N', bindCamera: true },
    });
    const b = createFakeEngine({
      title: 'Ashen Chapel',
      sprite: { id: 'ashen_knight', pos: new Vector(9, 2, 0), facing: 'E', bindCamera: true },
    });

    expect(a.engine.saveManager._getGameId()).toBe('velvet-alibi');
    expect(b.engine.saveManager._getGameId()).toBe('ashen-chapel');

    a.flags.set('clues', 3);
    b.flags.set('bonfires', 1);

    expect(await a.engine.saveManager.saveGame(1, 'Slot 1', { captureScreenshot: false })).toBe(
      true
    );
    expect(await b.engine.saveManager.saveGame(1, 'Slot 1', { captureScreenshot: false })).toBe(
      true
    );

    // Mutate state & move sprite, then load Slot 1 in Demo A
    a.zone.spriteList[0].pos = new Vector(20, 20, 0);
    a.flags.set('clues', 0);

    expect(await a.engine.saveManager.loadGame(1)).toBe(true);
    expect(a.zone.spriteList[0].pos.x).toBe(3);
    expect(a.zone.spriteList[0].pos.y).toBe(4);
    expect(a.flags.get('clues')).toBe(3);
    expect(a.flags.get('bonfires')).toBeUndefined();

    a.engine.inputManager.keyboard.dispose();
    b.engine.inputManager.keyboard.dispose();
  });

  it('saves and loads cleanly for media/VN cartridges that have no player avatar sprite', async () => {
    const vn = createFakeEngine({ title: 'Rain Over Kanda Station', sprite: null });
    vn.flags.set('scene_index', 4);
    vn.flags.set('trust_ren', 2);

    expect(await vn.engine.saveManager.saveGame(1, 'Chapter 2', { captureScreenshot: false })).toBe(
      true
    );

    vn.flags.set('scene_index', 0);
    vn.flags.delete('trust_ren');

    expect(await vn.engine.saveManager.loadGame(1)).toBe(true);
    expect(vn.flags.get('scene_index')).toBe(4);
    expect(vn.flags.get('trust_ren')).toBe(2);

    vn.engine.inputManager.keyboard.dispose();
  });
});
