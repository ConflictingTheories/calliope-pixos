import { describe, it, expect, vi } from 'vitest';
import fs from '../src/engine/shaders/fs.js';
import {
  createViewportState,
  initViewportProgram,
  renderViewportFrame,
  disposeViewportState,
  emitMultiLevelStructure,
  screenToCell,
  pickViewportTarget,
  MAX_VIEWPORT_LIGHTS,
} from '../src/engine/core/render/viewport/UnifiedViewportRenderer.js';
import DebugOverlayRenderer from '../src/engine/core/debug/DebugOverlayRenderer.js';
import ShaderManager from '../src/engine/core/render/ShaderManager.js';
import { create } from '../src/engine/utils/math/matrix4.js';

function createMockGL() {
  const uniformValues = new Map();
  const drawCalls = [];
  let nextId = 1;

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    TEXTURE0: 0x84c0,
    TEXTURE_2D: 0x0de1,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    CLAMP_TO_EDGE: 0x812f,
    NEAREST: 0x2600,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    _shaderSources: [],
    _uniformValues: uniformValues,
    _drawCalls: drawCalls,
    createShader: vi.fn(type => ({ id: nextId++, type })),
    shaderSource: vi.fn((shader, src) => {
      shader.source = src;
      gl._shaderSources.push(src);
    }),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: vi.fn(() => ''),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ id: nextId++ })),
    attachShader: vi.fn(),
    detachShader: vi.fn(),
    bindAttribLocation: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: vi.fn(() => ''),
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    getAttribLocation: vi.fn((_prog, name) => {
      if (name === 'aVertexPosition') return 0;
      if (name === 'aTextureCoord') return 1;
      if (name === 'aVertexNormal') return 2;
      if (name === 'aVertexAO') return 3;
      if (name === 'aVertexEmissive') return 4;
      return -1;
    }),
    getUniformLocation: vi.fn((_prog, name) => ({ name })),
    enableVertexAttribArray: vi.fn(),
    disableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    vertexAttrib1f: vi.fn(),
    vertexAttrib3f: vi.fn(),
    createBuffer: vi.fn(() => ({ id: nextId++ })),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    deleteBuffer: vi.fn(),
    createTexture: vi.fn(() => ({ id: nextId++ })),
    bindTexture: vi.fn(),
    activeTexture: vi.fn(),
    texParameteri: vi.fn(),
    texImage2D: vi.fn(),
    deleteTexture: vi.fn(),
    uniform1f: vi.fn((loc, val) => loc && uniformValues.set(loc.name, val)),
    uniform1i: vi.fn((loc, val) => loc && uniformValues.set(loc.name, val)),
    uniform2f: vi.fn((loc, a, b) => loc && uniformValues.set(loc.name, [a, b])),
    uniform3f: vi.fn((loc, a, b, c) => loc && uniformValues.set(loc.name, [a, b, c])),
    uniform3fv: vi.fn((loc, arr) => loc && uniformValues.set(loc.name, Array.from(arr))),
    uniform4f: vi.fn((loc, a, b, c, d) => loc && uniformValues.set(loc.name, [a, b, c, d])),
    uniform4fv: vi.fn((loc, arr) => loc && uniformValues.set(loc.name, Array.from(arr))),
    uniformMatrix3fv: vi.fn((loc, _t, arr) => loc && uniformValues.set(loc.name, Array.from(arr))),
    uniformMatrix4fv: vi.fn((loc, _t, arr) => loc && uniformValues.set(loc.name, Array.from(arr))),
    drawArrays: vi.fn((mode, first, count) => drawCalls.push({ mode, first, count })),
  };
  return gl;
}

