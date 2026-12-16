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

import ModelObject from '@Engine/core/resource/ModelObject.js';
import { loadGLTFFromZip } from './gltf.js';
import RemotePackage from '../RemotePackage.js';
import { debug } from '../debugLogger.js';

//helps load models
export class ObjectLoader {
  /**
   * Creates a new ObjectLoader instance.
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.definitions = [];
    this.instances = {};
  }

  /**
   * Loads the resource.
   * @param {ModelObject} model - Model.
   * @param {*} afterLoad - After load.
   * @param {*} runConfigure - Run configure.
   * @returns {Promise<*>}
   */
  async load(model, afterLoad, runConfigure) {
    return this.loadFromZip(RemotePackage, model, afterLoad, runConfigure);
  }

  /**
   * Load 3d model.
   * @param {JSZip} zip - ZIP.
   * @param {ModelObject} model - Model.
   * @returns {Promise<null>}
   */
  async loadFromZip(zip, model) {
    let afterLoad = arguments[2];
    let runConfigure = arguments[3];
    if (typeof zip.has === 'function') {
      const modelPaths = [
        `models/${model.type}.glb`,
        `models/${model.type}.gltf`,
        `models/${model.type}.obj`,
      ];
      const available = await Promise.all(modelPaths.map(path => zip.has(path)));
      if (!available.some(Boolean)) {
        console.warn(
          `Skipping model object "${model.id}": no model asset found for "${model.type}"`
        );
        return null;
      }
    }
    debug('ObjectLoader', `Loading model ${model.id} from zip`);
    if (!this.instances[model.id]) {
      this.instances[model.id] = [];
    }

    let instance = new ModelObject(this.engine);
    // Copy model properties to instance
    Object.assign(instance, model);
    instance.type = model.type;
    instance.id = model.id;

    // Check for GLTF first (.glb or .gltf), fall back to OBJ
    const gltfBase = `models/${instance.type}`;
    let gltfData = null;
    try {
      gltfData = await loadGLTFFromZip(zip, gltfBase);
    } catch (e) {
      // No GLTF, try OBJ
    }

    if (gltfData) {
      debug('ObjectLoader', `Loading GLTF model ${model.id}`);
      instance.gltfMeshes = gltfData.meshes;
      instance.gltfMaterials = gltfData.materials;
      instance.gltfNodes = gltfData.nodes;
      instance.gltfSkins = gltfData.skins;
      instance.gltfAnimations = gltfData.animations;
      instance.isGLTF = true;
      instance.templateLoaded = true;

      if (model.animation !== undefined) instance.animation = model.animation;
      if (model.animationLoop !== undefined) instance.animationLoop = Boolean(model.animationLoop);
      if (typeof model.animationSpeed === 'number') instance.animationSpeed = model.animationSpeed;
      if (model.animationAutoplay !== undefined)
        instance.animationAutoplay = Boolean(model.animationAutoplay);

      if (runConfigure) runConfigure(instance);
      if (afterLoad) {
        await afterLoad(instance);
      } else {
        instance.loaded = true;
      }
      return instance;
    }

    // New Instance (OBJ path)
    const objFilename = `models/${instance.type}.obj`;
    const mtlFilename =
      typeof model.mtl === 'string' ? `models/${model.mtl}` : `models/${instance.type}.mtl`;

    // Extract OBJ text
    const objFile = zip.file(objFilename);
    if (!objFile) {
      console.error(`Failed to find OBJ file: ${objFilename}`);
      return null;
    }
    const objText = await objFile.async('string');

    // Parse OBJ
    const meshes = this.engine.resourceManager.objHelper.parseOBJ(objText);

    // Extract and parse MTL if present (explicit model.mtl or auto-discovered sibling .mtl)
    let materials = {};
    if (mtlFilename && typeof mtlFilename === 'string') {
      try {
        const hasMtl =
          typeof zip.has === 'function'
            ? await zip.has(mtlFilename)
            : Boolean(zip.file(mtlFilename));
        const mtlFile = hasMtl ? zip.file(mtlFilename) : null;
        if (mtlFile) {
          const mtlText = await mtlFile.async('string');
          materials = this.engine.resourceManager.objHelper.parseMTL(mtlText);
        } else if (typeof model.mtl === 'string') {
          console.warn(`MTL file not found in zip: ${mtlFilename}`);
        }
      } catch (err) {
        console.warn(`Failed to load MTL ${mtlFilename}:`, err);
      }
    }

    // Assign materials to meshes
    this.engine.resourceManager.objHelper.assignMaterials(meshes, materials);

    // Load textures from zip
    await this.engine.resourceManager.objHelper.loadTextures(meshes, { zip, root: 'textures' });

    // Convert parseOBJ format to legacy format for compatibility
    // parseOBJ uses: positions, normals, uvs
    // legacy expects: vertices, vertexNormals, textures, indices
    meshes.forEach(mesh => {
      if (mesh.positions) {
        mesh.vertices = mesh.positions;
        mesh.vertexNormals = mesh.normals || [];
        mesh.textures = mesh.uvs || [];
        mesh.indices = mesh.indices || new Array(mesh.vertices.length / 3).fill(0).map((_, i) => i);
      }
    });

    // Initialize WebGL buffers for first mesh (or create composite mesh)
    let compositeMesh = meshes[0] || {};
    if (meshes.length > 1) {
      // Combine multiple meshes into one
      let totalVertices = 0;
      let allVertices = [];
      let allNormals = [];
      let allTextures = [];
      let allIndices = [];

      meshes.forEach(mesh => {
        if (mesh.vertices) {
          const vertexOffset = totalVertices;
          allVertices.push(...mesh.vertices);
          allNormals.push(...(mesh.vertexNormals || []));
          allTextures.push(...(mesh.textures || []));

          // Add indices with offset
          const meshIndices =
            mesh.indices || new Array(mesh.vertices.length / 3).fill(0).map((_, i) => i);
          allIndices.push(...meshIndices.map(i => i + vertexOffset));

          totalVertices += mesh.vertices.length / 3;
        }
      });

      compositeMesh = {
        vertices: allVertices,
        vertexNormals: allNormals,
        textures: allTextures,
        indices: allIndices,
        materials: materials,
      };
    }

    // Set materialsByIndex for compatibility with drawTexturedObj
    compositeMesh.materialsByIndex = {};
    const matKeys = Object.keys(materials);
    if (matKeys.length > 0) {
      compositeMesh.materialsByIndex[0] = materials[matKeys[0]];
      // Assign texture: check materialProps.glTexture (set by loadTextures) or mesh.texture
      const mat = compositeMesh.materialsByIndex[0];
      if (mat.glTexture) {
        // Already set by loadTextures — nothing to do
      } else if (meshes[0] && meshes[0].texture) {
        mat.glTexture = meshes[0].texture;
      }
      // Ensure map_Kd is present for renderer check
      if (mat.map_Kd && mat.glTexture) {
        debug('ObjectLoader', `Texture bound for material ${matKeys[0]}`);
      }
    } else {
      compositeMesh.materialsByIndex[0] = {
        Kd: [0.7, 0.7, 0.7],
        Ks: [0.1, 0.1, 0.2],
        Ns: 2,
      };
    }
    compositeMesh.indicesPerMaterial = [compositeMesh.indices];

    // Initialize WebGL buffers
    this.engine.resourceManager.objHelper.initLegacyBuffers(compositeMesh);

    // Set the mesh on the instance
    instance.mesh = compositeMesh;

    instance.templateLoaded = true;

    // Update Existing
    this.instances[instance.id].forEach(function (instance) {
      if (instance.afterLoad) instance.afterLoad(instance.instance);
    });

    // Configure if needed
    if (runConfigure) runConfigure(instance);

    // once loaded — await afterLoad (matching GLTF path) so ModelObject.onLoadFromZip
    // finishes binding tileset callbacks before loaded is set to true
    if (afterLoad) {
      if (instance.templateLoaded) await afterLoad(instance);
      else this.instances[instance.id].push({ instance, afterLoad });
    } else {
      instance.loaded = true;
    }
    return instance;
  }
}
