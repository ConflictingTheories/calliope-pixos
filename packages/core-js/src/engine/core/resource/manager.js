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
import { Texture, ColorTexture } from './texture.js';
import Speech from '../scene/speech.js';

// ObjHelper - modern OBJ/MTL loader
import ObjHelper from '../../utils/ObjHelper.js';
import GLEngine from '../index.js';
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

      // NOTE: Future centralization targets include:
      // - Tilesets (currently managed by TilesetLoader in zones)
      // - Fonts (currently loaded ad-hoc)
      // - Shaders (currently managed by RenderManager)
      // - Sound effects and music (expanding AudioLoader coverage)
      // This centralization will improve resource lifecycle management and reduce duplication.

      ResourceManager._instance = this;
    } else if (engine) {
      // Singleton reuse: rebind to the live engine and rebuild the
      // gl-bound helper (its WebGL context belongs to the old canvas).
      const inst = ResourceManager._instance;
      inst.engine = engine;
      if (engine.gl) {
        inst.objHelper = new ObjHelper(engine.gl);
      }
    }

    return ResourceManager._instance;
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
    if (this.textures[src]) return this.textures[src];
    let imageData = await zip.file(`textures/${src}`).async('arrayBuffer');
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