describe('Single Renderer Unification (Phase 2)', () => {
  const flatGeom = {
    FLAT: {
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
        ],
        [
          [0, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
        ],
      ],
      surfaces: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
        [
          [0, 0],
          [1, 1],
          [0, 1],
        ],
      ],
    },
  };

  const baseScene = {
    cells: [
      ['FLOOR', 'FLOOR'],
      ['FLOOR', 'MISSING_TILE'],
    ],
    heights: [
      [0, 1],
      [0, 0],
    ],
    attributes: [
      [
        { geoColor: 'blue', walkable: false },
        { elevationType: 'overpass', upperZ: 2.5 },
      ],
      [{ basePanel: true }, null],
    ],
    tiles: { FLOOR: ['FLAT', 'grass', 0] },
    geometry: flatGeom,
    tileset: {
      tileSize: 16,
      sheetSize: [64, 64],
      textures: { grass: [0, 0], cliff: [1, 0] },
    },
    selectedCell: { x: 0, y: 0 },
    hoveredCell: { x: 1, y: 0 },
    sprites: [{ id: 'npc1', pos: [0, 0, 0], type: 'hero' }],
    objects: [{ id: 'prop1', pos: [1, 0, 1], type: 'crate' }],
    animatedTiles: [{ pos: [0, 1, 0] }],
    emitters: [{ position: [1, 1, 1] }],
    lights: [{ id: 'l1', pos: [1, 1, 2], color: [1, 0.78, 0.47], density: 1.5, type: 'point' }],
    triggerVolumes: [{ shape: 'aabb', min: [0, 0, 0], max: [2, 2, 2] }],
    lightsEnabled: true,
    heightHeatmap: true,
    atmosphere: {
      sunDirection: [0.4, -0.5, 0.75],
      sunColor: [1, 0.95, 0.85],
      sunIntensity: 0.9,
      fogDensity: 0.5,
      fogColor: [0.1, 0.14, 0.2],
      shadows: { enabled: true, strength: 0.6, spriteShadowMode: 'pixel-vfx' },
    },
  };

  it('exposes optional uShowGrid and uHeightHeatmap uniforms in canonical fs.js', () => {
    const src = fs();
    expect(src).toContain('uniform float uShowGrid;');
    expect(src).toContain('uniform float uHeightHeatmap;');
    expect(src).toContain('uShowGrid > 0.5');
    expect(src).toContain('uHeightHeatmap > 0.5');
  });

  it('compiles canonical core-js vs.js/fs.js in UnifiedViewportRenderer and renders terrain + overlays', () => {
    const gl = createMockGL();
    const state = createViewportState();
    const program = initViewportProgram(state, gl);
    expect(program).toBeTruthy();
    expect(MAX_VIEWPORT_LIGHTS).toBe(32);
    // Verify canonical shaders (not editor-only GLSL 300 es) were compiled
    expect(gl._shaderSources.some(s => s.includes('aVertexPosition'))).toBe(true);
    expect(gl._shaderSources.some(s => s.includes('uHdrOutput'))).toBe(true);

    const proj = create();
    const view = create();
    renderViewportFrame(state, gl, proj, view, null, true, [5, -5, 8], baseScene);

    // Static terrain + cliff skirts + overpass were built and drawn
    expect(state.staticMesh.vertexCount).toBeGreaterThan(0);
    expect(state.staticMesh.missingCells).toHaveLength(1);
    expect(gl._drawCalls.length).toBeGreaterThan(5);
    expect(gl._uniformValues.get('uLightCount')).toBe(1);
    expect(gl._uniformValues.get('uFogEnabled')).toBe(1.0);

    // Second frame with identical scene references reuses static VBO without rebuild
    const prevBufferDataCalls = gl.bufferData.mock.calls.length;
    renderViewportFrame(state, gl, proj, view, null, false, [5, -5, 8], baseScene);
    // Static mesh did not trigger STATIC_DRAW upload again
    const staticUploads = gl.bufferData.mock.calls
      .slice(prevBufferDataCalls)
      .filter(args => args[2] === gl.STATIC_DRAW);
    expect(staticUploads).toHaveLength(0);

    disposeViewportState(state);
    expect(state.program).toBeNull();
    expect(state.gl).toBeNull();
  });

  it('supports runtime DebugOverlayRenderer queue, zone gizmos, and ShaderManager grid/heatmap sync', () => {
    const gl = createMockGL();
    const mockRenderManager = {
      engine: { gl, frameCount: 1 },
      uProjMat: create(),
      uModelMat: create(),
      scale: { toArray: () => [1, 1, 1] },
      camera: { uViewMat: create(), cameraPosition: { toArray: () => [0, 0, 5] } },
      transitionManager: { isTransitioning: false },
      lightManager: { setMatrixUniforms: vi.fn() },
      shadowManager: { bindForMainPass: vi.fn() },
      effectManager: { isHdrActive: () => false },
    };
    const overlay = new DebugOverlayRenderer(mockRenderManager);
    mockRenderManager.debugOverlay = overlay;

    const sm = new ShaderManager(mockRenderManager);
    const mainProgram = sm.initMainShader({
      vs: 'attribute vec3 aVertexPosition; void main() { gl_Position = vec4(aVertexPosition, 1.0); }',
      fs: fs(),
    });
    mockRenderManager.shaderProgram = mainProgram;

    overlay.configure({
      enabled: true,
      showGrid: true,
      heightHeatmap: true,
      showTriggers: true,
      showLights: true,
    });
    expect(overlay.getOptions().showGrid).toBe(true);
    expect(overlay.toggle('heightHeatmap')).toBe(false);
    expect(overlay.toggle('heightHeatmap')).toBe(true);

    overlay.drawBox([1, 2, 0.5], [1, 1, 1], [0.2, 0.9, 0.4], 0.4);
    overlay.drawMarker([2, 3, 0], [1, 0.8, 0.2]);

    const drawn = overlay.render({
      triggerVolumes: [{ shape: 'cylinder', center: [3, 3, 0], radius: 1.5 }],
      lights: [{ pos: [0, 0, 2], enabled: true }],
    });
    expect(drawn).toBe(4);
    expect(gl._uniformValues.get('uShowGrid')).toBe(1.0);
    expect(gl._uniformValues.get('uHeightHeatmap')).toBe(1.0);

    overlay.dispose();
    expect(gl.deleteBuffer).toHaveBeenCalled();
  });

  it('shares emitMultiLevelStructure and screenToCell picking in core-js', () => {
    const state = createViewportState();
    const verts = emitMultiLevelStructure(
      state,
      baseScene,
      0,
      0,
      0,
      { elevationType: 'stairs', upperZ: 1, stairsDir: 'N' },
      'FLOOR'
    );
    expect(verts).toBe(4 * 36);

    const canvas = {
      width: 400,
      height: 400,
      getBoundingClientRect: () => ({ width: 400, height: 400 }),
    };
    const hit2D = screenToCell(200, 200, { centerX: 1, centerY: 1, distance: 4 }, canvas, {
      ...baseScene,
      viewMode: '2D',
    });
    expect(hit2D).toEqual({ x: 1, y: 1 });
  });

  it('guards Metal/ANGLE NaN traps in vs.js/fs.js and exposes Phase 2B normal, emissive, bounce, and SSAO uniforms', async () => {
    const { default: vs } = await import('../src/engine/shaders/vs.js');
    const { effects, getEffectDefaults } = await import('../src/engine/shaders/effects/index.js');
    const { applyPostEffects } = await import('../src/engine/core/scene/zone/ZonePostEffects.js');
    const { default: ShadowManager } =
      await import('../src/engine/core/render/lighting/ShadowManager.js');

    const vsSrc = vs();
    const fsSrc = fs();
    // Safe camera distance varying for projection-independent fog
    expect(vsSrc).toContain('varying float vCameraDist;');
    expect(fsSrc).toContain('varying float vCameraDist;');
    // Zero unsafe pow(rim, 3.0) or unguarded normalize(vViewDir)
    expect(fsSrc).not.toContain('pow(rim, 3.0)');
    expect(fsSrc).not.toContain('normalize(vViewDir)');
    expect(fsSrc).toContain('if (specAngle > 0.001)');
    // Phase 2B uniforms
    expect(fsSrc).toContain('uniform float uBounceStrength;');
    expect(fsSrc).toContain('uniform float uUseNormalMap;');
    expect(fsSrc).toContain('uniform sampler2D uNormalMap;');
    expect(fsSrc).toContain('uniform float uUseEmissiveMap;');
    expect(fsSrc).toContain('uniform sampler2D uEmissiveMap;');

    // Phase 2B SSAO post-processing shader & mapper
    expect(effects.ssao).toBeDefined();
    expect(getEffectDefaults('ssao')).toMatchObject({ uIntensity: 0.45, uRadius: 2.8 });
    const mockEm = { clearEffects: vi.fn(), applyEffect: vi.fn() };
    applyPostEffects(mockEm, { ssao: { enabled: true, intensity: 0.6, radius: 3.5 } }, {}, false);
    expect(mockEm.applyEffect).toHaveBeenCalledWith(
      'ssao',
      expect.objectContaining({ uIntensity: 0.6, uRadius: 3.5 })
    );

    // Phase 2B always-on grounded contact shadow in directional mode
    const drawSpriteShadow = vi.fn(() => true);
    const shadowMgr = new ShadowManager({ engine: { gl: null } });
    shadowMgr.pixelVfxRenderer = { drawSpriteShadow };
    expect(shadowMgr.isContactShadowActive()).toBe(true);
    expect(shadowMgr.drawSpriteContactShadow({ id: 'hero' })).toBe(true);
    expect(drawSpriteShadow).toHaveBeenCalledTimes(1);
    shadowMgr.configure({ spriteShadowMode: 'pixel-vfx' });
    expect(shadowMgr.isContactShadowActive()).toBe(false);
  });

  it('maintains runtime parity in UnifiedViewportRenderer: unscaled light colors, zeroed inactive slots, and 2D fog suppression', () => {
    const gl = createMockGL();
    const state = createViewportState();
    initViewportProgram(state, gl);
    const proj = create();
    const view = create();

    // Render with 1 light (normalized color [1, 0.5, 0.25], density 2.0) — color must NOT be double-multiplied
    renderViewportFrame(state, gl, proj, view, null, false, [4, -4, 6], {
      ...baseScene,
      lights: [{ id: 'torch', pos: [1, 1, 2], color: [1, 0.5, 0.25], density: 2.0, type: 'point' }],
      atmosphere: {
        preset: 'dusk',
        fogDensity: 0.4,
        bounceStrength: 0.3,
      },
      viewMode: '3D',
    });

    expect(gl._uniformValues.get('uLights[0].color')).toEqual([1, 0.5, 0.25]);
    expect(gl._uniformValues.get('uLights[0].density')).toBe(2.0);
    expect(gl._uniformValues.get('uLights[1].enabled')).toBe(0.0);
    expect(gl._uniformValues.get('uBounceStrength')).toBe(0.3);
    expect(gl._uniformValues.get('uCameraFar')).toBe(1000.0);
    expect(gl._uniformValues.get('uFogEnabled')).toBe(1.0);

    // Switching to 2D ortho suppresses distance fog so map never washes out
    renderViewportFrame(state, gl, proj, view, null, false, [1, 1, 200], {
      ...baseScene,
      lights: [],
      atmosphere: { fogDensity: 0.8 },
      viewMode: '2D',
    });
    expect(gl._uniformValues.get('uFogEnabled')).toBe(0.0);
    expect(gl._uniformValues.get('uLightCount')).toBe(0);
    expect(gl._uniformValues.get('uLights[0].enabled')).toBe(0.0);

    disposeViewportState(state);
  });

  it('picks 3D objects and sprites accurately from rotated 3D camera angles and falls back cleanly on missing sprite assets', () => {
    const canvas = {
      width: 400,
      height: 400,
      getBoundingClientRect: () => ({ width: 400, height: 400 }),
    };
    const rotatedCam = {
      centerX: 1.5,
      centerY: 1.5,
      centerZ: 0.5,
      distance: 10,
      angleX: ((90 - 42) * Math.PI) / 180,
      angleY: Math.PI / 4,
    };
    const pickScene = {
      ...baseScene,
      viewMode: '3D',
      sprites: [{ id: 'kael', pos: [1, 1, 0], type: 'kael' }],
      objects: [],
      lights: [],
    };
    const hitCenter = pickViewportTarget(200, 200, rotatedCam, canvas, pickScene);
    expect(hitCenter.entity).toMatchObject({ kind: 'sprite', index: 0, id: 'kael' });
    expect(hitCenter.cell).toBeTruthy();

    // Missing sprite texture falls back to visible cube marker without crashing
    const gl = createMockGL();
    const state = createViewportState();
    initViewportProgram(state, gl);
    const proj = create();
    const view = create();
    renderViewportFrame(state, gl, proj, view, null, false, [4, -4, 6], {
      ...pickScene,
      spritePreviewCache: new Map([['kael', null]]),
      hoveredEntity: { kind: 'sprite', index: 0 },
    });
    expect(gl._drawCalls.length).toBeGreaterThan(0);
    disposeViewportState(state);
  });

  it('clamps out-of-range light colors to [0, 1] when lightsEnabled is true so scenes never blow out', () => {
    const gl = createMockGL();
    const state = createViewportState();
    initViewportProgram(state, gl);
    const proj = create();
    const view = create();

    renderViewportFrame(state, gl, proj, view, null, false, [4, -4, 6], {
      ...baseScene,
      lightsEnabled: true,
      lights: [{ id: 'blown', pos: [1, 1, 2], color: [255, 180, -10], density: 1.0 }],
    });

    const uploaded = gl._uniformValues.get('uLights[0].color');
    expect(uploaded).toEqual([1, 1, 0]);
    expect(uploaded.every(c => c >= 0 && c <= 1)).toBe(true);
    disposeViewportState(state);
  });
});
