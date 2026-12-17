import { describe, it, expect, vi } from 'vitest';
import vs from '../src/engine/shaders/vs.js';
import fs from '../src/engine/shaders/fs.js';
import { resolveAtmosphereConfig } from '../src/engine/core/scene/atmospherePresets.js';
import { SORT_LAYERS, resolveSortLayer } from '../src/engine/core/scene/zone/ZoneRenderer.js';
import DecalManager, { DECAL_SHAPES } from '../src/engine/core/render/DecalManager.js';
import RenderManager from '../src/engine/core/render/RenderManager.js';
import { createRenderBindings } from '../src/engine/scripting/bindings/cameraVfxBindings.js';

function createMockGl() {
  return {
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    TEXTURE0: 0x84c0,
    TEXTURE_2D: 0x0de1,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    CLAMP_TO_EDGE: 0x812f,
    LINEAR: 0x2601,
    LEQUAL: 0x0203,
    useProgram: vi.fn(),
    createBuffer: vi.fn(() => ({})),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    vertexAttribPointer: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    disableVertexAttribArray: vi.fn(),
    vertexAttrib3f: vi.fn(),
    createTexture: vi.fn(() => ({})),
    bindTexture: vi.fn(),
    texParameteri: vi.fn(),
    texImage2D: vi.fn(),
    activeTexture: vi.fn(),
    depthFunc: vi.fn(),
    depthMask: vi.fn(),
    drawArrays: vi.fn(),
    deleteBuffer: vi.fn(),
    deleteTexture: vi.fn(),
  };
}

