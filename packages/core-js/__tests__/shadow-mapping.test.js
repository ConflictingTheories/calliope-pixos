import { describe, it, expect, vi } from 'vitest';
import ShadowManager, {
  SHADOW_TEXTURE_UNIT,
  createOrthoMatrix,
} from '../src/engine/core/render/lighting/ShadowManager.js';
import PixelVfxShadowRenderer from '../src/engine/core/render/effects/PixelVfxShadowRenderer.js';
import LightManager from '../src/engine/core/render/lighting/LightManager.js';
import vsSource from '../src/engine/shaders/vs.js';
import fsSource from '../src/engine/shaders/fs.js';
import shadowVsSource from '../src/engine/shaders/shadow/vs.js';
import shadowFsSource from '../src/engine/shaders/shadow/fs.js';
import shadowInit from '../src/engine/shaders/shadow/init.js';
import { computeTriangleNormals } from '../src/engine/core/scene/zone/ZoneMeshBuilder.js';
import { applyAtmosphere, drawZone } from '../src/engine/core/scene/zone/ZoneRenderer.js';
import Sprite from '../src/engine/core/scene/Sprite.js';
import ModelObject from '../src/engine/core/resource/ModelObject.js';
import World from '../src/engine/core/scene/World.js';
import { create as createMat4 } from '../src/engine/utils/math/matrix4.js';
import { Vector } from '../src/engine/utils/math/vector.js';

function createMockGL({ fboStatus = 36053 } = {}) {
  return {
    canvas: { width: 800, height: 600, clientWidth: 800, clientHeight: 600 },
    FRAMEBUFFER: 36160,
    FRAMEBUFFER_COMPLETE: 36053,
    DEPTH_ATTACHMENT: 36096,
    DEPTH_COMPONENT24: 33190,
    DEPTH_COMPONENT: 6402,
    UNSIGNED_INT: 5125,
    UNSIGNED_SHORT: 5123,
    UNSIGNED_BYTE: 5121,
    RGBA: 6408,
    TEXTURE_2D: 3553,
    TEXTURE0: 33984,
    TEXTURE1: 33985,
    TEXTURE2: 33986,
    TEXTURE_MIN_FILTER: 10241,
    TEXTURE_MAG_FILTER: 10240,
    TEXTURE_WRAP_S: 10242,
    TEXTURE_WRAP_T: 10243,
    NEAREST: 9728,
    CLAMP_TO_EDGE: 33071,
    DEPTH_TEST: 2929,
    DEPTH_BUFFER_BIT: 256,
    BLEND: 3042,
    CULL_FACE: 2884,
    POLYGON_OFFSET_FILL: 32823,
    LEQUAL: 515,
    GREATER: 516,
    NONE: 0,
    TRIANGLES: 4,
    ARRAY_BUFFER: 34962,
    ELEMENT_ARRAY_BUFFER: 34963,
    STATIC_DRAW: 35044,
    FLOAT: 5126,
    MAX_TEXTURE_SIZE: 3379,
    createFramebuffer: vi.fn(() => ({ _id: 'fbo' })),
    deleteFramebuffer: vi.fn(),
    bindFramebuffer: vi.fn(),
    framebufferTexture2D: vi.fn(),
    checkFramebufferStatus: vi.fn(() => fboStatus),
    createTexture: vi.fn(() => ({ _id: 'tex' })),
    deleteTexture: vi.fn(),
    bindTexture: vi.fn(),
    texImage2D: vi.fn(),
    texParameteri: vi.fn(),
    activeTexture: vi.fn(),
    drawBuffers: vi.fn(),
    readBuffer: vi.fn(),
    viewport: vi.fn(),
    colorMask: vi.fn(),
    enable: vi.fn(),
    disable: vi.fn(),
    depthFunc: vi.fn(),
    depthMask: vi.fn(),
    polygonOffset: vi.fn(),
    clearDepth: vi.fn(),
    clear: vi.fn(),
    useProgram: vi.fn(),
    getParameter: vi.fn(() => 4096),
    getAttribLocation: vi.fn((_p, name) => (name === 'aVertexPosition' ? 0 : 1)),
    getUniformLocation: vi.fn((_p, name) => ({ name })),
    uniform1f: vi.fn(),
    uniform1i: vi.fn(),
    uniform2f: vi.fn(),
    uniform3fv: vi.fn(),
    uniform4fv: vi.fn(),
    uniformMatrix4fv: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    disableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    vertexAttrib3f: vi.fn(),
    vertexAttrib1f: vi.fn(),
    createVertexArray: vi.fn(() => ({})),
    bindVertexArray: vi.fn(),
    deleteVertexArray: vi.fn(),
    createBuffer: vi.fn(() => ({})),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    drawArrays: vi.fn(),
    drawElements: vi.fn(),
  };
}

