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
import ResourceManager from '../src/engine/core/resource/manager.js';
import { PointLight } from '../src/engine/core/render/light.js';
import EffectManager from '../src/engine/core/render/EffectManager.js';
import Object3D from '../src/engine/core/resource/object.js';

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
    const light = new PointLight(null, 'lamp', [1, 0.8, 0.5], [1, 2, 3], 0.34, null, 0.9, null, true, true);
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
    const obj = new Object3D(
      { gl: glObj, frameCount: 8, renderManager: fakeRm },
      { id: 'ship' }
    );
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
  });
});
