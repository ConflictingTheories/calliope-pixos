import { describe, it, expect, vi, beforeEach } from 'vitest';
import ShaderManager, {
  compileGlShader,
  introspectGlProgram,
  linkGlProgram,
} from '../src/engine/core/render/ShaderManager.js';
import { ShaderManager as PxslShaderManager } from '../src/engine/shaders/pxsl/index.js';
import EffectManager from '../src/engine/core/render/effects/EffectManager.js';
import effects, { EFFECT_NAMES, getEffectDefaults } from '../src/engine/shaders/effects/index.js';
import TransitionManager, {
  PIXEL_TRANSITION_ALIASES,
  SHADER_TRANSITIONS,
  resolveTransition,
} from '../src/engine/core/render/effects/TransitionManager.js';

function createMockGl({
  compileOk = true,
  linkOk = true,
  activeAttribs = [],
  activeUniforms = [],
} = {}) {
  let nextId = 1;
  const uniformCalls = [];
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ACTIVE_ATTRIBUTES: 0x8b89,
    ACTIVE_UNIFORMS: 0x8b86,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FRAMEBUFFER: 0x8d40,
    TEXTURE_2D: 0x0de1,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    COLOR_ATTACHMENT0: 0x8ce0,
    DEPTH_ATTACHMENT: 0x8d00,
    RENDERBUFFER: 0x8d41,
    DEPTH_COMPONENT16: 0x81a5,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    TRIANGLE_STRIP: 0x0005,
    DEPTH_TEST: 0x0b71,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    BLEND_SRC_RGB: 0x80c9,
    BLEND_DST_RGB: 0x80c8,
    TEXTURE0: 0x84c0,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    canvas: { width: 640, height: 360 },
    _uniformCalls: uniformCalls,
    createShader: vi.fn(type => ({ id: nextId++, type })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => compileOk),
    getShaderInfoLog: vi.fn(() => (compileOk ? '' : 'syntax error')),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ id: nextId++ })),
    attachShader: vi.fn(),
    detachShader: vi.fn(),
    bindAttribLocation: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn((_prog, pname) => {
      if (pname === 0x8b82) return linkOk;
      if (pname === 0x8b89) return activeAttribs.length;
      if (pname === 0x8b86) return activeUniforms.length;
      return 0;
    }),
    getProgramInfoLog: vi.fn(() => (linkOk ? '' : 'link failure')),
    deleteProgram: vi.fn(),
    getActiveAttrib: vi.fn((_p, i) => activeAttribs[i] || null),
    getAttribLocation: vi.fn((_p, name) => {
      const idx = activeAttribs.findIndex(a => a.name === name);
      return idx >= 0 ? idx : 0;
    }),
    getActiveUniform: vi.fn((_p, i) => activeUniforms[i] || null),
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
    framebufferRenderbuffer: vi.fn(),
    deleteRenderbuffer: vi.fn(),
    checkFramebufferStatus: vi.fn(() => 0x8cd5),
    activeTexture: vi.fn(),
    enable: vi.fn(),
    disable: vi.fn(),
    isEnabled: vi.fn(() => true),
    getParameter: vi.fn(() => 0x0302),
    blendFunc: vi.fn(),
    viewport: vi.fn(),
    clear: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    disableVertexAttribArray: vi.fn(),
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

const SAMPLE_PXSL = `
@shader "test_tint"

@vertex
  input pos: vec2
  output vTexCoord: vec2
  main {
    vTexCoord = pos * 0.5 + 0.5;
    gl_Position = vec4(pos, 0.0, 1.0);
  }

@fragment
  input vTexCoord: vec2
  output fragColor: vec4
  uniform strength: float
  uniform tex: sampler2D
  main {
    fragColor = sample(tex, vTexCoord) * strength;
  }
`;

