// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { detectPerformanceProfile } from '../src/engine/core/render/performanceProfile.js';
import EffectManager from '../src/engine/core/render/EffectManager.js';
import fs from '../src/engine/shaders/fs.js';
import {
  createPixelFrame,
  plotPixel,
  packRgba,
  blitPixelFrameToCanvas,
} from '../src/engine/core/vfx/PixelVfxBuffer.js';
import TacticalHudOverlay from '@pixospritz/ui/runtime';
import InputManager from '../src/engine/core/input/InputManager.js';

function createMockWebGL2(width = 640, height = 360) {
  let nextId = 1;
  const invalidated = [];
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FRAMEBUFFER: 0x8d40,
    READ_FRAMEBUFFER: 0x8ca8,
    DRAW_FRAMEBUFFER: 0x8ca9,
    TEXTURE_2D: 0x0de1,
    RGBA: 0x1908,
    RGBA8: 0x8058,
    RGBA16F: 0x881a,
    UNSIGNED_BYTE: 0x1401,
    HALF_FLOAT: 0x140b,
    DEPTH_COMPONENT: 0x1902,
    DEPTH_COMPONENT16: 0x81a5,
    DEPTH_COMPONENT24: 0x81a6,
    UNSIGNED_INT: 0x1405,
    LINEAR: 0x2601,
    NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    COLOR_ATTACHMENT0: 0x8ce0,
    DEPTH_ATTACHMENT: 0x8d00,
    RENDERBUFFER: 0x8d41,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    DEPTH_TEST: 0x0b71,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    MAX_SAMPLES: 0x8d57,
    canvas: { width, height },
    _invalidated: invalidated,
    getExtension: vi.fn(() => ({})),
    getParameter: vi.fn(p => (p === 0x8d57 ? 4 : 0)),
    createShader: vi.fn(type => ({ id: nextId++, type })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: vi.fn(() => ''),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ id: nextId++ })),
    attachShader: vi.fn(),
    detachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: vi.fn(() => ''),
    deleteProgram: vi.fn(),
    getAttribLocation: vi.fn(() => 0),
    getUniformLocation: vi.fn((_p, name) => ({ loc: name })),
    useProgram: vi.fn(),
    createBuffer: vi.fn(() => ({ buf: nextId++ })),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    deleteBuffer: vi.fn(),
    createFramebuffer: vi.fn(() => ({ fbo: nextId++ })),
    bindFramebuffer: vi.fn(),
    deleteFramebuffer: vi.fn(),
    createTexture: vi.fn(() => ({ tex: nextId++ })),
    bindTexture: vi.fn(),
    texImage2D: vi.fn(),
    texParameteri: vi.fn(),
    framebufferTexture2D: vi.fn(),
    deleteTexture: vi.fn(),
    createRenderbuffer: vi.fn(() => ({ rb: nextId++ })),
    bindRenderbuffer: vi.fn(),
    renderbufferStorage: vi.fn(),
    renderbufferStorageMultisample: vi.fn(),
    framebufferRenderbuffer: vi.fn(),
    deleteRenderbuffer: vi.fn(),
    checkFramebufferStatus: vi.fn(() => 0x8cd5),
    blitFramebuffer: vi.fn(),
    invalidateFramebuffer: vi.fn((target, atts) => invalidated.push([target, atts])),
    activeTexture: vi.fn(),
    enable: vi.fn(),
    disable: vi.fn(),
    blendFunc: vi.fn(),
    viewport: vi.fn(),
    clear: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    drawArrays: vi.fn(),
    uniform1f: vi.fn(),
    uniform1i: vi.fn(),
    uniform2f: vi.fn(),
    uniform3f: vi.fn(),
    uniform4f: vi.fn(),
  };
  return gl;
}

