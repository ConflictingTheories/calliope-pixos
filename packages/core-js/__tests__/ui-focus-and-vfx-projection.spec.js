import { describe, it, expect, vi } from 'vitest';
import UiFocusManager from '../src/engine/core/ui/UiFocusManager.js';
import DeclarativeHudManager from '../src/engine/core/ui/DeclarativeHudManager.js';
import ModeManager from '../src/engine/core/mode/ModeManager.js';
import InputManager from '../src/engine/core/input/InputManager.js';
import Keyboard from '../src/engine/core/input/Keyboard.js';
import Mouse from '../src/engine/core/input/Mouse.js';
import World from '../src/engine/core/scene/World.js';
import GLEngine from '../src/engine/core/index.js';
import { createPixelVfx } from '../src/engine/core/vfx/PixelVfxLibrary.js';
import { createPixelFrame } from '../src/engine/core/vfx/PixelVfxBuffer.js';

describe('UiFocusManager & Modal Input Locking', () => {
  it('manages nested modal focus locks and flushes transient input on transitions', () => {
    const flushTransientInput = vi.fn();
    const engine = { inputManager: { flushTransientInput } };
    const focus = new UiFocusManager(engine);

    expect(focus.isGameplayLocked()).toBe(false);
    expect(focus.isPickerLocked()).toBe(false);

    focus.push('hud:action-menu', { blocksGameplay: false, blocksPicker: true });
    expect(focus.isGameplayLocked()).toBe(false);
    expect(focus.isPickerLocked()).toBe(true);
    expect(flushTransientInput).toHaveBeenCalledTimes(0);

    focus.push('dialogue', { blocksGameplay: true, blocksPicker: true });
    expect(focus.isGameplayLocked()).toBe(true);
    expect(focus.isPickerLocked()).toBe(true);
    expect(focus.top().id).toBe('dialogue');
    expect(flushTransientInput).toHaveBeenCalledTimes(1);

    focus.pop('dialogue');
    expect(focus.isGameplayLocked()).toBe(false);
    expect(focus.isPickerLocked()).toBe(true);

    focus.pop('hud:action-menu');
    expect(focus.isGameplayLocked()).toBe(false);
    expect(focus.isPickerLocked()).toBe(false);
  });

  it('respects legacy modal flags when engine overlays are set directly', () => {
    const engine = {
      spritz: { world: { _pendingMessage: { text: 'Hello' } } },
    };
    const focus = new UiFocusManager(engine);
    expect(focus.isGameplayLocked()).toBe(true);
    expect(focus.isPickerLocked()).toBe(true);

    engine.spritz.world._pendingMessage = null;
    expect(focus.isGameplayLocked()).toBe(false);
  });

  it('flushes transient input and blocks avatar actions while gameplay is locked', () => {
    let locked = false;
    const engine = {
      isGameplayLocked: () => locked,
      modeManager: { handleInput: () => false },
      renderManager: { camera: { cameraDir: 0 } },
    };
    const input = new InputManager(engine);
    input.setModeMappings('default', {
      actions: {
        move_up: { keyboard: 'w' },
      },
    });
    const avatar = {
      handleWalk: vi.fn(() => 'walk_action'),
    };
    input.setVirtualAction('move_up', true);
    input.actionStates.move_up = true;
    input.actionPressed.move_up = true;
    input.mouse.clickedTile = { x: 3, y: 4 };

    expect(input.getAvatarAction(avatar)).toBe('walk_action');

    locked = true;
    expect(input.getAvatarAction(avatar)).toBeNull();

    input.flushTransientInput();
    expect(input.actionStates.move_up).toBeUndefined();
    expect(Object.keys(input.actionPressed).length).toBe(0);
    expect(Object.keys(input.virtualActions).length).toBe(0);
    expect(input.mouse.clickedTile).toBeNull();
  });
});

