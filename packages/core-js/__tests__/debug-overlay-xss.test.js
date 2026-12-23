// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  updateFlagDebugInformation,
  updateWebglDebugInformation,
} from '../src/engine/core/debug/index.js';

describe('Debug Overlay XSS safety', () => {
  it('renders flag values and WebGL renderer strings as plain text without HTML injection', () => {
    const payload = '<img src=x onerror="window.__xss=1">';
    window.__xss = 0;

    const flagDiv = document.createElement('div');
    const webglDiv = document.createElement('div');

    const storeData = { safe: 1, evil: payload };
    const engine = {
      showFlagDebug: true,
      flagDebugDiv: flagDiv,
      showWebglDebug: true,
      webglDebugDiv: webglDiv,
      lastDebugTime: 0,
      _debugFrameCount: 0,
      store: {
        set: (k, v) => {
          storeData[k] = v;
        },
        all: () => storeData,
      },
      gl: {
        RENDERER: 'RENDERER',
        VENDOR: 'VENDOR',
        VERSION: 'VERSION',
        getParameter: p => (p === 'RENDERER' ? payload : 'MockGL'),
      },
      renderManager: {
        debug: { tilesDrawn: 1, spritesDrawn: 2, objectsDrawn: 3 },
      },
    };

    updateFlagDebugInformation(engine);
    updateWebglDebugInformation(engine);

    expect(flagDiv.querySelector('img')).toBeNull();
    expect(flagDiv.textContent).toContain(JSON.stringify(payload));
    expect(webglDiv.querySelector('img')).toBeNull();
    expect(webglDiv.textContent).toContain(payload);
    expect(window.__xss).toBe(0);
  });
});
