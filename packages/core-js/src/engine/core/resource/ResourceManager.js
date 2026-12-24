/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

// Relative imports
import { Texture } from './Texture.js';
import Speech from '../scene/Speech.js';

// ObjHelper - modern OBJ/MTL loader
import ObjHelper from '../../utils/ObjHelper.js';
import Resources from '../../utils/resources.js';
import { debugWarn } from '../../utils/debugLogger.js';

/**
 * ResourceManager - Manages loading and caching of game resources like textures, audio, models, etc.
 */
export default class ResourceManager {
  /**
   * Creates an instance of ResourceManager bound to a specific engine.
   * @param {GLEngine} engine - The game engine instance.
   */
  constructor(engine) {
    /** @type {GLEngine} */
    this.engine = engine;
    /** @type {WebGL2RenderingContext|WebGLRenderingContext|null} */
    this._gl = engine?.gl || null;

    /** @type {ObjHelper} */
    this.objHelper = new ObjHelper(engine?.gl);

    // ASSETS
    /** @type {Object.<string, Texture>} */
    this.textures = {};
    /** @type {Object.<string, ColorTexture>} */
    this.colors = {};
    /** @type {Object.<string, Speech>} */
    this.speeches = {};
    /** @type {Map<string, Promise<Texture|null>>} */
    this._inFlightTextures = new Map();
  }

  /**
   * Clears cached textures/colors bound to a previous WebGL context and disposes GPU resources.
   * @param {GLEngine|null} [expectedEngine=null] - If provided, only resets when owned by this engine.
   */
  resetGlCaches(expectedEngine = null) {
    if (expectedEngine && this.engine && this.engine !== expectedEngine) return;
    const gl = this.engine?.gl;
    for (const tex of Object.values(this.textures || {})) {
      if (typeof tex?.dispose === 'function') {
        tex.dispose();
      } else if (gl && tex?.glTexture) {
        gl.deleteTexture(tex.glTexture);
        tex.glTexture = null;
      }
    }
    if (this._blobUrls && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const blobUrl of this._blobUrls) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          /* ignore */
        }
      }
      this._blobUrls.clear();
    }
    for (const col of Object.values(this.colors || {})) {
      if (typeof col?.dispose === 'function') {
        col.dispose();
      } else if (gl && col?.glTexture) {
        gl.deleteTexture(col.glTexture);
        col.glTexture = null;
      }
    }
    for (const sp of Object.values(this.speeches || {})) {
      sp?.dispose?.();
    }
    this.textures = {};
    this.colors = {};
    this.speeches = {};
    this._inFlightTextures.clear();
  }

  /**
   * Returns current cached GPU/asset resource counts for profiling & leak checks.
   * @returns {{ textures: number, colors: number, speeches: number, inFlightTextures: number }}
   */
  getStats() {
    return {
      textures: Object.keys(this.textures || {}).length,
      colors: Object.keys(this.colors || {}).length,
      speeches: Object.keys(this.speeches || {}).length,
      inFlightTextures: this._inFlightTextures?.size || 0,
    };
  }

  /**
   * Loads an OBJ model using ObjHelper (modern loader).
   * @param {string} objText - OBJ file content (string)
   * @param {string} [mtlText] - MTL file content (string, optional)
   * @param {Object} [textureMap] - Map of texture names to data URIs (optional)
   * @returns {Promise<ParsedMesh[]>} Array of parsed and initialized meshes
   */
  async loadModel(objText, mtlText = null, textureMap = null) {
    // Parse OBJ and MTL
    const meshes = this.objHelper.parseOBJ(objText);
    let materials = {};
    if (mtlText) {
      materials = this.objHelper.parseMTL(mtlText);
      this.objHelper.assignMaterials(meshes, materials);
    }
    // Load textures if provided
    if (textureMap) {
      await this.objHelper.loadTextures(meshes, textureMap);
    }
    // Initialize WebGL buffers
    this.objHelper.initBuffers(meshes);
    return meshes;
  }

  /**
   * Clean up WebGL resources for meshes loaded with ObjHelper.
   * @param {ParsedMesh[]} meshes
   */
  deleteModelBuffers(meshes) {
    this.objHelper.deleteMeshBuffers(meshes);
  }

  /**
   * Loads a texture from a source URL.
   * @param {string} src - The texture source URL.
   * @returns {Texture} The loaded texture.
   */
  loadTexture = src => {
    const textureUrl = Resources.textureRequestUrl(src);
    if (this.textures[textureUrl]) return this.textures[textureUrl];
    this.textures[textureUrl] = new Texture(textureUrl, this.engine);
    return this.textures[textureUrl];
  };

  /**
   * Loads a texture from a zip file.
   * @param {string} src - The texture filename in the zip.
   * @param {JSZip} zip - The zip file instance.
   * @returns {Promise<Texture>} The loaded texture.
   */
  loadTextureFromZip = async (src, zip) => {
    if (!src || !zip) return null;
    if (this.textures[src]) return this.textures[src];
    const inFlight = this._inFlightTextures.get(src);
    if (inFlight) return inFlight;

    const promise = (async () => {
      const clean = src.replace(/^\/+/, '');
      const candidates = clean.startsWith('textures/')
        ? [clean, src, clean.replace(/^textures\//, '')]
        : [`textures/${clean}`, clean, src];
      let file = null;
      for (const candidate of candidates) {
        file = zip.file(candidate);
        if (file) break;
      }
      if (!file) {
        debugWarn('ResourceManager', `[ResourceManager] Texture not found in zip: ${src}`);
        return null;
      }
      const imageData = await file.async('arrayBuffer');
      const buffer = new Uint8Array(imageData);
      const blob = new Blob([buffer.buffer]);
      const dataUrl = URL.createObjectURL(blob);
      if (!this._blobUrls) this._blobUrls = new Set();
      this._blobUrls.add(dataUrl);
      const tex = new Texture(dataUrl, this.engine);
      this.textures[src] = tex;
      return tex;
    })();

    this._inFlightTextures.set(src, promise);
    try {
      return await promise;
    } finally {
      this._inFlightTextures.delete(src);
    }
  };

  /**
   * Loads a speech instance.
   * @param {string} src - The speech source.
   * @param {HTMLCanvasElement} canvas - The canvas element.
   * @returns {Speech} The loaded speech instance.
   */
  loadSpeech = (src, canvas) => {
    if (this.speeches[src]) return this.speeches[src];
    this.speeches[src] = new Speech(canvas, this.engine, src);
    return this.speeches[src];
  };
}
