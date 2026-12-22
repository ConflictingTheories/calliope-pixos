import { drawZoneSpritesBatched } from './ZoneSpriteBatcher.js';
import { getCellTopZ, updateAnimatedChunks, ensureZoneCellBuffers } from '../ZoneMeshBuilder.js';
import { resolveAtmosphereConfig } from '../atmospherePresets.js';
import { applyPostEffects } from './ZonePostEffects.js';

const HIGHLIGHT_RED = [1, 0, 0, 1];
const HIGHLIGHT_YELLOW = [1, 1, 0, 1];
const alwaysVisible = () => true;

/** Canonical explicit sort layers for 2.5D HD depth ordering. */
export const SORT_LAYERS = {
  background: 0,
  ground: 1,
  default: 2,
  character: 3,
  foreground: 4,
  overlay: 5,
};

/** Resolves a named or numeric sort layer to a deterministic rank. @param {string|number|undefined} layer @returns {number} */
export function resolveSortLayer(layer) {
  if (typeof layer === 'number' && Number.isFinite(layer)) return layer;
  if (typeof layer === 'string' && layer in SORT_LAYERS) return SORT_LAYERS[layer];
  return SORT_LAYERS.default;
}

/** Ensures entities are sorted by (sortLayer, pos.y) for deterministic 2.5D layering. @param {Array} arr - Arr. */
function ensureSortedByLayerAndY(arr) {
  for (let i = 1; i < arr.length; i++) {
    const prevL = resolveSortLayer(arr[i - 1].sortLayer);
    const currL = resolveSortLayer(arr[i].sortLayer);
    if (prevL > currL || (prevL === currL && arr[i - 1].pos.y > arr[i].pos.y)) {
      arr.sort((a, b) => {
        const dl = resolveSortLayer(a.sortLayer) - resolveSortLayer(b.sortLayer);
        return dl !== 0 ? dl : a.pos.y - b.pos.y;
      });
      break;
    }
  }
}

/** Applies atmosphere. @param {Zone} zone - Zone. @param {*} [atmOverride] - Atm override. */
export function applyAtmosphere(zone, atmOverride = null) {
  const rm = zone.engine?.renderManager;
  if (!rm) return;
  const rawAtm = atmOverride || zone.atmosphere || {};
  const atm = resolveAtmosphereConfig(rawAtm);
  rm.atmosphere = {
    sunDirection: atm.sunDirection || [0.45, -0.55, 0.72],
    sunColor: atm.sunColor || [1.0, 0.96, 0.88],
    sunIntensity: atm.sunIntensity ?? 0.45,
    skyAmbient: atm.skyAmbient || [0.68, 0.74, 0.86],
    groundAmbient: atm.groundAmbient || [0.36, 0.34, 0.42],
    rimLightStrength: atm.rimLightStrength ?? 0.24,
    rimLightColor: atm.rimLightColor || [0.85, 0.9, 1.0],
    bounceStrength: atm.bounceStrength ?? 0.18,
    wetness: atm.wetness ?? 0.0,
    windStrength: atm.windStrength ?? 0.0,
    windDirection: atm.windDirection || [1.0, 0.35],
    fogHeightFalloff: atm.fogHeightFalloff ?? 0.0,
  };
  rm.ambientColor = rm.atmosphere.skyAmbient;
  const fog = atm.fog || {};
  const flatDensity = typeof atm.fogDensity === 'number' ? atm.fogDensity : 0;
  rm.fogEnabled =
    fog.enabled !== undefined
      ? Boolean(fog.enabled)
      : atm.fogEnabled !== undefined
        ? Boolean(atm.fogEnabled)
        : flatDensity > 0.001;
  rm.fogColor = fog.color || atm.fogColor || [0.08, 0.06, 0.14];
  rm.fogNear =
    fog.near ?? atm.fogNear ?? (flatDensity > 0 ? Math.max(8.0, 28.0 - flatDensity * 28.0) : 22.0);
  rm.fogFar =
    fog.far ?? atm.fogFar ?? (flatDensity > 0 ? Math.max(30.0, 105.0 - flatDensity * 95.0) : 85.0);
  rm.fogConfig = { enabled: rm.fogEnabled, color: rm.fogColor, near: rm.fogNear, far: rm.fogFar };
  // Apply optional project-default + per-zone shadow configuration from manifest.shadows / atmosphere.shadows
  if (rm.shadowManager) {
    const manifestShadows =
      zone.world?.spritz?.manifest?.shadows ??
      zone.engine?.spritz?.manifest?.shadows ??
      zone.engine?.manifest?.shadows;
    const zoneShadows = atm.shadows;
    if (typeof zoneShadows === 'boolean') {
      rm.shadowManager.setEnabled(zoneShadows);
    } else if (zoneShadows && typeof zoneShadows === 'object') {
      const merged =
        manifestShadows && typeof manifestShadows === 'object'
          ? {
              ...manifestShadows,
              ...zoneShadows,
              pixelVfx:
                manifestShadows.pixelVfx || zoneShadows.pixelVfx
                  ? { ...(manifestShadows.pixelVfx || {}), ...(zoneShadows.pixelVfx || {}) }
                  : undefined,
            }
          : zoneShadows;
      rm.shadowManager.configure(merged);
    } else if (typeof manifestShadows === 'boolean') {
      rm.shadowManager.setEnabled(manifestShadows);
    } else if (manifestShadows && typeof manifestShadows === 'object') {
      rm.shadowManager.configure(manifestShadows);
    }
  }
  const pp = zone.postProcessing || zone.world?.spritz?.manifest?.postProcessing || null;
  const hasOverride =
    Boolean(atmOverride) &&
    (atm.bloom !== undefined ||
      atm.vignette !== undefined ||
      atm.focalY !== undefined ||
      atm.focalBlur !== undefined);
  applyPostEffects(rm.effectManager, pp, atm, hasOverride);
}

