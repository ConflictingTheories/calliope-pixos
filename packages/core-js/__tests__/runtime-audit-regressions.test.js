// @vitest-environment node
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('FontFace', class FontFace {});
vi.stubGlobal('CanvasRenderingContext2D', class CanvasRenderingContext2D {});

const [
  { default: AudioSystem },
  { default: PxcPlayer },
  { default: PixoScriptInterpreter },
  { default: cameraEvent },
  { default: DynamicSprite },
  { default: ResourceManager },
] = await Promise.all([
  import('../src/engine/core/audio/AudioSystem.js'),
  import('../src/engine/core/cutscene/PxcPlayer.js'),
  import('../src/engine/scripting/PixoScriptInterpreter.js'),
  import('../src/engine/events/camera.js'),
  import('../src/engine/dynamic/sprite.js'),
  import('../src/engine/core/resource/manager.js'),
]);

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
      target: 'gate_info',
    });
    expect(events.some(e => e.type === 'label' && e.name === 'gate_info')).toBe(true);
  });

  it('supports pixoscript.Table in pixos.from, pixos.length, and show_choice', async () => {
    const showChoice = vi.fn(async (_msg, opts) => opts?.[0]?.value ?? 0);
    const flags = {};
    const engine = {
      store: {
        all: () => flags,
        get: k => flags[k],
        set: (k, v) => (flags[k] = v),
      },
      spritz: {
        world: {
          modeManager: { registered: Object.create(null) },
          showChoice,
          target: { items: ['potion', 'ether'] },
        },
      },
    };
    const interpreter = new PixoScriptInterpreter(engine);
    interpreter.initLibrary();

    const len = await interpreter.run(`
      local items = pixos.from(pixos.get_world().target, 'items')
      return pixos.length(items)
    `);
    expect(len).toBe(2);

    const choiceResult = await interpreter.run(`
      local opts = { { label = 'Heal', value = 'heal' }, { label = 'Cancel', value = 'cancel' } }
      return pixos.show_choice('Choose action', opts)
    `);
    expect(showChoice).toHaveBeenCalledWith(
      'Choose action',
      expect.arrayContaining([
        expect.objectContaining({ label: 'Heal', value: 'heal' }),
      ]),
      expect.any(Object)
    );
    expect(choiceResult).toBe('heal');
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
        p === 'sprites/base_hero.json'
          ? { async: async () => JSON.stringify(parentJson) }
          : null,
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
    const cam = { yaw: 0, pitch: 0, distance: 10, cameraVector: { x: 0, y: 0, z: 0 } };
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
});