describe('Unified ShaderManager & PXSL Facade', () => {
  it('compiles, links, detaches, and introspects WebGL programs via shared helpers', () => {
    const gl = createMockGl({
      activeAttribs: [{ name: 'aPosition', type: 0x8b50, size: 1 }],
      activeUniforms: [
        { name: 'uTime', type: 0x1406, size: 1 },
        { name: 'uWeights[0]', type: 0x1406, size: 4 },
      ],
    });

    const program = linkGlProgram(gl, 'vs', 'fs', {
      label: 'unit-test',
      bindAttribs: [[0, 'aPosition']],
      introspect: true,
    });

    expect(gl.bindAttribLocation).toHaveBeenCalledWith(program, 0, 'aPosition');
    expect(gl.detachShader).toHaveBeenCalledTimes(2);
    expect(gl.deleteShader).toHaveBeenCalledTimes(2);
    expect(program._attributes.aPosition.location).toBe(0);
    expect(program._uniforms.uTime.location).toEqual({ loc: 'uTime' });
    expect(program._uniforms.uWeights.location).toEqual({ loc: 'uWeights[0]' });
    expect(program.uWeights).toEqual({ loc: 'uWeights[0]' });
  });

  it('throws line-numbered compile errors and cleans up shaders on failure', () => {
    const gl = createMockGl({ compileOk: false });
    expect(() => compileGlShader(gl, gl.FRAGMENT_SHADER, 'line1\nline2', 'bad.frag')).toThrow(
      /Shader compile error in "bad\.frag"[\s\S]*2: line2/
    );
    expect(gl.deleteShader).toHaveBeenCalledTimes(1);
  });

  it('supports both engine RenderManager and standalone WebGLContext construction', () => {
    const gl = createMockGl({
      activeUniforms: [{ name: 'uStrength', type: 0x1406, size: 1 }],
    });

    const standalone = new ShaderManager(gl);
    expect(standalone.gl).toBe(gl);
    const prog = standalone.loadAndCompile('tint', SAMPLE_PXSL);
    expect(standalone.getSource('tint').format).toBe('pxsl');
    expect(standalone.get('tint')).toBe(prog);
    expect(standalone.list()).toEqual(['tint']);

    standalone.use('tint');
    expect(gl.useProgram).toHaveBeenCalledWith(prog);

    const reloaded = standalone.reload('tint', { vs: 'vs2', fs: 'fs2' });
    expect(gl.deleteProgram).toHaveBeenCalledWith(prog);
    expect(standalone.getSource('tint').format).toBe('glsl');
    expect(standalone.get('tint')).toBe(reloaded);

    standalone.cleanup();
    expect(standalone.list()).toEqual([]);

    const pxslFacade = new PxslShaderManager(gl);
    expect(pxslFacade).toBeInstanceOf(ShaderManager);
    const p2 = pxslFacade.loadAndCompile('facade', { vs: 'v', fs: 'f' });
    expect(pxslFacade.get('facade')).toBe(p2);
    introspectGlProgram(gl, p2);
    expect(p2._uniforms.uStrength).toBeDefined();
  });
});

