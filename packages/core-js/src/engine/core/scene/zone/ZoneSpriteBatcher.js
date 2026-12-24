/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Order-preserving instanced sprite batching for `ZoneRenderer`.
 *
 * Only sprites whose draw path is exactly one textured quad with the shared
 * billboard transform are eligible. Runs are batched only while consecutive in
 * draw order, so 2.5D blend ordering is identical to per-sprite drawing.
 */

import { prepareSpriteDraw } from '../sprite/spriteDraw.js';
import { degToRad } from '../../../utils/math/vector.js';

/**
 * Checks whether a sprite is eligible for WebGL2 instanced batching.
 * @param {object} sp
 * @returns {boolean}
 */
export function isSpriteBatchEligible(sp) {
  if (!sp || !sp.loaded || sp.visible === false || sp.removed) return false;
  if (sp.isSelected || sp._statusTint) return false;
  if (sp.hasActiveSpeechBubble?.() || sp.speech?.isActive?.()) return false;
  if (sp.normalMap?.loaded || sp.emissiveMap?.loaded) return false;
  if (sp.layerStack?.hasVisibleLayers?.()) return false;
  // Highlight tints are applied per sprite from zone state; batching would drop them.
  if (sp.zone?._highlightedUnits?.length) return false;
  if (!sp._quadBounds) return false;
  if (typeof sp.getSquashScale === 'function') {
    const [sx, sy] = sp.getSquashScale();
    if (sx !== 1 || sy !== 1) return false;
  }
  return Boolean(sp.texture && sp.vertexPosBuf);
}

/**
 * Builds the per-instance descriptor consumed by `RenderManager.createSpriteBatch`.
 * @param {object} sp
 * @param {{ groundAnchor: number[], yawDeg: number }} prepared
 * @returns {object}
 */
function buildSpriteInstance(sp, prepared) {
  const b = sp._quadBounds;
  const rect = sp.getTexRect();
  return {
    x: prepared.groundAnchor[0] ?? 0,
    y: prepared.groundAnchor[1] ?? 0,
    z: prepared.groundAnchor[2] ?? 0,
    // The engine's billboard rotation is `rotate(m, m, degToRad(yaw), [0,0,-1])`,
    // which post-multiplies Rz(-yaw); match that sign exactly.
    rotate: sp.fixed ? 0 : -degToRad(prepared.yawDeg || 0),
    cx: (b.left + b.right) / 2,
    cz: (b.bottom + b.top) / 2,
    w: Math.max(0.0001, b.right - b.left),
    h: Math.max(0.0001, b.top - b.bottom),
    uLeft: rect[0],
    uRight: rect[1],
    vBottom: rect[2],
    vTop: rect[3],
  };
}

/**
 * Draws a zone's sprite list using WebGL2 instanced batching for consecutive
 * same-texture eligible sprites (minimum 2 per batch) when the active shader
 * supports `aInstanceMatrix`, falling back to individual `sp.draw()` otherwise.
 * Draw order is preserved exactly: a run is flushed whenever a non-eligible or
 * differently-textured sprite intervenes, so 2.5D blend ordering is unchanged.
 * @param {object} zone
 * @param {object} rm
 * @param {WebGL2RenderingContext} gl
 * @param {(layer?: string) => boolean} isLayerVisible
 * @returns {{ instancedBatches: number, instancedSprites: number, fallbackSprites: number }}
 */
export function drawZoneSpritesBatched(zone, rm, gl, isLayerVisible = () => true) {
  const sprites = zone?.spriteList || [];
  const shader = rm?.shaderProgram;
  const canInstance =
    zone?.enableSpriteBatching !== false &&
    rm?.enableSpriteBatching !== false &&
    typeof gl?.drawArraysInstanced === 'function' &&
    typeof rm?.createSpriteBatch === 'function' &&
    typeof rm?.drawSpriteBatch === 'function' &&
    shader?.aInstanceMatrix >= 0 &&
    shader?.uUseInstancing !== undefined &&
    shader?.uUseInstancing !== null;

  let instancedBatches = 0;
  let instancedSprites = 0;
  let fallbackSprites = 0;

  const drawOne = sp => {
    sp.draw(zone.engine);
    rm?.stats?.trackDrawCall?.(1);
    fallbackSprites++;
  };

  if (!canInstance) {
    for (let i = 0; i < sprites.length; i++) {
      const sp = sprites[i];
      if (!isLayerVisible(sp?.layer || sp?.biomeLayer)) continue;
      drawOne(sp);
    }
    return { instancedBatches: 0, instancedSprites: 0, fallbackSprites };
  }

  const runSprites = [];
  const runInstances = [];
  let runTexture = null;

  const flush = () => {
    const count = runSprites.length;
    if (count === 0) return;
    if (count < 2) {
      drawOne(runSprites[0]);
      runSprites.length = 0;
      runInstances.length = 0;
      return;
    }
    const batch = rm.createSpriteBatch(runInstances.slice());
    const drawn = batch && rm.drawSpriteBatch(batch, runSprites[0].texture) !== false;
    if (drawn) {
      rm.stats?.trackDrawCall?.(1);
      instancedBatches++;
      instancedSprites += count;
    } else {
      for (let k = 0; k < count; k++) drawOne(runSprites[k]);
    }
    runSprites.length = 0;
    runInstances.length = 0;
  };

  for (let i = 0; i < sprites.length; i++) {
    const sp = sprites[i];
    if (!isLayerVisible(sp?.layer || sp?.biomeLayer)) continue;

    const eligible =
      isSpriteBatchEligible(sp) &&
      typeof sp.getTexRect === 'function' &&
      typeof prepareSpriteDraw === 'function';
    if (!eligible) {
      flush();
      drawOne(sp);
      continue;
    }

    if (runSprites.length > 0 && sp.texture !== runTexture) flush();

    const prepared = sp.engine?.renderManager
      ? prepareSpriteDraw(sp)
      : {
          groundAnchor: [sp.pos?.x ?? 0, sp.pos?.y ?? 0, sp.pos?.z ?? 0],
          yawDeg: 0,
        };
    if (!prepared) {
      flush();
      drawOne(sp);
      continue;
    }

    runTexture = sp.texture;
    runSprites.push(sp);
    runInstances.push(buildSpriteInstance(sp, prepared));
  }
  flush();

  return { instancedBatches, instancedSprites, fallbackSprites };
}
