import { describe, expect, it, vi } from 'vitest';
import ModeManager from '../src/engine/core/mode/ModeManager.js';

describe('ModeManager Canonical Contract', () => {
  it('ignores non-canonical legacy onStart/onUpdate hooks and only invokes canonical setup/update', async () => {
    const mgr = new ModeManager({});
    const onStart = vi.fn();
    const onUpdate = vi.fn();

    mgr.register('platformer', { onStart, onUpdate });
    await mgr.set('platformer');
    await mgr.update(16);
    expect(onStart).not.toHaveBeenCalled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('invokes canonical { setup, update, teardown } mode contracts without warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mgr = new ModeManager({});
    const setup = vi.fn();
    const update = vi.fn();
    const teardown = vi.fn();

    mgr.register('explore', { setup, update, teardown });
    await mgr.set('explore');
    await mgr.update(16);
    expect(setup).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
