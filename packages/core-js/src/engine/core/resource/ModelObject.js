/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Vector } from '@Engine/utils/math/vector.js';
import { AABB } from '../../utils/math/collision.js';
import { Direction } from '@Engine/utils/enums.js';
import ActionQueue from '../queue/index.js';
import { ActionLoader } from '@Engine/utils/loaders/index.js';
import { rotate, translate } from '@Engine/utils/math/matrix4.js';
import { evaluateGLTFAnimation } from '@Engine/utils/loaders/gltf.js';
import Loadable from '@Engine/core/queue/Loadable.js';
import { degToRad } from '../../utils/math/vector.js';
import { debug, debugWarn } from '../../utils/debugLogger.js';
import { buildSpeechBubbleVertices, drawEntitySpeechBubble } from '../scene/spriteDraw.js';

/**
 * Minimum non-zero extent used when normalizing degenerate mesh bounding boxes.
 * @type {number}
 */
const MIN_BOUND_EXTENT = 0.001;
const _modelScaleScratch = new Vector(1, 1, 1);
const SPEECH_BUBBLE_TEX_COORDS = Object.freeze([
  1.0, 1.0, 0.0, 1.0, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 1.0, 0.0,
]);
const SPEECH_BUBBLE_VERTICES = Object.freeze([
  2, 0, 4, 0, 0, 4, 0, 0, 2, 2, 0, 4, 0, 0, 2, 2, 0, 2,
]);

/**
 * Resolves the normalized engine scale vector and logical user scale tuple
 * from optional `scale` instance properties.
 * @param {number} norm - Base normalization factor derived from mesh bounds.
 * @param {number|number[]|{x:number,y:number,z:number}|undefined} reqScale - Requested scale.
 * @returns {{ scale: Vector, userScale: [number, number, number] }}
 */
function resolveModelScale(norm, reqScale) {
  let ux = 1;
  let uy = 1;
  let uz = 1;
  if (Array.isArray(reqScale)) {
    ux = Number(reqScale[0] ?? 1);
    uy = Number(reqScale[1] ?? 1);
    uz = Number(reqScale[2] ?? 1);
  } else if (typeof reqScale === 'number') {
    ux = reqScale;
    uy = reqScale;
    uz = reqScale;
  } else if (reqScale && typeof reqScale.x === 'number') {
    ux = Number(reqScale.x ?? 1);
    uy = Number(reqScale.y ?? 1);
    uz = Number(reqScale.z ?? 1);
  }
  return {
    scale: new Vector(norm * ux, norm * uy, norm * uz),
    userScale: [ux, uy, uz],
  };
}

/**
 * ModelObject class.
 */
export default class ModelObject extends Loadable {
  /**
   * 3D Model Objects
   * @param {GLEngine} engine
   */
  constructor(engine) {
    super();
    this.engine = engine;
    this.objId = engine?.allocateObjId ? engine.allocateObjId('object') : 1;
    this.templateLoaded = false;
    this.drawOffset = new Vector(0, 0, 0);
    this.hotspotOffset = new Vector(0, 0, 0);
    this.pos = new Vector(0, 0, 0);
    this.size = new Vector(1, 1, 1);
    this.scale = new Vector(1, 1, 1);
    this.rotation = new Vector(0, 0, 0);
    this.facing = Direction.Right;
    this.actionDict = {};
    this.actionList = [];
    this.speech = {};
    this.portrait = null;
    this.isLit = false;
    this.lightColor = [1.0, 1.0, 1.0];
    this.lightIndex = null;
    this.onLoadActions = new ActionQueue();
    this.inventory = [];
    this.visible = true;
    this.removed = false;
    this.blocking = true; // default - cannot passthrough
    this.override = false;
    this.isSelected = false;
    // GLTF animation state
    this.animation = null;
    this.animationLoop = true;
    this.animationSpeed = 1;
    this.animationAutoplay = true;
    this.animationPlaying = false;
    this.animationTime = 0;
    this._lastAnimTickMs = null;
    this._gltfPose = null;
    this.swayWeight = 0;
    this.sortLayer = 'default';
    this.layer = null;
    this.biomeLayer = null;
  }

