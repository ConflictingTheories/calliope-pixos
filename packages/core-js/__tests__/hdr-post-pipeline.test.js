import { describe, it, expect, vi } from 'vitest';
import EffectManager from '../src/engine/core/render/effects/EffectManager.js';
import fs from '../src/engine/shaders/fs.js';
import { loadMap } from '../src/engine/dynamic/map.js';
import { SpriteLoader } from '../src/engine/utils/loaders/SpriteLoader.js';
import { loadSpriteFromZip } from '../src/engine/core/scene/zone/ZoneEntityManager.js';

function createMockWebGL2({
  colorFloatExt = true,
  maxSamples = 4,
  fboComplete = true,
  width = 640,
  height = 360,
} = {}) {
  let nextId = 1;
  const uniformCalls = [];
  const texAllocCalls = [];
  const blitCalls = [];
  const fboBinds = [];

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
    ONE: 1,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    MAX_SAMPLES: 0x8d57,
    canvas: { width, height },
    _uniformCalls: uniformCalls,
    _texAllocCalls: texAllocCalls,
    _blitCalls: blitCalls,
    _fboBinds: fboBinds,
    getExtension: vi.fn(name =>
      colorFloatExt && (name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float')
        ? {}
        : null
    ),
    getParameter: vi.fn(pname => (pname === 0x8d57 ? maxSamples : 0)),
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
    bindFramebuffer: vi.fn((target, fbo) => fboBinds.push([target, fbo])),
    deleteFramebuffer: vi.fn(),
    createTexture: vi.fn(() => ({ tex: nextId++ })),
    bindTexture: vi.fn(),
    texImage2D: vi.fn((target, level, internalFormat, w, h, border, format, type) => {
      texAllocCalls.push({ target, level, internalFormat, w, h, format, type });
    }),
    texParameteri: vi.fn(),
    framebufferTexture2D: vi.fn(),
    deleteTexture: vi.fn(),
    createRenderbuffer: vi.fn(() => ({ rb: nextId++ })),
    bindRenderbuffer: vi.fn(),
    renderbufferStorage: vi.fn(),
    renderbufferStorageMultisample: vi.fn(),
    framebufferRenderbuffer: vi.fn(),
    deleteRenderbuffer: vi.fn(),
    checkFramebufferStatus: vi.fn(() => (fboComplete ? 0x8cd5 : 0x8cd6)),
    blitFramebuffer: vi.fn((...args) => blitCalls.push(args)),
    activeTexture: vi.fn(),
    enable: vi.fn(),
    disable: vi.fn(),
    blendFunc: vi.fn(),
    viewport: vi.fn(),
    clear: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    drawArrays: vi.fn(),
    uniform1f: vi.fn((loc, v) => uniformCalls.push(['1f', loc?.loc, v])),
    uniform1i: vi.fn((loc, v) => uniformCalls.push(['1i', loc?.loc, v])),
    uniform2f: vi.fn((loc, x, y) => uniformCalls.push(['2f', loc?.loc, x, y])),
    uniform3f: vi.fn((loc, x, y, z) => uniformCalls.push(['3f', loc?.loc, x, y, z])),
    uniform4f: vi.fn((loc, x, y, z, w) => uniformCalls.push(['4f', loc?.loc, x, y, z, w])),
  };
  return gl;
}

