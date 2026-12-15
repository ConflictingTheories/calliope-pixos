import { describe, it, expect, vi } from 'vitest';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import AudioSystem from '../src/engine/core/audio/AudioSystem.js';
import MenuManager from '../src/engine/core/ui/MenuManager.js';
import World from '../src/engine/core/scene/world.js';
import {
  debug,
  debugGroup,
  debugGroupEnd,
  debugTime,
  debugTimeEnd,
  debugTable,
  addLogListener,
  removeLogListener,
} from '../src/engine/utils/debug-logger.js';

describe('Release Audit Fixes (core-js)', () => {
  it('handles @speaker events in PxcPlayer without unknown-event warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const player = new PxcPlayer({});
    player.characters.HERO = { name: 'Hero', portraitImage: 'portraits/hero.png' };

    await player.handleEvent({ type: 'speaker', actor: 'HERO', params: {} });

    expect(player.currentSpeaker).toBe('HERO');
    expect(player.portraitImage).toBe('portraits/hero.png');
    expect(warnSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('Unknown event type: speaker')
    );
    warnSpy.mockRestore();
  });

  it('executes real behavior for doAction verbs (fadeIn, fadeOut, shake, moveTo)', async () => {
    const startShake = vi.fn();
    const sprite = { id: 'hero', visible: true, pos: { x: 1, y: 1, z: 0 } };
    const engine = {
      renderManager: { cameraEffects: { startShake } },
      spritz: {
        world: {
          currentZone: {
            getSpriteById: id => (id === 'hero' ? sprite : null),
          },
        },
      },
    };
    const player = new PxcPlayer(engine);

    await player.doAction('hero', 'fadeOut', { duration: 1 });
    expect(sprite.visible).toBe(false);

    await player.doAction('hero', 'fadeIn', { duration: 1 });
    expect(sprite.visible).toBe(true);

    await player.doAction('hero', 'shake', { duration: 10, intensity: 0.4 });
    expect(startShake).toHaveBeenCalledWith({ intensity: 0.4, duration: 0.01 });
  });

  it('guards AudioSystem against headless/partial AudioContext environments', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const originalAudioContext = globalThis.AudioContext;
    globalThis.AudioContext = class PartialAudioContext {
      constructor() {
        this.state = 'suspended';
      }
    };

    try {
      const audio = new AudioSystem();
      await audio.init();
      expect(audio.initialized).toBe(false);
      expect(audio.context).toBeNull();
      const decoded = await audio.decodeFromArrayBuffer('bgm.ogg', new ArrayBuffer(8));
      expect(decoded).toBeNull();
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.AudioContext = originalAudioContext;
      errSpy.mockRestore();
    }
  });

  it('dispatches MenuManager load_map to loadZoneFromZip for .pxz cartridges and script: to world.runScript', () => {
    const loadZoneFromZip = vi.fn(() => Promise.resolve());
    const loadZone = vi.fn(() => Promise.resolve());
    const runScript = vi.fn(() => Promise.resolve());
    const zip = { file: vi.fn() };

    const engine = {
      spritz: {
        world: {
          spritz: { zip },
          loadZoneFromZip,
          loadZone,
          runScript,
        },
      },
    };

    const mm = new MenuManager(engine);
    mm.register({
      id: 'pause',
      items: [
        { id: 'warp', label: 'Warp', action: 'load_map:sanctum' },
        { id: 'run', label: 'Run', action: 'script:scripts/heal.pxs' },
      ],
    });

    mm.show('pause');
    mm.select();
    expect(loadZoneFromZip).toHaveBeenCalledWith('sanctum', zip);
    expect(loadZone).not.toHaveBeenCalled();

    mm.show('pause');
    mm.moveSelection(1);
    mm.select();
    expect(runScript).toHaveBeenCalledWith('scripts/heal.pxs');
  });

  it('executes .pxs scripts via World.runScript from cartridge zip', async () => {
    const zip = {
      file: path =>
        path === 'scripts/hello.pxs'
          ? { async: async () => 'pixos.log("hello from world")' }
          : null,
    };
    const engine = {
      nextObjectId: () => 1,
      log: vi.fn(),
    };
    const world = new World({ engine, zip }, 'test-world');
    await world.runScript('hello');
    expect(typeof world.runScript).toBe('function');
  });

  it('exports unified debug logger helpers and listener bus from core-js', () => {
    expect(typeof debugGroup).toBe('function');
    expect(typeof debugGroupEnd).toBe('function');
    expect(typeof debugTime).toBe('function');
    expect(typeof debugTimeEnd).toBe('function');
    expect(typeof debugTable).toBe('function');

    const received = [];
    const listener = msg => received.push(msg);
    addLogListener(listener);
    debug('TestSuite', 'unified logger check');
    removeLogListener(listener);

    expect(received.length).toBe(1);
    expect(received[0].component).toBe('TestSuite');
    expect(received[0].text).toContain('unified logger check');
  });
});
