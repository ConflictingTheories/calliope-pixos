/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * WebGL draw pass helper and shared constants for `Sprite`.
 */

import { Direction } from '@Engine/utils/enums.js';
import { rotate, translate } from '@Engine/utils/math/matrix4.js';
import { degToRad } from '../../utils/math/vector.js';
import { multiplyColors, parseTintColor } from './SpriteLayerStack.js';

export const HIGHLIGHT_STYLE_COLORS = Object.freeze({
  selectable: [0.3, 0.8, 0.3, 0.6],
  targetable: [0.8, 0.3, 0.3, 0.6],
  targeted: [1.0, 0.2, 0.2, 0.8],
  move: [0.3, 0.8, 0.3, 0.5],
});
export const IDENTITY_COLOR_MULT = Object.freeze([1, 1, 1, 1]);
export const DEFAULT_SILHOUETTE_COLOR = Object.freeze([0.2, 0.6, 1.0, 0.35]);
export const SPEECH_BUBBLE_TEX_COORDS = Object.freeze([
  1.0, 1.0, 0.0, 1.0, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 1.0, 0.0,
]);
export const SPEECH_BUBBLE_VERTICES = Object.freeze([
  1.1, 0, 2.35, -1.1, 0, 2.35, -1.1, 0, 1.25, 1.1, 0, 2.35, -1.1, 0, 1.25, 1.1, 0, 1.25,
]);

/**
 * Computes centered billboard quad vertices for a floating speech bubble above an entity's head.
 * @param {number} [topZ=1.1] - World height of the sprite/object top edge.
 * @param {number} [halfWidth=1.1]
 * @param {number} [height=1.1]
 * @returns {number[]}
 */
export function buildSpeechBubbleVertices(topZ = 1.1, halfWidth = 1.1, height = 1.1) {
  const zBot = Math.max(0.5, Number(topZ) || 1.1) + 0.15;
  const zTop = zBot + height;
  const hw = halfWidth;
  return [hw, 0, zTop, -hw, 0, zTop, -hw, 0, zBot, hw, 0, zTop, -hw, 0, zBot, hw, 0, zBot];
}

/**
 * Draws an entity's active in-world floating speech bubble above `groundAnchor`.
 * @param {object} entity - Sprite or ModelObject with `speech`, `speechVerBuf`, `speechTexBuf`.
 * @param {number[]} groundAnchor - `[x, y, z]` world anchor.
 * @param {number} yawDeg - Camera yaw in degrees.
 */
export function drawEntitySpeechBubble(entity, groundAnchor, yawDeg) {
  const isActive =
    typeof entity.hasActiveSpeechBubble === 'function'
      ? entity.hasActiveSpeechBubble()
      : Boolean(entity.enableSpeech && entity.speech?.isActive?.());
  if (!isActive || !entity.speech || !entity.speechVerBuf || !entity.speechTexBuf) return;

  const rm = entity.engine?.renderManager;
  const gl = entity.engine?.gl;
  if (!rm || !gl || !rm.shaderProgram) return;

  rm.mvPushMatrix();
  translate(rm.uModelMat, rm.uModelMat, groundAnchor);
  rotate(rm.uModelMat, rm.uModelMat, degToRad(yawDeg), [0, 0, -1]);

  rm.bindBuffer(entity.speechVerBuf, rm.shaderProgram.aVertexPosition);
  rm.bindBuffer(entity.speechTexBuf, rm.shaderProgram.aTextureCoord);
  entity.speech.attach();

  rm.shaderProgram.setMatrixUniforms({
    id: typeof entity.getPickingId === 'function' ? entity.getPickingId() : [0, 0, 0, 1],
    isBillboard: true,
    receiveShadow: false,
    sampler: 1.0,
    colorMultiplier: IDENTITY_COLOR_MULT,
  });
  gl.depthFunc(gl.ALWAYS);
  gl.depthMask(false);
  gl.drawArrays(gl.TRIANGLES, 0, entity.speechVerBuf.numItems);
  gl.depthMask(true);
  gl.depthFunc(gl.LEQUAL);

  rm.mvPopMatrix();
}

/**
 * Snaps a 3D world coordinate to virtual pixel-art texel increments to prevent
 * sub-pixel sprite shimmer during smooth 60fps camera pans.
 * @param {number[]} pos - `[x, y, z]` world anchor.
 * @param {number} [pixelsPerTile=16] - Virtual texels per tile unit.
 * @returns {[number, number, number]}
 */
