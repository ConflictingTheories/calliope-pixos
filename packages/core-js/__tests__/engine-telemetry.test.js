import { describe, it, expect, vi, afterEach } from 'vitest';
import { emitEngineTelemetry } from '../src/engine/utils/telemetry.js';

describe('emitEngineTelemetry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('dispatches a structured pixos:engine-telemetry event', () => {
    const handler = vi.fn();
    window.addEventListener('pixos:engine-telemetry', handler);
    const payload = emitEngineTelemetry('AudioSystem', 'audio-load-failed', {
      url: 'audio/missing.mp3',
    });
    window.removeEventListener('pixos:engine-telemetry', handler);

    expect(payload).toMatchObject({
      scope: 'AudioSystem',
      event: 'audio-load-failed',
      url: 'audio/missing.mp3',
    });
    expect(typeof payload.timestamp).toBe('number');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].detail).toMatchObject({
      scope: 'AudioSystem',
      event: 'audio-load-failed',
    });
  });

  it('never throws when event dispatch fails', () => {
    vi.spyOn(window, 'dispatchEvent').mockImplementation(() => {
      throw new Error('dispatch failed');
    });
    expect(() => emitEngineTelemetry('EffectManager', 'effect-init-failed')).not.toThrow();
  });
});