describe('ModeManager Re-entrancy, Locking & Serialized Transitions', () => {
  it('blocks update, handleInput, and handleSelect when locked and prevents re-entrancy', async () => {
    let gameplayLocked = false;
    let pickerLocked = false;
    const flushTransientInput = vi.fn();
    const engine = {
      isGameplayLocked: () => gameplayLocked,
      isPickerLocked: () => pickerLocked,
      inputManager: { flushTransientInput },
    };
    const mm = new ModeManager(engine);
    let updateCalls = 0;
    let selectCalls = 0;

    mm.register('explore', {
      update() {
        updateCalls++;
        // Attempt re-entrant update call
        mm.update(100);
      },
      onSelect() {
        selectCalls++;
        return true;
      },
    });
    await mm.set('explore');
    expect(flushTransientInput).toHaveBeenCalled();

    mm.update(16);
    expect(updateCalls).toBe(1); // Re-entrant call blocked

    gameplayLocked = true;
    mm.update(32);
    expect(updateCalls).toBe(1); // Locked update skipped

    pickerLocked = true;
    expect(mm.handleSelect({}, 1, 2, 'tile')).toBe(false);
    expect(selectCalls).toBe(0);

    pickerLocked = false;
    expect(mm.handleSelect({}, 1, 2, 'tile')).toBe(true);
    expect(selectCalls).toBe(1);
  });

  it('serializes overlapping async mode transitions without interleaving teardown/setup', async () => {
    const order = [];
    const mm = new ModeManager({});
    mm.register('a', {
      async setup() {
        order.push('setup:a:start');
        await new Promise(r => setTimeout(r, 15));
        order.push('setup:a:end');
      },
      async teardown() {
        order.push('teardown:a');
      },
    });
    mm.register('b', {
      async setup() {
        order.push('setup:b');
      },
    });

    const p1 = mm.set('a');
    const p2 = mm.set('b');
    await Promise.all([p1, p2]);

    expect(order).toEqual(['setup:a:start', 'setup:a:end', 'teardown:a', 'setup:b']);
    expect(mm.getMode()).toBe('b');
  });
});

describe('World Dialogue & DeclarativeHudManager Non-Blocking Menu Polling', () => {
  it('resolves superseded pending messages/choices cleanly and toggles uiFocus', () => {
    const engine = { inputManager: { flushTransientInput: vi.fn() } };
    engine.uiFocus = new UiFocusManager(engine);
    const world = new World({ engine }, 'test_world');

    const firstResolve = vi.fn();
    const secondResolve = vi.fn();
    world.setPendingMessage({ text: 'First', resolve: firstResolve });
    expect(engine.uiFocus.isGameplayLocked()).toBe(true);

    world.setPendingMessage({ text: 'Second', resolve: secondResolve });
    expect(firstResolve).toHaveBeenCalledTimes(1);
    expect(secondResolve).not.toHaveBeenCalled();

    world.clearPendingMessage();
    expect(secondResolve).toHaveBeenCalledTimes(1);
    expect(engine.uiFocus.isGameplayLocked()).toBe(false);
  });

  it('locks focus for declarative menus and exposes non-blocking consumeMenuSelection()', async () => {
    const engine = { inputManager: { flushTransientInput: vi.fn() } };
    engine.uiFocus = new UiFocusManager(engine);
    const ui = new DeclarativeHudManager(engine);

    const firstPromise = ui.showMenu('radial', {
      layout: 'radial',
      items: [
        { id: 'save', label: 'Save', value: 'save' },
        { id: 'quests', label: 'Quests', value: 'quests' },
      ],
    });
    expect(ui.hasOpenMenu()).toBe(true);
    expect(engine.uiFocus.isGameplayLocked()).toBe(true);

    // Reopening the same menu cleanly resolves the prior promise with null
    const secondPromise = ui.showMenu('radial', {
      layout: 'radial',
      items: [
        { id: 'save', label: 'Save', value: 'save' },
        { id: 'quests', label: 'Quests', value: 'quests' },
      ],
    });
    expect(await firstPromise).toBeNull();

    ui.selectMenuItem('radial', 1);
    expect(await secondPromise).toBe('quests');
    expect(ui.hasOpenMenu()).toBe(false);
    expect(engine.uiFocus.isGameplayLocked()).toBe(false);

    // Non-blocking Lua polling consumes selection once
    expect(ui.consumeMenuSelection('radial')).toBe('quests');
    expect(ui.consumeMenuSelection('radial')).toBeNull();
  });
});