export function snapWorldToTexelGrid(pos, pixelsPerTile = 16) {
  const step = Math.max(1, Number(pixelsPerTile) || 16);
  return [
    Math.round((Number(pos?.[0]) || 0) * step) / step,
    Math.round((Number(pos?.[1]) || 0) * step) / step,
    Math.round((Number(pos?.[2]) || 0) * step) / step,
  ];
}

/**
 * Returns the current frame's texture rectangle as
 * `[uAtLeft, uAtRight, vBottom, vTop]`, already mirror-corrected for the quad's
 * default horizontal flip. Shared by per-vertex UV generation and instanced batching.
 * @param {import('./Sprite.js').default} sprite
 * @returns {[number, number, number, number]}
 */
export function getSpriteTexRect(sprite) {
  const { frames, mirrorX } = sprite._resolveAnimationFrames();
  const length = Math.max(1, frames.length);
  const t = frames[sprite.animFrame % length];
  const ss = sprite.sheetSize;
  const ts = sprite.tileSize;

  const uInset = 0.25 / ss[0];
  const vInset = 0.25 / ss[1];
  const uLeft = t[0] / ss[0] + uInset;
  const uRight = (t[0] + ts[0]) / ss[0] - uInset;
  const vTop = t[1] / ss[1] + vInset;
  const vBot = (t[1] + ts[1]) / ss[1] - vInset;

  return [mirrorX ? uLeft : uRight, mirrorX ? uRight : uLeft, vBot, vTop];
}

/**
 * Runs the per-sprite work that must happen before a sprite quad is drawn:
 * debug metrics, texel snapping, point-light updates and grounded contact shadows.
 * Returns the resolved draw transform, or null when the sprite must not be drawn
 * in the current pass. `drawSpriteFrame` and the instanced batcher share this so
 * batching never drops lighting or shadows.
 * @param {import('./Sprite.js').default} sprite
 * @returns {{ groundAnchor: number[], yawDeg: number, isPickerPass: boolean, isShadowPass: boolean }|null}
 */
export function prepareSpriteDraw(sprite) {
  if (!sprite.loaded || sprite.visible === false || sprite.removed) return null;

  const rm = sprite.engine.renderManager;
  const isPickerPass = rm.isPickerPass;
  const isShadowPass = Boolean(rm.isShadowPass);

  if (
    isShadowPass &&
    (sprite.castShadow === false ||
      rm.shadowManager?.config?.castFromSprites === false ||
      rm.shadowManager?.shouldSpritesCastDepthShadow?.() === false)
  ) {
    return null;
  }

  // Increment sprite draw counter for debug metrics (skip shadow pass).
  if (!isShadowPass && rm && rm.debug) {
    rm.debug.spritesDrawn++;
  }

  const rawAnchor = sprite.getGroundAnchorWorldPos();
  const snapPpu = rm.pixelArtScaling?.texelSnapPixelsPerTile;
  const groundAnchor =
    rm.pixelArtScaling?.texelSnap === true || snapPpu > 0
      ? snapWorldToTexelGrid(rawAnchor, snapPpu || 16)
      : rawAnchor;

  // Update light position at sprite ground anchor (skip redundant update during shadow pass)
  if (!isShadowPass && sprite.isLit) {
    rm.lightManager.updateLight(sprite.lightIndex, [
      groundAnchor[0],
      groundAnchor[1],
      groundAnchor[2] + 0.5,
    ]);
  }

  // Render pixel-art VFX ground shadow or grounded contact shadow before drawing the sprite
  if (!isPickerPass && !isShadowPass && sprite.castShadow !== false) {
    if (rm.shadowManager?.isPixelVfxSpriteShadowActive?.()) {
      rm.shadowManager.drawPixelVfxSpriteShadow(sprite);
    } else if (rm.shadowManager?.isContactShadowActive?.()) {
      rm.shadowManager.drawSpriteContactShadow(sprite);
    }
  }

  const camYawDeg =
    typeof rm.camera?.getEffectiveYawDeg === 'function'
      ? rm.camera.getEffectiveYawDeg()
      : (rm.camera?.cameraAngle || 0) * (rm.camera?.cameraVector?.z || 0);
  const yawDeg =
    isShadowPass && rm.shadowManager ? rm.shadowManager.getLightYawDeg(camYawDeg) : camYawDeg;

  return { groundAnchor, yawDeg, isPickerPass, isShadowPass };
}

