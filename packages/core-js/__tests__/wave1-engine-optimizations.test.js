import { describe, it, expect, vi } from 'vitest';
import PhysicsManager, { SpatialHash } from '../src/engine/core/physics/PhysicsManager.js';
import ShaderManager from '../src/engine/core/render/ShaderManager.js';
import LightManager from '../src/engine/core/render/lighting/LightManager.js';
import { AABB } from '../src/engine/utils/math/collision.js';
import { Vector } from '../src/engine/utils/math/vector.js';
import defaultVs from '../src/engine/shaders/vs.js';
import defaultFs from '../src/engine/shaders/fs.js';

function makeBoxBody(id, x, y, z, w = 1, h = 1, d = 1) {
  const pos = new Vector(x, y, z);
  return {
    id,
    pos,
    position: pos,
    velocity: new Vector(0, 0, 0),
    getAABB: () =>
      new AABB(new Vector(pos.x, pos.y, pos.z), new Vector(pos.x + w, pos.y + h, pos.z + d)),
  };
}

describe('Wave 1 Engine Optimizations (core-js)', () => {
  it('SpatialHash reuses pooled buckets and preserves exact queries across clears', () => {
    const hash = new SpatialHash(4);
    const a = makeBoxBody('a', 1, 1, 0);
    const b = makeBoxBody('b', 1.5, 1.5, 0);
    const far = makeBoxBody('far', 40, 40, 0);

    hash.insert(a);
    hash.insert(b);
    hash.insert(far);
    expect(hash.getPotentialCollisions(a).has(b)).toBe(true);
    expect(hash.getPotentialCollisions(a).has(far)).toBe(false);

    hash.clear();
    expect(hash.cells.size).toBe(0);
    expect(hash._bucketPool.length).toBeGreaterThan(0);

    hash.insert(a);
    hash.insert(b);
    expect(hash.getPotentialCollisions(a).has(b)).toBe(true);
  });

  it('PhysicsManager double-buffers collision & trigger sets cleanly across frames', () => {
    const pm = new PhysicsManager({});
    const player = makeBoxBody('player', 0, 0, 0);
    const npc = makeBoxBody('npc', 0.2, 0.2, 0);
    player.isTrigger = true;
    npc.isTrigger = true;

    const events = [];
    player.onCollisionEnter = () => events.push('c:enter');
    player.onCollisionStay = () => events.push('c:stay');
    player.onCollisionExit = () => events.push('c:exit');

    pm.addBody(player);
    pm.addStaticBody(npc);

    pm.addTriggerVolume({
      id: 'zone_1',
      min: [-1, -1, -1],
      max: [2, 2, 2],
      onEnter: b => {
        if (b === player) events.push('t:enter');
      },
      onStay: b => {
        if (b === player) events.push('t:stay');
      },
      onExit: b => {
        if (b === player) events.push('t:exit');
      },
    });

    pm.update(1 / 60);
    pm.update(1 / 60);

    // Move player away from both npc and trigger volume
    player.pos.x = 20;
    player.pos.y = 20;
    pm.update(1 / 60);

    expect(events).toEqual(['c:enter', 't:enter', 'c:stay', 't:stay', 'c:exit', 't:exit']);
  });

  it('ShaderManager upgrades canonical shaders to GLSL300 + Light UBO and uploads frame uniforms once per frame', () => {
    const uniformCalls = [];
    const bufferSubData = vi.fn();
    const gl = {
      VERTEX_SHADER: 0x8b31,
      FRAGMENT_SHADER: 0x8b30,
      COMPILE_STATUS: 0x8b81,
      LINK_STATUS: 0x8b82,
      UNIFORM_BUFFER: 0x8a11,
      DYNAMIC_DRAW: 0x88e8,
      INVALID_INDEX: 0xffffffff,
      createShader: vi.fn(type => ({ type })),
      shaderSource: vi.fn(),
      compileShader: vi.fn(),
      getShaderParameter: vi.fn(() => true),
      getShaderInfoLog: vi.fn(() => ''),
      deleteShader: vi.fn(),
      createProgram: vi.fn(() => ({})),
      attachShader: vi.fn(),
      detachShader: vi.fn(),
      linkProgram: vi.fn(),
      bindAttribLocation: vi.fn(),
      getProgramParameter: vi.fn(() => true),
      getProgramInfoLog: vi.fn(() => ''),
      deleteProgram: vi.fn(),
      getAttribLocation: vi.fn(() => 0),
      getUniformLocation: vi.fn((_p, name) => ({ name })),
      getUniformBlockIndex: vi.fn(() => 0),
      uniformBlockBinding: vi.fn(),
      createBuffer: vi.fn(() => ({ id: 'ubo' })),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      bufferSubData,
      bindBufferBase: vi.fn(),
      deleteBuffer: vi.fn(),
      useProgram: vi.fn(),
      vertexAttrib1f: vi.fn(),
      vertexAttrib3f: vi.fn(),
      uniform1i: vi.fn(),
      uniform1f: vi.fn((loc, v) => uniformCalls.push([loc?.name, v])),
      uniform2f: vi.fn((loc, x, y) => uniformCalls.push([loc?.name, x, y])),
      uniform3fv: vi.fn((loc, v) => uniformCalls.push([loc?.name, v])),
      uniform4fv: vi.fn((loc, v) => uniformCalls.push([loc?.name, v])),
      uniformMatrix3fv: vi.fn(loc => uniformCalls.push([loc?.name])),
      uniformMatrix4fv: vi.fn(loc => uniformCalls.push([loc?.name])),
    };

    const engine = { gl, frameCount: 1 };
    const rm = {
      engine,
      uProjMat: new Float32Array(16),
      uModelMat: new Float32Array(16),
      scale: new Vector(1, 1, 1),
      camera: {
        uViewMat: new Float32Array(16),
        cameraPosition: new Vector(0, 0, 5),
        zNear: 0.5,
        zFar: 100,
      },
      transitionManager: { isTransitioning: false },
      shadowManager: { bindForMainPass: vi.fn() },
    };
    rm.lightManager = new LightManager(rm);
    rm.lightManager.addLight('torch', [1, 2, 3], [1, 0.8, 0.4]);

    const sm = new ShaderManager(rm);
    const program = sm.initMainShader({ vs: defaultVs(), fs: defaultFs() });
    rm.shaderProgram = program;

    expect(program.glsl300).toBe(true);
    expect(program.lightUbo).toBeTruthy();
    expect(program.frameUbo).toBeTruthy();

    // Two draws in frame 1: FrameBlock + LightsBlock UBOs each upload once (2 calls total)
    program.setMatrixUniforms({});
    program.setMatrixUniforms({});

    expect(uniformCalls.filter(c => c[0] === 'uProjectionMatrix').length).toBe(0);
    expect(bufferSubData).toHaveBeenCalledTimes(2);

    // Advancing to frame 2 triggers one fresh FrameBlock + LightsBlock UBO pair (4 calls total)
    engine.frameCount = 2;
    program.setMatrixUniforms({});
    expect(bufferSubData).toHaveBeenCalledTimes(4);
  });
});
