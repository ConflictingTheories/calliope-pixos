// @vitest-environment node
import { afterAll, describe, expect, it, vi } from 'vitest';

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
  if (typeof globalThis.CanvasRenderingContext2D === 'undefined') {
    globalThis.CanvasRenderingContext2D = class {};
  }
});

import AudioSystem from '../src/engine/core/audio/AudioSystem.js';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import PixoScriptInterpreter from '../src/engine/scripting/PixoScriptInterpreter.js';
import cameraEvent from '../src/engine/events/camera.js';
import DynamicSprite from '../src/engine/dynamic/sprite.js';
import ResourceManager from '../src/engine/core/resource/ResourceManager.js';
import { PointLight } from '../src/engine/core/render/LightManager.js';
import EffectManager from '../src/engine/core/render/EffectManager.js';
import Object3D from '../src/engine/core/resource/ModelObject.js';
import Avatar from '../src/engine/core/scene/Avatar.js';
import Mouse from '../src/engine/core/input/Mouse.js';
import RenderManager from '../src/engine/core/render/RenderManager.js';
import ModeManager from '../src/engine/core/mode/ModeManager.js';
import PhysicsManager from '../src/engine/core/physics/PhysicsManager.js';
import { frustum, perspective } from '../src/engine/utils/math/matrix4.js';
import InputManager from '../src/engine/core/input/InputManager.js';

afterAll(() => {
  ResourceManager._instance = null;
  vi.unstubAllGlobals();
});