describe('3D-to-Screen Projected Pixel VFX', () => {
  it('projects 3D world coordinates and dynamically tracks moving sprites', () => {
    const engine = new GLEngine(null, null, null, null, 640, 360);
    // Identity view and projection matrices (NDC = world coords, w = 1)
    const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    engine.renderManager = {
      uProjMat: identity,
      camera: { uViewMat: identity },
    };

    const center = engine.projectWorldToScreen(0, 0, 0, 320, 180);
    expect(center).toEqual({ x: 160, y: 90, visible: true });

    const rightTop = engine.projectWorldToScreen(0.5, 0.5, 0, 320, 180);
    expect(rightTop.x).toBeCloseTo(240, 4);
    expect(rightTop.y).toBeCloseTo(45, 4);
    expect(rightTop.visible).toBe(true);

    // Track a moving sprite via targetId
    const hero = { id: 'hero', pos: { x: 0, y: 0, z: 0 } };
    engine.spritz = {
      world: {
        currentZone: { getSpriteById: id => (id === 'hero' ? hero : null) },
        spriteDict: { hero },
      },
    };

    const fx = engine.playPixelVfx('slash', { targetId: 'hero' });
    const entry = engine._activePixelEffects[0];
    const r1 = engine._resolvePixelVfxAnchor(entry, 320, 180);
    expect(r1.projected).toBe(true);
    fx.setPosition(r1.x, r1.y);
    expect(fx.origin.x).toBeCloseTo(160, 4);

    // Move sprite and verify re-projection updates fx.origin
    hero.pos.x = -0.5;
    hero.pos.y = 0.25;
    const r2 = engine._resolvePixelVfxAnchor(entry, 320, 180);
    fx.setPosition(r2.x, r2.y);
    expect(fx.origin.x).toBeCloseTo(80, 4);
    expect(fx.origin.y).toBeCloseTo(67.5, 4);
  });

  it('normalizes screen-space rain and embers across arbitrary viewport aspect ratios', () => {
    const wideFrame = createPixelFrame(420, 180);
    const rain = createPixelVfx('rain', { seed: 7 });
    const embers = createPixelVfx('embers', { seed: 9 });
    rain.update(0.1);
    embers.update(0.1);
    expect(() => rain.draw(wideFrame, 'front')).not.toThrow();
    expect(() => embers.draw(wideFrame, 'front')).not.toThrow();

    // Verify pixels were drawn past the old hardcoded 280px cutoff
    let hasRightSidePixel = false;
    for (let y = 0; y < wideFrame.h && !hasRightSidePixel; y++) {
      for (let x = 290; x < wideFrame.w; x++) {
        if (wideFrame.color[y * wideFrame.w + x] !== 0) {
          hasRightSidePixel = true;
          break;
        }
      }
    }
    expect(hasRightSidePixel).toBe(true);
  });
});