  /**
   * Load Object and Materials
   * @param {*} instanceData
   * @returns
   */
  onLoad = instanceData => {
    if (this.loaded) return;

    // Zone Information
    this.zone = instanceData.zone;
    if (instanceData.id) this.id = instanceData.id;
    if (instanceData.pos) {
      this.pos = instanceData.pos;
      // If z is not defined, compute height from the zone
      if (this.pos && (this.pos.z === null || this.pos.z === undefined)) {
        try {
          const hx = this.pos.x + (this.hotspotOffset?.x ?? 0);
          const hy = this.pos.y + (this.hotspotOffset?.y ?? 0);
          const z = this.zone.getHeight(hx, hy);
          this.pos.z = typeof z === 'number' ? z : 0;
        } catch (err) {
          debugWarn('ModelObject', 'Error computing object height from zone', err);
          this.pos.z = 0;
        }
      }
    }
    if (instanceData.isLit) this.isLit = instanceData.isLit;
    if (instanceData.lightColor) this.lightColor = instanceData.lightColor;
    if (instanceData.attenuation) this.attenuation = instanceData.attenuation;
    if (instanceData.direction) this.direction = instanceData.direction;
    if (instanceData.rotation) this.rotation = instanceData.rotation;
    if (instanceData.facing && instanceData.facing !== 0) this.facing = instanceData.facing;
    if (instanceData.zones && instanceData.zones !== null) this.zones = instanceData.zones;
    if (instanceData.blocking !== undefined) this.blocking = Boolean(instanceData.blocking);
    if (instanceData.contactMode !== undefined) this.contactMode = instanceData.contactMode;
    if (instanceData.surfaceOffsetZ !== undefined)
      this.surfaceOffsetZ = instanceData.surfaceOffsetZ;
    if (instanceData.contactFootprint !== undefined)
      this.contactFootprint = instanceData.contactFootprint;
    if (instanceData.underpassWalkable !== undefined)
      this.underpassWalkable = instanceData.underpassWalkable;
    if (instanceData.swayWeight !== undefined)
      this.swayWeight = Number(instanceData.swayWeight) || 0;
    if (instanceData.sortLayer !== undefined) this.sortLayer = instanceData.sortLayer;
    if (instanceData.layer !== undefined) this.layer = instanceData.layer;
    if (instanceData.biomeLayer !== undefined) this.biomeLayer = instanceData.biomeLayer;
    let mesh = instanceData.mesh;

    // Mesh bounds
    let maxX,
      minX = null;
    let maxY,
      minY = null;
    let maxZ,
      minZ = null;

    const meshVerts = mesh?.positions || mesh?.vertices || [];
    for (let i = 0; i < meshVerts.length; i = i + 3) {
      let v = meshVerts.slice(i, i + 3);
      // calculate size
      if (maxX == null || v[0] > maxX) maxX = v[0];
      if (minX == null || v[0] < minX) minX = v[0];
      if (maxY == null || v[1] > maxY) maxY = v[1];
      if (minY == null || v[1] < minY) minY = v[1];
      if (maxZ == null || v[2] > maxZ) maxZ = v[2];
      if (minZ == null || v[2] < minZ) minZ = v[2];
    }

    // Normalize model footprint to fit a 1x1 tile (guarding against zero-extent axes)
    const sx = Math.max(0.001, (maxX ?? 1) - (minX ?? 0));
    const sy = Math.max(0.001, (maxY ?? 1) - (minY ?? 0));
    const sz = Math.max(0.001, (maxZ ?? 1) - (minZ ?? 0));
    const size = new Vector(sx, sz, sy);
    this.size = size;
    const norm = 1 / Math.max(size.x, size.y, 0.001);
    const resolved = resolveModelScale(norm, instanceData.scale);
    this.scale = resolved.scale;
    this.userScale = resolved.userScale;
    this.drawOffset = new Vector(0.5, 0.5, 0);

    // Unified VAO mesh buffers via ObjHelper
    this.mesh = mesh;
    this.engine.resourceManager.objHelper.initBuffers([this.mesh]);

    // Speech bubble
    if (this.enableSpeech) {
      this.speech = this.engine.resourceManager.loadSpeech(this.id, this.engine.mipmap);
      this.speech.runWhenLoaded(this.onTilesetOrTextureLoaded);
      this.speechTexBuf = this.engine.renderManager.createBuffer(
        this.getSpeechBubbleTexture(),
        this.engine.gl.DYNAMIC_DRAW,
        2
      );
    }

    // load Portrait
    if (this.portraitSrc) {
      this.portrait = this.engine.resourceManager.loadTexture(this.portraitSrc);
      this.portrait.runWhenLoaded(this.onTilesetOrTextureLoaded);
    }

    // lighting
    if (this.isLit) {
      this.lightIndex = this.engine.renderManager.lightManager.addLight(
        this.id,
        this.pos.toArray(),
        this.lightColor,
        this.attenuation ?? [1.0, 0.22, 0.12]
      );
    }

    this.zone.tileset.runWhenDefinitionLoaded(this.onTilesetDefinitionLoaded);
  };