describe('Engine & scripting audit regressions', () => {
  it('routes AudioSystem master channel to masterGain, supports stopAll(), and handles missing audio cleanly', async () => {
    const fakeGain = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
    const fakeSource = { stop: vi.fn(), disconnect: vi.fn() };
    const audio = new AudioSystem({});
    audio.context = { state: 'running', currentTime: 0 };
    audio.masterGain = fakeGain;
    audio.initialized = true;
    audio.channels.set('master', {
      name: 'master',
      gainNode: fakeGain,
      volume: 1,
      muted: false,
    });
    audio.activeSources.set('sfx_1', fakeSource);

    audio.setChannelMuted('master', true);
    expect(fakeGain.gain.value).toBe(0);
    audio.setChannelMuted('master', false);
    expect(fakeGain.gain.value).toBe(1);

    audio.stopAll();
    expect(fakeSource.stop).toHaveBeenCalled();
    expect(audio.activeSources.size).toBe(0);

    await expect(audio.loadBuffer('audio/nonexistent.wav')).resolves.toBeNull();
  });

  it('parses PxcPlayer @speaker, ? branch options, and @label directives', () => {
    const player = new PxcPlayer(null);
    const events = player.parseScript(`@speaker Guard
Halt, traveler!
? Ask about the gate -> gate_info
? Leave -> done
@label gate_info
Guard: Only initiates may pass.
@label done
@end`);

    expect(events.some(e => e.type === 'dialogue' && e.actor === 'Guard')).toBe(true);
    const choiceEvent = events.find(e => e.type === 'choice');
    expect(choiceEvent).toBeDefined();
    expect(choiceEvent.options).toHaveLength(2);
    expect(choiceEvent.options[0]).toMatchObject({
      text: 'Ask about the gate',
      label: 'gate_info',
    });
    expect(events.some(e => e.type === 'label' && e.name === 'gate_info')).toBe(true);
  });

  it('supports pixoscript.Table in pixos.from, pixos.length, and show_choice', async () => {
    const flags = {};
    const worldObj = {
      modeManager: { registered: Object.create(null) },
      _dialogUIActive: true,
      target: { items: ['potion', 'ether'] },
    };
    const engine = {
      store: {
        all: () => flags,
        get: k => flags[k],
        set: (k, v) => (flags[k] = v),
      },
      world: worldObj,
      spritz: {
        world: worldObj,
      },
    };
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    const len = await interpreter.run(`
      local world = pixos.get_world()
      local target = pixos.from(world, 'target')
      local items = pixos.from(target, 'items')
      return pixos.length(items)
    `);
    expect(len).toBe(2);

    const choicePromise = interpreter.run(`
      local opts = { 'Heal', 'Cancel' }
      return pixos.show_choice('Choose action', opts)
    `);
    await vi.waitFor(() => expect(worldObj._pendingChoice).toBeDefined());
    expect(worldObj._pendingChoice.prompt).toBe('Choose action');
    expect(worldObj._pendingChoice.options).toEqual(['Heal', 'Cancel']);
    worldObj._pendingChoice.resolve(1);
    const choiceResult = await choicePromise;
    expect(choiceResult).toBe(1);
  });

  it('merges child sprite config over parent extends without parent overwriting child', async () => {
    const parentJson = {
      src: 'textures/sprites/parent.png',
      sheetSize: [256, 256],
      tileSize: [32, 32],
      frames: { S: [[0, 0]] },
      drawOffset: { S: [0, 0, 0] },
      speed: 2,
    };
    const zip = {
      file: p =>
        p === 'sprites/base_hero.json' ? { async: async () => JSON.stringify(parentJson) } : null,
    };
    const sprite = new DynamicSprite(
      { resourceManager: { textures: {} }, spriteManager: {} },
      {
        id: 'hero',
        extends: ['base_hero'],
        src: 'textures/sprites/child.png',
        speed: 5,
      },
      zip
    );
    await sprite.loadJson();

    expect(sprite.json.src).toBe('textures/sprites/child.png');
    expect(sprite.json.speed).toBe(5);
    expect(sprite.json.tileSize).toEqual([32, 32]);
  });

  it('interpolates camera numeric deltas cleanly and resets ResourceManager caches on WebGL context switch', () => {
    const cam = {
      yaw: 0,
      pitch: 0,
      distance: 10,
      cameraVector: { x: 0, y: 0, z: 0 },
      updateViewFromAngles: vi.fn(),
    };
    const ctx = {
      world: { engine: { renderManager: { camera: cam } } },
      loaded: true,
      init: cameraEvent.init,
      tick: cameraEvent.tick,
    };
    ctx.init('rotate', { duration: 1, yawDelta: 90, pitchDelta: 10 });
    expect(() => ctx.tick(ctx.startTime + 500)).not.toThrow();

    ResourceManager._instance = null;
    const gl1 = { id: 'gl1' };
    const gl2 = { id: 'gl2' };
    const rm1 = new ResourceManager({ gl: gl1 });
    rm1.textures['cached'] = { tex: 1 };
    const rm2 = new ResourceManager({ gl: gl2 });
    expect(rm2).toBe(rm1);
    expect(rm2.textures).toEqual({});
    ResourceManager._instance = null;
  });

  it('normalizes scalar PointLight attenuation, stores EffectManager params, resets HUD, and prevents unselected Object3D flash', async () => {
    const light = new PointLight(
      null,
      'lamp',
      [1, 0.8, 0.5],
      [1, 2, 3],
      0.34,
      null,
      0.9,
      null,
      true,
      true
    );
    expect(light.attenuation).toEqual([0.5, 0.34, 0.17]);
    expect(light.flicker).toEqual({ speed: 0.14, amount: 0.12 });
    expect(light.scatteringCoefficients).toEqual([0.06, 0.05, 0.04]);

    const fakeUniforms = { uThreshold: 'locT', uIntensity: 'locI' };
    const uniformValues = {};
    const fakeGl = {
      canvas: { width: 1280, height: 720 },
      uniform1f: (loc, val) => {
        uniformValues[loc] = val;
      },
    };
    const em = new EffectManager({ engine: { gl: fakeGl } });
    em.programs.bloom = { uniforms: fakeUniforms };
    em.enableEffect('bloom');
    em.setEffectParams('bloom', { uThreshold: 0.82, uIntensity: 0.22 });
    em._setEffectUniforms('bloom', em.programs.bloom);
    expect(uniformValues.locT).toBe(0.82);
    expect(uniformValues.locI).toBe(0.22);

    const worldObj = { _tacticalHudState: { unitHealth: { hp: 10 } } };
    const interp = new PixoScriptInterpreter({
      world: worldObj,
      spritz: { world: worldObj },
      renderManager: { effectManager: em },
    });
    interp.initLibrary();
    await interp.run(`pixos.reset_hud()`);
    expect(worldObj._tacticalHudState.reset).toEqual({});

    const capturedUniforms = [];
    const glObj = {
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      createBuffer: () => ({}),
      drawElements: vi.fn(),
      disableVertexAttribArray: vi.fn(),
      enableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      uniform1f: vi.fn(),
      uniform3fv: vi.fn(),
      STATIC_DRAW: 1,
      ARRAY_BUFFER: 2,
      ELEMENT_ARRAY_BUFFER: 3,
      TRIANGLES: 4,
      UNSIGNED_SHORT: 5,
    };
    const fakeRm = {
      bindBuffer: vi.fn(),
      shaderProgram: {
        aVertexPosition: 0,
        aVertexNormal: 1,
        aTextureCoord: 2,
        uDiffuse: 10,
        uSpecular: 11,
        uSpecularExponent: 12,
        setMatrixUniforms: args => capturedUniforms.push(args),
      },
    };
    const obj = new Object3D({ gl: glObj, frameCount: 8, renderManager: fakeRm }, { id: 'ship' });
    obj.isSelected = false;
    obj.mesh = {
      vertexBuffer: {},
      normalBuffer: {},
      textureBuffer: {},
      indexBuffer: { numItems: 6 },
    };
    obj.drawTexturedObj();
    expect(capturedUniforms[0].isSelected).toBe(false);
    expect(capturedUniforms[0].colorMultiplier).toEqual([1, 1, 1, 1]);

    const avatar = new Avatar({});
    expect(avatar.isSelected).toBe(false);

    Mouse._instance = null;
    const mouse = new Mouse({});
    mouse.onMouseDown({
      preventDefault: vi.fn(),
      button: 0,
      clientX: 10,
      clientY: 10,
      target: {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        width: 100,
        height: 100,
      },
    });
    mouse.onMouseUp({
      preventDefault: vi.fn(),
      button: 0,
      clientX: 10,
      clientY: 10,
      target: {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        width: 100,
        height: 100,
      },
    });
    expect(mouse.isButtonPressed('left')).toBe(false);
    expect(mouse.consumeClick('left')).toBe(true);
    expect(mouse.consumeClick('left')).toBe(false);
    Mouse._instance = null;

    const loadModeMock = vi.fn(async () => {});
    const mm = { registered: {}, set: vi.fn() };
    const modeWorld = { currentZone: { loadMode: loadModeMock }, modeManager: mm };
    const modeInterp = new PixoScriptInterpreter({
      modeManager: mm,
      world: modeWorld,
      spritz: { world: modeWorld },
    });
    modeInterp.initLibrary();
    await modeInterp.run(`pixos.set_mode('battle')`);
    expect(loadModeMock).toHaveBeenCalledWith('battle');
  });

  it('uses column-major frustum, canvas mouse coords in applyPixelFrustum, unwraps Lua handleSelect arrays, and supports boolean plain in string.find', async () => {
    const p = perspective((45 * Math.PI) / 180, 16 / 9, 0.1, 100);
    const f = frustum(
      -0.1 * Math.tan(Math.PI / 8) * (16 / 9),
      0.1 * Math.tan(Math.PI / 8) * (16 / 9),
      -0.1 * Math.tan(Math.PI / 8),
      0.1 * Math.tan(Math.PI / 8),
      0.1,
      100
    );
    expect(f[11]).toBe(-1);
    expect(f[14]).toBeCloseTo(p[14], 5);
    expect(f[10]).toBeCloseTo(p[10], 5);
    const asym = frustum(-0.2, 0.4, -0.1, 0.3, 0.1, 100);
    expect(asym[8]).not.toBe(0);
    expect(asym[9]).not.toBe(0);
    expect(asym[2]).toBe(0);
    expect(asym[6]).toBe(0);

    const disableCalls = [];
    RenderManager._instance = null;
    const rm = new RenderManager({
      gl: {
        canvas: { width: 1000, height: 500, clientWidth: 1000, clientHeight: 500 },
        enable: vi.fn(),
        disable: cap => disableCalls.push(cap),
        viewport: vi.fn(),
        DEPTH_TEST: 0x0b71,
        BLEND: 0x0be2,
      },
      fullscreen: false,
      gamepad: { x: 0, y: 0 },
      inputManager: { mouse: { position: { x: 800, y: 100 }, canvas: {} } },
    });
    rm.camera.fov = 60;
    rm.applyPixelFrustum();
    expect(disableCalls).toContain(0x0be2);
    expect(rm.uProjMat[5]).toBeLessThan(0);
    expect(rm.uProjMat[8]).toBeGreaterThan(0);
    expect(rm.uProjMat[9]).toBeGreaterThan(0);
    RenderManager._instance = null;

    const mm = new ModeManager({});
    mm.register('explore', {
      onSelect: (_z, _t, _c, selType) => [selType === 'tile'],
      checkInput: () => [false],
    });
    await mm.set('explore', {});
    expect(mm.handleSelect({}, 5, 5, 'tile')).toBe(true);
    expect(mm.handleSelect({}, null, null, 'none')).toBe(false);
    expect(mm.handleInput(0)).toBe(false);

    const strInterp = new PixoScriptInterpreter({});
    strInterp.initLibrary();
    const res = await strInterp.run(
      `local s, e = string.find('Cast Cure (4)', 'Cast Cure', 1, true); return s * 100 + e`
    );
    expect(res).toBe(109);
  });

  it('supports set_hud_timer/clear_hud_timer and fast single-frame keyboard taps in InputManager', async () => {
    const worldObj = { _tacticalHudState: {} };
    const interp = new PixoScriptInterpreter({
      world: worldObj,
      spritz: { world: worldObj },
    });
    interp.initLibrary();
    await interp.run(`pixos.set_hud_timer('FIRE CAVERN', 1200)`);
    expect(worldObj._tacticalHudState.timer).toEqual({
      visible: true,
      label: 'FIRE CAVERN',
      seconds: 1200,
    });
    await interp.run(`pixos.clear_hud_timer()`);
    expect(worldObj._tacticalHudState.timer).toEqual({ visible: false });

    const im = new InputManager({});
    im.currentMode = 'explore';
    im.mappings.explore = { actions: { battle: { keyboard: ['b'] } } };
    im.keyboard = {
      isKeyPressed: () => false,
      isCodePressed: () => false,
      wasKeyPressed: k => k === 'b',
      wasCodePressed: () => false,
    };
    im.gamepad = { keyPressed: () => false, map: {} };
    im.mouse = { isButtonPressed: () => false, consumeClick: () => false };
    im.touch = { isGestureActive: () => false };
    im.update();
    expect(im.isActionPressed('battle')).toBe(true);
  });

  it('evaluates PhysicsManager contact zones for zone sprites, clears stale menu actions on ModeManager.set, and awaits pending zone loads in pixos.set_mode', async () => {
    const avatar = { id: 'avatar', pos: { x: 2.5, y: 2.5, z: 0 } };
    const physicsEngine = {
      spritz: {
        world: {
          currentZone: {
            spriteList: [avatar],
          },
        },
      },
    };
    const pm = new PhysicsManager(physicsEngine);
    const entered = [];
    const exited = [];
    pm.addTriggerVolume({
      id: 'zone:courtyard:ambush',
      min: { x: 2, y: 2, z: -1 },
      max: { x: 4, y: 4, z: 2 },
      onEnter: body => entered.push(body?.sprite?.id || body?.id),
      onExit: body => exited.push(body?.sprite?.id || body?.id),
    });
    pm._updateTriggerVolumes();
    expect(entered).toEqual(['avatar']);
    avatar.pos.x = 10;
    pm._updateTriggerVolumes();
    expect(exited).toEqual(['avatar']);
    pm.removeTriggerVolumesByPrefix('zone:courtyard:');
    expect(pm.triggerVolumes).toHaveLength(0);

    const modeWorld = { _selectedMenuAction: 'Attack' };
    const mm = new ModeManager({ world: modeWorld });
    mm.register('explore', { setup: () => ({}) });
    await mm.set('explore', {});
    expect(modeWorld._selectedMenuAction).toBeNull();

    let resolveZoneLoad;
    const pendingZoneLoad = new Promise(r => {
      resolveZoneLoad = r;
    });
    const loadOrder = [];
    const asyncWorld = {
      _pendingZoneLoad: pendingZoneLoad,
      currentZone: {
        loadMode: vi.fn(async name => {
          loadOrder.push(`mode:${name}`);
        }),
      },
      modeManager: { registered: {}, set: vi.fn() },
    };
    const interp = new PixoScriptInterpreter({
      modeManager: asyncWorld.modeManager,
      world: asyncWorld,
      spritz: { world: asyncWorld },
    });
    interp.initLibrary();
    const modePromise = interp.run(`pixos.set_mode('tactics')`);
    await Promise.resolve();
    expect(loadOrder).toEqual([]);
    loadOrder.push('zone:loaded');
    resolveZoneLoad();
    await modePromise;
    expect(loadOrder).toEqual(['zone:loaded', 'mode:tactics']);
  });
});
