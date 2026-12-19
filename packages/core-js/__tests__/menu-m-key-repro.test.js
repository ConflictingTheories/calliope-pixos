// @vitest-environment jsdom
import fs from 'node:fs';
import React from 'react';
import { act, render, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GLEngine from '../src/engine/core/index.js';
import SpritzPlayer from '../src/spritz/player.js';
import TacticalHudOverlay from '../src/components/TacticalHudOverlay.jsx';

function createMockWebGL2Context(canvas) {
  const noop = () => {};
  const gl = {
    canvas,
    MAX_TEXTURE_SIZE: 0x0d33,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    createShader: () => ({}),
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    createProgram: () => ({}),
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    getAttribLocation: () => 0,
    getUniformLocation: () => ({}),
    createBuffer: () => ({}),
    createTexture: () => ({}),
    createFramebuffer: () => ({}),
    checkFramebufferStatus: () => 0x8cd5,
    createRenderbuffer: () => ({}),
    createVertexArray: () => ({}),
    isEnabled: () => true,
    getParameter: param => (param === 0x0d33 ? 4096 : 0),
    getExtension: () => null,
  };
  return new Proxy(gl, { get: (t, p) => (p in t ? t[p] : noop) });
}

function createMock2DContext(canvas) {
  const noop = () => {};
  return new Proxy(
    {
      canvas,
      measureText: text => ({ width: String(text || '').length * 8 }),
      getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createLinearGradient: () => ({ addColorStop: noop }),
    },
    { get: (t, p) => (p in t ? t[p] : noop) }
  );
}

async function bootDemo(demoPath, demoId, engines) {
  const pxzBytes = fs.readFileSync(new URL(demoPath, import.meta.url));
  const file = new File([pxzBytes], `${demoId}.pxz`, { type: 'application/x-pixozine+zip' });

  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = 1280;
  hudCanvas.height = 720;
  const mipmapCanvas = document.createElement('canvas');
  const gamepadCanvas = document.createElement('canvas');
  const fileInput = document.createElement('input');

  canvas.getContext = vi.fn(t => (t === 'webgl2' ? createMockWebGL2Context(canvas) : null));
  hudCanvas.getContext = vi.fn(() => createMock2DContext(hudCanvas));
  gamepadCanvas.getContext = vi.fn(() => createMock2DContext(gamepadCanvas));
  mipmapCanvas.getContext = vi.fn(() => createMock2DContext(mipmapCanvas));

  class MockImage {
    constructor() {
      this.width = 64;
      this.height = 64;
    }
    set src(v) {
      this._src = v;
      Promise.resolve().then(() => this.onload?.());
    }
    get src() {
      return this._src;
    }
  }
  vi.stubGlobal('Image', MockImage);
  if (typeof URL.createObjectURL !== 'function') URL.createObjectURL = () => 'blob:mock';
  if (typeof URL.revokeObjectURL !== 'function') URL.revokeObjectURL = () => {};
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

  const engine = new GLEngine(canvas, hudCanvas, mipmapCanvas, fileInput, 1280, 720);
  engines.push(engine);
  engine.gameFile = file;
  const player = new SpritzPlayer();
  await engine.init(player);

  const rendered = render(
    React.createElement(TacticalHudOverlay, { engine, renderDialogue: true })
  );
  for (let i = 0; i < 2; i++) {
    await act(async () => {
      engine.render();
      await Promise.resolve();
    });
  }
  return { engine, ...rendered };
}

describe('Field menu (M) & Battle menu (B) stay open E2E', () => {
  const engines = [];
  afterEach(async () => {
    cleanup();
    while (engines.length > 0) {
      try {
        engines.pop().close();
      } catch {
        // ignore
      }
    }
    await new Promise(r => setTimeout(r, 25));
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  for (const demo of [
    {
      id: 'astral-sanctum',
      path: '../../demos/astral-sanctum/astral-sanctum.pxz',
      battleTitle: 'LYRA',
    },
    {
      id: 'balamb-garden',
      path: '../../demos/balamb-garden/balamb-garden.pxz',
      battleTitle: 'SQUALL',
    },
  ]) {
    it(`keeps field menu open when M is pressed in ${demo.id}`, async () => {
      const { engine, queryByRole } = await bootDemo(demo.path, demo.id, engines);

      await act(async () => {
        window.dispatchEvent(
          new window.KeyboardEvent('keydown', {
            key: 'm',
            keyCode: 77,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      for (let i = 0; i < 4; i++) {
        await act(async () => {
          engine.render();
          await Promise.resolve();
        });
      }
      await act(async () => {
        window.dispatchEvent(
          new window.KeyboardEvent('keyup', {
            key: 'm',
            keyCode: 77,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      for (let i = 0; i < 6; i++) {
        await act(async () => {
          engine.render();
          await Promise.resolve();
        });
      }

      expect(queryByRole('menu')).not.toBeNull();
    });

    it(`enters battle on B and keeps the first ally battle menu open in ${demo.id}`, async () => {
      const { engine, queryByRole } = await bootDemo(demo.path, demo.id, engines);

      await act(async () => {
        window.dispatchEvent(
          new window.KeyboardEvent('keydown', {
            key: 'b',
            keyCode: 66,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      for (let i = 0; i < 4; i++) {
        await act(async () => {
          engine.render();
          await new Promise(r => setTimeout(r, 15));
        });
      }
      await act(async () => {
        window.dispatchEvent(
          new window.KeyboardEvent('keyup', {
            key: 'b',
            keyCode: 66,
            bubbles: true,
            cancelable: true,
          })
        );
      });
      for (let i = 0; i < 20 && engine.modeManager.getMode() !== 'battle'; i++) {
        await act(async () => {
          await new Promise(r => setTimeout(r, 15));
          engine.render();
        });
      }
      for (let i = 0; i < 10; i++) {
        await act(async () => {
          engine.render();
          await Promise.resolve();
        });
      }

      expect(engine.modeManager.getMode()).toBe('battle');
      const menuEl = queryByRole('menu');
      expect(menuEl).not.toBeNull();
      expect(menuEl.textContent.toUpperCase()).toContain(demo.battleTitle);
    });
  }
});