describe('Mobile Performance Profile & TBDR Optimizations', () => {
  it('detectPerformanceProfile tunes iPhone 12 Safari to mobile tier, Tauri to balanced, and desktop to high', () => {
    const iphone = detectPerformanceProfile({
      env: {
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        maxTouchPoints: 5,
        innerWidth: 390,
        isTauri: false,
        coarsePointer: true,
      },
    });
    expect(iphone.tier).toBe('mobile');
    expect(iphone.maxDpr).toBe(1.5);
    expect(iphone.hdr).toBe(false);
    expect(iphone.msaaSamples).toBe(0);
    expect(iphone.bloomMipLevels).toBe(2);
    expect(iphone.lazyDepthTexture).toBe(true);
    expect(iphone.shadowResolution).toBe(1024);
    expect(iphone.shadowDepthFormat).toBe('16');
    expect(iphone.shadowUpdateInterval).toBe(2);
    expect(iphone.focalShiftSamples).toBe(8);

    const tauri = detectPerformanceProfile({
      env: {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
        innerWidth: 1440,
        isTauri: true,
        coarsePointer: false,
      },
    });
    expect(tauri.tier).toBe('balanced');
    expect(tauri.msaaSamples).toBe(0);

    const desktop = detectPerformanceProfile({
      env: {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 0,
        innerWidth: 1440,
        isTauri: false,
        coarsePointer: false,
      },
    });
    expect(desktop.tier).toBe('high');
    expect(desktop.hdr).toBe(true);
    expect(desktop.msaaSamples).toBe(4);
    expect(desktop.shadowResolution).toBe(2048);
  });

  it('EffectManager uses lazy shader compilation, lazy depth texture on mobile, fused finalComposite, and invalidateFramebuffer on desktop', () => {
    const mobileGl = createMockWebGL2();
    const mobileProfile = detectPerformanceProfile({
      env: { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5, innerWidth: 390 },
    });
    const mobileEm = new EffectManager({
      engine: { gl: mobileGl, performanceProfile: mobileProfile },
    });
    mobileEm.init();
    expect(Object.keys(mobileEm.programs)).toHaveLength(0);
    expect(mobileEm.hasDepthTexture).toBe(false);

    // Enabling a depth-sampling effect lazily upgrades sceneFBO with a depth texture
    mobileEm.applyEffect('ssao', { uIntensity: 0.35 });
    expect(mobileEm.hasDepthTexture).toBe(true);

    // On mobile, 2+ tail effects fuse into a single finalComposite pass
    mobileEm.applyEffect('colorGrade', { uExposure: 1.05 });
    mobileEm.applyEffect('vignette', { uIntensity: 0.25 });
    mobileEm.beginScene();
    mobileGl.useProgram.mockClear();
    mobileEm.endScene(1000);
    const usedMobile = mobileGl.useProgram.mock.calls.map(c => c[0]);
    expect(usedMobile).toContain(mobileEm._finalCompositeProgram);
    expect(usedMobile).not.toContain(mobileEm.programs.colorGrade);
    expect(usedMobile).not.toContain(mobileEm.programs.vignette);

    // On desktop with MSAA, endScene calls gl.invalidateFramebuffer after MSAA resolve
    const desktopGl = createMockWebGL2();
    const desktopEm = new EffectManager({ engine: { gl: desktopGl } });
    desktopEm.init();
    desktopEm.applyEffect('vignette', { uIntensity: 0.2 });
    desktopEm.beginScene();
    desktopGl._invalidated.length = 0;
    desktopEm.endScene(1000);
    expect(desktopGl._invalidated.length).toBeGreaterThanOrEqual(1);
    expect(desktopGl._invalidated[0][0]).toBe(desktopGl.READ_FRAMEBUFFER);
    expect(desktopGl._invalidated[0][1]).toContain(desktopGl.COLOR_ATTACHMENT0);
  });

  it('fs({ glsl300: true }) invokes getLight(i) once per loop instead of 21x and opaque variant omits discard', () => {
    const src300 = fs({ glsl300: true });
    const getLightCalls = (src300.match(/getLight\(i\)/g) || []).length;
    // 1x in getReflectedLightColor + 1x in computeVolumetricScatter helper
    expect(getLightCalls).toBeLessThanOrEqual(2);

    const opaqueSrc = fs({ glsl300: true, opaque: true });
    expect(opaqueSrc).not.toContain('discard;');
  });

  it('PixelVfxBuffer.blitPixelFrameToCanvas reuses cached offscreen canvas across frames', () => {
    const frame = createPixelFrame(32, 32);
    plotPixel(frame, 4, 4, packRgba(255, 100, 50, 255));
    const fakeOffCtx = {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    };
    const fakeOffCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => fakeOffCtx),
    };
    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(tag => {
      if (tag === 'canvas') return fakeOffCanvas;
      return origCreate(tag);
    });
    const destCtx = {
      canvas: { width: 320, height: 180 },
      save: vi.fn(),
      restore: vi.fn(),
      drawImage: vi.fn(),
      imageSmoothingEnabled: true,
    };

    blitPixelFrameToCanvas(frame, destCtx, 0, 0, 320, 180);
    blitPixelFrameToCanvas(frame, destCtx, 0, 0, 320, 180);
    blitPixelFrameToCanvas(frame, destCtx, 0, 0, 320, 180);

    const canvasCreates = createSpy.mock.calls.filter(c => c[0] === 'canvas').length;
    expect(canvasCreates).toBe(1);
    expect(destCtx.drawImage).toHaveBeenCalledTimes(3);
    createSpy.mockRestore();
  });

  it('TacticalHudOverlay suppresses touch controls during modal dialogue and releases held keys on unmount', () => {
    const mockEngine = {
      canvas: null,
      hudCanvas: null,
      modeManager: { getMode: () => 'default' },
    };
    const inputManager = new InputManager(mockEngine);
    inputManager.init();
    mockEngine.inputManager = inputManager;

    const { unmount } = render(
      <TacticalHudOverlay engine={mockEngine} showTouchControls renderDialogue />
    );
    const upBtn = screen.getByRole('button', { name: 'Move up' });
    fireEvent.pointerDown(upBtn, { pointerId: 1 });
    inputManager.update();
    expect(inputManager.isActionActive('move_up')).toBe(true);

    // Opening modal battle results suppresses the virtual gamepad and releases held keys
    fireEvent(
      window,
      new CustomEvent('pixos:tactical-hud', {
        detail: {
          type: 'battleResults',
          payload: { title: 'Victory', summary: 'Stage cleared' },
        },
      })
    );
    expect(screen.queryByRole('group', { name: 'Virtual gamepad controls' })).toBeNull();
    inputManager.update();
    expect(inputManager.isActionActive('move_up')).toBe(false);

    unmount();

    // Dialogue preview also suppresses virtual touch controls and shows touch-friendly hint
    render(
      <TacticalHudOverlay
        engine={mockEngine}
        showTouchControls
        renderDialogue
        previewState={{ message: { speaker: 'Guide', text: 'Welcome!' } }}
      />
    );
    expect(screen.queryByRole('group', { name: 'Virtual gamepad controls' })).toBeNull();
    expect(screen.getByText('Tap to continue')).toBeTruthy();
  });
});
