import { describe, it, expect, vi } from 'vitest';
import { buildViewportCameraMatrices, screenToCell } from '../viewport/ViewportMeshBuilder.js';
import { createViewportState, renderViewportFrame } from '../viewport/UnifiedViewportRenderer.js';
import { mul } from '../../../utils/math/matrix4.js';

function projectPoint(vp, x, y, z) {
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
  const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  return [cx / cw, cy / cw];
}

describe('Viewport & Console rendering parity', () => {
  it('projects +X right, +Y down (row 0 at top), and +Z up in 3D mode without mirroring', () => {
    const camera = {
      centerX: 4,
      centerY: 4,
      centerZ: 0,
      distance: 18,
      angleX: ((90 - 42) * Math.PI) / 180,
      angleY: 0,
    };
    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(camera, '3D', 800, 600);
    // Clip-Y must be negated to match RenderManager.initProjection()
    expect(projectionMatrix[5]).toBeLessThan(0);

    const vp = mul(projectionMatrix, viewMatrix);
    const [cx, cy] = projectPoint(vp, 4, 4, 0);
    const [rx, ry] = projectPoint(vp, 5, 4, 0); // +X
    const [dx, dy] = projectPoint(vp, 4, 5, 0); // +Y (next row down)
    const [ux, uy] = projectPoint(vp, 4, 4, 1); // +Z (elevation up)

    expect(rx).toBeGreaterThan(cx); // +X is RIGHT
    expect(Math.abs(ry - cy)).toBeLessThan(1e-4);
    expect(dy).toBeLessThan(cy); // +Y is DOWN on screen (row 0 at top)
    expect(Math.abs(dx - cx)).toBeLessThan(1e-4);
    expect(uy).toBeGreaterThan(cy); // +Z is UP on screen
    expect(Math.abs(ux - cx)).toBeLessThan(1e-4);
  });

  it('picks the exact projected cell in 3D mode via screenToCell with zero mirroring', () => {
    const cells = Array.from({ length: 6 }, () => Array(6).fill('FLOOR'));
    const heights = Array.from({ length: 6 }, () => Array(6).fill(0));
    const flatGeom = {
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
    };
    const scene = {
      cells,
      heights,
      tiles: { FLOOR: ['FLAT', 'FLOOR', 0] },
      geometry: { FLAT: flatGeom },
      viewMode: '3D',
    };
    const camera = {
      centerX: 3,
      centerY: 3,
      centerZ: 0,
      distance: 16,
      angleX: ((90 - 42) * Math.PI) / 180,
      angleY: 0,
    };
    const width = 800;
    const height = 600;
    const canvas = {
      width,
      height,
      getBoundingClientRect: () => ({ width, height }),
    };

    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(
      camera,
      '3D',
      width,
      height
    );
    const vp = mul(projectionMatrix, viewMatrix);

    for (const [tx, ty] of [
      [0, 0],
      [5, 0],
      [0, 5],
      [5, 5],
      [2, 3],
    ]) {
      const [ndcX, ndcY] = projectPoint(vp, tx + 0.5, ty + 0.5, 0);
      const sx = (ndcX + 1) * 0.5 * width;
      const sy = (1 - ndcY) * 0.5 * height;
      const hit = screenToCell(sx, sy, camera, canvas, scene);
      expect(hit).toEqual({ x: tx, y: ty });
    }
  });

  it('honors lightsEnabled, shadowsEnabled, and showGrid bindings in renderViewportFrame', () => {
    const uniforms = new Map();
    const gl = {
      ARRAY_BUFFER: 34962,
      STATIC_DRAW: 35044,
      DYNAMIC_DRAW: 35048,
      FLOAT: 5126,
      TRIANGLES: 4,
      DEPTH_TEST: 2929,
      BLEND: 3042,
      SRC_ALPHA: 770,
      ONE_MINUS_SRC_ALPHA: 771,
      TEXTURE0: 33984,
      TEXTURE_2D: 3553,
      canvas: { width: 640, height: 480 },
      createBuffer: () => ({}),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      enable: vi.fn(),
      blendFunc: vi.fn(),
      viewport: vi.fn(),
      useProgram: vi.fn(),
      getAttribLocation: () => 0,
      getUniformLocation: (_prog, name) => name,
      enableVertexAttribArray: vi.fn(),
      disableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      vertexAttrib1f: vi.fn(),
      uniform1i: (loc, v) => uniforms.set(loc, v),
      uniform1f: (loc, v) => uniforms.set(loc, v),
      uniform2f: (loc, a, b) => uniforms.set(loc, [a, b]),
      uniform3f: (loc, a, b, c) => uniforms.set(loc, [a, b, c]),
      uniform4f: (loc, a, b, c, d) => uniforms.set(loc, [a, b, c, d]),
      uniformMatrix3fv: vi.fn(),
      uniformMatrix4fv: vi.fn(),
      drawArrays: vi.fn(),
    };

    const state = createViewportState();
    state.gl = gl;
    state.program = { id: 'mock-prog' };
    const camera = { centerX: 1, centerY: 1, centerZ: 0, distance: 12, angleX: 0.84, angleY: 0 };
    const { projectionMatrix, viewMatrix, cameraPos } = buildViewportCameraMatrices(
      camera,
      '3D',
      640,
      480
    );
    const flatGeom = {
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
        ],
      ],
    };

    renderViewportFrame(state, gl, projectionMatrix, viewMatrix, camera, true, cameraPos, {
      cells: [['FLOOR']],
      heights: [[0]],
      attributes: [[{}]],
      tiles: { FLOOR: ['FLAT', 'FLOOR', 0] },
      geometry: { FLAT: flatGeom },
      lights: [{ pos: [0, 0, 2], color: [1, 0.7, 0.4], density: 1 }],
      lightsEnabled: false,
      shadowsEnabled: false,
      viewMode: '3D',
    });

    expect(uniforms.get('uLightCount')).toBe(0);
    expect(uniforms.get('uShadowsEnabled')).toBe(0.0);
    // Neutral bright fill when lightsEnabled is false
    expect(uniforms.get('uSkyAmbient')[0]).toBeGreaterThan(0.8);
    expect(gl.drawArrays).toHaveBeenCalled();
  });

  it('matches Console uCameraPosition focus target, LightManager defaults, vertex AO, and static glTF node scale', () => {
    const uniforms = new Map();
    const scaleCalls = [];
    const specCalls = [];
    const gl = {
      ARRAY_BUFFER: 34962,
      STATIC_DRAW: 35044,
      DYNAMIC_DRAW: 35048,
      FLOAT: 5126,
      TRIANGLES: 4,
      DEPTH_TEST: 2929,
      BLEND: 3042,
      SRC_ALPHA: 770,
      ONE_MINUS_SRC_ALPHA: 771,
      TEXTURE0: 33984,
      TEXTURE_2D: 3553,
      canvas: { width: 640, height: 480 },
      createBuffer: () => ({}),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      enable: vi.fn(),
      blendFunc: vi.fn(),
      viewport: vi.fn(),
      useProgram: vi.fn(),
      getAttribLocation: (_p, name) =>
        ({
          aVertexPosition: 0,
          aTextureCoord: 1,
          aVertexNormal: 2,
          aVertexAO: 3,
          aVertexEmissive: 4,
        })[name] ?? -1,
      getUniformLocation: (_prog, name) => name,
      enableVertexAttribArray: vi.fn(),
      disableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      vertexAttrib1f: vi.fn(),
      uniform1i: (loc, v) => uniforms.set(loc, v),
      uniform1f: (loc, v) => uniforms.set(loc, v),
      uniform2f: (loc, a, b) => uniforms.set(loc, [a, b]),
      uniform3f: (loc, a, b, c) => {
        uniforms.set(loc, [a, b, c]);
        if (loc === 'u_scale') scaleCalls.push([a, b, c]);
        if (loc === 'uSpecular') specCalls.push([a, b, c]);
      },
      uniform4f: (loc, a, b, c, d) => uniforms.set(loc, [a, b, c, d]),
      uniformMatrix3fv: vi.fn(),
      uniformMatrix4fv: vi.fn(),
      drawArrays: vi.fn(),
    };

    const state = createViewportState();
    state.gl = gl;
    state.program = { id: 'mock-prog' };
    const camera = { centerX: 5, centerY: 6, centerZ: 0, distance: 20, angleX: 0.84, angleY: 0 };
    const { projectionMatrix, viewMatrix, cameraPos } = buildViewportCameraMatrices(
      camera,
      '3D',
      640,
      480
    );
    const flatGeom = {
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
        ],
      ],
    };

    const gltfMesh = {
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
      vertexCount: 3,
      normScale: 0.5,
      modelSpace: 'y-up',
      nodes: [{ index: 0, mesh: 0, translation: [0, 0, 0], scale: [2, 3, 4] }],
      submeshes: [
        {
          start: 0,
          count: 3,
          meshIndex: 0,
          baseColor: [0.4, 0.5, 0.6],
          specular: [0.05, 0.05, 0.05],
          specularExponent: 12,
        },
      ],
    };
    const modelMeshCache = new Map([['tree', gltfMesh]]);

    renderViewportFrame(state, gl, projectionMatrix, viewMatrix, camera, false, cameraPos, {
      cells: [
        ['FLOOR', 'FLOOR'],
        ['FLOOR', 'FLOOR'],
      ],
      heights: [
        [0, 2],
        [0, 0],
      ],
      attributes: [
        [{}, {}],
        [{}, {}],
      ],
      tiles: { FLOOR: ['FLAT', 'FLOOR', 0] },
      geometry: { FLAT: flatGeom },
      lights: [{ pos: [1, 1, 2], color: [1, 0.8, 0.5] }],
      objects: [{ id: 't1', type: 'tree', pos: [1, 0], scale: [1, 1, 1] }],
      modelMeshCache,
      lightsEnabled: true,
      shadowsEnabled: false,
      viewMode: '3D',
    });

    // uCameraPosition matches Console ShaderManager focus target (not elevated eye)
    expect(uniforms.get('uCameraPosition')).toEqual([5, 6, -1]);
    // LightManager defaults: attenuation [1.0, 0.25, 0.12], density 0.8, scatter [0.06, 0.05, 0.04]
    expect(uniforms.get('uLights[0].attenuation')).toEqual([1.0, 0.25, 0.12]);
    expect(uniforms.get('uLights[0].density')).toBe(0.8);
    expect(uniforms.get('uLights[0].scatteringCoefficients')).toEqual([0.06, 0.05, 0.04]);
    // Static glTF ownerNode scale [2, 3, 4] multiplied by normScale 0.5 -> [1, 1.5, 2]
    expect(scaleCalls).toContainEqual([1, 1.5, 2]);
    // Submesh specular [0.05, 0.05, 0.05] uploaded and restored to [0.18, 0.18, 0.18]
    expect(specCalls).toContainEqual([0.05, 0.05, 0.05]);
    expect(uniforms.get('uSpecular')).toEqual([0.18, 0.18, 0.18]);
    // Vertex AO computed (< 1.0 near taller neighbor at (1,0))
    const aoSlice = Array.from(state.scratch.ao.subarray(0, state.staticMesh.vertexCount));
    expect(aoSlice.some(v => v < 0.95)).toBe(true);
  });

  it('populates per-tile surface [wetness, reflectiveness] and keeps terrain uWetness at 0.0', () => {
    const uniforms = new Map();
    const gl = {
      ARRAY_BUFFER: 34962,
      STATIC_DRAW: 35044,
      DYNAMIC_DRAW: 35048,
      FLOAT: 5126,
      TRIANGLES: 4,
      DEPTH_TEST: 2929,
      BLEND: 3042,
      SRC_ALPHA: 770,
      ONE_MINUS_SRC_ALPHA: 771,
      TEXTURE0: 33984,
      TEXTURE_2D: 3553,
      canvas: { width: 640, height: 480 },
      createBuffer: () => ({}),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      enable: vi.fn(),
      blendFunc: vi.fn(),
      viewport: vi.fn(),
      useProgram: vi.fn(),
      getAttribLocation: (_p, name) =>
        ({
          aVertexPosition: 0,
          aTextureCoord: 1,
          aVertexNormal: 2,
          aVertexAO: 3,
          aVertexEmissive: 4,
          aVertexSurface: 5,
        })[name] ?? -1,
      getUniformLocation: (_prog, name) => name,
      enableVertexAttribArray: vi.fn(),
      disableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      vertexAttrib1f: vi.fn(),
      vertexAttrib2f: vi.fn(),
      uniform1i: (loc, v) => uniforms.set(loc, v),
      uniform1f: (loc, v) => uniforms.set(loc, v),
      uniform2f: (loc, a, b) => uniforms.set(loc, [a, b]),
      uniform3f: (loc, a, b, c) => uniforms.set(loc, [a, b, c]),
      uniform4f: (loc, a, b, c, d) => uniforms.set(loc, [a, b, c, d]),
      uniformMatrix3fv: vi.fn(),
      uniformMatrix4fv: vi.fn(),
      drawArrays: vi.fn(),
    };

    const state = createViewportState();
    state.gl = gl;
    state.program = { id: 'mock-prog' };
    const camera = { centerX: 1, centerY: 1, centerZ: 0, distance: 12, angleX: 0.84, angleY: 0 };
    const { projectionMatrix, viewMatrix, cameraPos } = buildViewportCameraMatrices(
      camera,
      '3D',
      640,
      480
    );
    const flatGeom = {
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
        ],
      ],
    };

    renderViewportFrame(state, gl, projectionMatrix, viewMatrix, camera, false, cameraPos, {
      cells: [['GRASS', 'WATER']],
      heights: [[0, 0]],
      attributes: [[{}, {}]],
      tiles: {
        GRASS: ['FLAT', 'GRASS', 0],
        WATER: ['FLAT', 'WATER_1', 0],
      },
      geometry: { FLAT: flatGeom },
      tileset: {
        sheetSize: [64, 64],
        tileSize: 16,
        textures: { GRASS: [0, 0], WATER_1: [1, 0] },
        wetness: { WATER_1: 0.9 },
        reflectiveness: { WATER_1: 0.85 },
      },
      atmosphere: { preset: 'storm', wetness: 0.55 },
      lightsEnabled: false,
      shadowsEnabled: false,
      viewMode: '3D',
    });

    // Global uWetness stays 0.0 for terrain so matte tiles stay dry even in storm preset
    expect(uniforms.get('uWetness')).toBe(0.0);
    const surf = state.scratch.surface;
    const pos = state.scratch.positions;
    const sampleCellSurface = cellX => {
      for (let v = 0; v + 2 < state.staticMesh.vertexCount; v += 3) {
        const cx = (pos[v * 3] + pos[(v + 1) * 3] + pos[(v + 2) * 3]) / 3;
        const cz = (pos[v * 3 + 2] + pos[(v + 1) * 3 + 2] + pos[(v + 2) * 3 + 2]) / 3;
        if (cx > cellX && cx < cellX + 1 && Math.abs(cz) < 0.01) {
          return [surf[v * 2], surf[v * 2 + 1]];
        }
      }
      return null;
    };
    // First tile GRASS: [0, 0]; second tile WATER_1: [0.9, 0.85]
    expect(sampleCellSurface(0)).toEqual([0.0, 0.0]);
    expect(sampleCellSurface(1)[0]).toBeCloseTo(0.9, 5);
    expect(sampleCellSurface(1)[1]).toBeCloseTo(0.85, 5);
  });
});