describe('Keyboard, Mouse & World Lifecycle Regression Guards', () => {
  it('ignores key repeat, blocks gameplay-locked keydown, and clears opposite-case keys on Shift release', () => {
    let locked = false;
    const kb = new Keyboard({ isGameplayLocked: () => locked });
    kb._active = true;
    kb.resetKeys();

    // First press populates both active and justPressed
    kb.onKeyDown({ key: 'W', keyCode: 87, shiftKey: true, repeat: false, preventDefault: vi.fn() });
    expect(kb.isCodePressed('W')).toBe(true);
    expect(kb.wasCodePressed('W')).toBe(true);

    // Clear justPressed and send key repeat: should not re-enqueue justPressed
    kb.justPressedKeys = [];
    kb.justPressedCodes = [];
    kb.onKeyDown({ key: 'W', keyCode: 87, shiftKey: true, repeat: true, preventDefault: vi.fn() });
    expect(kb.wasCodePressed('W')).toBe(false);

    // Releasing lowercase 'w' after releasing Shift still clears uppercase 'W'
    kb.onKeyUp({ key: 'w', keyCode: 87, shiftKey: false });
    expect(kb.isCodePressed('W')).toBe(false);
    expect(kb.isKeyPressed('w')).toBe(false);

    // Gameplay lock blocks key mutations
    locked = true;
    kb.onKeyDown({
      key: 'e',
      keyCode: 69,
      shiftKey: false,
      repeat: false,
      preventDefault: vi.fn(),
    });
    expect(kb.isKeyPressed('e')).toBe(false);
    expect(kb.wasKeyPressed('e')).toBe(false);
  });

  it('locks mouse wheel/mousedown/mousemove when UI focus is locked and resets buttons on blur/mouseup', () => {
    let gameplayLocked = true;
    let pickerLocked = false;
    const zoom = vi.fn();
    const orbitBy = vi.fn();
    const screenToTile = vi.fn(() => ({ x: 2, y: 3, z: 0 }));
    const canvas = {
      width: 640,
      height: 360,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }),
    };
    const mouse = new Mouse({
      canvas,
      isGameplayLocked: () => gameplayLocked,
      isPickerLocked: () => pickerLocked,
      renderManager: { camera: { zoom, orbitBy, screenToTile } },
      spritz: { world: { currentZone: {} } },
    });
    mouse._resetButtons();

    mouse.onWheel({ deltaY: 100, preventDefault: vi.fn() });
    expect(zoom).not.toHaveBeenCalled();

    mouse.onMouseDown({
      button: 0,
      clientX: 10,
      clientY: 20,
      target: canvas,
      preventDefault: vi.fn(),
    });
    expect(mouse.isButtonPressed(0)).toBe(false);

    // Unlock and verify normal interaction + window blur reset
    gameplayLocked = false;
    mouse.onWheel({ deltaY: 100, preventDefault: vi.fn() });
    expect(zoom).toHaveBeenCalledTimes(1);

    mouse.onMouseDown({
      button: 2,
      clientX: 10,
      clientY: 20,
      target: canvas,
      preventDefault: vi.fn(),
    });
    expect(mouse.isButtonPressed(2)).toBe(true);

    // Picker lock blocks camera orbit during mousemove
    pickerLocked = true;
    mouse.onMouseMove({ clientX: 50, clientY: 60, target: canvas });
    expect(orbitBy).not.toHaveBeenCalled();

    pickerLocked = false;
    mouse.onMouseMove({ clientX: 70, clientY: 80, target: canvas });
    expect(orbitBy).toHaveBeenCalledTimes(1);

    mouse._resetButtons();
    expect(mouse.isButtonPressed(2)).toBe(false);
  });

  it('inherits _dialogUIActive when a World is created while TacticalHudOverlay is already mounted', () => {
    const prev = globalThis.window;
    const dispatchEvent = vi.fn();
    globalThis.window = { dispatchEvent };
    try {
      const mockEngine = { getContext: () => ({ dialogUIMounted: true }) };
      const world = new World({ engine: mockEngine }, 'reloaded_world');
      expect(world._dialogUIActive).toBe(true);
      expect(dispatchEvent).toHaveBeenCalled();
    } finally {
      if (prev === undefined) delete globalThis.window;
      else globalThis.window = prev;
    }
  });
});

