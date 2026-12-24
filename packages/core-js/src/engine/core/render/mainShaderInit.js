/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { create3, normalFromMat4 } from '../../utils/math/matrix4.js';
import defaultMainVs from '../../shaders/vs.js';
import defaultMainFs from '../../shaders/fs.js';
import { supportsWebGL2Ubo, createLightUboState } from './lighting/lightUbo.js';
import { createFrameUboState, uploadFrameToUbo } from './lighting/frameUbo.js';

const DEFAULT_ID = new Float32Array([1.0, 0.0, 0.0, 0.0]);
const DEFAULT_COLOR_MULT = new Float32Array([1.0, 1.0, 1.0, 1.0]);
const DEFAULT_SPECULAR = new Float32Array([0.18, 0.18, 0.18]);
const DEFAULT_SILHOUETTE_COLOR = new Float32Array([0.22, 0.52, 0.95, 0.65]);
const DEFAULT_EMISSIVE_COLOR = new Float32Array([0.0, 0.0, 0.0]);
const DEFAULT_AMBIENT = new Float32Array([0.68, 0.72, 0.82]);
const DEFAULT_SUN_DIR = new Float32Array([0.45, -0.55, 0.72]);
const DEFAULT_SUN_COL = new Float32Array([1.0, 0.96, 0.88]);
const DEFAULT_SKY_AMB = new Float32Array([0.68, 0.74, 0.86]);
const DEFAULT_GND_AMB = new Float32Array([0.36, 0.34, 0.42]);
const DEFAULT_FOG_COL = new Float32Array([0.08, 0.06, 0.14]);
const DEFAULT_RIM_COL = new Float32Array([0.85, 0.9, 1.0]);
const DEFAULT_WIND_DIR = [1.0, 0.35];
const _camPosScratch = new Float32Array(3);
const _scaleScratch = new Float32Array(3);

/**
 * Initializes the main 2.5HD shader program for a ShaderManager instance.
 * @param {import('./ShaderManager.js').default} manager
 * @param {{ vs: string, fs: string }} shaderSource
 * @param {Function} linkGlProgram
 * @returns {WebGLProgram}
 */