  /**
   * Load Object and Materials
   * @param {*} instanceData
   * @param {*} zip
   * @returns
   */
  onLoadFromZip = async (instanceData, zip) => {
    debug('ModelObject', `Loading object ${instanceData.id} from zip`);
    if (this.loaded) return;

    // Zone Information
    this.zone = instanceData.zone;
    if (instanceData.id) this.id = instanceData.id;
    if (instanceData.pos) {
      this.pos = Array.isArray(instanceData.pos)
        ? new Vector(instanceData.pos[0] ?? 0, instanceData.pos[1] ?? 0, instanceData.pos[2])
        : instanceData.pos;
      if (this.pos && (this.pos.z === null || this.pos.z === undefined)) {
        try {
          const hx = this.pos.x + (this.hotspotOffset?.x ?? 0);
          const hy = this.pos.y + (this.hotspotOffset?.y ?? 0);
          const z = this.zone.getHeight(hx, hy);
          this.pos.z = typeof z === 'number' ? z : 0;
        } catch (err) {
          debugWarn('ModelObject', 'Error computing object height from zone', err);
          this.pos.z = 0;
        }
      }
    }
    if (instanceData.isLit) this.isLit = instanceData.isLit;
    if (instanceData.lightColor) this.lightColor = instanceData.lightColor;
    if (instanceData.attenuation) this.attenuation = instanceData.attenuation;
    if (instanceData.density) this.density = instanceData.density;
    if (instanceData.scatteringCoefficients)
      this.scatteringCoefficients = instanceData.scatteringCoefficients;
    if (instanceData.direction) this.direction = instanceData.direction;
    if (instanceData.rotation) {
      this.rotation = Array.isArray(instanceData.rotation)
        ? new Vector(
            instanceData.rotation[0] ?? 0,
            instanceData.rotation[1] ?? 0,
            instanceData.rotation[2] ?? 0
          )
        : instanceData.rotation;
    }
    if (instanceData.facing && instanceData.facing !== 0) this.facing = instanceData.facing;
    if (instanceData.zones && instanceData.zones !== null) this.zones = instanceData.zones;
    if (instanceData.blocking !== undefined) this.blocking = Boolean(instanceData.blocking);
    if (instanceData.contactMode !== undefined) this.contactMode = instanceData.contactMode;
    if (instanceData.surfaceOffsetZ !== undefined)
      this.surfaceOffsetZ = instanceData.surfaceOffsetZ;
    if (instanceData.contactFootprint !== undefined)
      this.contactFootprint = instanceData.contactFootprint;
    if (instanceData.underpassWalkable !== undefined)
      this.underpassWalkable = instanceData.underpassWalkable;
    if (instanceData.swayWeight !== undefined)
      this.swayWeight = Number(instanceData.swayWeight) || 0;
    if (instanceData.sortLayer !== undefined) this.sortLayer = instanceData.sortLayer;
    if (instanceData.layer !== undefined) this.layer = instanceData.layer;
    if (instanceData.biomeLayer !== undefined) this.biomeLayer = instanceData.biomeLayer;

    if (this.isGLTF && Array.isArray(this.gltfMeshes) && this.gltfMeshes.length > 0) {
      let maxX = null,
        minX = null,
        maxY = null,
        minY = null,
        maxZ = null,
        minZ = null;
      for (const m of this.gltfMeshes) {
        const pts = m.positions || [];
        for (let i = 0; i < pts.length; i += 3) {
          const x = pts[i],
            y = pts[i + 1],
            z = pts[i + 2];
          if (maxX == null || x > maxX) maxX = x;
          if (minX == null || x < minX) minX = x;
          if (maxY == null || y > maxY) maxY = y;
          if (minY == null || y < minY) minY = y;
          if (maxZ == null || z > maxZ) maxZ = z;
          if (minZ == null || z < minZ) minZ = z;
        }
      }
      const sx = Math.max(MIN_BOUND_EXTENT, (maxX ?? 1) - (minX ?? 0));
      const sy = Math.max(MIN_BOUND_EXTENT, (maxY ?? 1) - (minY ?? 0));
      const sz = Math.max(MIN_BOUND_EXTENT, (maxZ ?? 1) - (minZ ?? 0));
      this.size = new Vector(sx, sz, sy);
      const norm = 1 / Math.max(sx, sz, MIN_BOUND_EXTENT);
      const resolved = resolveModelScale(norm, instanceData.scale);
      this.scale = resolved.scale;
      this.userScale = resolved.userScale;
      this.drawOffset = new Vector(0.5, 0.5, 0);
      if (this.gltfAnimations?.length > 0 && this.animationAutoplay !== false) {
        this.playAnimation(this.animation ?? this.gltfAnimations[0].name, {
          loop: this.animationLoop,
          speed: this.animationSpeed,
        });
      }
    } else {
      const mesh = instanceData.mesh;
      const meshVerts = mesh?.positions || mesh?.vertices;
      if (!mesh || !meshVerts) {
        debugWarn(
          'ModelObject',
          `ModelObject.onLoadFromZip: No valid mesh data for object ${this.id}`
        );
        return;
      }

      let maxX = null;
      let minX = null;
      let maxY = null;
      let minY = null;
      let maxZ = null;
      let minZ = null;
      for (let i = 0; i < meshVerts.length; i += 3) {
        const vx = meshVerts[i];
        const vy = meshVerts[i + 1];
        const vz = meshVerts[i + 2];
        if (maxX == null || vx > maxX) maxX = vx;
        if (minX == null || vx < minX) minX = vx;
        if (maxY == null || vy > maxY) maxY = vy;
        if (minY == null || vy < minY) minY = vy;
        if (maxZ == null || vz > maxZ) maxZ = vz;
        if (minZ == null || vz < minZ) minZ = vz;
      }

      const size = new Vector(
        Math.max(MIN_BOUND_EXTENT, (maxX ?? 1) - (minX ?? 0)),
        Math.max(MIN_BOUND_EXTENT, (maxZ ?? 1) - (minZ ?? 0)),
        Math.max(MIN_BOUND_EXTENT, (maxY ?? 1) - (minY ?? 0))
      );
      this.size = size;
      const norm = 1 / Math.max(size.x, size.y, size.z, MIN_BOUND_EXTENT);
      const resolved = resolveModelScale(norm, instanceData.scale);
      this.scale = resolved.scale;
      this.userScale = resolved.userScale;
      this.drawOffset = new Vector(0.5, 0.5, 0);
      this.mesh = mesh;
      this.engine.resourceManager.objHelper.initBuffers([this.mesh]);
    }

    // Speech bubble
    if (this.enableSpeech) {
      this.speech = this.engine.resourceManager.loadSpeech(this.id, this.engine.mipmap);
      this.speech.runWhenLoaded(this.onTilesetOrTextureLoaded);
      this.speechTexBuf = this.engine.renderManager.createBuffer(
        this.getSpeechBubbleTexture(),
        this.engine.gl.DYNAMIC_DRAW,
        2
      );
    }

    // load Portrait
    if (this.portraitSrc) {
      this.portrait = await this.engine.resourceManager.loadTextureFromZip(this.portraitSrc, zip);
      this.portrait.runWhenLoaded(this.onTilesetOrTextureLoaded);
    }

    // lighting?
    if (this.isLit) {
      this.lightIndex = this.engine.renderManager.lightManager.addLight(
        this.id,
        this.pos.toArray(),
        this.lightColor,
        this.attenuation,
        this.direction,
        this.density,
        this.scatteringCoefficients,
        true
      );
    }

    //
    this.zone.tileset.runWhenDefinitionLoaded(this.onTilesetDefinitionLoaded);
  };

  /**
   * Definition Loaded
   */
  onTilesetDefinitionLoaded = () => {
    this.zone.tileset.runWhenLoaded(this.onTilesetOrTextureLoaded);
  };

  /**
   * After Tileset / Texture Loaded
   * @returns
   */
  onTilesetOrTextureLoaded = () => {
    if (
      !this ||
      this.loaded ||
      (this.enableSpeech && this.speech && !this.speech.loaded) ||
      (this.portrait && !this.portrait.loaded)
    )
      return;

    debug('ModelObject', `Object ${this.id} loaded successfully, adding to physics manager`);
    this.init(); // Hook for sprite implementations
    if (this.enableSpeech && this.speech) {
      if (this.defaultGreeting && typeof this.speech.show === 'function') {
        this.speech.show(this.defaultGreeting, {
          duration: 0,
          style: this.bubbleStyle || 'default',
        });
      } else if (this.speech.clearHud) {
        this.speech.clearHud();
      }
    }
    this.loaded = true;
    if (this.blocking !== false && this.contactMode !== 'none') {
      this.engine.physicsManager.addStaticBody(this); // Objects are usually static
    }
    this.onLoadActions.run();
  };

  /**
   * Speech Area texture
   * @returns
   */
  getSpeechBubbleTexture = () => SPEECH_BUBBLE_TEX_COORDS;

  /**
   * speech bubble position
   * @returns
   */
  getSpeechBubbleVertices = () => SPEECH_BUBBLE_VERTICES;