/** Handles trigger VFX hook. @param {Zone} zone - Zone. @param {*} entity - Entity. @param {string} hookName - Hook name. @param {*} [fallbackPos] - Fallback pos. */
export function triggerVfxHook(zone, entity, hookName, fallbackPos = null) {
  const ref = entity?.vfxHooks?.[hookName];
  if (!ref || typeof ref !== 'string') return;
  const pm = zone.engine?.renderManager?.particleManager;
  if (!pm) return;
  const rawPos =
    fallbackPos ||
    (typeof entity?.getVisualCenterWorldPos === 'function'
      ? entity.getVisualCenterWorldPos()
      : entity?.pos || entity?.position);
  const position = Array.isArray(rawPos)
    ? rawPos
    : rawPos && typeof rawPos === 'object'
      ? [(rawPos.x ?? 0) + 0.5, (rawPos.y ?? 0) + 0.5, (rawPos.z ?? 0) + 0.5]
      : [zone.bounds?.[0] ?? 0, zone.bounds?.[1] ?? 0, 1];
  const preset = ref.replace(/^vfx\//, '').replace(/\.vfx\.json$/i, '');
  pm.emitBurst?.({ preset, position, count: 24 });
}

/** Handles spawn zone emitters. @param {Zone} zone - Zone. */
export function spawnZoneEmitters(zone) {
  const rm = zone.engine?.renderManager;
  const pm = rm?.particleManager;
  const lm = rm?.lightManager;
  const dm = rm?.decalManager;
  if (pm?.removeByPrefix) pm.removeByPrefix(`zone:${zone.id}:`);
  if (lm?.removeByPrefix) lm.removeByPrefix(`tile:${zone.id}:`);
  if (dm?.removeByPrefix) dm.removeByPrefix(`zone:${zone.id}:`);
  if (dm?.addDecal && Array.isArray(zone.decals)) {
    zone.decals.forEach((dec, idx) => {
      if (!dec || typeof dec !== 'object') return;
      const id = dec.id ? `zone:${zone.id}:${dec.id}` : `zone:${zone.id}:decal_${idx}`;
      dm.addDecal({ ...dec, id });
    });
  }
  if (pm?.addEmitter && Array.isArray(zone.emitters)) {
    zone.emitters.forEach((em, idx) => {
      if (!em || typeof em !== 'object') return;
      const id = em.id ? `zone:${zone.id}:${em.id}` : `zone:${zone.id}:em_${idx}`;
      pm.addEmitter(id, em);
    });
  }
  if (pm?.addEmitter) {
    if (zone.vfxHooks?.ambient) {
      const cx = (zone.bounds?.[0] || 0) + (zone.size?.[0] || 10) / 2;
      const cy = (zone.bounds?.[1] || 0) + (zone.size?.[1] || 10) / 2;
      pm.addEmitter(`zone:${zone.id}:ambient_hook`, {
        preset: String(zone.vfxHooks.ambient)
          .replace(/^vfx\//, '')
          .replace(/\.vfx\.json$/i, ''),
        position: [cx, cy, 2],
        rate: 4,
        radius: 6,
      });
    }
    for (const entity of [...(zone.spriteList || []), ...(zone.objectList || [])]) {
      if (!entity?.vfxHooks?.ambient) continue;
      const p =
        typeof entity.getVisualCenterWorldPos === 'function'
          ? entity.getVisualCenterWorldPos()
          : entity.pos;
      const position = Array.isArray(p)
        ? p
        : p && typeof p === 'object'
          ? [(p.x ?? 0) + 0.5, (p.y ?? 0) + 0.5, (p.z ?? 0) + 0.5]
          : [0, 0, 1];
      pm.addEmitter(`zone:${zone.id}:ent_${entity.id || 'ambient'}`, {
        preset: String(entity.vfxHooks.ambient)
          .replace(/^vfx\//, '')
          .replace(/\.vfx\.json$/i, ''),
        position,
        rate: 4,
        radius: 1.5,
      });
    }
  }
  if (zone.vfxHooks?.onEnter) {
    zone.triggerVfxHook(zone, 'onEnter');
  }
  const tileLights = zone.tileset?.tileLights;
  const tileEmitters = zone.tileset?.tileEmitters;
  if ((!tileLights && !tileEmitters) || !zone.cells || !zone.size) return;
  const [width, height] = zone.size;
  const [bx = 0, by = 0] = zone.bounds || [];
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const cell = zone.cells[j * width + i];
      if (!Array.isArray(cell)) continue;
      const zTop = getCellTopZ(zone, i, j);
      const layers = Math.floor(cell.length / 3);
      for (let l = 0; l < layers; l++) {
        const variant = cell[3 * l + 1];
        const lightSpec = tileLights?.[variant];
        if (lightSpec && lm?.addLight) {
          const [ox = 0.5, oy = 0.5, oz = 0.85] = lightSpec.offset || [];
          lm.addLight(
            `tile:${zone.id}:${i}_${j}_${l}`,
            [bx + i + ox, by + j + oy, zTop + oz],
            lightSpec.color || [1.0, 0.78, 0.42],
            lightSpec.attenuation || [0.15, 0.28, 0.16],
            lightSpec.direction || [0, 0, -1],
            lightSpec.density ?? 0.35,
            lightSpec.scatteringCoefficients || [0.35, 0.28, 0.18],
            lightSpec.enabled ?? true,
            lightSpec.flicker || null
          );
        }
        const emitterSpec = tileEmitters?.[variant];
        if (emitterSpec && pm?.addEmitter) {
          const [ox = 0.5, oy = 0.5, oz = 0.55] = emitterSpec.offset || [];
          pm.addEmitter(`zone:${zone.id}:tile_${i}_${j}_${l}`, {
            ...emitterSpec,
            position: [bx + i + ox, by + j + oy, zTop + oz],
          });
        }
      }
    }
  }
}

/** Resolves pass attrs. @param {*} rm - Rm. @param {*} shader - Shader. @param {*} picker - Picker. @param {*} shadow - Shadow. @returns {{ posAttr: any, texAttr: any }} */
function resolvePassAttrs(rm, shader, picker, shadow) {
  const posAttr =
    rm.isShadowPass && shadow?.aVertexPosition >= 0
      ? shadow.aVertexPosition
      : rm.isPickerPass && picker?.aVertexPosition >= 0
        ? picker.aVertexPosition
        : shader.aVertexPosition;
  const texAttr =
    rm.isShadowPass && shadow?.aTextureCoord >= 0
      ? shadow.aTextureCoord
      : rm.isPickerPass && picker?.aTextureCoord >= 0
        ? picker.aTextureCoord
        : shader.aTextureCoord;
  return { posAttr, texAttr };
}

/** Resets flat normal. @param {WebGLRenderingContext} gl - GL. @param {*} rm - Rm. @param {*} shader - Shader. */
function resetFlatNormal(gl, rm, shader) {
  if (
    !rm.isShadowPass &&
    !rm.isPickerPass &&
    shader?.aVertexNormal !== -1 &&
    shader?.aVertexNormal !== undefined
  ) {
    gl.disableVertexAttribArray(shader.aVertexNormal);
    gl.vertexAttrib3f(shader.aVertexNormal, 0, 0, 1);
  }
}

/** Draws row. @param {Zone} zone - Zone. @param {number} row - Row. @param {*} selectedSet - Selected set. @param {*} highlight - Highlight. @param {WebGLRenderingContext} rm - Rm. @param {*} shaderProgram - Shader program. @param {*} pickerProgram - Picker program. @param {WebGLRenderingContext} gl - GL. */
export function drawRow(zone, row, selectedSet, highlight, rm, shaderProgram, pickerProgram, gl) {
  if (!zone.cellVertexPosBuf) ensureZoneCellBuffers(zone);
  if (!zone.cellVertexPosBuf?.[row]) return;
  if (rm.isShadowPass && rm.shadowManager?.config?.castFromTerrain === false) return;
  zone.tileset.texture.attach();
  const vPosRow = zone.cellVertexPosBuf[row];
  const vTexRow = zone.cellVertexTexBuf[row];
  const width = zone.size[0];
  const pickingRow = zone.cellPickingId[row];
  const shadowProgram = rm.isShadowPass ? rm.effectPrograms?.['shadow'] : null;
  resetFlatNormal(gl, rm, shaderProgram);
  const { posAttr, texAttr } = resolvePassAttrs(rm, shaderProgram, pickerProgram, shadowProgram);
  for (let cell = 0; cell < width; cell++) {
    const vPos = vPosRow[cell];
    const vTex = vTexRow[cell];
    if (!vPos || !vTex || vPos.numItems === 0) continue;
    rm.bindBuffer(vPos, posAttr);
    rm.bindBuffer(vTex, texAttr);
    const id = pickingRow[cell];
    if (rm.isShadowPass && shadowProgram) {
      shadowProgram.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.15 });
    } else if (rm.isPickerPass) {
      pickerProgram.setMatrixUniforms({ id });
    } else {
      const isHighlighted = zone._highlightedTileSet?.has(`${row},${cell}`) || false;
      const cellColor = isHighlighted && zone._highlight ? zone._highlight : highlight;
      shaderProgram.setMatrixUniforms({
        id,
        isSelected: selectedSet ? selectedSet.has(`${row},${cell}`) : false,
        sampler: 1.0,
        colorMultiplier: cellColor,
      });
    }
    gl.drawArrays(gl.TRIANGLES, 0, vPos.numItems);
    if (!rm.isShadowPass && rm.debug) rm.debug.tilesDrawn++;
  }
}

