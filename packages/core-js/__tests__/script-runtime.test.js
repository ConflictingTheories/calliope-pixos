// @vitest-environment node
import fs from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('FontFace', class FontFace {});
vi.stubGlobal('CanvasRenderingContext2D', class CanvasRenderingContext2D {});

const [
  { default: InputManager },
  { default: ModeManager },
  { default: Zone },
  { default: PixoScriptInterpreter },
  { Camera },
] = await Promise.all([
  import('../src/engine/core/input/InputManager.js'),
  import('../src/engine/core/mode/ModeManager.js'),
  import('../src/engine/core/scene/Zone.js'),
  import('../src/engine/scripting/PixoScriptInterpreter.js'),
  import('../src/engine/core/render/CameraManager.js'),
]);

afterAll(() => vi.unstubAllGlobals());

function createEngine() {
  const flags = { intro_played: false };
  const zip = {};
  const world = {
    loadZoneFromZip: vi.fn(),
  };
  const store = {
    add: vi.fn((key, value) => (flags[key] = value)),
    all: () => flags,
    get: key => flags[key],
    keys: () => Object.keys(flags),
    set: vi.fn((key, value) => (flags[key] = value)),
  };
  const engine = { store };
  const modeManager = new ModeManager(engine);
  engine.modeManager = modeManager;
  world.modeManager = modeManager;
  engine.spritz = { world, zip };
  engine.inputManager = {
    isActionActive: action => action === 'move_right',
    isActionPressed: action => action === 'interact',
  };
  return { engine, modeManager, store, world, zip };
}

describe('PixoScript runtime integration', () => {
  it('reads false-valued flags and stores primitive flag values', async () => {
    const { engine, store } = createEngine();
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    await expect(interpreter.run("return pixos.has_flag('intro_played')")).resolves.toBe(false);
    await interpreter.run("pixos.set_flag('intro_played', true)");
    await interpreter.run("pixos.add_flag('score', 2)");
    await expect(interpreter.run("return pixos.has_flag('intro_played')")).resolves.toBe(true);
    await expect(interpreter.run("return pixos.is_action_pressed('interact')")).resolves.toBe(true);
    await expect(interpreter.run("return pixos.is_action_held('move_right')")).resolves.toBe(true);

    expect(store.set).toHaveBeenCalledWith('intro_played', true);
    expect(store.add).toHaveBeenCalledWith('score', 2);
  });

  it('runs deferred cutscene actions from menu scripts', async () => {
    const { engine } = createEngine();
    engine.assetLoader = { load: vi.fn(async () => null) };
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    await expect(
      interpreter.run("pixos.sync({ pixos.play_pxc_cutscene('cutscenes/game-intro.pxc') })")
    ).resolves.toBeUndefined();
    expect(engine.assetLoader.load).toHaveBeenCalledWith('cutscenes/game-intro.pxc');
  });

  it('loads named zones from the current package archive', async () => {
    const { engine, world, zip } = createEngine();
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    await interpreter.run("pixos.load_zone('hallway')");

    expect(world.loadZoneFromZip).toHaveBeenCalledWith('hallway', zip, false);
  });

  it('closes the active menu when a menu script requests it', async () => {
    const { engine, world } = createEngine();
    const menuEvent = { type: 'menu', completed: false };
    const otherEvent = { type: 'dialogue', completed: false };
    world.eventList = [menuEvent, otherEvent];
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    await interpreter.run('pixos.close_menu()');

    expect(menuEvent.completed).toBe(true);
    expect(otherEvent.completed).toBe(false);
  });

  it('locks the gameplay camera so WASD controls do not also pan it', async () => {
    const { engine, world } = createEngine();
    const target = { id: 'avatar', pos: { x: 8, y: 5, z: 0 } };
    const camera = new Camera({ engine: { keyboard: { activeCodes: ['w'] } } });
    engine.renderManager = { camera };
    world.spriteDict = { avatar: target };
    const panCamera = vi.spyOn(camera, 'translateCam');
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    await interpreter.run("pixos.bind_camera('avatar')");
    camera.updateByMode();

    expect(camera.mode).toBe('follow');
    expect(world._cameraTarget).toBe('avatar');
    expect(panCamera).not.toHaveBeenCalled();
  });

  it('loads a portal destination from the sprite step trigger', async () => {
    const { engine, world, zip } = createEngine();
    const interpreter = new PixoScriptInterpreter(engine);
    const portal = { zones: ['dungeon-entrance'] };
    interpreter.setScope({ _this: portal, subject: portal });
    interpreter.initLibrary();
    const script = fs.readFileSync(
      new URL('../../demos/example-spritz/triggers/event/portal.pxs', import.meta.url),
      'utf8'
    );

    await interpreter.run(script);

    expect(world.loadZoneFromZip).toHaveBeenCalledWith('dungeon-entrance', zip, false);
  });

  it('loads script handlers alongside mode update and teardown handlers', async () => {
    const { engine, modeManager, world } = createEngine();
    const scripts = Object.fromEntries(
      ['setup', 'update', 'teardown'].map(name => [
        `modes/explore/${name}.pxs`,
        fs.readFileSync(
          new URL(`../../demos/example-spritz/modes/explore/${name}.pxs`, import.meta.url),
          'utf8'
        ),
      ])
    );
    const zip = {
      has: async filePath => filePath in scripts,
      file: filePath => {
        if (filePath instanceof RegExp) return [];
        return scripts[filePath] ? { async: async () => scripts[filePath] } : null;
      },
    };
    engine.spritz.zip = zip;
    const zone = new Zone('room', { id: 'demo', engine, modeManager });

    await zone.loadModeFromZip('explore', zip);

    expect(modeManager.registered.explore.checkInput).toBeUndefined();
    expect(modeManager.registered.explore.onSelect).toBeUndefined();
    expect(modeManager.registered.explore.update).toBeTypeOf('function');
    expect(modeManager.registered.explore.teardown).toBeTypeOf('function');
    expect(modeManager.getMode()).toBe('explore');

    expect(modeManager.handleInput(100)).toBe(false);
    await modeManager.update(100);
    expect(world.loadZoneFromZip).not.toHaveBeenCalled();
  });

  it('uses shared default input mappings for registered modes without overrides', () => {
    const inputManager = Object.create(InputManager.prototype);
    inputManager.mappings = { default: { actions: {} } };
    inputManager.currentMode = 'default';
    inputManager.engine = {
      modeManager: {
        registered: { explore: {} },
        set: vi.fn(),
      },
    };
    const warn = vi.spyOn(console, 'warn');

    inputManager.setMode('explore');

    expect(inputManager.getMode()).toBe('explore');
    expect(inputManager.engine.modeManager.set).toHaveBeenCalledWith('explore');
    expect(warn).not.toHaveBeenCalled();
  });
});