function createMockRenderManager(gl, { zone = null } = {}) {
  const shadowProg = {
    aVertexPosition: 0,
    aTextureCoord: 1,
    setMatrixUniforms: vi.fn(),
  };
  const mainProg = {
    aVertexPosition: 0,
    aTextureCoord: 1,
    aVertexNormal: 2,
    aVertexAO: 3,
    aVertexEmissive: 4,
    uShadowsEnabled: { name: 'uShadowsEnabled' },
    uReceiveShadow: { name: 'uReceiveShadow' },
    uShadowMap: { name: 'uShadowMap' },
    uLightSpaceMatrix: { name: 'uLightSpaceMatrix' },
    uShadowBias: { name: 'uShadowBias' },
    uShadowNormalBias: { name: 'uShadowNormalBias' },
    uShadowBillboardOffset: { name: 'uShadowBillboardOffset' },
    uShadowStrength: { name: 'uShadowStrength' },
    uShadowAmbientOcclusion: { name: 'uShadowAmbientOcclusion' },
    uShadowSoftness: { name: 'uShadowSoftness' },
    uShadowTexelSize: { name: 'uShadowTexelSize' },
    uSilhouettePass: { name: 'uSilhouettePass' },
    uSilhouetteColor: { name: 'uSilhouetteColor' },
    uDiffuse: { name: 'uDiffuse' },
    uSpecular: { name: 'uSpecular' },
    uSpecularExponent: { name: 'uSpecularExponent' },
    useDiffuse: { name: 'useDiffuse' },
    setMatrixUniforms: vi.fn(),
  };
  const engine = {
    gl,
    frameCount: 1,
    spritz: { world: { currentZone: zone } },
    allocateObjId: () => 1,
  };
  const rm = {
    engine,
    uModelMat: createMat4(),
    uProjMat: createMat4(),
    scale: new Vector(1, 1, 1),
    isPickerPass: false,
    isShadowPass: false,
    debug: { tilesDrawn: 0, spritesDrawn: 0, objectsDrawn: 0 },
    stats: { trackTexture: vi.fn() },
    atmosphere: {
      sunDirection: [0.45, -0.55, 0.72],
      sunColor: [1.0, 0.96, 0.88],
      sunIntensity: 0.65,
    },
    camera: {
      cameraDir: 'N',
      cameraAngle: 0,
      cameraVector: new Vector(0, 0, 1),
      cameraPosition: new Vector(10, 10, 12),
      uViewMat: createMat4(),
      setCamera: vi.fn(),
      getEffectiveYawDeg: () => 45,
    },
    lightManager: {
      updateLight: vi.fn(),
    },
    shaderProgram: mainProg,
    effectPrograms: {
      shadow: shadowProg,
      picker: { aVertexPosition: 0, aTextureCoord: 1, setMatrixUniforms: vi.fn() },
    },
    resetVertexAttribArrays: vi.fn(),
    mvPushMatrix: vi.fn(),
    mvPopMatrix: vi.fn(),
    bindBuffer: vi.fn(),
    createBuffer: vi.fn((data, _usage, itemSize) => ({
      numItems: Math.floor((data?.length || 0) / (itemSize || 1)),
    })),
    updateBuffer: vi.fn(),
  };
  engine.renderManager = rm;
  rm.shadowManager = new ShadowManager(rm);
  return { gl, engine, rm, shadowProg, mainProg };
}

