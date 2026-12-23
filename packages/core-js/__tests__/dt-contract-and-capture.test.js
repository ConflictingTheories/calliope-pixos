import { describe, expect, it, vi } from 'vitest';
import ModeManager from '../src/engine/core/mode/ModeManager.js';
import PixoScriptLibrary from '../src/engine/scripting/PixoScriptLibrary.js';
import SaveManager from '../src/engine/core/persistence/SaveManager.js';

describe('Core Engine dt contract & zero-hitch save screenshot capture', () => {
  it('delivers clamped dt (ms) and dtSec (s) to ModeManager.update handlers', async () => {
    const engine = {
      inputManager: { keyboard: { justPressedKeys: [], justPressedCodes: [] } },
      isGameplayLocked: () => false,
    };
    const mm = new ModeManager(engine);
    const updateSpy = vi.fn();

    mm.register('action', { update: updateSpy });
    await mm.set('action', { difficulty: 'hard' });

    // Explicit dtMs argument (e.g. 120Hz frame = 8.33ms)
    await mm.update(1000, 8.33);
    expect(updateSpy).toHaveBeenLastCalledWith(
      1000,
      expect.objectContaining({ difficulty: 'hard', dt: 8.33, dtSec: 8.33 / 1000 }),
      8.33
    );

    // Huge spike (> 100ms) is clamped to 100ms
    await mm.update(1500, 420);
    expect(updateSpy).toHaveBeenLastCalledWith(
      1500,
      expect.objectContaining({ dt: 100, dtSec: 0.1 }),
      100
    );

    // Fallback to timestamp delta when dtMs is omitted
    await mm.update(1533);
    expect(updateSpy).toHaveBeenLastCalledWith(
      1533,
      expect.objectContaining({ dt: 33, dtSec: 0.033 }),
      33
    );
  });

  it('exposes pixos.get_dt(), get_dt_ms(), get_time_scale(), and get_sim_time()', () => {
    const fakePixoscript = {
      Table: class FakeTable {
        constructor(init = {}) {
          Object.assign(this, init);
        }
        rawset(k, v) {
          this[k] = v;
        }
      },
      utils: { ensureArray: x => (Array.isArray(x) ? x : []) },
    };
    const engine = {
      timer: { dtMs: 8.33, dtSec: 0.00833, deltaTime: 8.33 },
      timeScale: 0.5,
      simTime: 4200,
      spritz: { world: {} },
    };
    const lib = new PixoScriptLibrary(fakePixoscript).getLibrary(engine, {});
    expect(lib.get_dt_ms()).toBeCloseTo(8.33, 4);
    expect(lib.get_dt()).toBeCloseTo(0.00833, 5);
    expect(lib.get_time_scale()).toBe(0.5);
    expect(lib.get_sim_time()).toBe(4200);

    // Clamps extreme frame spikes
    engine.timer.dtMs = 500;
    engine.timer.dtSec = 0.5;
    expect(lib.get_dt_ms()).toBe(100);
    expect(lib.get_dt()).toBe(0.1);
  });

  it('uses engine.requestFrameCapture in SaveManager.captureScreenshot without double-rendering', async () => {
    const renderSpy = vi.fn();
    const canvas = {
      width: 120,
      height: 68,
      toDataURL: () => 'data:image/png;base64,LIVEFRAME',
    };
    const engine = {
      canvas,
      gl: {},
      spritz: { loaded: true, render: renderSpy },
      renderManager: { clearScreen: vi.fn() },
      requestFrameCapture: vi.fn(readFn => Promise.resolve(readFn(canvas))),
    };
    const sm = new SaveManager(engine);
    const shot = await sm.captureScreenshot();
    expect(shot).toBe('data:image/png;base64,LIVEFRAME');
    expect(engine.requestFrameCapture).toHaveBeenCalledTimes(1);
    expect(renderSpy).not.toHaveBeenCalled();

    // Falls back cleanly when requestFrameCapture returns null (paused/headless)
    engine.requestFrameCapture.mockResolvedValueOnce(null);
    const fallbackShot = await sm.captureScreenshot();
    expect(fallbackShot).toBe('data:image/png;base64,LIVEFRAME');
    expect(renderSpy).toHaveBeenCalledTimes(1);
  });
});
