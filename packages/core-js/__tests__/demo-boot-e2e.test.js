// @vitest-environment jsdom
import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GLEngine from '../src/engine/core/index.js';
import SpritzPlayer from '../src/spritz/player.js';

function createMockWebGL2Context(canvas) {
  const noop = () => {};
  const gl = {
    canvas,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    UNSIGNED_BYTE: 0x1401,
    UNSIGNED_SHORT: 0x1403,
    TRIANGLES: 0x0004,
    TRIANGLE_STRIP: 0x0005,
    TEXTURE_2D: 0x0de1,
    TEXTURE_CUBE_MAP: 0x8513,
    TEXTURE0: 0x84c0,
    RGBA: 0x1908,
    RGBA16F: 0x881a,
    HALF_FLOAT: 0x140b,
    LINEAR: 0x2601,
    NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    FRAMEBUFFER: 0x8d40,
    RENDERBUFFER: 0x8d41,
    COLOR_ATTACHMENT0: 0x8ce0,
    DEPTH_ATTACHMENT: 0x8d00,
    DEPTH_COMPONENT16: 0x81a5,
    DEPTH_COMPONENT24: 0x81a6,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    DEPTH_TEST: 0x0b71,
    LEQUAL: 0x0203,
    BLEND: 0x0be2,
    CULL_FACE: 0x0b44,
    BACK: 0x0405,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    BLEND_SRC_RGB: 0x80c9,
    BLEND_DST_RGB: 0x80c8,
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    MAX_TEXTURE_SIZE: 0x0d33,
    createShader: () => ({}),
    shaderSource: noop,
    compileShader: noop,
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader: noop,
    createProgram: () => ({}),
    attachShader: noop,
    bindAttribLocation: noop,
    linkProgram: noop,
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram: noop,
    useProgram: noop,
    getAttribLocation: () => 0,
    getUniformLocation: () => ({}),
    enableVertexAttribArray: noop,
    disableVertexAttribArray: noop,
    vertexAttribPointer: noop,
    vertexAttribDivisor: noop,
    createBuffer: () => ({}),
    bindBuffer: noop,
    bufferData: noop,
    bufferSubData: noop,
    deleteBuffer: noop,
    createTexture: () => ({}),
    bindTexture: noop,
    activeTexture: noop,
    texImage2D: noop,
    texSubImage2D: noop,
    texParameteri: noop,
    generateMipmap: noop,
    pixelStorei: noop,
    deleteTexture: noop,
    createFramebuffer: () => ({}),
    bindFramebuffer: noop,
    framebufferTexture2D: noop,
    framebufferRenderbuffer: noop,
    checkFramebufferStatus: () => 0x8cd5,
    deleteFramebuffer: noop,
    createRenderbuffer: () => ({}),
    bindRenderbuffer: noop,
    renderbufferStorage: noop,
    deleteRenderbuffer: noop,
    createVertexArray: () => ({}),
    bindVertexArray: noop,
    deleteVertexArray: noop,
    clearColor: noop,
    clearDepth: noop,
    clear: noop,
    enable: noop,
    disable: noop,
    depthFunc: noop,
    depthMask: noop,
    blendFunc: noop,
    cullFace: noop,
    viewport: noop,
    scissor: noop,
    uniform1i: noop,
    uniform1f: noop,
    uniform2f: noop,
    uniform2fv: noop,
    uniform3f: noop,
    uniform3fv: noop,
    uniform4f: noop,
    uniform4fv: noop,
    uniformMatrix3fv: noop,
    uniformMatrix4fv: noop,
    drawArrays: noop,
    drawElements: noop,
    drawArraysInstanced: noop,
    drawElementsInstanced: noop,
    readPixels: noop,
    isEnabled: () => true,
    getParameter: param => (param === 0x0d33 ? 4096 : 0),
    getExtension: () => null,
    detachShader: noop,
  };
  return new Proxy(gl, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return noop;
    },
  });
}

function createMock2DContext(canvas) {
  const noop = () => {};
  return {
    canvas,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    measureText: text => ({ width: String(text || '').length * 8 }),
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    drawImage: noop,
    putImageData: noop,
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    createLinearGradient: () => ({ addColorStop: noop }),
    setLineDash: noop,
    clip: noop,
  };
}