describe('Shadow Mapping Pipeline', () => {
  describe('createOrthoMatrix', () => {
    it('maps orthographic frustum corners into WebGL NDC [-1, 1]^3', () => {
      const m = createOrthoMatrix(-10, 10, -20, 20, 1, 101);
      const transform = (x, y, z) => [
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      ];
      const nearCenter = transform(0, 0, -1);
      const farCenter = transform(0, 0, -101);
      const topRight = transform(10, 20, -51);
      expect(nearCenter[2]).toBeCloseTo(-1, 5);
      expect(farCenter[2]).toBeCloseTo(1, 5);
      expect(topRight[0]).toBeCloseTo(1, 5);
      expect(topRight[1]).toBeCloseTo(1, 5);
      expect(topRight[2]).toBeCloseTo(0, 5);
    });
  });

  describe('ShadowManager lifecycle & pass state', () => {
    it('initializes depth-only WebGL2 FBO and binds DEPTH_COMPONENT24 texture', () => {
      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      const ok = rm.shadowManager.init();
      expect(ok).toBe(true);
      expect(rm.shadowManager.supported).toBe(true);
      expect(gl.texImage2D).toHaveBeenCalledWith(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        2048,
        2048,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null
      );
      expect(gl.drawBuffers).toHaveBeenCalledWith([gl.NONE]);
      expect(gl.readBuffer).toHaveBeenCalledWith(gl.NONE);
    });

    it('gracefully disables shadows when FBO is incomplete', () => {
      const gl = createMockGL({ fboStatus: 36054 });
      const { rm } = createMockRenderManager(gl);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const ok = rm.shadowManager.init();
      warnSpy.mockRestore();
      expect(ok).toBe(false);
      expect(rm.shadowManager.supported).toBe(false);
      expect(rm.shadowManager.isActive()).toBe(false);
    });

    it('respects sun intensity and elevation thresholds in isActive()', () => {
      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      rm.shadowManager.init();
      expect(rm.shadowManager.isActive()).toBe(true);

      // Dark cave with no sun
      rm.atmosphere.sunIntensity = 0.0;
      expect(rm.shadowManager.isActive()).toBe(false);

      // Sun below horizon
      rm.atmosphere.sunIntensity = 0.5;
      rm.atmosphere.sunDirection = [1, 0, -0.2];
      expect(rm.shadowManager.isActive()).toBe(false);

      // Sun restored
      rm.atmosphere.sunDirection = [0.45, -0.55, 0.72];
      expect(rm.shadowManager.isActive()).toBe(true);

      // Explicitly disabled
      rm.shadowManager.setEnabled(false);
      expect(rm.shadowManager.isActive()).toBe(false);
    });

    it('transitions GL state cleanly in beginShadowPass / endShadowPass and binds TEXTURE2 in main pass', () => {
      const gl = createMockGL();
      const { rm, shadowProg, mainProg } = createMockRenderManager(gl, {
        zone: { bounds: [0, 0], size: [16, 16] },
      });
      rm.shadowManager.init();

      const started = rm.shadowManager.beginShadowPass();
      expect(started).toBe(true);
      expect(rm.isShadowPass).toBe(true);
      expect(gl.bindFramebuffer).toHaveBeenCalledWith(gl.FRAMEBUFFER, rm.shadowManager.shadowFBO);
      expect(gl.viewport).toHaveBeenCalledWith(0, 0, 2048, 2048);
      expect(gl.colorMask).toHaveBeenCalledWith(false, false, false, false);
      expect(gl.enable).toHaveBeenCalledWith(gl.POLYGON_OFFSET_FILL);
      expect(gl.useProgram).toHaveBeenCalledWith(shadowProg);

      rm.shadowManager.endShadowPass();
      expect(rm.isShadowPass).toBe(false);
      expect(gl.disable).toHaveBeenCalledWith(gl.POLYGON_OFFSET_FILL);
      expect(gl.colorMask).toHaveBeenCalledWith(true, true, true, true);
      expect(gl.bindFramebuffer).toHaveBeenCalledWith(gl.FRAMEBUFFER, null);
      expect(gl.viewport).toHaveBeenCalledWith(0, 0, 800, 600);

      rm.shadowManager.bindForMainPass(mainProg);
      expect(gl.activeTexture).toHaveBeenCalledWith(gl.TEXTURE0 + SHADOW_TEXTURE_UNIT);
      expect(gl.bindTexture).toHaveBeenCalledWith(gl.TEXTURE_2D, rm.shadowManager.shadowTexture);
      expect(gl.uniform1i).toHaveBeenCalledWith(mainProg.uShadowMap, SHADOW_TEXTURE_UNIT);
      expect(gl.activeTexture).toHaveBeenLastCalledWith(gl.TEXTURE0);
      expect(gl.uniform1f).toHaveBeenCalledWith(mainProg.uShadowsEnabled, 1.0);
      expect(gl.uniformMatrix4fv).toHaveBeenCalledWith(
        mainProg.uLightSpaceMatrix,
        false,
        rm.shadowManager.lightSpaceMatrix
      );
    });

    it('computes billboard light-facing yaw perpendicular to horizontal sun vector', () => {
      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      rm.shadowManager.init();

      rm.atmosphere.sunDirection = [1, 0, 1];
      rm.shadowManager.computeLightSpaceMatrix();
      expect(rm.shadowManager.getLightYawDeg(0)).toBeCloseTo(90, 3);

      rm.atmosphere.sunDirection = [0, 1, 1];
      rm.shadowManager.computeLightSpaceMatrix();
      expect(rm.shadowManager.getLightYawDeg(0)).toBeCloseTo(0, 3);

      // Directly overhead sun falls back to camera yaw
      rm.atmosphere.sunDirection = [0, 0, 1];
      rm.shadowManager.computeLightSpaceMatrix();
      expect(rm.shadowManager.getLightYawDeg(37)).toBe(37);
    });

    it('disposes FBO and depth texture cleanly', () => {
      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      rm.shadowManager.init();
      const fbo = rm.shadowManager.shadowFBO;
      const tex = rm.shadowManager.shadowTexture;
      rm.shadowManager.dispose();
      expect(gl.deleteFramebuffer).toHaveBeenCalledWith(fbo);
      expect(gl.deleteTexture).toHaveBeenCalledWith(tex);
      expect(rm.shadowManager.shadowFBO).toBeNull();
      expect(rm.shadowManager.shadowTexture).toBeNull();
      expect(rm.shadowManager.initialized).toBe(false);
    });
  });

  describe('Shader contracts', () => {
    it('main fragment shader defines shadow sampling with billboard offset, normal bias, and 3x3 PCF', () => {
      const src = fsSource();
      expect(src).toContain('uniform sampler2D uShadowMap;');
      expect(src).toContain('uniform mat4 uLightSpaceMatrix;');
      expect(src).toContain('uniform float uShadowsEnabled;');
      expect(src).toContain('uniform float uReceiveShadow;');
      expect(src).toContain('uniform float uShadowBillboardOffset;');
      expect(src).toContain('uniform float uShadowNormalBias;');
      expect(src).toContain('float calculateShadow(vec3 normal, vec3 sunDir)');
      expect(src).toContain('sunCol * (sunCos * sunStrength * shadowFactor)');
    });

    it('shadow depth shaders project into light space and alpha-cutout textured casters', () => {
      const vs = shadowVsSource();
      const fs = shadowFsSource();
      expect(vs).toContain('uLightSpaceMatrix * uModelMatrix * vec4(scaledPosition, 1.0)');
      expect(fs).toContain('if (texel.a < uAlphaCutoff) discard;');

      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      const prog = {};
      shadowInit.call(rm, prog);
      expect(typeof prog.setMatrixUniforms).toBe('function');
      prog.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.2 });
      expect(gl.uniform1f).toHaveBeenCalledWith(prog.useSampler, 1.0);
      expect(gl.uniform1f).toHaveBeenCalledWith(prog.alphaCutoff, 0.2);
    });
  });

  describe('Scene renderables integration', () => {
    it('ZoneRenderer.applyAtmosphere forwards atmosphere.shadows to ShadowManager', () => {
      const gl = createMockGL();
      const { engine, rm } = createMockRenderManager(gl);
      rm.shadowManager.init();
      const zone = {
        engine,
        atmosphere: {
          sunDirection: [0.3, -0.6, 0.8],
          sunIntensity: 0.7,
          shadows: { enabled: true, strength: 0.8, softness: 1.5, bias: 0.002 },
        },
      };
      applyAtmosphere(zone);
      expect(rm.shadowManager.config.strength).toBe(0.8);
      expect(rm.shadowManager.config.softness).toBe(1.5);
      expect(rm.shadowManager.config.bias).toBe(0.002);

      applyAtmosphere(zone, { shadows: false });
      expect(rm.shadowManager.config.enabled).toBe(false);
    });

    it('ZoneRenderer.drawZone renders chunked terrain, objects, and sprites with shadow shader during shadow pass', () => {
      const gl = createMockGL();
      const { engine, rm, shadowProg, mainProg } = createMockRenderManager(gl);
      rm.shadowManager.init();
      rm.isShadowPass = true;

      const objDraw = vi.fn();
      const spriteDraw = vi.fn();
      const zone = {
        loaded: true,
        engine,
        size: [16, 16],
        bounds: [0, 0],
        tileset: { texture: { attach: vi.fn() } },
        chunks: [{ vPos: { numItems: 36 }, vTex: { numItems: 36 }, numItems: 36 }],
        objectList: [{ pos: { y: 2 }, draw: objDraw }],
        spriteList: [{ pos: { y: 3 }, draw: spriteDraw }],
        tileOverlay: { syncToGL: vi.fn() },
      };

      drawZone(zone);

      expect(shadowProg.setMatrixUniforms).toHaveBeenCalledWith({
        sampler: 1.0,
        alphaCutoff: 0.15,
      });
      expect(mainProg.setMatrixUniforms).not.toHaveBeenCalled();
      expect(zone.tileOverlay.syncToGL).not.toHaveBeenCalled();
      expect(gl.drawArrays).toHaveBeenCalledWith(gl.TRIANGLES, 0, 36);
      expect(objDraw).toHaveBeenCalledTimes(1);
      expect(spriteDraw).toHaveBeenCalledTimes(1);
      expect(rm.debug.tilesDrawn).toBe(0);
    });

    it('Sprite.draw casts alpha-tested shadows using light-facing billboard orientation and skips silhouette/speech', () => {
      const gl = createMockGL();
      const { engine, rm, shadowProg, mainProg } = createMockRenderManager(gl);
      rm.shadowManager.init();
      const yawSpy = vi.spyOn(rm.shadowManager, 'getLightYawDeg').mockReturnValue(90);

      const sprite = new Sprite(engine);
      sprite.loaded = true;
      sprite.visible = true;
      sprite.fixed = false;
      sprite.enableSpeech = true;
      sprite.showOccludedSilhouette = true;
      sprite.vertexPosBuf = { numItems: 6 };
      sprite.vertexTexBuf = { numItems: 6 };
      sprite.speechVerBuf = { numItems: 6 };
      sprite.speechTexBuf = { numItems: 6 };
      sprite.texture = { attach: vi.fn() };
      sprite.speech = { attach: vi.fn() };
      sprite._lastCameraDir = 'N';

      rm.isShadowPass = true;
      sprite.draw();

      expect(yawSpy).toHaveBeenCalled();
      expect(sprite.texture.attach).toHaveBeenCalledTimes(1);
      expect(shadowProg.setMatrixUniforms).toHaveBeenCalledWith({
        sampler: 1.0,
        alphaCutoff: 0.15,
      });
      expect(mainProg.setMatrixUniforms).not.toHaveBeenCalled();
      expect(sprite.speech.attach).not.toHaveBeenCalled();
      expect(gl.drawArrays).toHaveBeenCalledTimes(1);
      expect(rm.debug.spritesDrawn).toBe(0);

      // Opt-out via castShadow = false
      gl.drawArrays.mockClear();
      sprite.castShadow = false;
      sprite.draw();
      expect(gl.drawArrays).not.toHaveBeenCalled();
    });

    it('ModelObject.draw renders 3D GLTF and OBJ meshes through shadow shader during shadow pass', () => {
      const gl = createMockGL();
      const { engine, rm, shadowProg, mainProg } = createMockRenderManager(gl);
      rm.shadowManager.init();
      rm.isShadowPass = true;

      // GLTF model
      const gltfObj = new ModelObject(engine);
      gltfObj.loaded = true;
      gltfObj.isGLTF = true;
      gltfObj.gltfMeshes = [
        {
          positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
          indices: [0, 1, 2],
        },
      ];
      gltfObj.draw();
      expect(shadowProg.setMatrixUniforms).toHaveBeenCalledWith({
        scale: gltfObj.scale,
        sampler: 0.0,
      });
      expect(mainProg.setMatrixUniforms).not.toHaveBeenCalled();
      expect(gl.drawElements).toHaveBeenCalledTimes(1);
      expect(rm.debug.objectsDrawn).toBe(0);

      // Plain OBJ model
      shadowProg.setMatrixUniforms.mockClear();
      gl.drawElements.mockClear();
      const plainObj = new ModelObject(engine);
      plainObj.loaded = true;
      plainObj.mesh = {
        textures: [],
        vao: {},
        indexBuffer: { numItems: 3 },
      };
      plainObj.draw();
      expect(shadowProg.setMatrixUniforms).toHaveBeenCalledWith({
        scale: plainObj.scale,
        sampler: 0.0,
      });
      expect(gl.drawElements).toHaveBeenCalledTimes(1);

      // Opt-out via castShadow = false
      gl.drawElements.mockClear();
      plainObj.castShadow = false;
      plainObj.draw();
      expect(gl.drawElements).not.toHaveBeenCalled();
    });

    it('World.draw skips camera frustum culling during shadow pass so off-screen geometry casts shadows', () => {
      const gl = createMockGL();
      const { engine, rm } = createMockRenderManager(gl);
      const isZoneVisible = vi.fn(() => false);
      rm.frustumCuller = { update: vi.fn(), isZoneVisible };

      const world = new World({ engine }, 'test-world');
      const zoneDraw = vi.fn();
      world.zoneDict['z1'] = { id: 'z1', loaded: true, _active: true, draw: zoneDraw };

      // Main pass: culled because isZoneVisible returns false
      rm.isShadowPass = false;
      world.draw();
      expect(isZoneVisible).toHaveBeenCalledTimes(1);
      expect(zoneDraw).not.toHaveBeenCalled();

      // Shadow pass: bypasses camera frustum culling so off-screen casters still draw
      rm.isShadowPass = true;
      world.draw();
      expect(zoneDraw).toHaveBeenCalledTimes(1);
    });
  });

  describe('Lighting Surface Fairness & Calibration', () => {
    it('computeTriangleNormals orients CW FLAT floor tiles upward (+Z) and legacy outer walls outward', () => {
      // CW-wound FLAT tile in [0..1]x[0..1] at z=0 (matches geometry.json FLAT)
      const flatVerts = [0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0];
      const flatNormals = computeTriangleNormals(flatVerts, [0, 0]);
      for (let i = 0; i < flatNormals.length; i += 3) {
        expect(flatNormals[i]).toBeCloseTo(0, 5);
        expect(flatNormals[i + 1]).toBeCloseTo(0, 5);
        expect(flatNormals[i + 2]).toBeCloseTo(1, 5);
      }

      // Legacy WALL_T on y=0 boundary whose raw cross product points inward (+Y)
      const wallTVerts = [0, 0, 0, 1, 0, 0, 1, 0, 1];
      const wallTNormals = computeTriangleNormals(wallTVerts, [0, 0]);
      expect(wallTNormals[1]).toBeCloseTo(-1, 5);

      // Legacy WALL_R on x=1 boundary whose raw cross product points inward (-X)
      const wallRVerts = [1, 0, 0, 1, 0, 1, 1, 1, 1];
      const wallRNormals = computeTriangleNormals(wallRVerts, [0, 0]);
      expect(wallRNormals[0]).toBeCloseTo(1, 5);
    });

    it('vertex & fragment shaders enforce uniform surface lighting, inverse-scale normals, and physical scatter', () => {
      const vs = vsSource();
      const fs = fsSource();

      // Non-uniform u_scale inverse-transpose normal correction
      expect(vs).toContain('safeScale');
      expect(vs).toContain('aVertexNormal / safeScale');

      // No artificial normal.z < 0.5 discontinuity
      expect(fs).not.toContain('if (normal.z < 0.5)');
      // Unlit mode for Pixel VFX ground shadows
      expect(fs).toContain('uniform float uUnlit;');
      // Blinn-Phong specular gated by ndotl > 0.0 and excluded on billboards
      expect(fs).toContain('if (ndotl > 0.0 && uIsBillboard < 0.5)');
      // HDR physically-attenuated volumetric scatter
      expect(fs).toContain('vec3 computeVolumetricScatter(vec3 to_camera)');
      // Attenuation avoids double-adding 1.0 + kc
      expect(fs).toContain('max(1.0, light.attenuation.x)');
    });

    it('LightManager uses calibrated non-explosive default attenuation and scattering', () => {
      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      const lm = new LightManager(rm);
      lm.addLight('torch', [2, 3, 1], [1.0, 0.8, 0.5]);
      const light = lm.lights['torch'];
      expect(light.attenuation).toEqual([1.0, 0.25, 0.12]);
      expect(light.scatteringCoefficients).toEqual([0.06, 0.05, 0.04]);
      expect(light.direction).toEqual([0.0, 0.0, -1.0]);
    });
  });

  describe('Sprite Shadow Modes (directional vs pixel-vfx)', () => {
    it('ShadowManager toggles between directional and pixel-vfx sprite shadow modes cleanly', () => {
      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      rm.shadowManager.init();

      // Default mode is directional
      expect(rm.shadowManager.getSpriteShadowMode()).toBe('directional');
      expect(rm.shadowManager.shouldSpritesCastDepthShadow()).toBe(true);
      expect(rm.shadowManager.isPixelVfxSpriteShadowActive()).toBe(false);

      // Switch to pixel-vfx
      rm.shadowManager.configure({
        spriteShadowMode: 'pixel-vfx',
        pixelVfx: { resolution: 24, dither: true, pulse: true, maxStretch: 2.0 },
      });
      expect(rm.shadowManager.getSpriteShadowMode()).toBe('pixel-vfx');
      expect(rm.shadowManager.shouldSpritesCastDepthShadow()).toBe(false);
      expect(rm.shadowManager.isPixelVfxSpriteShadowActive()).toBe(true);
      expect(rm.shadowManager.config.pixelVfx.resolution).toBe(24);
      expect(rm.shadowManager.config.pixelVfx.maxStretch).toBe(2.0);

      // Disabling shadows disables pixel-vfx shadows too
      rm.shadowManager.setEnabled(false);
      expect(rm.shadowManager.isPixelVfxSpriteShadowActive()).toBe(false);
    });

    it('PixelVfxShadowRenderer rasterizes Bayer-dithered pixel shadows that react to sun & height', () => {
      const gl = createMockGL();
      const { rm } = createMockRenderManager(gl);
      const renderer = new PixelVfxShadowRenderer(rm.shadowManager);

      const countLitPixels = frame => {
        let count = 0;
        for (let i = 0; i < frame.color.length; i++) {
          if (frame.color[i] >>> 24 > 0) count++;
        }
        return count;
      };

      const groundFrame = renderer.rasterizeShadowFrame({
        sunDir: [0.6, -0.4, 0.7],
        heightAboveGround: 0,
        strength: 0.7,
        dither: true,
      });
      const groundPixels = countLitPixels(groundFrame);
      expect(groundPixels).toBeGreaterThan(20);
      expect(groundPixels).toBeLessThan(32 * 32);

      // Higher sprite above ground should shrink its pixel shadow footprint
      const airborneFrame = renderer.rasterizeShadowFrame({
        sunDir: [0.6, -0.4, 0.7],
        heightAboveGround: 2.5,
        strength: 0.7,
        dither: true,
      });
      const airbornePixels = countLitPixels(airborneFrame);
      expect(airbornePixels).toBeGreaterThan(0);
      expect(airbornePixels).toBeLessThan(groundPixels);
    });

    it('Sprite.draw routes to PixelVfxShadowRenderer in pixel-vfx mode, uses local normal, and restores normal', () => {
      const gl = createMockGL();
      const { engine, rm, shadowProg, mainProg } = createMockRenderManager(gl);
      rm.shadowManager.init();
      rm.shadowManager.configure({ spriteShadowMode: 'pixel-vfx' });

      const sprite = new Sprite(engine);
      sprite.loaded = true;
      sprite.visible = true;
      sprite.fixed = false;
      sprite.showOccludedSilhouette = false;
      sprite.pos = new Vector(4, 5, 1);
      sprite.vertexPosBuf = { numItems: 6 };
      sprite.vertexTexBuf = { numItems: 6 };
      sprite.texture = { attach: vi.fn() };
      sprite._lastCameraDir = 'N';

      // 1. Depth shadow pass should skip sprite in pixel-vfx mode
      rm.isShadowPass = true;
      sprite.draw();
      expect(shadowProg.setMatrixUniforms).not.toHaveBeenCalled();
      expect(gl.drawArrays).not.toHaveBeenCalled();

      // 2. Main pass should draw Pixel VFX shadow (unlit: true) AND sprite (local normal + restore)
      rm.isShadowPass = false;
      sprite.draw();

      const calls = mainProg.setMatrixUniforms.mock.calls.map(c => c[0]);
      expect(calls.some(arg => arg.unlit === true && arg.receiveShadow === false)).toBe(true);
      expect(calls.some(arg => arg.isBillboard === true && arg.rimLightStrength === 0.25)).toBe(
        true
      );
      expect(gl.vertexAttrib3f).toHaveBeenCalledWith(mainProg.aVertexNormal, 0.0, -0.944, 0.33);
      expect(gl.vertexAttrib3f).toHaveBeenLastCalledWith(mainProg.aVertexNormal, 0.0, 0.0, 1.0);
    });

    it('centers billboard sprite quads around x = 0 so camera and shadow passes share the exact tile-center pivot', () => {
      const gl = createMockGL();
      const { engine, rm } = createMockRenderManager(gl);
      const sprite = new Sprite(engine);
      sprite.tileSize = [32, 48];
      sprite.worldSize = [1.8, 2.2];
      sprite.pos = new Vector(5, 7, 1);
      sprite.zone = {
        tileset: {
          tileSize: 32,
          runWhenLoaded: vi.fn(),
        },
      };

      let createdVerts = null;
      rm.createBuffer = vi.fn((data, _usage, itemSize) => {
        createdVerts = Array.from(data);
        return { numItems: Math.floor(data.length / itemSize) };
      });

      sprite.onTilesetDefinitionLoaded();
      expect(createdVerts).toBeTruthy();

      // Extract all X coordinates — must be symmetric [-0.9, +0.9] around 0
      const xs = [];
      for (let i = 0; i < createdVerts.length; i += 3) xs.push(createdVerts[i]);
      expect(Math.min(...xs)).toBeCloseTo(-0.9, 5);
      expect(Math.max(...xs)).toBeCloseTo(0.9, 5);

      // Visual center must remain invariant at tile center (5.5, 7.5, 2.1) across any yaw
      expect(sprite.getVisualCenterWorldPos(0)).toEqual([5.5, 7.5, 2.1]);
      expect(sprite.getVisualCenterWorldPos(90)).toEqual([5.5, 7.5, 2.1]);
      expect(sprite.getVisualCenterWorldPos(215)).toEqual([5.5, 7.5, 2.1]);
    });

    it('keeps billboard main pass and directional shadow pass ground-locked across all camera angles with drawOffset', () => {
      const gl = createMockGL();
      const { engine, rm, shadowProg, mainProg } = createMockRenderManager(gl);
      rm.shadowManager.init();
      rm.atmosphere.sunDirection = [0.45, -0.55, 0.72];
      rm.shadowManager.computeLightSpaceMatrix();

      // Track the actual model matrix snapshots captured on draw calls
      const stack = [];
      rm.mvPushMatrix = vi.fn(() => stack.push(new Float32Array(rm.uModelMat)));
      rm.mvPopMatrix = vi.fn(() => {
        const prev = stack.pop();
        if (prev) rm.uModelMat.set(prev);
      });

      const sprite = new Sprite(engine);
      sprite.loaded = true;
      sprite.visible = true;
      sprite.fixed = false;
      sprite.showOccludedSilhouette = false;
      sprite.pos = new Vector(6, 4, 1);
      sprite.drawOffset = new Vector(-0.25, -0.15, 0);
      sprite.vertexPosBuf = { numItems: 6 };
      sprite.vertexTexBuf = { numItems: 6 };
      sprite.texture = { attach: vi.fn() };
      sprite._lastCameraDir = 'N';

      const expectedAnchor = [6.25, 4.35, 1];
      let capturedMainOrigin = null;
      let capturedShadowOrigin = null;

      mainProg.setMatrixUniforms = vi.fn(() => {
        // Local (0,0,0) transformed by column-major uModelMat is the translation column [12, 13, 14]
        capturedMainOrigin = [rm.uModelMat[12], rm.uModelMat[13], rm.uModelMat[14]];
      });
      shadowProg.setMatrixUniforms = vi.fn(() => {
        capturedShadowOrigin = [rm.uModelMat[12], rm.uModelMat[13], rm.uModelMat[14]];
      });

      for (const camYaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
        rm.camera.getEffectiveYawDeg = () => camYaw;

        rm.uModelMat = createMat4();
        rm.isShadowPass = false;
        sprite.draw();

        rm.uModelMat = createMat4();
        rm.isShadowPass = true;
        sprite.draw();

        for (let i = 0; i < 3; i++) {
          expect(capturedMainOrigin[i]).toBeCloseTo(expectedAnchor[i], 5);
          expect(capturedShadowOrigin[i]).toBeCloseTo(expectedAnchor[i], 5);
          expect(capturedMainOrigin[i]).toBeCloseTo(capturedShadowOrigin[i], 5);
        }
      }
    });

    it('honors sprite anchor vertical padding so feet sit flush at z = 0 and aligns pixel-VFX shadows with drawOffset', () => {
      const gl = createMockGL();
      const { engine, rm, mainProg } = createMockRenderManager(gl);
      rm.shadowManager.init();
      rm.shadowManager.configure({ spriteShadowMode: 'pixel-vfx' });
      rm.atmosphere.sunDirection = [0, 0, 1]; // Overhead sun -> zero horizontal cast offset

      const stack = [];
      rm.mvPushMatrix = vi.fn(() => stack.push(new Float32Array(rm.uModelMat)));
      rm.mvPopMatrix = vi.fn(() => {
        const prev = stack.pop();
        if (prev) rm.uModelMat.set(prev);
      });

      const sprite = new Sprite(engine);
      sprite.tileSize = [64, 64];
      sprite.worldSize = [1.5, 2.0];
      sprite.anchor = [0.5, 0.92];
      sprite.pos = new Vector(3, 5, 1);
      sprite.drawOffset = new Vector(-0.25, -0.15, 0);
      sprite.zone = {
        tileset: { tileSize: 32, runWhenLoaded: vi.fn() },
        getHeight: vi.fn(() => 1),
      };

      let createdVerts = null;
      rm.createBuffer = vi.fn((data, _usage, itemSize) => {
        if (!createdVerts && itemSize === 3) createdVerts = Array.from(data);
        return { numItems: Math.floor(data.length / itemSize) };
      });
      sprite.onTilesetDefinitionLoaded();

      const zs = [];
      for (let i = 2; i < createdVerts.length; i += 3) zs.push(createdVerts[i]);
      expect(Math.min(...zs)).toBeCloseTo(-0.16, 5); // -(1 - 0.92) * 2.0
      expect(Math.max(...zs)).toBeCloseTo(1.84, 5); // 0.92 * 2.0

      // Pixel-VFX shadow must anchor at sprite.getGroundAnchorWorldPos() = [3.25, 5.35, 1]
      sprite.loaded = true;
      sprite.visible = true;
      let shadowPos = null;
      mainProg.setMatrixUniforms = vi.fn(opts => {
        if (opts?.unlit) {
          shadowPos = [rm.uModelMat[12], rm.uModelMat[13], rm.uModelMat[14]];
        }
      });

      rm.uModelMat = createMat4();
      const drawn = rm.shadowManager.drawPixelVfxSpriteShadow(sprite);
      expect(drawn).toBe(true);
      expect(shadowPos[0]).toBeCloseTo(3.25, 5);
      expect(shadowPos[1]).toBeCloseTo(5.35, 5);
      expect(shadowPos[2]).toBeCloseTo(1.018, 5);
    });

    it('ZoneRenderer.applyAtmosphere merges project manifest.shadows fallback with zone atmosphere.shadows', () => {
      const gl = createMockGL();
      const { engine, rm } = createMockRenderManager(gl);
      rm.shadowManager.init();
      engine.manifest = {
        shadows: {
          enabled: true,
          spriteShadowMode: 'pixel-vfx',
          strength: 0.72,
          pixelVfx: { resolution: 24, dither: true, pulse: false, maxStretch: 1.8 },
        },
      };

      const zone = {
        engine,
        atmosphere: {
          sunDirection: [0.4, -0.5, 0.75],
          sunIntensity: 0.85,
          shadows: { strength: 0.6 },
        },
      };
      applyAtmosphere(zone);
      expect(rm.shadowManager.getSpriteShadowMode()).toBe('pixel-vfx');
      expect(rm.shadowManager.config.strength).toBe(0.6);
      expect(rm.shadowManager.config.pixelVfx.resolution).toBe(24);
      expect(rm.shadowManager.config.pixelVfx.pulse).toBe(false);
    });
  });
});
