/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * modelDraw — Low-level WebGL rendering routines for `ModelObject`
 * (glTF 2.0 PBR meshes, textured OBJ/MTL meshes, and untextured OBJ meshes),
 * including directional shadow-pass and 1x1 FBO picker-pass shader paths.
 */

import { Vector } from '@Engine/utils/math/vector.js';
import { rotate, translate } from '@Engine/utils/math/matrix4.js';
import { debugWarn } from '../../utils/debugLogger.js';

const _modelScaleScratch = new Vector(1, 1, 1);
const DEFAULT_DIFFUSE = [0.7, 0.7, 0.7];
const DEFAULT_SPECULAR = [0.15, 0.15, 0.18];
const ZERO_EMISSIVE = [0, 0, 0];
const COLOR_WHITE = [1, 1, 1, 1];
const COLOR_SEL_A = [1, 0, 0, 1];
const COLOR_SEL_B = [1, 1, 0, 1];

/**
 * Draws a glTF 2.0 model with per-node animation TRS and PBR material uniforms.
 * @param {import('./ModelObject.js').default} obj
 */
export function drawModelGLTF(obj) {
  const { engine } = obj;
  const gl = engine.gl;
  const rm = engine.renderManager;

  if (!obj.gltfMeshes || obj.gltfMeshes.length === 0) {
    debugWarn('ModelObject', 'ModelObject.drawGLTF: No GLTF mesh data');
    return;
  }

  // Initialize WebGL buffers on first draw
  if (!obj._gltfBuffers) {
    obj._gltfBuffers = [];
    for (const meshData of obj.gltfMeshes) {
      const buffers = {};

      if (meshData.positions) {
        buffers.position = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meshData.positions), gl.STATIC_DRAW);
        buffers.positionCount = meshData.positions.length / 3;
      }

      if (meshData.normals) {
        buffers.normal = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meshData.normals), gl.STATIC_DRAW);
      }

      if (meshData.uvs) {
        buffers.uv = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(meshData.uvs), gl.STATIC_DRAW);
      }

      if (meshData.indices) {
        buffers.index = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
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
      buffers.meshIndex = meshData.meshIndex ?? obj._gltfBuffers.length;
      obj._gltfBuffers.push(buffers);
    }
  }

  for (const buffers of obj._gltfBuffers) {
    const ownerNode = (obj.gltfNodes || []).find(n => n.mesh === buffers.meshIndex);
    const animTrs = ownerNode && obj._gltfPose ? obj._gltfPose.get(ownerNode.index) : null;
    const trs = animTrs || ownerNode || null;

    rm.mvPushMatrix();
    let effScale = obj.scale;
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
        _modelScaleScratch.x = obj.scale.x * trs.scale[0];
        _modelScaleScratch.y = obj.scale.y * trs.scale[1];
        _modelScaleScratch.z = obj.scale.z * trs.scale[2];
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
        id: obj.getPickingId(),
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

      const mat = (obj.gltfMaterials || [])[buffers.materialIndex];
      if (mat) {
        const bc = mat.baseColor || [1, 1, 1, 1];
        gl.uniform3fv(rm.shaderProgram.uDiffuse, [bc[0], bc[1], bc[2]]);
        const metallic = mat.metallic ?? 1.0;
        const roughness = mat.roughness ?? 1.0;
        gl.uniform3fv(rm.shaderProgram.uSpecular, [metallic * 0.5, metallic * 0.5, metallic * 0.5]);
        gl.uniform1f(rm.shaderProgram.uSpecularExponent, (1 - roughness) * 100 + 2);
        gl.uniform1f(rm.shaderProgram.useDiffuse, 0.0);
      }

      rm.shaderProgram.setMatrixUniforms({
        isSelected: obj.isSelected,
        receiveShadow: obj.receiveShadow !== false,
        scale: effScale,
        swayWeight: obj.swayWeight || 0,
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
}

/**
 * Draws an OBJ model with per-material textures, normal maps, and emissive maps.
 * @param {import('./ModelObject.js').default} obj
 */
export function drawModelTexturedObj(obj) {
  const { engine, mesh } = obj;
  const rm = engine.renderManager;
  const isPickerPass = rm.isPickerPass;
  const isShadowPass = Boolean(rm.isShadowPass);
  const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;

  if (mesh?.vao) engine.gl.bindVertexArray(mesh.vao);

  // Fast single-draw path for shadow/picker passes when a unified index buffer exists
  if ((isShadowPass && shadowProg) || isPickerPass) {
    if (mesh?.indexBuffer) {
      engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
      if (isShadowPass && shadowProg) {
        shadowProg.setMatrixUniforms({ scale: obj.scale, sampler: 0.0 });
      } else if (isPickerPass) {
        rm.effectPrograms['picker'].setMatrixUniforms({
          scale: obj.scale,
          id: obj.getPickingId(),
          sampler: 0.0,
        });
      }
      engine.gl.drawElements(
        engine.gl.TRIANGLES,
        mesh.indexBuffer.numItems,
        engine.gl.UNSIGNED_SHORT,
        0
      );
      if (mesh?.vao) engine.gl.bindVertexArray(null);
      return;
    }
  }

  if (
    mesh &&
    mesh.indicesPerMaterial &&
    mesh.indicesPerMaterial.length >= 1 &&
    mesh.materialsByIndex &&
    Object.keys(mesh.materialsByIndex).length > 0
  ) {
    if (
      !isPickerPass &&
      !isShadowPass &&
      rm.shaderProgram &&
      rm._activeProgram !== rm.shaderProgram
    ) {
      engine.gl.useProgram(rm.shaderProgram);
      rm._activeProgram = rm.shaderProgram;
    }
    const selColor = obj.isSelected
      ? obj.engine.frameCount & 0x8
        ? COLOR_SEL_A
        : COLOR_SEL_B
      : COLOR_WHITE;
    mesh.indicesPerMaterial.forEach((x, i) => {
      let hasNormal = false;
      let hasEmissive = false;
      if (!isPickerPass && !isShadowPass) {
        const mat = mesh.materialsByIndex[i] || {};
        engine.gl.uniform3fv(rm.shaderProgram.uDiffuse, mat.Kd || DEFAULT_DIFFUSE);

        const hasTexture = mat.map_Kd && mat.glTexture;
        if (hasTexture) {
          obj.attach(mat.glTexture);
          engine.gl.uniform1f(rm.shaderProgram.useDiffuse, 1.0);
        } else {
          engine.gl.uniform1f(rm.shaderProgram.useDiffuse, 0.0);
        }

        engine.gl.uniform3fv(rm.shaderProgram.uSpecular, mat.Ks || DEFAULT_SPECULAR);
        engine.gl.uniform1f(rm.shaderProgram.uSpecularExponent, mat.Ns || 16);
        hasNormal = Boolean(mat.normalTexture && rm.shaderProgram.uUseNormalMap);
        hasEmissive = Boolean(mat.emissiveTexture && rm.shaderProgram.uUseEmissiveMap);
      }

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
        shadowProg.setMatrixUniforms({ scale: obj.scale, sampler: 0.0 });
      } else if (isPickerPass) {
        rm.effectPrograms['picker'].setMatrixUniforms({
          scale: obj.scale,
          id: obj.getPickingId(),
          sampler: 0.0,
        });
      } else {
        const mat = mesh.materialsByIndex[i] || {};
        rm.shaderProgram.setMatrixUniforms({
          isSelected: obj.isSelected,
          receiveShadow: obj.receiveShadow !== false,
          swayWeight: obj.swayWeight || 0,
          emissiveColor: mat.Ke || ZERO_EMISSIVE,
          colorMultiplier: selColor,
          scale: obj.scale,
          sampler: 0.0,
        });
        if (hasNormal) {
          engine.gl.activeTexture((engine.gl.TEXTURE0 ?? 33984) + 3);
          engine.gl.bindTexture(engine.gl.TEXTURE_2D, mat.normalTexture);
          if (rm.shaderProgram.uNormalMap) engine.gl.uniform1i(rm.shaderProgram.uNormalMap, 3);
          engine.gl.uniform1f(rm.shaderProgram.uUseNormalMap, 1.0);
          if (rm.shaderProgram.uNormalStrength) {
            engine.gl.uniform1f(rm.shaderProgram.uNormalStrength, obj.normalStrength ?? 1.0);
          }
        }
        if (hasEmissive) {
          engine.gl.activeTexture((engine.gl.TEXTURE0 ?? 33984) + 4);
          engine.gl.bindTexture(engine.gl.TEXTURE_2D, mat.emissiveTexture);
          if (rm.shaderProgram.uEmissiveMap) engine.gl.uniform1i(rm.shaderProgram.uEmissiveMap, 4);
          engine.gl.uniform1f(rm.shaderProgram.uUseEmissiveMap, 1.0);
          if (rm.shaderProgram.uEmissiveStrength) {
            engine.gl.uniform1f(rm.shaderProgram.uEmissiveStrength, obj.emissiveStrength ?? 1.4);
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
      }
    });
  } else {
    if (mesh?.indexBuffer) {
      engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    }

    if (!isPickerPass && !isShadowPass) {
      engine.gl.uniform3fv(rm.shaderProgram.uDiffuse, DEFAULT_DIFFUSE);
      engine.gl.uniform3fv(rm.shaderProgram.uSpecular, DEFAULT_SPECULAR);
      engine.gl.uniform1f(rm.shaderProgram.uSpecularExponent, 16);
    }

    if (isShadowPass && shadowProg) {
      shadowProg.setMatrixUniforms({ scale: obj.scale, sampler: 0.0 });
    } else if (isPickerPass) {
      rm.effectPrograms['picker'].setMatrixUniforms({
        scale: obj.scale,
        id: obj.getPickingId(),
        sampler: 0.0,
      });
    } else {
      rm.shaderProgram.setMatrixUniforms({
        isSelected: obj.isSelected,
        receiveShadow: obj.receiveShadow !== false,
        swayWeight: obj.swayWeight || 0,
        colorMultiplier: obj.isSelected
          ? obj.engine.frameCount & 0x8
            ? COLOR_SEL_A
            : COLOR_SEL_B
          : COLOR_WHITE,
        scale: obj.scale,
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
}

/**
 * Draws an untextured OBJ model (default diffuse/specular shading, shadow pass, or picker pass).
 * @param {import('./ModelObject.js').default} obj
 */
export function drawModelUntexturedObj(obj) {
  const { engine, mesh } = obj;
  const rm = engine.renderManager;
  const isPickerPass = rm.isPickerPass;
  const isShadowPass = Boolean(rm.isShadowPass);
  const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;

  if (mesh?.vao) engine.gl.bindVertexArray(mesh.vao);

  if (isShadowPass && shadowProg) {
    if (mesh?.indexBuffer) {
      engine.gl.bindBuffer(engine.gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    }
    shadowProg.setMatrixUniforms({ scale: obj.scale, sampler: 0.0 });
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
    engine.gl.uniform3fv(rm.shaderProgram.uDiffuse, DEFAULT_DIFFUSE);
    engine.gl.uniform3fv(rm.shaderProgram.uSpecular, DEFAULT_SPECULAR);
    engine.gl.uniform1f(rm.shaderProgram.uSpecularExponent, 16);
  }

  if (isPickerPass) {
    rm.effectPrograms['picker'].setMatrixUniforms({
      scale: obj.scale,
      id: obj.getPickingId(),
      sampler: 1.0,
    });
  } else {
    rm.shaderProgram.setMatrixUniforms({
      isSelected: false,
      receiveShadow: obj.receiveShadow !== false,
      colorMultiplier: COLOR_WHITE,
      scale: obj.scale,
      swayWeight: obj.swayWeight || 0,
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
}
