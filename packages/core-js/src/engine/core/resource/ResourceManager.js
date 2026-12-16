/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

// Absolute imports
import { AudioLoader } from '../../utils/loaders/AudioLoader.js';

// Relative imports
import { Texture } from './Texture.js';
import Speech from '../scene/Speech.js';

// ObjHelper - modern OBJ/MTL loader
import ObjHelper from '../../utils/ObjHelper.js';
import Resources from '../../utils/resources.js';

/**
 * ResourceManager - Manages loading and caching of game resources like textures, audio, models, etc.
 */
export default class ResourceManager {
  /**
   * Creates an instance of ResourceManager.
   * @param {GLEngine} engine - The game engine instance.
   * @returns {ResourceManager} The singleton instance.
   */
  constructor(engine) {
    if (!ResourceManager._instance) {
      /** @type {GLEngine} */
      this.engine = engine;
      /** @type {WebGL2RenderingContext|WebGLRenderingContext|null} */
      this._gl = engine?.gl || null;

      /** @type {ObjHelper} */
      this.objHelper = new ObjHelper(engine.gl);
      /** @type {AudioLoader} */
      this.audioLoader = new AudioLoader(this);

      // ASSETS
      /** @type {Object.<string, Texture>} */
      this.textures = {};
      /** @type {Object.<string, ColorTexture>} */
      this.colors = {};
      /** @type {Object.<string, Speech>} */
      this.speeches = {};

      ResourceManager._instance = this;
    } else if (engine) {
      // Singleton reuse: rebind to the live engine and clear GL-bound caches
      // whenever the WebGL context changes so stale textures aren't bound.
      const inst = ResourceManager._instance;
      const glChanged = Boolean(engine.gl && inst._gl && engine.gl !== inst._gl);
      inst.engine = engine;
      if (glChanged) {
        inst.resetGlCaches();
      }
      if (engine.gl) {
        inst._gl = engine.gl;
        inst.objHelper = new ObjHelper(engine.gl);
      }
    }

    return ResourceManager._instance;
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
      console.warn(`[ResourceManager] Texture not found in zip: ${src}`);
      return null;
    }
    let imageData = await file.async('arrayBuffer');
    let buffer = new Uint8Array(imageData);
    let blob = new Blob([buffer.buffer]);
    let dataUrl = URL.createObjectURL(blob);
    this.textures[src] = new Texture(dataUrl, this.engine);
    return this.textures[src];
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