  /**
   * bind texture
   * @param {*} texture
   */
  attach = texture => {
    let { gl } = this.engine;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.engine.renderManager.shaderProgram.diffuseMapUniform, 0);
  };

  /**
   * draw GLTF model with PBR materials (custom WebGL, no Three.js)
   */
  drawGLTF = () => {
    const { engine } = this;
    const gl = engine.gl;
    const rm = engine.renderManager;

    if (!this.gltfMeshes || this.gltfMeshes.length === 0) {
      debugWarn('ModelObject', 'ModelObject.drawGLTF: No GLTF mesh data');
      return;
    }

    // Initialize WebGL buffers on first draw
    if (!this._gltfBuffers) {
      this._gltfBuffers = [];
      for (const meshData of this.gltfMeshes) {
        const buffers = {};

        // Positions
        if (meshData.positions) {
          buffers.position = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meshData.positions), gl.STATIC_DRAW);
          buffers.positionCount = meshData.positions.length / 3;
        }

        // Normals
        if (meshData.normals) {
          buffers.normal = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meshData.normals), gl.STATIC_DRAW);
        }

        // UVs
        if (meshData.uvs) {
          buffers.uv = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meshData.uvs), gl.STATIC_DRAW);
        }

        // Indices
        if (meshData.indices) {
          buffers.index = gl.createBuffer();
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
          // Use Uint32 if needed, else Uint16 (avoid Math.max(...indices) stack overflow on large meshes)
          let maxIndex = 0;
          for (let idx = 0; idx < meshData.indices.length; idx++) {
            if (meshData.indices[idx] > maxIndex) maxIndex = meshData.indices[idx];
          }
          const IndexType = maxIndex > 65535 ? Uint32Array : Uint16Array;
          buffers.indexType = maxIndex > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new IndexType(meshData.indices), gl.STATIC_DRAW);
          buffers.indexCount = meshData.indices.length;
        }

        buffers.materialIndex = meshData.materialIndex || 0;
        buffers.meshIndex = meshData.meshIndex ?? this._gltfBuffers.length;
        this._gltfBuffers.push(buffers);
      }
    }

    // Draw each mesh (applying evaluated GLTF node animation TRS when active)
    for (const buffers of this._gltfBuffers) {
      const ownerNode = (this.gltfNodes || []).find(n => n.mesh === buffers.meshIndex);
      const animTrs = ownerNode && this._gltfPose ? this._gltfPose.get(ownerNode.index) : null;
      const trs = animTrs || ownerNode || null;

      rm.mvPushMatrix();
      let effScale = this.scale;
      if (trs) {
        if (trs.translation && (trs.translation[0] || trs.translation[1] || trs.translation[2])) {
          translate(rm.uModelMat, rm.uModelMat, trs.translation);
        }
        if (trs.rotation && trs.rotation.length === 4) {
          const [qx, qy, qz, qw] = trs.rotation;
          const clampedW = Math.max(-1, Math.min(1, qw));
          const angle = 2 * Math.acos(clampedW);
          const s = Math.sqrt(Math.max(0, 1 - clampedW * clampedW));
          if (angle > 1e-5 && s > 1e-5) {
            rotate(rm.uModelMat, rm.uModelMat, angle, [qx / s, qy / s, qz / s]);
          }
        }
        if (trs.scale && trs.scale.length === 3) {
          _modelScaleScratch.x = this.scale.x * trs.scale[0];
          _modelScaleScratch.y = this.scale.y * trs.scale[1];
          _modelScaleScratch.z = this.scale.z * trs.scale[2];
          effScale = _modelScaleScratch;
        }
      }

      const isShadowPass = Boolean(rm.isShadowPass);
      const isPickerPass = Boolean(rm.isPickerPass);
      const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;
      const pickerProg = isPickerPass ? rm.effectPrograms?.['picker'] : null;

      if (isShadowPass && shadowProg) {
        if (buffers.position) {
          const posAttr =
            shadowProg.aVertexPosition >= 0
              ? shadowProg.aVertexPosition
              : rm.shaderProgram.aVertexPosition;
          rm.bindBuffer(buffers.position, posAttr);
        }
        shadowProg.setMatrixUniforms({ scale: effScale, sampler: 0.0 });
      } else if (isPickerPass && pickerProg) {
        if (buffers.position) {
          const posAttr =
            pickerProg.aVertexPosition >= 0
              ? pickerProg.aVertexPosition
              : rm.shaderProgram.aVertexPosition;
          rm.bindBuffer(buffers.position, posAttr);
        }
        pickerProg.setMatrixUniforms({
          scale: effScale,
          id: this.getPickingId(),
          sampler: 0.0,
        });
      } else {
        if (buffers.position) {
          rm.bindBuffer(buffers.position, rm.shaderProgram.aVertexPosition);
        }
        if (buffers.normal) {
          rm.bindBuffer(buffers.normal, rm.shaderProgram.aVertexNormal);
        }
        if (buffers.uv) {
          rm.bindBuffer(buffers.uv, rm.shaderProgram.aTextureCoord);
        }

        const mat = (this.gltfMaterials || [])[buffers.materialIndex];
        if (mat) {
          const bc = mat.baseColor || [1, 1, 1, 1];
          gl.uniform3fv(rm.shaderProgram.uDiffuse, [bc[0], bc[1], bc[2]]);
          const metallic = mat.metallic ?? 1.0;
          const roughness = mat.roughness ?? 1.0;
          gl.uniform3fv(rm.shaderProgram.uSpecular, [
            metallic * 0.5,
            metallic * 0.5,
            metallic * 0.5,
          ]);
          gl.uniform1f(rm.shaderProgram.uSpecularExponent, (1 - roughness) * 100 + 2);
          gl.uniform1f(rm.shaderProgram.useDiffuse, 0.0);
        }

        rm.shaderProgram.setMatrixUniforms({
          isSelected: this.isSelected,
          receiveShadow: this.receiveShadow !== false,
          scale: effScale,
          swayWeight: this.swayWeight || 0,
          sampler: 0.0,
        });
      }

      if (buffers.index) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
        gl.drawElements(gl.TRIANGLES, buffers.indexCount, buffers.indexType, 0);
      } else if (buffers.position) {
        gl.drawArrays(gl.TRIANGLES, 0, buffers.positionCount);
      }
      rm.mvPopMatrix();
    }
  };

  /**
   * draw obj model with materials and textures (needs work)
   */
  drawTexturedObj = () => {
    let { engine, mesh } = this;
    const rm = engine.renderManager;
    const isPickerPass = rm.isPickerPass;
    const isShadowPass = Boolean(rm.isShadowPass);
    const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;

    if (mesh?.vao) engine.gl.bindVertexArray(mesh.vao);

    // draw each piece of the object (per material)
    if (
      mesh &&
      mesh.indicesPerMaterial &&
      mesh.indicesPerMaterial.length >= 1 &&
      mesh.materialsByIndex &&
      Object.keys(mesh.materialsByIndex).length > 0
    ) {
      mesh.indicesPerMaterial.forEach((x, i) => {
        let hasNormal = false;
        let hasEmissive = false;
        if (!isPickerPass && !isShadowPass) {
          // Only set material properties during normal render
          if (rm.shaderProgram) engine.gl.useProgram(rm.shaderProgram);
          const mat = mesh.materialsByIndex[i] || {};
          engine.gl.uniform3fv(rm.shaderProgram.uDiffuse, mat.Kd || [0.7, 0.7, 0.7]);

          // Bind diffuse texture if available
          const hasTexture = mat.map_Kd && mat.glTexture;
          if (hasTexture) {
            this.attach(mat.glTexture);
            engine.gl.uniform1f(rm.shaderProgram.useDiffuse, 1.0);
          } else {
            engine.gl.uniform1f(rm.shaderProgram.useDiffuse, 0.0);
          }

          // Specular
          engine.gl.uniform3fv(rm.shaderProgram.uSpecular, mat.Ks || [0.15, 0.15, 0.18]);
          engine.gl.uniform1f(rm.shaderProgram.uSpecularExponent, mat.Ns || 16);
          hasNormal = Boolean(mat.normalTexture && rm.shaderProgram.uUseNormalMap);
          hasEmissive = Boolean(mat.emissiveTexture && rm.shaderProgram.uUseEmissiveMap);
        }

        // Reuse cached element buffer for indices (prevents per-frame GPU buffer leak)
        if (!mesh._materialIndexBuffers) {
          mesh._materialIndexBuffers = new Array(mesh.indicesPerMaterial.length);
        }
        let buffer = mesh._materialIndexBuffers[i];
        if (!buffer) {
          buffer = engine.gl.createBuffer();
          engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, buffer);
          engine.gl.bufferData(
            engine.gl.ELEMENT_ARRAY_BUFFER,
            new Uint16Array(x),
            engine.gl.STATIC_DRAW
          );
          mesh._materialIndexBuffers[i] = buffer;
        } else {
          engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, buffer);
        }
        const numItems = x.length;

        if (isShadowPass && shadowProg) {
          shadowProg.setMatrixUniforms({ scale: this.scale, sampler: 0.0 });
        } else if (isPickerPass) {
          // During picker pass, only set picker shader uniforms
          rm.effectPrograms['picker'].setMatrixUniforms({
            scale: this.scale,
            id: this.getPickingId(),
            sampler: 0.0,
          });
        } else {
          // During normal render, set main shader uniforms
          const mat = mesh.materialsByIndex[i] || {};
          rm.shaderProgram.setMatrixUniforms({
            isSelected: this.isSelected,
            receiveShadow: this.receiveShadow !== false,
            swayWeight: this.swayWeight || 0,
            emissiveColor: mat.Ke || [0, 0, 0],
            colorMultiplier: this.isSelected
              ? this.engine.frameCount & 0x8
                ? [1, 0, 0, 1]
                : [1, 1, 0, 1]
              : [1, 1, 1, 1],
            scale: this.scale,
            sampler: 0.0,
          });
          if (hasNormal) {
            engine.gl.activeTexture((engine.gl.TEXTURE0 ?? 33984) + 3);
            engine.gl.bindTexture(engine.gl.TEXTURE_2D, mat.normalTexture);
            if (rm.shaderProgram.uNormalMap) engine.gl.uniform1i(rm.shaderProgram.uNormalMap, 3);
            engine.gl.uniform1f(rm.shaderProgram.uUseNormalMap, 1.0);
            if (rm.shaderProgram.uNormalStrength) {
              engine.gl.uniform1f(rm.shaderProgram.uNormalStrength, this.normalStrength ?? 1.0);
            }
          }
          if (hasEmissive) {
            engine.gl.activeTexture((engine.gl.TEXTURE0 ?? 33984) + 4);
            engine.gl.bindTexture(engine.gl.TEXTURE_2D, mat.emissiveTexture);
            if (rm.shaderProgram.uEmissiveMap)
              engine.gl.uniform1i(rm.shaderProgram.uEmissiveMap, 4);
            engine.gl.uniform1f(rm.shaderProgram.uUseEmissiveMap, 1.0);
            if (rm.shaderProgram.uEmissiveStrength) {
              engine.gl.uniform1f(rm.shaderProgram.uEmissiveStrength, this.emissiveStrength ?? 1.4);
            }
          }
          if (hasNormal || hasEmissive) {
            engine.gl.activeTexture(engine.gl.TEXTURE0 ?? 33984);
          }
        }
        engine.gl.drawElements(engine.gl.TRIANGLES, numItems, engine.gl.UNSIGNED_SHORT, 0);
        if (!isPickerPass && !isShadowPass) {
          if (hasNormal) engine.gl.uniform1f(rm.shaderProgram.uUseNormalMap, 0.0);
          if (hasEmissive) engine.gl.uniform1f(rm.shaderProgram.uUseEmissiveMap, 0.0);
          if (rm.shaderProgram.uEmissiveColor) {
            engine.gl.uniform3fv(rm.shaderProgram.uEmissiveColor, [0, 0, 0]);
          }
        }
      });
    } else {
      // no materials
      if (mesh?.indexBuffer) {
        engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
      }

      if (!isPickerPass && !isShadowPass) {
        // Only set material properties during normal render
        // Diffuse
        engine.gl.uniform3fv(rm.shaderProgram.uDiffuse, [0.7, 0.7, 0.7]);
        // Specular
        engine.gl.uniform3fv(rm.shaderProgram.uSpecular, [0.15, 0.15, 0.18]);
        engine.gl.uniform1f(rm.shaderProgram.uSpecularExponent, 16);
      }

      if (isShadowPass && shadowProg) {
        shadowProg.setMatrixUniforms({ scale: this.scale, sampler: 0.0 });
      } else if (isPickerPass) {
        // During picker pass, only set picker shader uniforms
        rm.effectPrograms['picker'].setMatrixUniforms({
          scale: this.scale,
          id: this.getPickingId(),
          sampler: 0.0,
        });
      } else {
        // During normal render, set main shader uniforms
        rm.shaderProgram.setMatrixUniforms({
          isSelected: this.isSelected,
          receiveShadow: this.receiveShadow !== false,
          swayWeight: this.swayWeight || 0,
          colorMultiplier: this.isSelected
            ? this.engine.frameCount & 0x8
              ? [1, 0, 0, 1]
              : [1, 1, 0, 1]
            : [1, 1, 1, 1],
          scale: this.scale,
          sampler: 0.0,
        });
      }
      if (mesh?.indexBuffer) {
        engine.gl.drawElements(
          engine.gl.TRIANGLES,
          mesh.indexBuffer.numItems,
          engine.gl.UNSIGNED_SHORT,
          0
        );
      } else if (mesh?.count) {
        engine.gl.drawArrays(engine.gl.TRIANGLES, 0, mesh.count);
      }
    }

    if (mesh?.vao) engine.gl.bindVertexArray(null);
  };

  /**
   * Return id for picking (based on colour pixel translation)
   * @returns
   */
  getPickingId = () => {
    const id = [
      ((this.objId >> 0) & 0xff) / 0xff,
      ((this.objId >> 8) & 0xff) / 0xff,
      ((this.objId >> 16) & 0xff) / 0xff,
      255,
    ];
    return id;
  };

  /**
   * Returns the AABB for this object.
   * @returns {AABB}
   */
  getAABB = () => {
    const cx = (this.pos?.x ?? 0) + (this.drawOffset?.x ?? 0.5);
    const cy = (this.pos?.y ?? 0) + (this.drawOffset?.y ?? 0.5);
    const pz = this.pos?.z ?? 0;
    const fp = this.contactFootprint;
    if (Array.isArray(fp)) {
      const [ux, uy, uz] = Array.isArray(this.userScale) ? this.userScale : [1, 1, 1];
      const hw = Math.max(0.08, ((Number(fp[0]) || 0.5) * ux) / 2);
      const hd = Math.max(0.08, ((Number(fp[1]) || 0.5) * uy) / 2);
      const h = Math.max(
        0.2,
        fp[2] != null ? Number(fp[2]) * uz : this.size.z * (this.scale?.z ?? 1)
      );
      return new AABB(new Vector(cx - hw, cy - hd, pz), new Vector(cx + hw, cy + hd, pz + h));
    }
    if (fp && typeof fp === 'object') {
      const [ux, uy, uz] = Array.isArray(this.userScale) ? this.userScale : [1, 1, 1];
      const hw = Math.max(0.08, Number(fp.halfW ?? 0.4) * ux);
      const hd = Math.max(0.08, Number(fp.halfD ?? 0.4) * uy);
      const h = Math.max(0.2, Number(fp.height ?? 1.0) * uz);
      const ox = Number(fp.offsetX ?? 0) * ux;
      const oy = Number(fp.offsetY ?? 0) * uy;
      return new AABB(
        new Vector(cx + ox - hw, cy + oy - hd, pz),
        new Vector(cx + ox + hw, cy + oy + hd, pz + h)
      );
    }
    const worldSize = this.size.mul3(this.scale);
    const halfX = Math.max(0.08, worldSize.x * 0.5);
    const halfY = Math.max(0.08, worldSize.y * 0.5);
    const heightZ = Math.max(0.2, worldSize.z);
    return new AABB(
      new Vector(cx - halfX, cy - halfY, pz),
      new Vector(cx + halfX, cy + halfY, pz + heightZ)
    );
  };

  /**
   * draw object with textures / materials
   */
  drawObj = () => {
    let { engine, mesh } = this;
    const rm = engine.renderManager;
    const isPickerPass = rm.isPickerPass;
    const isShadowPass = Boolean(rm.isShadowPass);
    const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;

    if (mesh?.vao) engine.gl.bindVertexArray(mesh.vao);

    if (isShadowPass && shadowProg) {
      if (mesh?.indexBuffer) {
        engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
      }
      shadowProg.setMatrixUniforms({ scale: this.scale, sampler: 0.0 });
      if (mesh?.indexBuffer) {
        engine.gl.drawElements(
          engine.gl.TRIANGLES,
          mesh.indexBuffer.numItems,
          engine.gl.UNSIGNED_SHORT,
          0
        );
      } else if (mesh?.count) {
        engine.gl.drawArrays(engine.gl.TRIANGLES, 0, mesh.count);
      }
      if (mesh?.vao) engine.gl.bindVertexArray(null);
      return;
    }

    if (rm.shaderProgram.aTextureCoord >= 0) {
      engine.gl.disableVertexAttribArray(rm.shaderProgram.aTextureCoord);
    }
    if (mesh?.indexBuffer) {
      engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    }

    if (!isPickerPass) {
      // Set material properties for non-textured objects
      engine.gl.uniform3fv(rm.shaderProgram.uDiffuse, [0.7, 0.7, 0.7]);
      engine.gl.uniform3fv(rm.shaderProgram.uSpecular, [0.15, 0.15, 0.18]);
      engine.gl.uniform1f(rm.shaderProgram.uSpecularExponent, 16);
    }

    if (isPickerPass) {
      // During picker pass, only set picker shader uniforms
      rm.effectPrograms['picker'].setMatrixUniforms({
        scale: this.scale,
        id: this.getPickingId(),
        sampler: 1.0,
      });
    } else {
      // During normal render, set main shader uniforms
      rm.shaderProgram.setMatrixUniforms({
        isSelected: false,
        receiveShadow: this.receiveShadow !== false,
        colorMultiplier: [1, 1, 1, 1],
        scale: this.scale,
        swayWeight: this.swayWeight || 0,
        sampler: 1.0,
      });
    }
    if (mesh?.indexBuffer) {
      engine.gl.drawElements(
        engine.gl.TRIANGLES,
        mesh.indexBuffer.numItems,
        engine.gl.UNSIGNED_SHORT,
        0
      );
    } else if (mesh?.count) {
      engine.gl.drawArrays(engine.gl.TRIANGLES, 0, mesh.count);
    }
    if (mesh?.vao) engine.gl.bindVertexArray(null);
  };

  /**
   * Draw Object
   * @returns
   */
  draw = () => {
    if (!this.loaded || this.visible === false || this.removed) return;
    const rm = this.engine?.renderManager;
    const isShadowPass = Boolean(rm?.isShadowPass);
    if (
      isShadowPass &&
      (this.castShadow === false || rm?.shadowManager?.config?.castFromObjects === false)
    ) {
      return;
    }
    // Increment object draw counter for debug metrics (skip shadow pass)
    if (!isShadowPass && rm && rm.debug) {
      rm.debug.objectsDrawn++;
    }

    let { engine, mesh } = this;
    // setup obj attributes (skip main-shader normal/texcoord toggles during shadow pass)
    if (!isShadowPass) {
      engine.gl.enableVertexAttribArray(engine.renderManager.shaderProgram.aVertexNormal);
      engine.gl.enableVertexAttribArray(engine.renderManager.shaderProgram.aTextureCoord);
    }
    // initialize buffers
    engine.renderManager.mvPushMatrix();

    // position object
    translate(
      this.engine.renderManager.uModelMat,
      this.engine.renderManager.uModelMat,
      this.drawOffset.toArray()
    );
    translate(
      this.engine.renderManager.uModelMat,
      this.engine.renderManager.uModelMat,
      this.pos.toArray()
    );
    rotate(
      this.engine.renderManager.uModelMat,
      this.engine.renderManager.uModelMat,
      degToRad(90),
      [1, 0, 0]
    );
    // rotate object (supports signed per-axis Euler degrees)
    if (this.rotation && this.rotation.toArray) {
      const [rx, ry, rz] = this.rotation.toArray();
      if (rx) {
        rotate(
          this.engine.renderManager.uModelMat,
          this.engine.renderManager.uModelMat,
          degToRad(rx),
          [1, 0, 0]
        );
      }
      if (ry) {
        rotate(
          this.engine.renderManager.uModelMat,
          this.engine.renderManager.uModelMat,
          degToRad(ry),
          [0, 1, 0]
        );
      }
      if (rz) {
        rotate(
          this.engine.renderManager.uModelMat,
          this.engine.renderManager.uModelMat,
          degToRad(rz),
          [0, 0, 1]
        );
      }
    }

    // Draw Object
    const uvs = mesh?.uvs || mesh?.textures;
    if (this.isGLTF) {
      this.drawGLTF();
    } else if (!mesh || !uvs) {
      debugWarn('ModelObject', `ModelObject.draw: No valid mesh data`);
      engine.renderManager.mvPopMatrix();
      return;
    } else if (!uvs.length) {
      this.drawObj();
    } else {
      this.drawTexturedObj();
    }
    engine.renderManager.mvPopMatrix();
    // clear obj rendering attributes
    if (!isShadowPass) {
      engine.gl.enableVertexAttribArray(engine.renderManager.shaderProgram.aTextureCoord);
      engine.gl.disableVertexAttribArray(engine.renderManager.shaderProgram.aVertexNormal);
    }
    if (!isShadowPass && !rm?.isPickerPass && this.hasActiveSpeechBubble()) {
      const camYawDeg =
        typeof rm?.camera?.getEffectiveYawDeg === 'function'
          ? rm.camera.getEffectiveYawDeg()
          : (rm?.camera?.cameraAngle || 0) * (rm?.camera?.cameraVector?.z || 0);
      const anchor = [
        (this.pos?.x ?? 0) + (this.drawOffset?.x ?? 0.5),
        (this.pos?.y ?? 0) + (this.drawOffset?.y ?? 0.5),
        (this.pos?.z ?? 0) + (this.drawOffset?.z ?? 0),
      ];
      drawEntitySpeechBubble(this, anchor, camYawDeg);
    }
  };

  /**
   * Set Facing
   * @param {*} facing
   */
  setFacing = facing => {
    if (facing) this.facing = facing;
    this.rotation = Direction.objectSequence(facing);
  };

  /**
   * Add Action to Queue
   * @param {Action} action
   * @returns {Promise<void>}
   */
  async addAction(action) {
    action = await Promise.resolve(action);
    if (this.actionDict[action.id]) this.removeAction(action.id);
    this.actionDict[action.id] = action;
    this.actionList.push(action);
  }

  /**
   * Remove Action
   * @param {*} id
   */
  removeAction = id => {
    this.actionList = this.actionList.filter(action => action.id !== id);
    delete this.actionDict[id];
  };

  /**
   * Remove Action
   */
  removeAllActions = () => {
    this.actionList = [];
    this.actionDict = {};
  };

  /**
   * Outer Tick Handler
   * @param {number} time
   * @returns
   */
  /**
   * Return available GLTF animation clip names on this object.
   * @returns {string[]}
   */
  getAnimationNames = () => (this.gltfAnimations || []).map(a => a.name);

  /**
   * Play a GLTF animation clip by name or index.
   */
  playAnimation = (
    clipNameOrIndex,
    { loop = this.animationLoop, speed = this.animationSpeed, reset = true } = {}
  ) => {
    if (!this.isGLTF || !Array.isArray(this.gltfAnimations) || this.gltfAnimations.length === 0) {
      return false;
    }
    this.animation = clipNameOrIndex;
    this.animationLoop = Boolean(loop);
    this.animationSpeed = Number.isFinite(speed) ? speed : 1;
    this.animationPlaying = true;
    if (reset) this.animationTime = 0;
    this._lastAnimTickMs = null;
    this._gltfPose = evaluateGLTFAnimation(
      this.gltfAnimations,
      this.gltfNodes,
      this.animation,
      this.animationTime,
      this.animationLoop
    );
    return true;
  };

  /**
   * Pause / stop GLTF animation playback.
   */
  stopAnimation = () => {
    this.animationPlaying = false;
    this._lastAnimTickMs = null;
  };

  /**
   * Advance GLTF animation clock and update evaluated node TRS pose.
   */
  updateGLTFAnimation = timeMs => {
    if (!this.isGLTF || !this.animationPlaying || !this.gltfAnimations?.length) return;
    if (this._lastAnimTickMs == null) {
      this._lastAnimTickMs = timeMs;
    }
    const dtSec = Math.max(0, Math.min(0.25, (timeMs - this._lastAnimTickMs) / 1000));
    this._lastAnimTickMs = timeMs;
    this.animationTime += dtSec * (this.animationSpeed ?? 1);
    this._gltfPose = evaluateGLTFAnimation(
      this.gltfAnimations,
      this.gltfNodes,
      this.animation,
      this.animationTime,
      this.animationLoop
    );
  };

  tickOuter = time => {
    if (!this.loaded) return;
    this.updateGLTFAnimation(time);
    // Sort activities by increasing startTime, then by id (skip when <= 1 action)
    if (this.actionList.length > 1) {
      this.actionList.sort((a, b) => {
        const dt = a.startTime - b.startTime;
        if (dt !== 0) return dt;
        return a.id > b.id ? 1 : -1;
      });
    }
    // Run & Queue for Removal when complete
    let toRemove = [];
    this.actionList.forEach(action => {
      if (!action.loaded || action.startTime > time) return;
      if (action.tick(time)) {
        toRemove.push(action); // remove from backlog
        action.onComplete(); // call completion handler
      }
    });
    // clear completed activities
    toRemove.forEach(action => this.removeAction(action.id));
    // tick
    if (this.tick) this.tick(time);
  };

  /**
   * Hook for sprite implementations
   */
  init = () => {
    debug('ModelObject', '- object hook', this.id, this.pos, this.objId);
  };

  /**
   * speak
   * @param {*} text
   * @param {*} showBubble
   */
  ensureSpeechBubble = () => {
    this.enableSpeech = true;
    const rm = this.engine?.resourceManager;
    const render = this.engine?.renderManager;
    const gl = this.engine?.gl;
    if ((!this.speech || typeof this.speech.show !== 'function') && rm?.loadSpeech) {
      this.speech = rm.loadSpeech(this.id || `obj_${this.objId}`, this.engine?.mipmap || null);
    }
    if (!this.speechTexBuf && render?.createBuffer && gl) {
      this.speechTexBuf = render.createBuffer(this.getSpeechBubbleTexture(), gl.DYNAMIC_DRAW, 2);
    }
    if (!this.speechVerBuf && render?.createBuffer && gl) {
      const topZ = Math.max(0.8, (this.size?.z ?? 1) * (this.scale?.z ?? 1));
      this.speechVerBuf = render.createBuffer(buildSpeechBubbleVertices(topZ), gl.STATIC_DRAW, 3);
    }
    return this.speech;
  };

  showBubble = (text, options = {}) => {
    const clean = String(text ?? '').trim();
    if (!clean) {
      this.hideBubble();
      return;
    }
    const speech = this.ensureSpeechBubble();
    const dur =
      options.duration === 0 || options.duration === Infinity
        ? null
        : Math.max(250, Number(options.duration) || 3200);
    this.speechBubble = {
      text: clean,
      style: options.style || this.bubbleStyle || 'default',
      speaker: options.speaker ?? null,
      expiresAt: dur != null ? Date.now() + dur : null,
    };
    if (speech && typeof speech.show === 'function') {
      speech.show(clean, {
        ...options,
        style: this.speechBubble.style,
        speaker: this.speechBubble.speaker,
      });
    }
  };

  hideBubble = () => {
    this.speechBubble = null;
    if (this.speech && typeof this.speech.hide === 'function') {
      this.speech.hide();
    } else if (this.speech?.clearHud) {
      this.speech.clearHud();
    }
  };

  hasActiveSpeechBubble = (nowMs = Date.now()) => {
    if (this.speech && typeof this.speech.isActive === 'function') {
      const active = this.speech.isActive(nowMs);
      if (!active && this.speechBubble) this.speechBubble = null;
      return active;
    }
    if (!this.speechBubble?.text) return false;
    if (this.speechBubble.expiresAt != null && nowMs >= this.speechBubble.expiresAt) {
      this.speechBubble = null;
      return false;
    }
    return true;
  };

  speak = (text, showBubble = false, dialogue = {}) => {
    if (!text) {
      this.hideBubble();
      return;
    }
    if (!dialogue.bubbleOnly && this.engine?.hud?.scrollText) {
      this.textbox = this.engine.hud.scrollText(this.id + ':> ' + text, true, {
        portrait: this.portrait ?? false,
      });
    }
    if (showBubble || dialogue.bubbleOnly) {
      this.showBubble(text, dialogue);
    }
  };

  /**
   * handles interaction -- default (should be overridden in definition)
   * @param {*} sprite
   * @param {*} finish
   * @returns
   */
  interact = async (sprite, finish) => {
    let ret = null;
    // React based on internal state
    switch (this.state) {
      default:
        break;
    }
    // If completion handler passed through - call it when done
    if (finish) finish(true);
    return ret;
  };

  /**
   * Change direction
   * @param {*} facing
   * @returns
   */
  faceDir = facing => {
    if (this.facing === facing || facing === Direction.None) return null;
    return ActionLoader.load(this.engine, 'face', [facing], this);
  };

  /**
   * set message (for chat bubbles)
   */
  setGreeting = (greeting, options = {}) => {
    this.greeting = String(greeting ?? '').trim();
    if (this.greeting) {
      this.showBubble(this.greeting, {
        duration: options.duration ?? 4000,
        style: options.style || 'default',
        speaker: options.speaker ?? null,
      });
    } else {
      this.hideBubble();
    }
    return ActionLoader.load(this.engine, 'greeting', [this.greeting, { autoclose: true }], this);
  };

  /**
   * Removes this 3D object from its zone, physics simulation, and GPU memory.
   */
  destroy = () => {
    this.removed = true;
    this.visible = false;
    this.blocking = false;
    this.engine?.physicsManager?.removeStaticBody?.(this);
    if (this.isLit && this.lightIndex != null) {
      this.engine?.renderManager?.lightManager?.removeLight?.(this.id);
    }
    if (this.zone && typeof this.zone.removeObject === 'function' && this.id) {
      this.zone.removeObject(this.id);
    }
    this.dispose();
  };

  /**
   * Release WebGL buffers and textures owned by this ModelObject.
   */
  dispose = () => {
    const gl = this.engine?.gl;
    if (!gl) return;
    if (this.mesh) {
      if (Array.isArray(this.mesh._materialIndexBuffers)) {
        for (const buf of this.mesh._materialIndexBuffers) {
          if (buf) gl.deleteBuffer(buf);
        }
        this.mesh._materialIndexBuffers = null;
      }
      if (this.mesh.vao) {
        gl.deleteVertexArray?.(this.mesh.vao);
        this.mesh.vao = null;
      }
      if (Array.isArray(this.mesh._vaoBuffers)) {
        for (const buf of this.mesh._vaoBuffers) {
          if (buf) gl.deleteBuffer(buf);
        }
        this.mesh._vaoBuffers = null;
      }
      if (this.mesh.indexBuffer) {
        gl.deleteBuffer(this.mesh.indexBuffer);
        this.mesh.indexBuffer = null;
      }
      if (Array.isArray(this.mesh.materialsByIndex)) {
        for (const mat of this.mesh.materialsByIndex) {
          if (mat?.glTexture) {
            gl.deleteTexture(mat.glTexture);
            mat.glTexture = null;
          }
        }
      }
    }
    if (Array.isArray(this._gltfBuffers)) {
      for (const buffers of this._gltfBuffers) {
        if (buffers.position) gl.deleteBuffer(buffers.position);
        if (buffers.normal) gl.deleteBuffer(buffers.normal);
        if (buffers.uv) gl.deleteBuffer(buffers.uv);
        if (buffers.index) gl.deleteBuffer(buffers.index);
      }
      this._gltfBuffers = null;
    }
    if (this.speechVerBuf) {
      gl.deleteBuffer(this.speechVerBuf);
      this.speechVerBuf = null;
    }
    if (this.speechTexBuf) {
      gl.deleteBuffer(this.speechTexBuf);
      this.speechTexBuf = null;
    }
  };
}