export function initMainShaderForManager(manager, shaderSource, linkGlProgram) {
  const gl = manager.gl;
  const { vs: vsSource, fs: fsSource } = shaderSource;
  const bindAttribs = [
    [0, 'aVertexPosition'],
    [1, 'aTextureCoord'],
    [2, 'aVertexNormal'],
  ];

  // Upgrade canonical shaders to GLSL ES 3.00 + LightsBlock UBO on WebGL2 contexts
  // with automatic fallback to the supplied GLSL ES 1.00 source.
  const isCanonicalSource =
    !shaderSource.custom &&
    vsSource === defaultMainVs({ glsl300: false }) &&
    fsSource === defaultMainFs({ glsl300: false });
  const tryGlsl300 = isCanonicalSource && supportsWebGL2Ubo(gl);

  let shaderProgram;
  let glsl300Active = false;
  if (tryGlsl300) {
    try {
      shaderProgram = linkGlProgram(
        gl,
        defaultMainVs({ glsl300: true }),
        defaultMainFs({ glsl300: true }),
        { label: 'main', bindAttribs }
      );
      glsl300Active = true;
    } catch {
      shaderProgram = linkGlProgram(gl, vsSource, fsSource, { label: 'main', bindAttribs });
    }
  } else {
    shaderProgram = linkGlProgram(gl, vsSource, fsSource, { label: 'main', bindAttribs });
  }
  shaderProgram.glsl300 = glsl300Active;
  shaderProgram.lightUbo = glsl300Active ? createLightUboState(gl, shaderProgram) : null;
  shaderProgram.frameUbo = glsl300Active ? createFrameUboState(gl, shaderProgram) : null;

  // Get attribute locations
  shaderProgram.aVertexNormal = gl.getAttribLocation(shaderProgram, 'aVertexNormal');
  shaderProgram.aVertexPosition = gl.getAttribLocation(shaderProgram, 'aVertexPosition');
  shaderProgram.aTextureCoord = gl.getAttribLocation(shaderProgram, 'aTextureCoord');
  shaderProgram.aVertexAO = gl.getAttribLocation(shaderProgram, 'aVertexAO');
  shaderProgram.aVertexEmissive = gl.getAttribLocation(shaderProgram, 'aVertexEmissive');
  shaderProgram.aVertexSurface = gl.getAttribLocation(shaderProgram, 'aVertexSurface');
  // Optional per-instance sprite batching attributes (mat4 consumes 4 slots).
  shaderProgram.aInstanceMatrix = gl.getAttribLocation(shaderProgram, 'aInstanceMatrix');
  shaderProgram.aInstanceUV = gl.getAttribLocation(shaderProgram, 'aInstanceUV');

  // Safe constant defaults when a mesh omits optional attributes
  if (shaderProgram.aVertexNormal !== -1) gl.vertexAttrib3f(shaderProgram.aVertexNormal, 0, 0, 1);
  if (shaderProgram.aVertexAO !== -1) gl.vertexAttrib1f(shaderProgram.aVertexAO, 1.0);
  if (shaderProgram.aVertexEmissive !== -1) gl.vertexAttrib1f(shaderProgram.aVertexEmissive, 0.0);
  if (shaderProgram.aVertexSurface !== -1) {
    gl.vertexAttrib2f?.(shaderProgram.aVertexSurface, 0.0, 0.0);
  }

  // Get uniform locations
  shaderProgram.uDiffuse = gl.getUniformLocation(shaderProgram, 'uDiffuse');
  shaderProgram.uSpecular = gl.getUniformLocation(shaderProgram, 'uSpecular');
  shaderProgram.uSpecularExponent = gl.getUniformLocation(shaderProgram, 'uSpecularExponent');
  shaderProgram.pMatrixUniform = gl.getUniformLocation(shaderProgram, 'uProjectionMatrix');
  shaderProgram.mMatrixUniform = gl.getUniformLocation(shaderProgram, 'uModelMatrix');
  shaderProgram.vMatrixUniform = gl.getUniformLocation(shaderProgram, 'uViewMatrix');
  shaderProgram.nMatrixUniform = gl.getUniformLocation(shaderProgram, 'uNormalMatrix');
  shaderProgram.samplerUniform = gl.getUniformLocation(shaderProgram, 'uSampler');
  shaderProgram.diffuseMapUniform = gl.getUniformLocation(shaderProgram, 'uDiffuseMap');

  shaderProgram.cameraPosition = gl.getUniformLocation(shaderProgram, `uCameraPosition`);

  shaderProgram.runTransition = gl.getUniformLocation(shaderProgram, 'runTransition');
  shaderProgram.useSampler = gl.getUniformLocation(shaderProgram, 'useSampler');
  shaderProgram.useDiffuse = gl.getUniformLocation(shaderProgram, 'useDiffuse');
  shaderProgram.isSelected = gl.getUniformLocation(shaderProgram, 'isSelected');
  shaderProgram.colorMultiplier = gl.getUniformLocation(shaderProgram, 'uColorMultiplier');
  shaderProgram.scale = gl.getUniformLocation(shaderProgram, 'u_scale');
  shaderProgram.id = gl.getUniformLocation(shaderProgram, 'u_id');

  // 2.5HD / Atmosphere / Tactical uniforms
  shaderProgram.uAmbientColor = gl.getUniformLocation(shaderProgram, 'uAmbientColor');
  shaderProgram.uSunDirection = gl.getUniformLocation(shaderProgram, 'uSunDirection');
  shaderProgram.uSunColor = gl.getUniformLocation(shaderProgram, 'uSunColor');
  shaderProgram.uSunIntensity = gl.getUniformLocation(shaderProgram, 'uSunIntensity');
  shaderProgram.uSkyAmbient = gl.getUniformLocation(shaderProgram, 'uSkyAmbient');
  shaderProgram.uGroundAmbient = gl.getUniformLocation(shaderProgram, 'uGroundAmbient');
  shaderProgram.uCameraNear = gl.getUniformLocation(shaderProgram, 'uCameraNear');
  shaderProgram.uCameraFar = gl.getUniformLocation(shaderProgram, 'uCameraFar');
  shaderProgram.uFogEnabled = gl.getUniformLocation(shaderProgram, 'uFogEnabled');
  shaderProgram.uFogColor = gl.getUniformLocation(shaderProgram, 'uFogColor');
  shaderProgram.uFogNear = gl.getUniformLocation(shaderProgram, 'uFogNear');
  shaderProgram.uFogFar = gl.getUniformLocation(shaderProgram, 'uFogFar');
  shaderProgram.uFogHeightFalloff = gl.getUniformLocation(shaderProgram, 'uFogHeightFalloff');
  shaderProgram.uSilhouettePass = gl.getUniformLocation(shaderProgram, 'uSilhouettePass');
  shaderProgram.uUseInstancing = gl.getUniformLocation(shaderProgram, 'uUseInstancing');
  shaderProgram.uSilhouetteColor = gl.getUniformLocation(shaderProgram, 'uSilhouetteColor');
  shaderProgram.uRimLightStrength = gl.getUniformLocation(shaderProgram, 'uRimLightStrength');
  shaderProgram.uRimLightColor = gl.getUniformLocation(shaderProgram, 'uRimLightColor');
  shaderProgram.uIsBillboard = gl.getUniformLocation(shaderProgram, 'uIsBillboard');
  shaderProgram.uUnlit = gl.getUniformLocation(shaderProgram, 'uUnlit');
  shaderProgram.uUseTileOverlay = gl.getUniformLocation(shaderProgram, 'uUseTileOverlay');
  shaderProgram.uTileOverlayMap = gl.getUniformLocation(shaderProgram, 'uTileOverlayMap');
  shaderProgram.uZoneSize = gl.getUniformLocation(shaderProgram, 'uZoneSize');
  shaderProgram.uZoneBounds = gl.getUniformLocation(shaderProgram, 'uZoneBounds');
  shaderProgram.uTime = gl.getUniformLocation(shaderProgram, 'uTime');
  shaderProgram.uHdrOutput = gl.getUniformLocation(shaderProgram, 'uHdrOutput');
  shaderProgram.uShowGrid = gl.getUniformLocation(shaderProgram, 'uShowGrid');
  shaderProgram.uHeightHeatmap = gl.getUniformLocation(shaderProgram, 'uHeightHeatmap');

  // Phase 2B: Indirect bounce + sprite/tile normal & emissive map uniforms
  shaderProgram.uBounceStrength = gl.getUniformLocation(shaderProgram, 'uBounceStrength');
  shaderProgram.uUseNormalMap = gl.getUniformLocation(shaderProgram, 'uUseNormalMap');
  shaderProgram.uNormalMap = gl.getUniformLocation(shaderProgram, 'uNormalMap');
  shaderProgram.uNormalStrength = gl.getUniformLocation(shaderProgram, 'uNormalStrength');
  shaderProgram.uUseEmissiveMap = gl.getUniformLocation(shaderProgram, 'uUseEmissiveMap');
  shaderProgram.uEmissiveMap = gl.getUniformLocation(shaderProgram, 'uEmissiveMap');
  shaderProgram.uEmissiveStrength = gl.getUniformLocation(shaderProgram, 'uEmissiveStrength');
  shaderProgram.uEmissiveColor = gl.getUniformLocation(shaderProgram, 'uEmissiveColor');

  // Phase 3: Clip-space Z-bias + stylized/hybrid PBR + surface wetness uniforms
  shaderProgram.uDepthBias = gl.getUniformLocation(shaderProgram, 'uDepthBias');
  shaderProgram.uUsePbr = gl.getUniformLocation(shaderProgram, 'uUsePbr');
  shaderProgram.uMetallic = gl.getUniformLocation(shaderProgram, 'uMetallic');
  shaderProgram.uRoughness = gl.getUniformLocation(shaderProgram, 'uRoughness');
  shaderProgram.uWetness = gl.getUniformLocation(shaderProgram, 'uWetness');
  // Phase 4: GPU secondary motion (foliage/banner wind sway)
  shaderProgram.uWindTime = gl.getUniformLocation(shaderProgram, 'uWindTime');
  shaderProgram.uWindStrength = gl.getUniformLocation(shaderProgram, 'uWindStrength');
  shaderProgram.uWindDirection = gl.getUniformLocation(shaderProgram, 'uWindDirection');
  shaderProgram.uSwayWeight = gl.getUniformLocation(shaderProgram, 'uSwayWeight');

  // Shadow mapping uniforms
  shaderProgram.uShadowsEnabled = gl.getUniformLocation(shaderProgram, 'uShadowsEnabled');
  shaderProgram.uReceiveShadow = gl.getUniformLocation(shaderProgram, 'uReceiveShadow');
  shaderProgram.uShadowMap = gl.getUniformLocation(shaderProgram, 'uShadowMap');
  shaderProgram.uLightSpaceMatrix = gl.getUniformLocation(shaderProgram, 'uLightSpaceMatrix');
  shaderProgram.uShadowBias = gl.getUniformLocation(shaderProgram, 'uShadowBias');
  shaderProgram.uShadowNormalBias = gl.getUniformLocation(shaderProgram, 'uShadowNormalBias');
  shaderProgram.uShadowBillboardOffset = gl.getUniformLocation(
    shaderProgram,
    'uShadowBillboardOffset'
  );
  shaderProgram.uShadowStrength = gl.getUniformLocation(shaderProgram, 'uShadowStrength');
  shaderProgram.uShadowAmbientOcclusion = gl.getUniformLocation(
    shaderProgram,
    'uShadowAmbientOcclusion'
  );
  shaderProgram.uShadowSoftness = gl.getUniformLocation(shaderProgram, 'uShadowSoftness');
  shaderProgram.uShadowQuality = gl.getUniformLocation(shaderProgram, 'uShadowQuality');
  shaderProgram.uShadowTexelSize = gl.getUniformLocation(shaderProgram, 'uShadowTexelSize');

  // Light uniforms (skipped when WebGL2 LightsBlock UBO is active to save 288 driver lookups)
  shaderProgram.maxLights = 32; // Max number of lights supported by the shader
  shaderProgram.uLightCount = gl.getUniformLocation(shaderProgram, 'uLightCount');
  shaderProgram.uLights = [];
  if (!shaderProgram.lightUbo) {
    for (let i = 0; i < shaderProgram.maxLights; i++) {
      shaderProgram.uLights[i] = {
        enabled: gl.getUniformLocation(shaderProgram, `uLights[${i}].enabled`),
        color: gl.getUniformLocation(shaderProgram, `uLights[${i}].color`),
        position: gl.getUniformLocation(shaderProgram, `uLights[${i}].position`),
        attenuation: gl.getUniformLocation(shaderProgram, `uLights[${i}].attenuation`),
        direction: gl.getUniformLocation(shaderProgram, `uLights[${i}].direction`),
        scatteringCoefficients: gl.getUniformLocation(
          shaderProgram,
          `uLights[${i}].scatteringCoefficients`
        ),
        density: gl.getUniformLocation(shaderProgram, `uLights[${i}].density`),
        lightType: gl.getUniformLocation(shaderProgram, `uLights[${i}].lightType`),
        coneCos: gl.getUniformLocation(shaderProgram, `uLights[${i}].coneCos`),
      };
    }
  }

  // Assign distinct default texture sampler units so samplers never alias unit 0
  gl.useProgram(shaderProgram);
  if (shaderProgram.samplerUniform) gl.uniform1i(shaderProgram.samplerUniform, 0);
  if (shaderProgram.diffuseMapUniform) gl.uniform1i(shaderProgram.diffuseMapUniform, 0);
  if (shaderProgram.uTileOverlayMap) gl.uniform1i(shaderProgram.uTileOverlayMap, 1);
  if (shaderProgram.uShadowMap) gl.uniform1i(shaderProgram.uShadowMap, 2);
  if (shaderProgram.uNormalMap) gl.uniform1i(shaderProgram.uNormalMap, 3);
  if (shaderProgram.uEmissiveMap) gl.uniform1i(shaderProgram.uEmissiveMap, 4);

  // Add setMatrixUniforms method
  const self = manager.renderManager || {};
  self.ambientColor = self.ambientColor || [0.68, 0.72, 0.82];
  self.atmosphere = self.atmosphere || {
    sunDirection: [0.45, -0.55, 0.72],
    sunColor: [1.0, 0.96, 0.88],
    sunIntensity: 0.45,
    skyAmbient: [0.68, 0.74, 0.86],
    groundAmbient: [0.36, 0.34, 0.42],
    rimLightStrength: 0.24,
    rimLightColor: [0.85, 0.9, 1.0],
    fogHeightFalloff: 0.0,
  };
  self.fogConfig = self.fogConfig || {
    enabled: false,
    color: [0.08, 0.06, 0.14],
    near: 22.0,
    far: 85.0,
  };

  const _uCache = Object.create(null);
  const set1f = (loc, key, val) => {
    if (!loc) return;
    if (_uCache[key] !== val) {
      _uCache[key] = val;
      gl.uniform1f(loc, val);
    }
  };
  const set3fv = (loc, key, v) => {
    if (!loc || !v) return;
    const x = v[0] ?? 0;
    const y = v[1] ?? 0;
    const z = v[2] ?? 0;
    const k0 = key + '0';
    const k1 = key + '1';
    const k2 = key + '2';
    if (_uCache[k0] !== x || _uCache[k1] !== y || _uCache[k2] !== z) {
      _uCache[k0] = x;
      _uCache[k1] = y;
      _uCache[k2] = z;
      gl.uniform3fv(loc, v);
    }
  };
  const set4fv = (loc, key, v) => {
    if (!loc || !v) return;
    const x = v[0] ?? 0;
    const y = v[1] ?? 0;
    const z = v[2] ?? 0;
    const w = v[3] ?? 0;
    const k0 = key + '0';
    const k1 = key + '1';
    const k2 = key + '2';
    const k3 = key + '3';
    if (_uCache[k0] !== x || _uCache[k1] !== y || _uCache[k2] !== z || _uCache[k3] !== w) {
      _uCache[k0] = x;
      _uCache[k1] = y;
      _uCache[k2] = z;
      _uCache[k3] = w;
      gl.uniform4fv(loc, v);
    }
  };
  shaderProgram._invalidateUniformCache = () => {
    for (const k in _uCache) delete _uCache[k];
  };

  const _identityMat4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const _identityMat3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  shaderProgram.setMatrixUniforms = function ({
    id = null,
    scale = null,
    sampler = 1.0,
    isSelected = false,
    isBillboard = false,
    receiveShadow = true,
    unlit = false,
    rimLightStrength = null,
    rimLightColor = null,
    colorMultiplier = null,
    depthBias = 0.0,
    usePbr = false,
    metallic = 0.0,
    roughness = 0.55,
    wetness = null,
    swayWeight = 0.0,
    emissiveColor = null,
    isIdentityModel = false,
  }) {
    // Skip redundant gl.useProgram when this program is already bound
    if (self._activeProgram !== shaderProgram) {
      gl.useProgram(shaderProgram);
      self._activeProgram = shaderProgram;
    }

    // Per-draw transform & material uniforms (zero heap allocations; identity fast path skips normalFromMat4)
    if (isIdentityModel) {
      gl.uniformMatrix4fv(this.mMatrixUniform, false, _identityMat4);
      gl.uniformMatrix3fv(this.nMatrixUniform, false, _identityMat3);
    } else {
      gl.uniformMatrix4fv(this.mMatrixUniform, false, self.uModelMat);
      if (!self.normalMatrix) {
        self.normalMatrix = create3();
      }
      normalFromMat4(self.normalMatrix, self.uModelMat);
      gl.uniformMatrix3fv(this.nMatrixUniform, false, self.normalMatrix);
    }

    if (scale) {
      if (Array.isArray(scale) || ArrayBuffer.isView(scale)) {
        set3fv(this.scale, 'u_scale', scale);
      } else {
        _scaleScratch[0] = scale.x ?? 1;
        _scaleScratch[1] = scale.y ?? 1;
        _scaleScratch[2] = scale.z ?? 1;
        set3fv(this.scale, 'u_scale', _scaleScratch);
      }
    } else {
      _scaleScratch[0] = self.scale.x;
      _scaleScratch[1] = self.scale.y;
      _scaleScratch[2] = self.scale.z;
      set3fv(this.scale, 'u_scale', _scaleScratch);
    }

    set4fv(this.id, 'u_id', id || DEFAULT_ID);
    set1f(this.isSelected, 'isSelected', isSelected ? 1.0 : 0.0);
    set4fv(this.colorMultiplier, 'uColorMultiplier', colorMultiplier || DEFAULT_COLOR_MULT);

    set1f(this.useSampler, 'useSampler', sampler);
    if (sampler >= 0.5) {
      if (this.uSpecular) gl.uniform3fv(this.uSpecular, DEFAULT_SPECULAR);
      set1f(this.uSpecularExponent, 'uSpecularExponent', 24.0);
    }

    const atm = self.atmosphere || {};
    set1f(this.uSilhouettePass, 'uSilhouettePass', 0.0);
    set1f(
      this.uRimLightStrength,
      'uRimLightStrength',
      rimLightStrength ?? atm.rimLightStrength ?? 0.24
    );
    if (this.uRimLightColor) {
      set3fv(
        this.uRimLightColor,
        'uRimLightColor',
        rimLightColor || atm.rimLightColor || DEFAULT_RIM_COL
      );
    }
    set1f(this.uIsBillboard, 'uIsBillboard', isBillboard ? 1.0 : 0.0);
    set1f(this.uReceiveShadow, 'uReceiveShadow', receiveShadow ? 1.0 : 0.0);
    set1f(this.uUnlit, 'uUnlit', unlit ? 1.0 : 0.0);
    set1f(this.uUseTileOverlay, 'uUseTileOverlay', 0.0);
    set1f(this.uUseNormalMap, 'uUseNormalMap', 0.0);
    set1f(this.uNormalStrength, 'uNormalStrength', 1.0);
    set1f(this.uUseEmissiveMap, 'uUseEmissiveMap', 0.0);
    set1f(this.uEmissiveStrength, 'uEmissiveStrength', 1.0);
    if (this.uEmissiveColor) {
      set3fv(
        this.uEmissiveColor,
        'uEmissiveColor',
        Array.isArray(emissiveColor) || ArrayBuffer.isView(emissiveColor)
          ? emissiveColor
          : DEFAULT_EMISSIVE_COLOR
      );
    }
    set1f(this.uDepthBias, 'uDepthBias', Number(depthBias) || 0.0);
    set1f(this.uUsePbr, 'uUsePbr', usePbr ? 1.0 : 0.0);
    set1f(this.uMetallic, 'uMetallic', Number(metallic) || 0.0);
    set1f(this.uRoughness, 'uRoughness', Number(roughness ?? 0.55));
    set1f(this.uWetness, 'uWetness', Number(wetness ?? atm.wetness ?? 0.0));
    set1f(this.uSwayWeight, 'uSwayWeight', Number(swayWeight) || 0.0);

    // Upload frame-constant camera, atmosphere, fog, wind, light & shadow uniforms once per frame
    const frame = self.engine?.frameCount ?? -1;
    if (frame < 0 || self._frameUniformsUploadedFrame !== frame) {
      self._frameUniformsUploadedFrame = frame;
      const cp = self.camera.eyePosition || self.camera.cameraPosition;
      const nowSec = typeof performance !== 'undefined' ? (performance.now() * 0.001) % 10000 : 0.0;
      const fogOn = Boolean(self.fogEnabled || self.fogConfig?.enabled);
      const hdrActive = Boolean(self.effectManager?.isHdrActive?.());

      if (this.frameUbo) {
        uploadFrameToUbo(gl, this.frameUbo, {
          viewMatrix: self.camera.uViewMat,
          projectionMatrix: self.uProjMat,
          cameraPosition: cp,
          cameraNear: self.camera?.zNear ?? 0.1,
          cameraFar: self.camera?.zFar ?? 160.0,
          sunDirection: atm.sunDirection || DEFAULT_SUN_DIR,
          sunColor: atm.sunColor || DEFAULT_SUN_COL,
          sunIntensity: atm.sunIntensity ?? 0.45,
          skyAmbient: atm.skyAmbient || self.ambientColor || DEFAULT_SKY_AMB,
          groundAmbient: atm.groundAmbient || DEFAULT_GND_AMB,
          bounceStrength: atm.bounceStrength ?? 0.18,
          fogEnabled: fogOn,
          fogColor: self.fogColor || self.fogConfig?.color || DEFAULT_FOG_COL,
          fogNear: self.fogNear ?? self.fogConfig?.near ?? 22.0,
          fogFar: self.fogFar ?? self.fogConfig?.far ?? 85.0,
          fogHeightFalloff: atm.fogHeightFalloff ?? 0.0,
          time: nowSec,
          windTime: nowSec,
          windDirection: atm.windDirection || DEFAULT_WIND_DIR,
          windStrength: Number(atm.windStrength ?? 0.0),
          hdrOutput: hdrActive,
        });
      } else {
        gl.uniformMatrix4fv(this.pMatrixUniform, false, self.uProjMat);
        gl.uniformMatrix4fv(this.vMatrixUniform, false, self.camera.uViewMat);
        _camPosScratch[0] = cp.x;
        _camPosScratch[1] = cp.y;
        _camPosScratch[2] = cp.z;
        gl.uniform3fv(this.cameraPosition, _camPosScratch);
        if (this.uSunDirection)
          gl.uniform3fv(this.uSunDirection, atm.sunDirection || DEFAULT_SUN_DIR);
        if (this.uSunColor) gl.uniform3fv(this.uSunColor, atm.sunColor || DEFAULT_SUN_COL);
        if (this.uSunIntensity) gl.uniform1f(this.uSunIntensity, atm.sunIntensity ?? 0.45);
        if (this.uSkyAmbient) {
          gl.uniform3fv(this.uSkyAmbient, atm.skyAmbient || self.ambientColor || DEFAULT_SKY_AMB);
        }
        if (this.uGroundAmbient)
          gl.uniform3fv(this.uGroundAmbient, atm.groundAmbient || DEFAULT_GND_AMB);
        if (this.uCameraNear) gl.uniform1f(this.uCameraNear, self.camera?.zNear ?? 0.5);
        if (this.uCameraFar) gl.uniform1f(this.uCameraFar, self.camera?.zFar ?? 160.0);
        if (this.uFogEnabled) gl.uniform1f(this.uFogEnabled, fogOn ? 1.0 : 0.0);
        if (this.uFogColor) {
          gl.uniform3fv(this.uFogColor, self.fogColor || self.fogConfig?.color || DEFAULT_FOG_COL);
        }
        if (this.uFogNear)
          gl.uniform1f(this.uFogNear, self.fogNear ?? self.fogConfig?.near ?? 22.0);
        if (this.uFogFar) gl.uniform1f(this.uFogFar, self.fogFar ?? self.fogConfig?.far ?? 85.0);
        if (this.uFogHeightFalloff)
          gl.uniform1f(this.uFogHeightFalloff, atm.fogHeightFalloff ?? 0.0);
        if (this.uTime) gl.uniform1f(this.uTime, nowSec);
        if (this.uWindTime) gl.uniform1f(this.uWindTime, nowSec);
        if (this.uWindStrength) gl.uniform1f(this.uWindStrength, Number(atm.windStrength ?? 0.0));
        if (this.uWindDirection && gl.uniform2f) {
          const wd = atm.windDirection || DEFAULT_WIND_DIR;
          gl.uniform2f(this.uWindDirection, Number(wd[0] ?? 1.0), Number(wd[1] ?? 0.35));
        }
        if (this.uHdrOutput) gl.uniform1f(this.uHdrOutput, hdrActive ? 1.0 : 0.0);
        if (this.uBounceStrength) gl.uniform1f(this.uBounceStrength, atm.bounceStrength ?? 0.18);
      }

      gl.uniform1f(this.runTransition, self.transitionManager.isTransitioning ? 1.0 : 0.0);
      if (this.uAmbientColor) {
        gl.uniform3fv(this.uAmbientColor, self.ambientColor || atm.skyAmbient || DEFAULT_AMBIENT);
      }
      if (this.uSilhouetteColor) gl.uniform4fv(this.uSilhouetteColor, DEFAULT_SILHOUETTE_COLOR);
      if (this.uShowGrid) {
        gl.uniform1f(this.uShowGrid, self.debugOverlay?.options?.showGrid ? 1.0 : 0.0);
      }
      if (this.uHeightHeatmap) {
        gl.uniform1f(this.uHeightHeatmap, self.debugOverlay?.options?.heightHeatmap ? 1.0 : 0.0);
      }

      self._lightsUploadedFrame = frame;
      self.lightManager.setMatrixUniforms();
      self.shadowManager?.bindForMainPass?.(this);
    }
  };

  // Attribute layout keys for vertex data
  const attrs = {
    aVertexPosition: 'position',
    aVertexNormal: 'normal',
    aTextureCoord: 'uv',
  };
  shaderProgram.applyAttributePointers = function (mesh) {
    const layout = mesh.vertexBuffer.layout;
    for (const attrName in attrs) {
      if (
        !Object.prototype.hasOwnProperty.call(attrs, attrName) ||
        shaderProgram[attrName] === -1
      ) {
        continue;
      }
      const layoutKey = attrs[attrName];
      if (shaderProgram[attrName] !== -1) {
        const attr = layout.attributeMap[layoutKey];
        gl.vertexAttribPointer(
          shaderProgram[attrName],
          attr.size,
          gl[attr.type],
          attr.normalized,
          attr.stride,
          attr.offset
        );
      }
    }
  };

  // Store reference
  manager.mainShaderProgram = shaderProgram;
  return shaderProgram;
}
