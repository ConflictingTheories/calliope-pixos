import { describe, expect, it, vi } from 'vitest';
import ModeManager from '../src/engine/core/mode/ModeManager.js';

describe('ModeManager Canonical Contract & Deprecation Warnings (Audit 2.2)', () => {
  it('warns once for legacy onStart/onUpdate hooks while normalizing to setup/update', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mgr = new ModeManager({});
    const onStart = vi.fn();
    const onUpdate = vi.fn();

    mgr.register('platformer', { onStart, onUpdate });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('Deprecated mode contract');

    await mgr.set('platformer');
    expect(onStart).toHaveBeenCalledTimes(1);

    // Re-registering same legacy mode does not spam console.warn
    mgr.register('platformer', { onStart, onUpdate });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  it('does not warn for canonical { setup, update, teardown } mode contracts', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mgr = new ModeManager({});
    const setup = vi.fn();
    const update = vi.fn();
    const teardown = vi.fn();

    mgr.register('explore', { setup, update, teardown });
    await mgr.set('explore');
    expect(setup).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