describe('Effect Registry & Consolidated EffectManager', () => {
  let gl;
  let effectManager;

  beforeEach(() => {
    gl = createMockGl();
    effectManager = new EffectManager({ engine: { gl } });
  });

  it('exposes co-located defaults for all 20 built-in effects', () => {
    expect(EFFECT_NAMES.length).toBe(20);
    for (const id of EFFECT_NAMES) {
      expect(effects[id]).toBeDefined();
      expect(typeof effects[id].fs).toBe('string');
      expect(effects[id].defaults).toBeDefined();
      expect(getEffectDefaults(id)).toEqual(effects[id].defaults);
      expect(effectManager.hasEffect(id)).toBe(true);
    }
    expect(effectManager.listEffects()).toEqual(EFFECT_NAMES);
  });

  it('merges registry defaults with runtime overrides in _setEffectUniforms without hardcoded switch', () => {
    effectManager.init();
    effectManager.applyEffect('bloom', { uIntensity: 0.9 });
    gl._uniformCalls.length = 0;

    effectManager._setEffectUniforms('bloom', effectManager.getEffectProgram('bloom'));

    const byName = Object.fromEntries(gl._uniformCalls.map(([, name, ...vals]) => [name, vals]));
    expect(byName.uThreshold).toEqual([effects.bloom.defaults.uThreshold]);
    expect(byName.uIntensity).toEqual([0.9]);
  });

  it('dynamically registers custom GLSL and PXSL effects and uploads their defaults', () => {
    effectManager.registerEffect('customGlsl', {
      fs: 'precision mediump float; uniform sampler2D uTexture; uniform float uGain; uniform vec3 uTint; void main() { gl_FragColor = vec4(uTint * uGain, 1.0); }',
      defaults: { uGain: 1.5, uTint: [0.2, 0.4, 0.8] },
    });

    expect(effectManager.hasEffect('customGlsl')).toBe(true);
    expect(effectManager.programs.customGlsl).toBeDefined();

    gl._uniformCalls.length = 0;
    effectManager._setEffectUniforms('customGlsl', effectManager.programs.customGlsl);
    expect(gl._uniformCalls).toContainEqual(['1f', 'uGain', 1.5]);
    expect(gl._uniformCalls).toContainEqual(['3f', 'uTint', 0.2, 0.4, 0.8]);

    effectManager.registerEffect('customPxsl', SAMPLE_PXSL, { uStrength: 0.75 });
    expect(effectManager.hasEffect('customPxsl')).toBe(true);
    expect(effectManager.programs.customPxsl).toBeDefined();
  });
});

describe('Canonical Transition Resolution & TransitionManager', () => {
  it('resolves pixel transition aliases, shader transitions, none, and unknown fallbacks', () => {
    expect(Object.keys(PIXEL_TRANSITION_ALIASES)).toContain('iris_in');
    expect(SHADER_TRANSITIONS).toContain('crossblur');

    expect(resolveTransition('iris_in', { duration: 400 })).toMatchObject({
      kind: 'pixel',
      type: 'iris_wipe',
      direction: 'in',
      durationMs: 400,
    });

    expect(resolveTransition('glitch', { duration: 250 })).toMatchObject({
      kind: 'pixel',
      type: 'glitch_tear',
      direction: 'out',
      durationMs: 250,
    });

    expect(resolveTransition('fade-in', { duration: 600 })).toMatchObject({
      kind: 'shader',
      effect: 'fade-in',
      direction: 'in',
      durationMs: 600,
      unknown: false,
    });

    expect(resolveTransition('none')).toMatchObject({ kind: 'none', durationMs: 0 });

    expect(resolveTransition('nonexistent_fx', { duration: 300 })).toMatchObject({
      kind: 'shader',
      effect: 'fade',
      unknown: true,
    });
  });

  it('routes pixel transitions to engine.playPixelTransition and shader transitions to WebGL state', async () => {
    const playPixelTransition = vi.fn().mockResolvedValue(undefined);
    const engine = {
      gl: createMockGl(),
      lifecycle: { matches: () => true },
      spritz: { loaded: true },
      playPixelTransition,
    };
    const tm = new TransitionManager({ engine });

    await tm.start({ effect: 'bayer_fade', duration: 350, direction: 'in' });
    expect(playPixelTransition).toHaveBeenCalledWith(
      'bayer_fade',
      expect.objectContaining({ duration: 350, durationMs: 350, direction: 'in' })
    );
    expect(tm.isTransitioning).toBe(false);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pending = tm.start({ effect: 'totally_unknown', duration: 200 });
    expect(warnSpy).toHaveBeenCalled();
    expect(tm.isTransitioning).toBe(true);
    expect(tm.transitionEffect).toBe('fade');
    tm.stop();
    await pending;
    warnSpy.mockRestore();
  });
});