describe('Phase 1 HDR WebGL2 Post-Processing Pipeline', () => {
  it('allocates RGBA16F HDR FBOs, DEPTH_COMPONENT24 depth texture, 4x MSAA, and 4 Dual-Kawase bloom mips on WebGL2', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({ engine: { gl }, camera: { zNear: 0.5, zFar: 120 } });
    em.init();

    const status = em.getPipelineStatus();
    expect(status.isWebGL2).toBe(true);
    expect(status.hdrSupported).toBe(true);
    expect(status.msaaActive).toBe(true);
    expect(status.msaaSamples).toBe(4);
    expect(status.hasDepthTexture).toBe(true);
    expect(status.bloomMipCount).toBe(4);
    // hdrActive is false until at least one post-processing effect is active
    expect(status.hdrActive).toBe(false);
    expect(em.getTargetFBO()).toBeNull();

    // Verify RGBA16F + HALF_FLOAT color allocation and DEPTH_COMPONENT24 depth texture
    expect(gl._texAllocCalls).toContainEqual(
      expect.objectContaining({ internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, w: 640, h: 360 })
    );
    expect(gl._texAllocCalls).toContainEqual(
      expect.objectContaining({
        internalFormat: gl.DEPTH_COMPONENT24,
        format: gl.DEPTH_COMPONENT,
        type: gl.UNSIGNED_INT,
        w: 640,
        h: 360,
      })
    );
    expect(gl.renderbufferStorageMultisample).toHaveBeenCalledWith(
      gl.RENDERBUFFER,
      4,
      gl.RGBA16F,
      640,
      360
    );

    // Enabling an effect activates HDR and routes scene rendering to msaaFBO
    em.applyEffect('bloom', { uIntensity: 0.6 });
    expect(em.isHdrActive()).toBe(true);
    expect(em.getTargetFBO()).toBe(em.msaaFBO);
  });

  it('resolves MSAA color & depth, runs Dual-Kawase bloom pyramid, and auto-applies ACES toneMap in endScene()', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({ engine: { gl }, camera: { zNear: 0.5, zFar: 120 } });
    em.init();
    em.applyEffect('bloom', { uThreshold: 0.9, uIntensity: 0.5, uRadius: 2.0 });

    em.beginScene();
    gl._blitCalls.length = 0;
    gl._uniformCalls.length = 0;
    gl.useProgram.mockClear();

    em.endScene(1000);

    // MSAA resolved color into sceneFBO (depth blit is skipped when no active effect samples uDepthTexture)
    expect(gl._blitCalls.length).toBe(1);
    expect(gl._blitCalls[0][8]).toBe(gl.COLOR_BUFFER_BIT);

    // Enabling a depth-sampling effect triggers both color and depth MSAA resolves
    em.applyEffect('focalShift', { uUseDepth: 1.0 });
    em.beginScene();
    gl._blitCalls.length = 0;
    em.endScene(1016);
    expect(gl._blitCalls.length).toBe(2);
    expect(gl._blitCalls[0][8]).toBe(gl.COLOR_BUFFER_BIT);
    expect(gl._blitCalls[1][8]).toBe(gl.DEPTH_BUFFER_BIT);

    // Dual-Kawase bloom stages ran + automatic ACES toneMap pass ran at the end
    const usedPrograms = gl.useProgram.mock.calls.map(c => c[0]);
    expect(usedPrograms).toContain(em._bloomPrograms.prefilter);
    expect(usedPrograms).toContain(em._bloomPrograms.downsample);
    expect(usedPrograms).toContain(em._bloomPrograms.upsample);
    expect(usedPrograms).toContain(em._bloomPrograms.composite);
    expect(usedPrograms).toContain(em.programs.toneMap);

    // Auto toneMap uploaded ACES mode (0) and exposure (1.0)
    expect(gl._uniformCalls).toContainEqual(['1i', 'uMode', 0]);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uExposure', 1.0]);
  });

  it('binds sceneDepthTexture and camera near/far for depth-buffer focalShift and lightShafts', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({ engine: { gl }, camera: { zNear: 0.25, zFar: 200 } });
    em.init();
    em.configurePipeline({ autoToneMap: false });
    em.applyEffect('focalShift', { uUseDepth: 1.0, uFocusDistance: 14.0, uFocusDepthRange: 5.0 });
    em.applyEffect('lightShafts', { uExposure: 0.5 });

    gl._uniformCalls.length = 0;
    em.endScene(500);

    expect(gl._uniformCalls).toContainEqual(['1f', 'uHasDepthTexture', 1.0]);
    expect(gl._uniformCalls).toContainEqual(['1i', 'uDepthTexture', 1]);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uCameraNear', 0.25]);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uCameraFar', 200]);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uUseDepth', 1.0]);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uFocusDistance', 14.0]);
  });

  it('supports runtime pipeline reconfiguration (AgX mode, disabling MSAA/HDR) and clean disposal', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({ engine: { gl } });
    em.init();

    const updated = em.configurePipeline({
      hdr: false,
      msaaSamples: 0,
      toneMapMode: 1,
      bloomMipLevels: 2,
    });
    expect(updated.hdrActive).toBe(false);
    expect(updated.msaaActive).toBe(false);
    expect(updated.bloomMipCount).toBe(2);

    em.dispose();
    expect(em.sceneFBO).toBeNull();
    expect(em.msaaFBO).toBeNull();
    expect(em.bloomMips).toEqual([]);
  });

  it('declares uHdrOutput in the main fragment shader to preserve unclamped linear radiance for HDR FBOs', () => {
    const source = fs();
    expect(source).toContain('uniform float uHdrOutput;');
    expect(source).toContain('if (uHdrOutput > 0.5)');
  });

  it('orders linear HDR passes (bloom, focalShift, lightShafts) before toneMap and LDR passes (vignette, colorGrade) after toneMap', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({ engine: { gl }, camera: { zNear: 0.5, zFar: 120 } });
    em.init();

    // Register colorGrade / vignette in arbitrary order alongside bloom + focalShift
    em.applyEffect('colorGrade', { uExposure: 1.0 });
    em.applyEffect('vignette', { uIntensity: 0.25 });
    em.applyEffect('bloom', { uThreshold: 0.95, uIntensity: 0.24 });
    em.applyEffect('focalShift', { uFocusY: 0.5, uBlurAmount: 1.6 });

    em.beginScene();
    gl.useProgram.mockClear();
    em.endScene(1200);

    const used = gl.useProgram.mock.calls.map(c => c[0]);
    const idxComposite = used.indexOf(em._bloomPrograms.composite);
    const idxFocal = used.indexOf(em.programs.focalShift);
    const idxToneMap = used.indexOf(em.programs.toneMap);
    const idxGrade = used.indexOf(em.programs.colorGrade);
    const idxVignette = used.indexOf(em.programs.vignette);

    expect(idxComposite).toBeGreaterThan(-1);
    expect(idxFocal).toBeGreaterThan(idxComposite);
    expect(idxToneMap).toBeGreaterThan(idxFocal);
    expect(idxGrade).toBeGreaterThan(idxToneMap);
    expect(idxVignette).toBeGreaterThan(idxToneMap);
  });

  it('normalizes Dual-Kawase bloom composite intensity across mips, tightens knee, and restores alpha blendFunc', () => {
    const gl = createMockWebGL2();
    gl.SRC_ALPHA = 0x0302;
    gl.ONE_MINUS_SRC_ALPHA = 0x0303;
    const em = new EffectManager({ engine: { gl } });
    em.init();
    em.applyEffect('bloom', { uThreshold: 1.0, uIntensity: 0.4, uRadius: 1.6 });

    em.beginScene();
    gl._uniformCalls.length = 0;
    gl.blendFunc.mockClear();
    em.endScene(500);

    // 4 mips -> normalization = 1 / (1 + 3 * 0.75) = 1 / 3.25
    const intensityCall = gl._uniformCalls.find(c => c[1] === 'uIntensity');
    expect(intensityCall).toBeDefined();
    expect(intensityCall[2]).toBeCloseTo(0.4 / 3.25, 4);

    // Tightened knee = threshold * 0.2
    expect(gl._uniformCalls).toContainEqual(['1f', 'uKnee', 0.2]);
    expect(gl.blendFunc).toHaveBeenCalledWith(0x0302, 0x0303);
  });

  it('guards against mid-frame effect activation so beginScene-skipped frames do not flash empty FBOs', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({ engine: { gl } });
    em.init();

    // Frame 1: beginScene runs with no active effects, then battle/mode setup enables bloom mid-frame
    em.beginScene();
    em.applyEffect('bloom', { uIntensity: 0.3 });
    gl.useProgram.mockClear();
    gl._blitCalls.length = 0;
    em.endScene(16);

    expect(gl.useProgram).not.toHaveBeenCalled();
    expect(gl._blitCalls.length).toBe(0);

    // Frame 2: beginScene binds msaaFBO/sceneFBO and endScene renders normally
    em.beginScene();
    gl.useProgram.mockClear();
    em.endScene(32);
    expect(gl.useProgram).toHaveBeenCalled();
  });

  it('auto-focuses depth-buffer focalShift using camera.cameraDistance when uFocusDistance is omitted', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({
      engine: { gl },
      camera: { zNear: 0.5, zFar: 120, cameraDistance: 21.5 },
    });
    em.init();
    em.applyEffect('focalShift', { uUseDepth: 1.0, uBlurAmount: 1.8 });

    em.beginScene();
    gl._uniformCalls.length = 0;
    em.endScene(250);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uFocusDistance', 21.5]);

    // Explicit uFocusDistance overrides cameraDistance
    em.applyEffect('focalShift', { uUseDepth: 1.0, uFocusDistance: 9.25 });
    em.beginScene();
    gl._uniformCalls.length = 0;
    em.endScene(266);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uFocusDistance', 9.25]);
  });

  it('never binds sceneFBO as a draw target during multi-pass post-processing and restores SRC_ALPHA blendFunc', () => {
    const gl = createMockWebGL2();
    const em = new EffectManager({ engine: { gl }, camera: { zNear: 0.5, zFar: 120 } });
    em.init();
    // Multi-pass chain combining Dual-Kawase bloom + depth-sampling SSAO + focalShift + auto toneMap
    em.applyEffect('bloom', { uIntensity: 0.4 });
    em.applyEffect('ssao', { uIntensity: 0.35 });
    em.applyEffect('focalShift', { uUseDepth: 1.0 });

    em.beginScene();
    gl._fboBinds.length = 0;
    gl.blendFunc.mockClear();

    em.endScene(1500);

    // After MSAA resolve (DRAW_FRAMEBUFFER -> sceneFBO), no post-processing pass may bind sceneFBO on FRAMEBUFFER
    const postFrameBufferBinds = gl._fboBinds
      .filter(([target]) => target === gl.FRAMEBUFFER)
      .map(([, fbo]) => fbo);
    expect(postFrameBufferBinds).not.toContain(em.sceneFBO);
    expect(postFrameBufferBinds).toContain(em.pingPongFBO);
    expect(postFrameBufferBinds).toContain(em.pingPongFBO2);

    // Final blendFunc call must restore standard alpha blending (SRC_ALPHA, ONE_MINUS_SRC_ALPHA)
    const lastBlend = gl.blendFunc.mock.calls.at(-1);
    expect(lastBlend).toEqual([gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA]);
  });

  it('preserves postProcessing and vfxHooks in loadMap() and skips missing sprites in loadSpriteFromZip()', async () => {
    const fakeZip = { file: () => null };
    const loaded = await loadMap(
      {
        bounds: [8, 8],
        tileset: 'test',
        atmosphere: { preset: 'dusk' },
        postProcessing: { bloom: { enabled: true, intensity: 0.4 } },
        vfxHooks: [{ event: 'hit', effect: 'spark' }],
      },
      [],
      fakeZip
    );
    expect(loaded.postProcessing).toEqual({ bloom: { enabled: true, intensity: 0.4 } });
    expect(loaded.vfxHooks).toEqual([{ event: 'hit', effect: 'spark' }]);

    const loader = new SpriteLoader({});
    const missing = await loader.loadFromZip(fakeZip, 'portal', 'demo');
    expect(missing).toBeNull();

    const zone = {
      spritzName: 'demo',
      spriteLoader: loader,
      spriteDict: {},
      spriteList: [],
      world: { spriteDict: {}, spriteList: [] },
    };
    await loadSpriteFromZip(zone, { id: 'p1', type: 'portal', pos: [0, 0, 0] }, fakeZip);
    expect(zone.spriteList).toHaveLength(0);
    expect(zone.spriteDict.p1).toBeUndefined();
  });

  it('uploads camera.eyePosition rather than ground look-at cameraPosition in ShaderManager', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const src = readFileSync(
      join(process.cwd(), 'packages/core-js/src/engine/core/render/mainShaderInit.js'),
      'utf8'
    );
    expect(src).toContain('const cp = self.camera.eyePosition || self.camera.cameraPosition;');
  });
});