/** Draws cell. @param {Zone} zone - Zone. @param {number} row - Row. @param {*} cell - Cell. */
export function drawCell(zone, row, cell) {
  const rm = zone.engine.renderManager;
  const gl = zone.engine.gl;
  const shader = rm.shaderProgram;
  const picker = rm.effectPrograms['picker'];
  const shadowProgram = rm.effectPrograms?.['shadow'];
  if (rm.isShadowPass && rm.shadowManager?.config?.castFromTerrain === false) return;
  resetFlatNormal(gl, rm, shader);
  if (!zone.cellVertexPosBuf) ensureZoneCellBuffers(zone);
  const vPos = zone.cellVertexPosBuf?.[row]?.[cell];
  const vTex = zone.cellVertexTexBuf?.[row]?.[cell];
  if (!vPos || !vTex) return;
  const { posAttr, texAttr } = resolvePassAttrs(rm, shader, picker, shadowProgram);
  rm.bindBuffer(vPos, posAttr);
  rm.bindBuffer(vTex, texAttr);
  const id = zone.cellPickingId[row][cell];
  if (rm.isShadowPass && shadowProgram) {
    shadowProgram.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.15 });
  } else if (rm.isPickerPass) {
    picker.setMatrixUniforms({ id });
  } else {
    shader.setMatrixUniforms({
      id,
      isSelected: !!zone._selectedSet?.has(`${row},${cell}`),
      sampler: 1.0,
      colorMultiplier: zone._highlight || [1, 1, 0, 1],
    });
  }
  gl.drawArrays(gl.TRIANGLES, 0, vPos.numItems);
}