describe('Camera Direction, Mirroring, Transitions & Particle Alignment Regressions', () => {
  it('computes consistent CCW cameraDir, inverse panBy, and clears rig state on zone reset', async () => {
    const { Camera } = await import('../src/engine/core/render/CameraManager.js');
    const cam = new Camera({ engine: {} });

    expect(cam.getCameraDirFromYaw(0)).toBe('N');
    expect(cam.getCameraDirFromYaw(90)).toBe('W');
    expect(cam.getCameraDirFromYaw(180)).toBe('S');
    expect(cam.getCameraDirFromYaw(270)).toBe('E');
    expect(cam.getCameraDirFromYaw(-90)).toBe('E');

    // setCamera with +90 yaw must report 'W' (matching Direction.adjustCameraDirection)
    cam.setAngles(90);
    cam.setCamera();
    expect(cam.cameraDir).toBe('W');

    // panBy at +90 deg yaw uses inverse R(-90): dx=1 -> (0, -1), dy=1 -> (1, 0)
    cam.cameraPosition.x = 10;
    cam.cameraPosition.y = 10;
    cam.panBy(1, 0);
    expect(cam.cameraPosition.x).toBeCloseTo(10, 4);
    expect(cam.cameraPosition.y).toBeCloseTo(9, 4);

    // resetForZoneTransition clears _rigManaged / _orbitMode / _cutawayStack
    cam._rigManaged = true;
    cam._orbitMode = { autoRotate: true };
    cam._cutawayStack = [{ yaw: 0 }];
    cam.resetForZoneTransition();
    expect(cam._rigManaged).toBe(false);
    expect(cam._orbitMode).toBeNull();
    expect(cam._cutawayStack).toEqual([]);
    expect(cam._snapNextFollow).toBe(true);
  });

  it('computes billboarded sprite visual center across camera yaws and mirrors missing horizontal directions', async () => {
    const { default: Sprite } = await import('../src/engine/core/scene/Sprite.js');
    const { Direction } = await import('../src/engine/utils/enums.js');
    const { Vector } = await import('../src/engine/utils/math/vector.js');

    const spr = new Sprite({
      renderManager: { camera: { cameraDir: 'N', getEffectiveYawDeg: () => 0 } },
    });
    spr.pos = new Vector(4, 6, 1);
    spr._worldSize = [1, 1.5];

    // Billboarded sprites pivot cleanly on the tile center (4.5, 6.5, 1.75) across all camera yaws
    const c0 = spr.getVisualCenterWorldPos(0);
    expect(c0[0]).toBeCloseTo(4.5, 4);
    expect(c0[1]).toBeCloseTo(6.5, 4);
    expect(c0[2]).toBeCloseTo(1.75, 4);

    // At yaw +90: visual center remains anchored at tile center (4.5, 6.5, 1.75)
    const c90 = spr.getVisualCenterWorldPos(90);
    expect(c90[0]).toBeCloseTo(4.5, 4);
    expect(c90[1]).toBeCloseTo(6.5, 4);
    expect(c90[2]).toBeCloseTo(1.75, 4);

    // Horizontal mirroring works automatically when W is missing and E exists
    spr.facing = Direction.Left;
    spr.frames = { E: [[32, 0]], S: [[0, 0]] };
    const resolved = spr._resolveAnimationFrames();
    expect(resolved.frames).toEqual([[32, 0]]);
    expect(resolved.mirrorX).toBe(true);
  });

  it('passes float uDirection (1.0 for in, 0.0 for out) in TransitionManager and checks transitionManager in World', async () => {
    const { default: TransitionManager } =
      await import('../src/engine/core/render/TransitionManager.js');
    const uniform1f = vi.fn();
    const uniform1i = vi.fn();
    const bindFramebuffer = vi.fn();
    const viewport = vi.fn();
    const gl = {
      FRAMEBUFFER: 36160,
      DEPTH_TEST: 2929,
      BLEND: 3042,
      BLEND_SRC_RGB: 32969,
      BLEND_DST_RGB: 32968,
      ARRAY_BUFFER: 34962,
      FLOAT: 5126,
      SRC_ALPHA: 770,
      ONE_MINUS_SRC_ALPHA: 771,
      TRIANGLE_STRIP: 5,
      canvas: { width: 640, height: 360 },
      isEnabled: () => true,
      getParameter: () => 770,
      bindFramebuffer,
      viewport,
      useProgram: vi.fn(),
      bindBuffer: vi.fn(),
      enableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      disable: vi.fn(),
      enable: vi.fn(),
      blendFunc: vi.fn(),
      uniform1f,
      uniform1i,
      drawArrays: vi.fn(),
      disableVertexAttribArray: vi.fn(),
    };
    const tm = new TransitionManager({ engine: { gl, spritz: { loaded: true } } });
    tm.transitionEffect = 'fade';
    tm.transitionGL.fade = { program: {}, buffer: {}, uProgress: 'uProg', uDirection: 'uDir' };

    tm.transitionDirection = 'out';
    tm.render(0.5);
    expect(bindFramebuffer).toHaveBeenCalledWith(gl.FRAMEBUFFER, null);
    expect(viewport).toHaveBeenCalledWith(0, 0, 640, 360);
    expect(uniform1i).not.toHaveBeenCalled();
    expect(uniform1f).toHaveBeenCalledWith('uDir', 0.0);

    uniform1f.mockClear();
    tm.transitionDirection = 'in';
    tm.render(0.5);
    expect(uniform1f).toHaveBeenCalledWith('uDir', 1.0);

    // World._withTransition uses rm.transitionManager instead of undefined rm.transitionStartTime
    const startTransition = vi.fn(async () => {});
    const world = new World(
      {
        engine: {
          renderManager: {
            transitionManager: {
              isTransitioning: false,
              transitionStartTime: 0,
              transitionDuration: 0,
            },
            startTransition,
          },
        },
      },
      'tr_world'
    );
    await world._withTransition({ effect: 'fade', duration: 200 }, async () => 'ok');
    expect(startTransition).toHaveBeenCalledTimes(2);
    expect(startTransition).toHaveBeenNthCalledWith(1, {
      effect: 'fade',
      direction: 'out',
      duration: 200,
    });
    expect(startTransition).toHaveBeenNthCalledWith(2, {
      effect: 'fade',
      direction: 'in',
      duration: 200,
    });
  });

  it('normalizes Lua 1-indexed vectors in ParticleManager.emit and sorts particles by view-space Z', async () => {
    const { default: ParticleManager } =
      await import('../src/engine/core/render/ParticleManager.js');
    const pm = new ParticleManager({
      engine: {},
      camera: {
        // View matrix looking down -Z (identity)
        uViewMat: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
        cameraPosition: { x: 0, y: 0, z: 0 },
      },
    });

    pm.emit(
      { 1: 8.5, 2: 5.5, 3: 0.9 },
      {
        count: 1,
        spread: 0,
        color: { 1: 0.35, 2: 0.88, 3: 1.0 },
        gravity: { 1: 0, 2: 0, 3: -0.0025 },
      }
    );
    expect(pm.particles).toHaveLength(1);
    expect(pm.particles[0].pos).toEqual([8.5, 5.5, 0.9]);
    expect(pm.particles[0].color).toEqual([0.35, 0.88, 1.0]);
    expect(pm.particles[0].gravity).toEqual([0, 0, -0.0025]);

    // Add a farther particle (more negative view Z) and verify back-to-front ordering
    pm.emit([0, 0, -10], { count: 1, spread: 0 });
    const sorted = pm._sortBackToFront();
    expect(sorted[0].pos[2]).toBe(-10);
    expect(sorted[1].pos[2]).toBe(0.9);
  });
});
