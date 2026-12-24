import { describe, it, expect, vi } from 'vitest';
import SkyboxManager, {
  applyZoneSkybox,
  SKYBOX_PRESETS,
} from '../src/engine/core/render/lighting/SkyboxManager.js';

function createMockGl() {
  const createdPrograms = [];
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    TRIANGLE_STRIP: 0x0005,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    createShader: vi.fn(() => ({})),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: vi.fn(() => ''),
    createProgram: vi.fn(() => {
      const prog = { id: createdPrograms.length + 1 };
      createdPrograms.push(prog);
      return prog;
    }),
    attachShader: vi.fn(),
    detachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: vi.fn(() => ''),
    deleteShader: vi.fn(),
    deleteProgram: vi.fn(),
    createBuffer: vi.fn(() => ({})),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    getAttribLocation: vi.fn((_p, name) =>
      name === 'aVertexPosition' || name === 'aPosition' ? 0 : 1
    ),
    getUniformLocation: vi.fn((_p, name) => ({ name })),
    useProgram: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    uniform1f: vi.fn(),
    uniform1i: vi.fn(),
    uniform2f: vi.fn(),
    uniform3fv: vi.fn(),
    uniform4fv: vi.fn(),
    uniformMatrix4fv: vi.fn(),
    activeTexture: vi.fn(),
    bindTexture: vi.fn(),
    depthMask: vi.fn(),
    drawArrays: vi.fn(),
  };
  return { gl, createdPrograms };
}

describe('Skybox custom textures and PXSL shaders', () => {
  it('exports all 6 built-in skybox presets', () => {
    expect(SKYBOX_PRESETS.length).toBe(6);
    expect(SKYBOX_PRESETS.map(p => p.id)).toContain('cosmic');
    expect(SKYBOX_PRESETS.map(p => p.id)).toContain('morning');
  });

  it('compiles a custom .pxsl skybox shader via PXSLTranspiler', () => {
    const { gl } = createMockGl();
    const manager = new SkyboxManager({ engine: { gl } });
    const pxsl = `@shader "CustomSky"

@vertex {
  main {
    vTexCoord = aTextureCoord;
    gl_Position = vec4(aVertexPosition, 1.0);
  }
}

@fragment {
  uniform uTime: float;
  main {
    gl_FragColor = vec4(vTexCoord, 0.5 + 0.5 * sin(uTime), 1.0);
  }
}`;
    manager.setCustomSkyboxPxsl(pxsl, 'shaders/custom_sky.pxsl');
    expect(manager.activeShader).toBe('shaders/custom_sky.pxsl');
    expect(manager.shaderProgram).toBeTruthy();
  });

  it('routes skyboxTexture and custom .pxsl paths in applyZoneSkybox', async () => {
    const fakeManager = {
      setSkyboxTexture: vi.fn(async () => true),
      setSkyboxShader: vi.fn(async () => true),
      setSkyboxParams: vi.fn(),
    };

    await applyZoneSkybox(fakeManager, {
      skyboxTexture: 'images/sunset_panorama.png',
      skyboxParams: { timeScale: 0.5, tint: [1, 0.9, 0.8] },
    });
    expect(fakeManager.setSkyboxTexture).toHaveBeenCalledWith('images/sunset_panorama.png');
    expect(fakeManager.setSkyboxParams).toHaveBeenCalledWith({
      timeScale: 0.5,
      tint: [1, 0.9, 0.8],
    });

    await applyZoneSkybox(fakeManager, {
      skyboxShader: 'shaders/aurora.pxsl',
    });
    expect(fakeManager.setSkyboxShader).toHaveBeenCalledWith('shaders/aurora.pxsl');
  });

  it('infers scalar float types for sunDisc/stars/dither and injects bayer4 before dither', async () => {
    const { PXSLTranspiler } = await import('../src/engine/shaders/pxsl/index.js');
    const skyPxsl = `@shader "cosmic_custom"

@vertex
input position: vec3
input uv: vec2
uniform modelMatrix: mat4
uniform viewMatrix: mat4
uniform projectionMatrix: mat4
output vUV: vec2

main {
  vUV = uv
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
}

@fragment
input vUV: vec2
uniform time: float
uniform tint: vec3
output fragColor: vec4

main {
  let dir = normalize(vec3(vUV.x * 2.0 - 1.0, vUV.y * 2.0 - 1.0, 1.0))
  let sky = skyGradient(vec3(0.95, 0.55, 0.35), vec3(0.10, 0.16, 0.38), vUV.y)
  let starField = vec3(stars(dir, 90.0)) * (1.0 - vUV.y)
  let sun = sunDisc(dir, normalize(vec3(0.25, 0.35, 1.0)), 0.05, 0.22)
  let d = dither(sun, vUV * 64.0)
  let color = (sky + starField + vec3(1.0, 0.9, 0.6) * d) * tint
  fragColor = vec4(color, 1.0)
}`;
    const { fs } = PXSLTranspiler.transpile(skyPxsl);
    expect(fs).toMatch(/float sun = pxsl_sunDisc\(/);
    expect(fs).toMatch(/vec3 starField = vec3/);
    expect(fs).toMatch(/float d = pxsl_dither\(/);
    expect(fs).toContain('float pxsl_bayer4(');
    expect(fs.indexOf('float pxsl_bayer4(')).toBeLessThan(fs.indexOf('float pxsl_dither('));
    expect(fs).not.toContain('m[y * 4 + x]');
  });
});