/** Draws zone. @param {Zone} zone - Zone. */
export function drawZone(zone) {
  if (!zone.loaded) return;
  const rm = zone.engine.renderManager;
  const gl = zone.engine.gl;
  const shaderProgram = rm.shaderProgram;
  const pickerProgram = rm.effectPrograms['picker'];
  const sel = zone.selectedTiles;
  const selLen = sel ? sel.length : 0;
  if (sel !== zone._selectedTilesRef || selLen !== zone._selectedTilesLen) {
    zone._selectedTilesRef = sel;
    zone._selectedTilesLen = selLen;
    zone._selectedSet = selLen ? new Set(sel.map(t => `${t[0]},${t[1]}`)) : null;
  }
  const hlTiles = zone._highlightedTiles;
  const hlLen = hlTiles ? hlTiles.length : 0;
  if (hlTiles !== zone._highlightedTilesRef || hlLen !== zone._highlightedTilesLen) {
    zone._highlightedTilesRef = hlTiles;
    zone._highlightedTilesLen = hlLen;
    zone._highlightedTileSet = hlLen
      ? new Set(
          hlTiles.map(t => {
            const x = t.x !== undefined ? t.x : t[0];
            const y = t.y !== undefined ? t.y : t[1];
            return `${y},${x}`;
          })
        )
      : null;
  }
  if (!zone._highlightedTileSet) {
    zone._highlight =
      zone.engine.frameCount & 0x8
        ? HIGHLIGHT_RED || [1, 0, 0, 1]
        : HIGHLIGHT_YELLOW || [1, 1, 0, 1];
  }
  ensureSortedByLayerAndY(zone.spriteList);
  ensureSortedByLayerAndY(zone.objectList);
  // Update the live camera view matrix BEFORE pushing the matrix stack so
  // mvPopMatrix() does not revert camera.uViewMat to a stale matrix before
  // ParticleManager.render() and HUD/VFX world-to-screen projection run.
  if (
    !rm.isShadowPass &&
    !zone.engine._freecamActive &&
    !rm.camera._rigManaged &&
    rm._cameraUpdatedFrame !== zone.engine?.frameCount
  )
    rm.camera.setCamera();
  rm.mvPushMatrix();
  if (!rm.isPickerPass && zone.chunks && zone.chunks.length > 0) {
    const streamRadius = Number.isFinite(zone.chunkStreamRadius)
      ? zone.chunkStreamRadius
      : Infinity;
    const focusPos =
      streamRadius < Infinity
        ? zone.avatar?.pos || zone.world?.avatar?.pos || rm.camera?.target || null
        : null;
    const focusX = focusPos ? (Array.isArray(focusPos) ? focusPos[0] : (focusPos.x ?? 0)) : 0;
    const focusY = focusPos ? (Array.isArray(focusPos) ? focusPos[1] : (focusPos.y ?? 0)) : 0;
    const isShadowPass = Boolean(rm.isShadowPass);
    const shadowProgram = isShadowPass ? rm.effectPrograms?.['shadow'] : null;
    if (isShadowPass && shadowProgram) {
      if (rm.shadowManager?.config?.castFromTerrain !== false) {
        zone.tileset.texture.attach();
        const posAttr =
          shadowProgram.aVertexPosition >= 0
            ? shadowProgram.aVertexPosition
            : shaderProgram.aVertexPosition;
        const texAttr =
          shadowProgram.aTextureCoord >= 0
            ? shadowProgram.aTextureCoord
            : shaderProgram.aTextureCoord;
        shadowProgram.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.15 });
        for (const chunk of zone.chunks) {
          if (focusPos && chunk.center) {
            const dx = chunk.center[0] - focusX;
            const dy = chunk.center[1] - focusY;
            const r = streamRadius + (chunk.radius || 0);
            if (dx * dx + dy * dy > r * r) continue;
          }
          rm.bindBuffer(chunk.vPos, posAttr);
          if (texAttr >= 0 && chunk.vTex) {
            rm.bindBuffer(chunk.vTex, texAttr);
          }
          gl.drawArrays(gl.TRIANGLES, 0, chunk.numItems);
        }
      }
      if (rm.shadowManager?.config?.castFromObjects !== false) {
        for (let i = 0; i < zone.objectList.length; i++) {
          zone.objectList[i].draw();
        }
      }
      if (rm.shadowManager?.shouldSpritesCastDepthShadow?.() !== false) {
        for (let i = 0; i < zone.spriteList.length; i++) {
          zone.spriteList[i].draw(zone.engine);
        }
      }
      rm.mvPopMatrix();
      return;
    }
    zone.tileset.texture.attach();
    if (zone.tileOverlay && shaderProgram.uUseTileOverlay) {
      gl.activeTexture(gl.TEXTURE1);
      const ovTex = zone.tileOverlay.syncToGL(gl);
      if (ovTex) {
        gl.bindTexture(gl.TEXTURE_2D, ovTex);
        if (shaderProgram.uTileOverlayMap) gl.uniform1i(shaderProgram.uTileOverlayMap, 1);
        gl.uniform1f(shaderProgram.uUseTileOverlay, 1.0);
        if (shaderProgram.uZoneSize)
          gl.uniform2f(shaderProgram.uZoneSize, zone.size[0], zone.size[1]);
        if (shaderProgram.uZoneBounds)
          gl.uniform2f(shaderProgram.uZoneBounds, zone.bounds[0], zone.bounds[1]);
      }
      gl.activeTexture(gl.TEXTURE0);
    }
    const timeSec =
      typeof performance !== 'undefined'
        ? performance.now() * 0.001
        : (zone.engine.time || 0) * 0.001;
    updateAnimatedChunks(zone.chunks, zone.tileset, timeSec, gl);
    const frustum =
      rm.frustumCuller?.enabled && rm.uProjMat && rm.camera?.uViewMat ? rm.frustumCuller : null;
    if (frustum && rm._frustumUpdatedFrame !== zone.engine?.frameCount)
      frustum.update(rm.uProjMat, rm.camera.uViewMat);
    const scratch = zone._chunkScratchCenter || (zone._chunkScratchCenter = { x: 0, y: 0, z: 0 });
    const hasNorm = shaderProgram.aVertexNormal !== -1 && shaderProgram.aVertexNormal !== undefined;
    const hasAO = shaderProgram.aVertexAO !== -1 && shaderProgram.aVertexAO !== undefined;
    const hasEm =
      shaderProgram.aVertexEmissive !== -1 && shaderProgram.aVertexEmissive !== undefined;
    const attrFlags =
      zone._chunkAttrFlags ||
      (zone._chunkAttrFlags = { hasNorm: false, hasAO: false, hasEm: false });
    attrFlags.hasNorm = hasNorm;
    attrFlags.hasAO = hasAO;
    attrFlags.hasEm = hasEm;
    const terrainUniformOpts =
      zone._terrainUniformOpts ||
      (zone._terrainUniformOpts = {
        id: [0, 0, 0, 1],
        isSelected: false,
        sampler: 1.0,
        colorMultiplier: [1, 1, 1, 1],
        isIdentityModel: true,
      });
    // Opaque terrain chunks never need alpha blending — disabling BLEND unlocks Apple TBDR HSR!
    const wasBlending = Boolean(gl.BLEND !== undefined && !zone.tileset?.hasTranslucentTiles);
    if (wasBlending) gl.disable(gl.BLEND);
    let terrainUniformsUploaded = false;
    for (const chunk of zone.chunks) {
      if (focusPos && chunk.center) {
        const dx = chunk.center[0] - focusX;
        const dy = chunk.center[1] - focusY;
        const r = streamRadius + (chunk.radius || 0);
        if (dx * dx + dy * dy > r * r) {
          rm.stats?.trackChunk?.(true);
          continue;
        }
      }
      if (frustum && chunk.center) {
        scratch.x = chunk.center[0];
        scratch.y = chunk.center[1];
        scratch.z = 0;
        if (!frustum.isSphereVisible(scratch, (chunk.radius || 8) + 6)) {
          rm.stats?.trackChunk?.(true);
          continue;
        }
      }
      rm.stats?.trackChunk?.(false);
      const usedVao = rm.bindChunkVao ? rm.bindChunkVao(chunk, shaderProgram, attrFlags) : false;
      if (!rm.bindChunkVao) {
        rm.bindBuffer(chunk.vPos, shaderProgram.aVertexPosition);
        rm.bindBuffer(chunk.vTex, shaderProgram.aTextureCoord);
        if (chunk.vNorm && hasNorm) rm.bindBuffer(chunk.vNorm, shaderProgram.aVertexNormal);
        if (chunk.vAO && hasAO) rm.bindBuffer(chunk.vAO, shaderProgram.aVertexAO);
        if (chunk.vEmissive && hasEm) rm.bindBuffer(chunk.vEmissive, shaderProgram.aVertexEmissive);
      }
      if (!terrainUniformsUploaded) {
        shaderProgram.setMatrixUniforms(terrainUniformOpts);
        if (zone.tileOverlay && shaderProgram.uUseTileOverlay)
          gl.uniform1f(shaderProgram.uUseTileOverlay, 1.0);
        terrainUniformsUploaded = true;
      }
      gl.drawArrays(gl.TRIANGLES, 0, chunk.numItems);
      if (usedVao) gl.bindVertexArray(null);
      rm.stats?.trackDrawCall?.(1);
      if (rm.debug) rm.debug.tilesDrawn += chunk.numItems / 6;
    }
    if (wasBlending) gl.enable(gl.BLEND);
    if (hasNorm) {
      gl.disableVertexAttribArray(shaderProgram.aVertexNormal);
      gl.vertexAttrib3f(shaderProgram.aVertexNormal, 0, 0, 1);
    }
    if (hasAO) {
      gl.disableVertexAttribArray(shaderProgram.aVertexAO);
      gl.vertexAttrib1f(shaderProgram.aVertexAO, 1.0);
    }
    if (hasEm) {
      gl.disableVertexAttribArray(shaderProgram.aVertexEmissive);
      gl.vertexAttrib1f(shaderProgram.aVertexEmissive, 0.0);
    }
    if (shaderProgram.uUseTileOverlay) gl.uniform1f(shaderProgram.uUseTileOverlay, 0.0);
    const isLayerVisible =
      typeof zone.isLayerVisible === 'function' ? name => zone.isLayerVisible(name) : alwaysVisible;
    const objScratch = zone._objScratchCenter || (zone._objScratchCenter = { x: 0, y: 0, z: 0 });
    for (let i = 0; i < zone.objectList.length; i++) {
      const obj = zone.objectList[i];
      if (!isLayerVisible(obj?.layer || obj?.biomeLayer)) continue;
      if (frustum && obj?.pos) {
        objScratch.x = Array.isArray(obj.pos) ? (obj.pos[0] ?? 0) : (obj.pos.x ?? 0);
        objScratch.y = Array.isArray(obj.pos) ? (obj.pos[1] ?? 0) : (obj.pos.y ?? 0);
        objScratch.z = Array.isArray(obj.pos) ? (obj.pos[2] ?? 0) : (obj.pos.z ?? 0);
        if (!frustum.isSphereVisible(objScratch, Number(obj.boundingRadius) || 4.0)) continue;
      }
      obj.draw();
      rm.stats?.trackDrawCall?.(1);
    }
    if (rm._deferSkyboxToZone) {
      rm._deferSkyboxToZone = false;
      rm.renderSkybox?.();
      rm._activeProgram = null;
      shaderProgram._invalidateUniformCache?.();
      gl.useProgram?.(shaderProgram);
      rm._activeProgram = shaderProgram;
    }
    rm.decalManager?.render?.();
    drawZoneSpritesBatched(zone, rm, gl, isLayerVisible);
    rm.mvPopMatrix();
    return;
  }
  const camDir = zone.engine.renderManager.camera.cameraDir;
  const drawForward = camDir === 'N' || camDir === 'NE' || camDir === 'NW' || camDir === 'E';
  const step = drawForward ? 1 : -1;
  let si = drawForward ? 0 : zone.spriteList.length - 1;
  let oi = drawForward ? 0 : zone.objectList.length - 1;
  const inRange = (idx, len) => (drawForward ? idx < len : idx >= 0);
  const matchesRow = (posY, j) =>
    drawForward ? posY - zone.bounds[1] <= j : posY - zone.bounds[1] >= j;
  for (let j = drawForward ? 0 : zone.size[1] - 1; inRange(j, zone.size[1]); j += step) {
    zone.drawRow(j, zone._selectedSet, zone._highlight, rm, shaderProgram, pickerProgram, gl);
    while (inRange(oi, zone.objectList.length) && matchesRow(zone.objectList[oi].pos.y, j)) {
      zone.objectList[oi].draw();
      oi += step;
    }
    while (inRange(si, zone.spriteList.length) && matchesRow(zone.spriteList[si].pos.y, j)) {
      zone.spriteList[si].draw(zone.engine);
      si += step;
    }
  }
  while (inRange(oi, zone.objectList.length)) {
    zone.objectList[oi].draw();
    oi += step;
  }
  while (inRange(si, zone.spriteList.length)) {
    zone.spriteList[si].draw(zone.engine);
    si += step;
  }
  rm.mvPopMatrix();
}

export { isSpriteBatchEligible, drawZoneSpritesBatched } from './ZoneSpriteBatcher.js';