/**
 * Draws a sprite instance for the active pass (main, shadow, or picker),
 * including optional overlay layers, occluded silhouette pass, and speech bubble.
 * @param {import('./Sprite.js').default} sprite
 */
export function drawSpriteFrame(sprite) {
  const prepared = prepareSpriteDraw(sprite);
  if (!prepared) return;

  const { groundAnchor, yawDeg, isPickerPass, isShadowPass } = prepared;
  const rm = sprite.engine.renderManager;

  rm.mvPushMatrix();

  // Refresh UVs automatically if camera yaw/octant changed since last draw
  const camDir = rm.camera?.cameraDir || 'N';
  if (!isShadowPass && sprite._lastCameraDir !== camDir) {
    sprite._lastCameraDir = camDir;
    if (sprite.vertexTexBuf) {
      rm.updateBuffer(sprite.vertexTexBuf, sprite.getTexCoords());
    }
  }

  // Translate to the canonical world-space ground anchor BEFORE yaw rotation so
  // billboarding, directional shadow-map passes, pixel-VFX shadows, and VFX hooks
  // all pivot on the exact same foot position from every camera and sun angle.
  translate(rm.uModelMat, rm.uModelMat, groundAnchor);

  if (!sprite.fixed) {
    rotate(rm.uModelMat, rm.uModelMat, degToRad(yawDeg), [0, 0, -1]);
  }

  // Local-space billboard normal: uNormalMatrix already applies the yaw rotation,
  // so local (0, -0.944, 0.33) rotates to face the camera with a gentle skyward tilt.
  const gl = sprite.engine.gl;
  if (
    !isPickerPass &&
    !isShadowPass &&
    rm.shaderProgram?.aVertexNormal !== -1 &&
    rm.shaderProgram?.aVertexNormal !== undefined
  ) {
    gl.disableVertexAttribArray(rm.shaderProgram.aVertexNormal);
    gl.vertexAttrib3f(rm.shaderProgram.aVertexNormal, 0.0, -0.944, 0.33);
  }

  // Bind buffers - resolve attribute locations from the active shader (shadow vs picker vs main)
  const shadowProg = isShadowPass ? rm.effectPrograms?.['shadow'] : null;
  const pickerProg = isPickerPass ? rm.effectPrograms?.['picker'] : null;
  const posAttr =
    shadowProg && shadowProg.aVertexPosition >= 0
      ? shadowProg.aVertexPosition
      : pickerProg && pickerProg.aVertexPosition >= 0
        ? pickerProg.aVertexPosition
        : rm.shaderProgram.aVertexPosition;
  const texAttr =
    shadowProg && shadowProg.aTextureCoord >= 0
      ? shadowProg.aTextureCoord
      : pickerProg && pickerProg.aTextureCoord >= 0
        ? pickerProg.aTextureCoord
        : rm.shaderProgram.aTextureCoord;
  let boundVao = false;
  if (typeof gl.createVertexArray === 'function' && typeof gl.bindVertexArray === 'function') {
    const vaoKey = `${posAttr}:${texAttr}`;
    if (!sprite._vaoCache) sprite._vaoCache = new Map();
    let vao = sprite._vaoCache.get(vaoKey);
    if (!vao) {
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      rm.bindBuffer(sprite.vertexPosBuf, posAttr);
      if (texAttr >= 0) rm.bindBuffer(sprite.vertexTexBuf, texAttr);
      sprite._vaoCache.set(vaoKey, vao);
    } else {
      gl.bindVertexArray(vao);
    }
    boundVao = true;
  } else {
    rm.bindBuffer(sprite.vertexPosBuf, posAttr);
    if (texAttr >= 0) {
      rm.bindBuffer(sprite.vertexTexBuf, texAttr);
    }
  }

  const hasLayers =
    !isPickerPass && !isShadowPass && sprite.layerStack && sprite.layerStack.hasVisibleLayers();

  if (isShadowPass && shadowProg) {
    sprite.texture.attach();
    shadowProg.setMatrixUniforms({
      sampler: 1.0,
      alphaCutoff: 0.15,
    });
    gl.drawArrays(gl.TRIANGLES, 0, sprite.vertexPosBuf.numItems);
  } else if (isPickerPass) {
    sprite.texture.attach();
    // During picker pass, only set picker shader uniforms
    rm.effectPrograms['picker'].setMatrixUniforms({
      sampler: 1.0,
      id: sprite.getPickingId(),
    });
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.drawArrays(gl.TRIANGLES, 0, sprite.vertexPosBuf.numItems);
  } else {
    let baseMultiplier = null;
    let isColoredPass = false;
    if (sprite.isSelected) {
      isColoredPass = true;
      baseMultiplier = sprite.engine.frameCount & 0x8 ? [1, 0, 0, 1] : [1, 1, 0, 1];
    } else {
      // Check if this sprite is highlighted by script (highlight_units API)
      let highlightColor = null;
      const hlUnits = sprite.zone?._highlightedUnits;
      if (hlUnits && hlUnits.length && sprite.id) {
        const isHighlighted = hlUnits.some(u => {
          const uid = typeof u === 'string' ? u : u.id || u.unitId;
          return uid === sprite.id;
        });
        if (isHighlighted) {
          const style = sprite.zone._highlightStyle || 'targetable';
          highlightColor = HIGHLIGHT_STYLE_COLORS[style] || HIGHLIGHT_STYLE_COLORS.targetable;
        }
      }
      if (highlightColor) {
        isColoredPass = true;
        baseMultiplier = highlightColor;
      }
    }

    if (sprite._statusTint) {
      baseMultiplier = baseMultiplier
        ? multiplyColors(baseMultiplier, sprite._statusTint)
        : [...sprite._statusTint];
    }

    const spriteRimStrength = sprite.rimLightStrength ?? 0.25;
    const spriteRimColor = sprite.rimLightColor || [0.65, 0.8, 1.0];
    const normalGlTex = sprite.normalMap?.glTexture || sprite.normalMap?.texture || null;
    const emissiveGlTex = sprite.emissiveMap?.glTexture || sprite.emissiveMap?.texture || null;
    const hasNormalMap = Boolean(sprite.normalMap?.loaded && normalGlTex);
    const hasEmissiveMap = Boolean(sprite.emissiveMap?.loaded && emissiveGlTex);
    const bindSpriteSurfaceMaps = () => {
      if (hasNormalMap && rm.shaderProgram?.uUseNormalMap) {
        gl.activeTexture((gl.TEXTURE0 ?? 33984) + 3);
        gl.bindTexture(gl.TEXTURE_2D, normalGlTex);
        if (rm.shaderProgram.uNormalMap) gl.uniform1i(rm.shaderProgram.uNormalMap, 3);
        gl.uniform1f(rm.shaderProgram.uUseNormalMap, 1.0);
        if (rm.shaderProgram.uNormalStrength) {
          gl.uniform1f(rm.shaderProgram.uNormalStrength, sprite.normalStrength ?? 1.0);
        }
      }
      if (hasEmissiveMap && rm.shaderProgram?.uUseEmissiveMap) {
        gl.activeTexture((gl.TEXTURE0 ?? 33984) + 4);
        gl.bindTexture(gl.TEXTURE_2D, emissiveGlTex);
        if (rm.shaderProgram.uEmissiveMap) gl.uniform1i(rm.shaderProgram.uEmissiveMap, 4);
        gl.uniform1f(rm.shaderProgram.uUseEmissiveMap, 1.0);
        if (rm.shaderProgram.uEmissiveStrength) {
          gl.uniform1f(rm.shaderProgram.uEmissiveStrength, sprite.emissiveStrength ?? 1.0);
        }
      }
      if (hasNormalMap || hasEmissiveMap) {
        gl.activeTexture(gl.TEXTURE0 ?? 33984);
      }
    };
    const resetSpriteSurfaceMaps = () => {
      if (hasNormalMap && rm.shaderProgram?.uUseNormalMap) {
        gl.uniform1f(rm.shaderProgram.uUseNormalMap, 0.0);
      }
      if (hasEmissiveMap && rm.shaderProgram?.uUseEmissiveMap) {
        gl.uniform1f(rm.shaderProgram.uUseEmissiveMap, 0.0);
      }
    };

    const [sqX, sqY] = sprite.getSquashScale();
    const spriteScale = sqX !== 1 || sqY !== 1 ? [sqX, 1.0, sqY] : undefined;
    if (!hasLayers) {
      sprite.texture.attach();
      rm.shaderProgram.setMatrixUniforms({
        id: sprite.getPickingId(),
        isSelected: isColoredPass,
        isBillboard: !sprite.fixed,
        receiveShadow: sprite.receiveShadow !== false,
        rimLightStrength: spriteRimStrength,
        rimLightColor: spriteRimColor,
        depthBias: sprite.zBias || 0,
        swayWeight: sprite.swayWeight || 0,
        ...(spriteScale ? { scale: spriteScale } : {}),
        sampler: 1.0,
        ...(baseMultiplier ? { colorMultiplier: baseMultiplier } : {}),
      });
      bindSpriteSurfaceMaps();
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.drawArrays(gl.TRIANGLES, 0, sprite.vertexPosBuf.numItems);
      resetSpriteSurfaceMaps();
    } else {
      const relDir = Direction.spriteSequence(sprite.facing, rm.camera?.cameraDir || 'N');
      const drawList = sprite.layerStack.getSortedDrawList(relDir);
      let firstDrawn = false;
      gl.depthFunc(gl.LEQUAL);
      for (const item of drawList) {
        const tex = item.isBase ? sprite.texture : item.texture;
        if (!tex) continue;
        tex.attach();
        const layerTint = parseTintColor(item.tint, item.opacity ?? 1);
        const combined = baseMultiplier ? multiplyColors(baseMultiplier, layerTint) : layerTint;
        const needsMult =
          isColoredPass ||
          combined[0] < 0.996 ||
          combined[1] < 0.996 ||
          combined[2] < 0.996 ||
          combined[3] < 0.996;
        rm.shaderProgram.setMatrixUniforms({
          id: sprite.getPickingId(),
          isSelected: isColoredPass,
          isBillboard: !sprite.fixed,
          receiveShadow: sprite.receiveShadow !== false,
          rimLightStrength: spriteRimStrength,
          rimLightColor: spriteRimColor,
          depthBias: sprite.zBias || 0,
          swayWeight: sprite.swayWeight || 0,
          ...(spriteScale ? { scale: spriteScale } : {}),
          sampler: 1.0,
          ...(needsMult ? { colorMultiplier: combined } : { colorMultiplier: IDENTITY_COLOR_MULT }),
        });
        gl.depthMask(!firstDrawn);
        gl.drawArrays(gl.TRIANGLES, 0, sprite.vertexPosBuf.numItems);
        firstDrawn = true;
      }
      gl.depthMask(true);
    }

    // Occluded silhouette pass: if sprite is hidden behind a tall 3D cliff,
    // render a subtle translucent silhouette so the player never loses track of units.
    if (sprite.showOccludedSilhouette !== false && rm.shaderProgram?.uSilhouettePass) {
      sprite.texture.attach();
      gl.depthFunc(gl.GREATER);
      gl.depthMask(false);
      gl.uniform1f(rm.shaderProgram.uSilhouettePass, 1.0);
      if (rm.shaderProgram.uSilhouetteColor) {
        const silCol = sprite.silhouetteColor || DEFAULT_SILHOUETTE_COLOR;
        gl.uniform4fv(rm.shaderProgram.uSilhouetteColor, silCol);
      }
      gl.drawArrays(gl.TRIANGLES, 0, sprite.vertexPosBuf.numItems);
      gl.uniform1f(rm.shaderProgram.uSilhouettePass, 0.0);
      gl.depthMask(true);
      gl.depthFunc(gl.LEQUAL);
    }
  }

  if (boundVao && typeof gl.bindVertexArray === 'function') {
    gl.bindVertexArray(null);
  }

  // Restore default upward normal so subsequent legacy draws never inherit sprite normal
  if (
    !isPickerPass &&
    !isShadowPass &&
    rm.shaderProgram?.aVertexNormal !== -1 &&
    rm.shaderProgram?.aVertexNormal !== undefined
  ) {
    gl.vertexAttrib3f(rm.shaderProgram.aVertexNormal, 0.0, 0.0, 1.0);
  }

  rm.mvPopMatrix();

  // Draw in-world floating speech bubble (skip during picker & shadow passes)
  if (!isPickerPass && !isShadowPass) {
    drawEntitySpeechBubble(sprite, groundAnchor, yawDeg);
  }
}