describe('Phase 3: Hybrid PBR Materials, Unified Depth/Sort Layers, Decals & Pixel-Art Scaling', () => {
  describe('Canonical shaders (PBR + wetness + depth bias)', () => {
    it('vertex shader declares uDepthBias and offsets clip-space Z', () => {
      const src = vs();
      expect(src).toContain('uniform float uDepthBias;');
      expect(src).toContain('uDepthBias');
    });

    it('fragment shader declares PBR & wetness uniforms and Cook-Torrance GGX helper', () => {
      const src = fs();
      expect(src).toContain('uniform float uUsePbr;');
      expect(src).toContain('uniform float uMetallic;');
      expect(src).toContain('uniform float uRoughness;');
      expect(src).toContain('uniform float uWetness;');
      expect(src).toContain('evalGgxSpecular');
    });
  });

  describe('Atmosphere presets wetness defaults', () => {
    it('sets elevated surface wetness for storm and mist presets', () => {
      const storm = resolveAtmosphereConfig('storm');
      const mist = resolveAtmosphereConfig('mist');
      expect(storm.wetness).toBeCloseTo(0.55, 2);
      expect(mist.wetness).toBeCloseTo(0.22, 2);
    });
  });

  describe('Unified sort layers (SORT_LAYERS & resolveSortLayer)', () => {
    it('orders named layers monotonically from background to overlay', () => {
      expect(SORT_LAYERS.background).toBeLessThan(SORT_LAYERS.ground);
      expect(SORT_LAYERS.ground).toBeLessThan(SORT_LAYERS.default);
      expect(SORT_LAYERS.default).toBeLessThan(SORT_LAYERS.character);
      expect(SORT_LAYERS.character).toBeLessThan(SORT_LAYERS.foreground);
      expect(SORT_LAYERS.foreground).toBeLessThan(SORT_LAYERS.overlay);
    });

    it('resolves named strings, numeric overrides, and defaults safely', () => {
      expect(resolveSortLayer('background')).toBe(0);
      expect(resolveSortLayer('ground')).toBe(1);
      expect(resolveSortLayer('character')).toBe(3);
      expect(resolveSortLayer('overlay')).toBe(5);
      expect(resolveSortLayer(4.5)).toBe(4.5);
      expect(resolveSortLayer(undefined)).toBe(SORT_LAYERS.default);
      expect(resolveSortLayer('unknown_layer')).toBe(SORT_LAYERS.default);
    });
  });

  describe('DecalManager', () => {
    it('spawns, updates TTL/fade, enforces max cap, and clears decals', () => {
      const gl = createMockGl();
      const rm = {
        engine: { gl },
        mvPushMatrix: vi.fn(),
        mvPopMatrix: vi.fn(),
        createBuffer: vi.fn(() => ({})),
        bindBuffer: vi.fn(),
        shaderProgram: {
          aVertexPosition: 0,
          aTextureCoord: 1,
          aVertexNormal: 2,
          setMatrixUniforms: vi.fn(),
        },
      };
      const dm = new DecalManager(rm, { maxDecals: 3 });

      expect(DECAL_SHAPES).toContain('puddle');
      expect(DECAL_SHAPES).toContain('scorch');

      const d1 = dm.addDecal({ pos: [1, 2, 0], shape: 'scorch', ttl: 1000, fadeOutMs: 250 });
      const d2 = dm.addDecal({ pos: [2, 2, 0], shape: 'puddle' });
      const d3 = dm.addDecal({ pos: [3, 2, 0], shape: 'rune' });
      expect(dm.decals.length).toBe(3);

      // Puddle decal automatically gets high wetness
      expect(d2.wetness).toBeGreaterThanOrEqual(0.8);
      expect(d3.unlit).toBe(true);

      // Adding a 4th evicts the oldest (d1)
      const d4 = dm.addDecal({ pos: [4, 2, 0], shape: 'crack', ttl: 500, fadeOutMs: 200 });
      expect(dm.decals.length).toBe(3);
      expect(dm.decals.find(d => d.id === d1.id)).toBeUndefined();
      expect(dm.decals.find(d => d.id === d4.id)).toBeDefined();

      // Advance time in bounded frames past d4's 500ms ttl
      dm.update(1000);
      dm.update(1200);
      dm.update(1400);
      dm.update(1600);
      expect(dm.decals.find(d => d.id === d4.id)).toBeUndefined();

      // removeDecal and clear
      expect(dm.removeDecal(d3.id)).toBe(true);
      expect(dm.removeDecal('nonexistent')).toBe(false);

      // removeByPrefix removes only matching zone-prefixed decals
      dm.addDecal({ id: 'zone:town:0', pos: [1, 1, 0], shape: 'puddle' });
      dm.addDecal({ id: 'zone:town:1', pos: [2, 1, 0], shape: 'rune' });
      dm.addDecal({ id: 'zone:cave:0', pos: [3, 1, 0], shape: 'scorch' });
      expect(dm.removeByPrefix('zone:town:')).toBe(2);
      expect(dm.decals.map(d => d.id)).toContain('zone:cave:0');
      expect(dm.decals.some(d => d.id.startsWith('zone:town:'))).toBe(false);

      dm.clear();
      expect(dm.decals.length).toBe(0);
    });

    it('renders decals with depthBias, wetness, and restores depthMask(true)', () => {
      const gl = createMockGl();
      const setMatrixUniforms = vi.fn();
      const rm = {
        engine: { gl },
        mvPushMatrix: vi.fn(),
        mvPopMatrix: vi.fn(),
        createBuffer: vi.fn(() => ({})),
        bindBuffer: vi.fn(),
        shaderProgram: {
          aVertexPosition: 0,
          aTextureCoord: 1,
          aVertexNormal: 2,
          setMatrixUniforms,
        },
      };
      const dm = new DecalManager(rm);
      // Pre-seed a dummy cached texture so headless Node doesn't need Canvas2D
      dm._shapeTextures.set('puddle', {});
      dm.addDecal({ pos: [2, 3, 0.5], shape: 'puddle', zBias: 0.002 });

      const drawn = dm.render();

      expect(drawn).toBe(1);
      expect(gl.depthMask).toHaveBeenCalledWith(false);
      expect(gl.depthMask).toHaveBeenCalledWith(true);
      expect(gl.drawArrays).toHaveBeenCalledWith(gl.TRIANGLES, 0, 6);
      expect(setMatrixUniforms).toHaveBeenCalledWith(
        expect.objectContaining({
          depthBias: 0.002,
          usePbr: true,
          roughness: 0.1,
          wetness: 0.92,
        })
      );
    });
  });

  describe('RenderManager pixel-art integer scaling', () => {
    it('computes integer scale factor and toggles pixelated CSS rendering', () => {
      const canvas = {
        width: 960,
        height: 540,
        clientWidth: 1440,
        clientHeight: 810,
        style: { imageRendering: '' },
      };
      const inst = new RenderManager({
        gl: { canvas },
        canvas,
        viewport: { width: 960, height: 540 },
      });

      const cfg = inst.setPixelArtScaling({
        integerScale: true,
        crispSampling: true,
        baseWidth: 480,
        baseHeight: 270,
      });
      expect(cfg.integerScale).toBe(true);
      expect(cfg.crispSampling).toBe(true);
      expect(cfg.activeScale).toBe(3);
      expect(canvas.style.imageRendering).toBe('pixelated');
      expect(inst.getPixelArtScaling().activeScale).toBe(3);

      const off = inst.setPixelArtScaling({ integerScale: false, crispSampling: false });
      expect(off.integerScale).toBe(false);
      expect(off.activeScale).toBe(1);
      expect(canvas.style.imageRendering).toBe('auto');
    });
  });

  describe('PixoScript decal bindings', () => {
    it('exposes spawn_decal, remove_decal, get_decal_count, and clear_decals delegating to DecalManager', () => {
      const decals = [];
      const addDecal = vi.fn(opts => {
        const d = { id: 'decal_1', ...opts };
        decals.push(d);
        return d;
      });
      const removeDecal = vi.fn(id => {
        const idx = decals.findIndex(d => d.id === id);
        if (idx >= 0) {
          decals.splice(idx, 1);
          return true;
        }
        return false;
      });
      const clear = vi.fn(() => {
        decals.length = 0;
      });
      const bindings = createRenderBindings({
        engine: {
          renderManager: {
            decalManager: { decals, addDecal, removeDecal, clear },
          },
        },
        toPlainVal: v => v,
        toLuaVal: v => v,
      });

      const id = bindings.spawn_decal({ pos: [5, 6, 0], shape: 'scorch', size: 1.2 });
      expect(id).toBe('decal_1');
      expect(addDecal).toHaveBeenCalledWith({ pos: [5, 6, 0], shape: 'scorch', size: 1.2 });
      expect(bindings.get_decal_count()).toBe(1);
      expect(bindings.remove_decal(id)).toBe(true);
      expect(bindings.get_decal_count()).toBe(0);

      expect(bindings.clear_decals()).toBe(true);
      expect(clear).toHaveBeenCalledTimes(1);
    });
  });
});