const DEMO_ARCHIVES = [
  { id: 'emberfall-haven', path: '../../../demos/emberfall-haven/emberfall-haven.pxz' },
  { id: 'skyward-citadel', path: '../../../demos/skyward-citadel/skyward-citadel.pxz' },
  { id: 'verdant-sanctum', path: '../../../demos/verdant-sanctum/verdant-sanctum.pxz' },
  { id: 'aether-chronicles', path: '../../../demos/aether-chronicles/aether-chronicles.pxz' },
  { id: 'lantern-plaza-mp', path: '../../../demos/lantern-plaza-mp/lantern-plaza-mp.pxz' },
  { id: 'example-spritz', path: '../../../demos/example-spritz/elemental-trials.pxz' },
  {
    id: 'moonlit-conservatory-vn',
    path: '../../../demos/moonlit-conservatory-vn/moonlit-conservatory-vn.pxz',
  },
  {
    id: 'clockwork-elegy-cinema',
    path: '../../../demos/clockwork-elegy-cinema/clockwork-elegy-cinema.pxz',
  },
  {
    id: 'midnight-frequency-podcast',
    path: '../../../demos/midnight-frequency-podcast/midnight-frequency-podcast.pxz',
  },
  { id: 'clockwork-manor-pnc', path: '../../../demos/clockwork-manor-pnc/clockwork-manor-pnc.pxz' },
  {
    id: 'prism-sanctuary-puzzle',
    path: '../../../demos/prism-sanctuary-puzzle/prism-sanctuary-puzzle.pxz',
  },
  { id: 'maple-hearth-life', path: '../../../demos/maple-hearth-life/maple-hearth-life.pxz' },
  { id: 'harborcrest-builder', path: '../../../demos/harborcrest-builder/harborcrest-builder.pxz' },
  {
    id: 'ashen-cathedral-souls',
    path: '../../../demos/ashen-cathedral-souls/ashen-cathedral-souls.pxz',
  },
  {
    id: 'blackwood-asylum-horror',
    path: '../../../demos/blackwood-asylum-horror/blackwood-asylum-horror.pxz',
  },
  {
    id: 'velvet-heist-stealth',
    path: '../../../demos/velvet-heist-stealth/velvet-heist-stealth.pxz',
  },
  {
    id: 'horizon-drift-infinite',
    path: '../../../demos/horizon-drift-infinite/horizon-drift-infinite.pxz',
  },
  {
    id: 'starwing-corridor-rail',
    path: '../../../demos/starwing-corridor-rail/starwing-corridor-rail.pxz',
  },
  { id: 'neon-breach-fps', path: '../../../demos/neon-breach-fps/neon-breach-fps.pxz' },
];

describe('Console Demo Boot E2E (GLEngine.init + SpritzPlayer.loadValidatedZip)', () => {
  const engines = [];

  afterEach(() => {
    while (engines.length > 0) {
      const eng = engines.pop();
      try {
        eng.close();
      } catch {
        // ignore cleanup errors
      }
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  for (const demo of DEMO_ARCHIVES) {
    it(`boots and renders ${demo.id} without deadlocking on initial transition`, async () => {
      const pxzBytes = fs.readFileSync(new URL(demo.path, import.meta.url));
      const file = new File([pxzBytes], `${demo.id}.pxz`, {
        type: 'application/x-pixozine+zip',
      });

      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const hudCanvas = document.createElement('canvas');
      hudCanvas.width = 1280;
      hudCanvas.height = 720;
      const mipmapCanvas = document.createElement('canvas');
      const gamepadCanvas = document.createElement('canvas');
      const fileInput = document.createElement('input');

      const gl = createMockWebGL2Context(canvas);
      const ctx2d = createMock2DContext(hudCanvas);
      const gp2d = createMock2DContext(gamepadCanvas);

      canvas.getContext = vi.fn(type => (type === 'webgl2' ? gl : null));
      hudCanvas.getContext = vi.fn(() => ctx2d);
      gamepadCanvas.getContext = vi.fn(() => gp2d);
      mipmapCanvas.getContext = vi.fn(() => createMock2DContext(mipmapCanvas));

      class MockImage {
        constructor() {
          this.width = 64;
          this.height = 64;
          this.onload = null;
          this.onerror = null;
          this._src = '';
        }
        get src() {
          return this._src;
        }
        set src(val) {
          this._src = val;
          Promise.resolve().then(() => this.onload?.());
        }
      }
      vi.stubGlobal('Image', MockImage);
      if (typeof URL.createObjectURL !== 'function') {
        URL.createObjectURL = () => 'blob:mock';
      }
      if (typeof URL.revokeObjectURL !== 'function') {
        URL.revokeObjectURL = () => {};
      }
      const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

      const engine = new GLEngine(canvas, hudCanvas, mipmapCanvas, fileInput, 1280, 720);
      engines.push(engine);
      engine.manifestUrl = null;
      engine.gameFile = file;

      const errors = [];
      engine.triggerError = err => errors.push(err);

      const player = new SpritzPlayer();

      // Must resolve quickly — previously deadlocked forever in World._withTransition -> TransitionManager.start()
      await engine.init(player);

      expect(errors).toEqual([]);
      expect(engine.lifecycle.state).toBe('running');
      expect(player.loaded).toBe(true);
      expect(player.world).toBeTruthy();
      expect(player.world.currentZone).toBeTruthy();

      // Render a frame without throwing and verify WebGL geometry is drawn
      const drawArraysSpy = vi.spyOn(gl, 'drawArrays');
      engine.render();
      expect(engine.frameCount).toBe(1);
      expect(rafStub).toHaveBeenCalled();
      expect(drawArraysSpy).toHaveBeenCalled();
    });
  }

  it('resolves TransitionManager.start immediately if engine render loop is not running', async () => {
    const canvas = document.createElement('canvas');
    const hudCanvas = document.createElement('canvas');
    const engine = new GLEngine(canvas, hudCanvas, null, null, 640, 360);
    engines.push(engine);
    const { default: TransitionManager } =
      await import('../src/engine/core/render/effects/TransitionManager.js');
    const tm = new TransitionManager({ engine });
    // Engine is still in 'constructed' state — must resolve immediately instead of deadlocking
    await expect(
      tm.start({ effect: 'cross', direction: 'out', duration: 500 })
    ).resolves.toBeUndefined();
    expect(tm.isTransitioning).toBe(false);
  });
});
