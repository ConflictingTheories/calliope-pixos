import { getCellTopZ, updateAnimatedChunks } from '../ZoneMeshBuilder.js';
import { resolveAtmosphereConfig } from '../atmospherePresets.js';

function ensureSortedByY(arr) {
  for (let i = 1; i < arr.length; i++) {
    if (arr[i - 1].pos.y > arr[i].pos.y) {
      arr.sort((a, b) => a.pos.y - b.pos.y);
      break;
    }
  }
}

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
  rm.fogConfig = {
    enabled: rm.fogEnabled,
    color: rm.fogColor,
    near: rm.fogNear,
    far: rm.fogFar,
  };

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

  const em = rm.effectManager;
  const pp = zone.postProcessing || zone.world?.spritz?.manifest?.postProcessing || null;
  const hasOverrideEffects =
    Boolean(atmOverride) &&
    (atm.bloom !== undefined ||
      atm.vignette !== undefined ||
      atm.focalY !== undefined ||
      atm.focalBlur !== undefined);
  if (em && typeof em.clearEffects === 'function' && typeof em.applyEffect === 'function') {
    if (!hasOverrideEffects) {
      em.clearEffects();
    }
    if (!hasOverrideEffects && pp && typeof pp === 'object') {
      if (pp.bloom?.enabled) {
        em.applyEffect('bloom', {
          uThreshold: pp.bloom.threshold ?? 0.78,
          uIntensity: pp.bloom.intensity ?? 0.55,
          uRadius: pp.bloom.radius ?? 1.8,
        });
      }
      if (pp.focalShift?.enabled) {
        em.applyEffect('focalShift', {
          uFocusY: pp.focalShift.focusY ?? 0.5,
          uFocusRange: pp.focalShift.focusRange ?? 0.22,
          uBlurAmount: pp.focalShift.blurAmount ?? 1.6,
          uBokehBoost: pp.focalShift.bokehBoost ?? 0.45,
          uTiltAngle: pp.focalShift.tiltAngle ?? 0.0,
        });
      }
      if (pp.colorGrade?.enabled) {
        em.applyEffect('colorGrade', {
          uTint: Array.isArray(pp.colorGrade.tint) ? pp.colorGrade.tint : [1.0, 1.0, 1.0],
          uExposure: pp.colorGrade.exposure ?? 1.0,
          uContrast: pp.colorGrade.contrast ?? 1.0,
          uSaturation: pp.colorGrade.saturation ?? 1.0,
          uFlash: pp.colorGrade.flash ?? 0.0,
        });
      }
      if (pp.vignette?.enabled) {
        em.applyEffect('vignette', {
          uIntensity: pp.vignette.intensity ?? 0.35,
          uSoftness: pp.vignette.softness ?? pp.vignette.radius ?? 0.65,
        });
      }
      if (pp.chromaticAberration?.enabled) {
        em.applyEffect('chromaticAberration', {
          uAmount: pp.chromaticAberration.amount ?? pp.chromaticAberration.intensity ?? 0.004,
        });
      }
      if (pp.filmGrain?.enabled) {
        em.applyEffect('filmGrain', {
          uIntensity: pp.filmGrain.intensity ?? 0.25,
        });
      }
      if (pp.crt?.enabled) {
        em.applyEffect('crt', {
          uCurvature: pp.crt.curvature ?? 0.12,
          uScanlines: pp.crt.scanlines ?? pp.crt.scanlineIntensity ?? 0.35,
          uVignette: pp.crt.vignette ?? 0.25,
        });
      }
    }
  }
}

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
  if (typeof pm.emitBurst === 'function') {
    pm.emitBurst({ preset, position, count: 24 });
  } else if (typeof pm.addEmitter === 'function') {
    pm.addEmitter(`zone:${zone.id}:hook_${hookName}_${Date.now()}`, {
      preset,
      position,
      rate: 8,
      duration: 0.75,
    });
  }
}

export function spawnZoneEmitters(zone) {
  const rm = zone.engine?.renderManager;
  const pm = rm?.particleManager;
  const lm = rm?.lightManager;
  if (pm?.removeByPrefix) pm.removeByPrefix(`zone:${zone.id}:`);
  if (lm?.removeByPrefix) lm.removeByPrefix(`tile:${zone.id}:`);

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

  const width = zone.size[0];
  const height = zone.size[1];
  const bx = zone.bounds?.[0] || 0;
  const by = zone.bounds?.[1] || 0;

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
          const ox = lightSpec.offset?.[0] ?? 0.5;
          const oy = lightSpec.offset?.[1] ?? 0.5;
          const oz = lightSpec.offset?.[2] ?? 0.85;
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
          const ox = emitterSpec.offset?.[0] ?? 0.5;
          const oy = emitterSpec.offset?.[1] ?? 0.5;
          const oz = emitterSpec.offset?.[2] ?? 0.55;
          pm.addEmitter(`zone:${zone.id}:tile_${i}_${j}_${l}`, {
            ...emitterSpec,
            position: [bx + i + ox, by + j + oy, zTop + oz],
          });
        }
      }
    }
  }
}

export function drawRow(zone, row, selectedSet, highlight, rm, shaderProgram, pickerProgram, gl) {
  if (!zone.cellVertexPosBuf || !zone.cellVertexPosBuf[row]) {
    return;
  }
  if (rm.isShadowPass && rm.shadowManager?.config?.castFromTerrain === false) {
    return;
  }

  zone.tileset.texture.attach();
  const vPosRow = zone.cellVertexPosBuf[row];
  const vTexRow = zone.cellVertexTexBuf[row];
  const width = zone.size[0];
  const pickingRow = zone.cellPickingId[row];
  const shadowProgram = rm.isShadowPass ? rm.effectPrograms?.['shadow'] : null;
  if (
    !rm.isShadowPass &&
    !rm.isPickerPass &&
    shaderProgram?.aVertexNormal !== -1 &&
    shaderProgram?.aVertexNormal !== undefined
  ) {
    gl.disableVertexAttribArray(shaderProgram.aVertexNormal);
    gl.vertexAttrib3f(shaderProgram.aVertexNormal, 0, 0, 1);
  }

  for (let cell = 0; cell < width; cell++) {
    const vPos = vPosRow[cell];
    const vTex = vTexRow[cell];

    if (!vPos || !vTex || vPos.numItems === 0) {
      continue;
    }

    const posAttr =
      rm.isShadowPass && shadowProgram?.aVertexPosition >= 0
        ? shadowProgram.aVertexPosition
        : rm.isPickerPass && pickerProgram?.aVertexPosition >= 0
          ? pickerProgram.aVertexPosition
          : shaderProgram.aVertexPosition;
    const texAttr =
      rm.isShadowPass && shadowProgram?.aTextureCoord >= 0
        ? shadowProgram.aTextureCoord
        : rm.isPickerPass && pickerProgram?.aTextureCoord >= 0
          ? pickerProgram.aTextureCoord
          : shaderProgram.aTextureCoord;
    rm.bindBuffer(vPos, posAttr);
    rm.bindBuffer(vTex, texAttr);

    const id = pickingRow[cell];

    if (rm.isShadowPass && shadowProgram) {
      shadowProgram.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.15 });
    } else if (rm.isPickerPass) {
      pickerProgram.setMatrixUniforms({ id });
    } else {
      const isHighlighted = zone._highlightedTileSet
        ? zone._highlightedTileSet.has(`${row},${cell}`)
        : false;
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

export function drawCell(zone, row, cell) {
  const rm = zone.engine.renderManager;
  const gl = zone.engine.gl;
  const shader = rm.shaderProgram;
  const picker = rm.effectPrograms['picker'];
  const shadowProgram = rm.effectPrograms?.['shadow'];
  const isPickerPass = rm.isPickerPass;
  const isShadowPass = rm.isShadowPass;

  if (isShadowPass && rm.shadowManager?.config?.castFromTerrain === false) return;
  if (
    !isShadowPass &&
    !isPickerPass &&
    shader?.aVertexNormal !== -1 &&
    shader?.aVertexNormal !== undefined
  ) {
    gl.disableVertexAttribArray(shader.aVertexNormal);
    gl.vertexAttrib3f(shader.aVertexNormal, 0, 0, 1);
  }

  const vPos = zone.cellVertexPosBuf[row][cell];
  const vTex = zone.cellVertexTexBuf[row][cell];
  const posAttr =
    isShadowPass && shadowProgram?.aVertexPosition >= 0
      ? shadowProgram.aVertexPosition
      : isPickerPass && picker?.aVertexPosition >= 0
        ? picker.aVertexPosition
        : shader.aVertexPosition;
  const texAttr =
    isShadowPass && shadowProgram?.aTextureCoord >= 0
      ? shadowProgram.aTextureCoord
      : isPickerPass && picker?.aTextureCoord >= 0
        ? picker.aTextureCoord
        : shader.aTextureCoord;
  rm.bindBuffer(vPos, posAttr);
  rm.bindBuffer(vTex, texAttr);

  const id = zone.cellPickingId[row][cell];

  if (isShadowPass && shadowProgram) {
    shadowProgram.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.15 });
  } else if (isPickerPass) {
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

export function drawZone(zone) {
  if (!zone.loaded) return;

  const rm = zone.engine.renderManager;
  const gl = zone.engine.gl;
  const shaderProgram = rm.shaderProgram;
  const pickerProgram = rm.effectPrograms['picker'];

  const sel = zone.selectedTiles;
  zone._selectedSet = sel && sel.length ? new Set(sel.map(t => `${t[0]},${t[1]}`)) : null;

  const hlTiles = zone._highlightedTiles;
  zone._highlightedTileSet = null;
  if (hlTiles && hlTiles.length) {
    zone._highlightedTileSet = new Set(
      hlTiles.map(t => {
        const x = t.x !== undefined ? t.x : t[0];
        const y = t.y !== undefined ? t.y : t[1];
        return `${y},${x}`;
      })
    );
  }
  if (!zone._highlightedTileSet) {
    zone._highlight = zone.engine.frameCount & 0x8 ? [1, 0, 0, 1] : [1, 1, 0, 1];
  }

  ensureSortedByY(zone.spriteList);
  ensureSortedByY(zone.objectList);

  // Update the live camera view matrix BEFORE pushing the matrix stack so
  // mvPopMatrix() does not revert camera.uViewMat to a stale matrix before
  // ParticleManager.render() and HUD/VFX world-to-screen projection run.
  if (!rm.isShadowPass && !zone.engine._freecamActive && !rm.camera._rigManaged) {
    rm.camera.setCamera();
  }
  rm.mvPushMatrix();

  if (!rm.isPickerPass && zone.chunks && zone.chunks.length > 0) {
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
        for (const chunk of zone.chunks) {
          rm.bindBuffer(chunk.vPos, posAttr);
          if (texAttr >= 0 && chunk.vTex) {
            rm.bindBuffer(chunk.vTex, texAttr);
          }
          shadowProgram.setMatrixUniforms({ sampler: 1.0, alphaCutoff: 0.15 });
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
      const ovTex = zone.tileOverlay.syncToGL(gl);
      if (ovTex) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, ovTex);
        if (shaderProgram.uTileOverlayMap) gl.uniform1i(shaderProgram.uTileOverlayMap, 1);
        gl.uniform1f(shaderProgram.uUseTileOverlay, 1.0);
        if (shaderProgram.uZoneSize)
          gl.uniform2f(shaderProgram.uZoneSize, zone.size[0], zone.size[1]);
        if (shaderProgram.uZoneBounds)
          gl.uniform2f(shaderProgram.uZoneBounds, zone.bounds[0], zone.bounds[1]);
        gl.activeTexture(gl.TEXTURE0);
      }
    }

    const timeSec =
      typeof performance !== 'undefined'
        ? performance.now() * 0.001
        : (zone.engine.time || 0) * 0.001;
    updateAnimatedChunks(zone.chunks, zone.tileset, timeSec, gl);

    for (const chunk of zone.chunks) {
      rm.bindBuffer(chunk.vPos, shaderProgram.aVertexPosition);
      rm.bindBuffer(chunk.vTex, shaderProgram.aTextureCoord);
      if (
        chunk.vNorm &&
        shaderProgram.aVertexNormal !== -1 &&
        shaderProgram.aVertexNormal !== undefined
      ) {
        rm.bindBuffer(chunk.vNorm, shaderProgram.aVertexNormal);
      }
      if (chunk.vAO && shaderProgram.aVertexAO !== -1 && shaderProgram.aVertexAO !== undefined) {
        rm.bindBuffer(chunk.vAO, shaderProgram.aVertexAO);
      }
      if (
        chunk.vEmissive &&
        shaderProgram.aVertexEmissive !== -1 &&
        shaderProgram.aVertexEmissive !== undefined
      ) {
        rm.bindBuffer(chunk.vEmissive, shaderProgram.aVertexEmissive);
      }
      shaderProgram.setMatrixUniforms({
        id: [0, 0, 0, 1],
        isSelected: false,
        sampler: 1.0,
        colorMultiplier: [1, 1, 1, 1],
      });
      if (zone.tileOverlay && shaderProgram.uUseTileOverlay) {
        gl.uniform1f(shaderProgram.uUseTileOverlay, 1.0);
      }
      gl.drawArrays(gl.TRIANGLES, 0, chunk.numItems);
      if (rm.debug) rm.debug.tilesDrawn += chunk.numItems / 6;
    }

    if (shaderProgram.aVertexNormal !== -1 && shaderProgram.aVertexNormal !== undefined) {
      gl.disableVertexAttribArray(shaderProgram.aVertexNormal);
      gl.vertexAttrib3f(shaderProgram.aVertexNormal, 0, 0, 1);
    }
    if (shaderProgram.aVertexAO !== -1 && shaderProgram.aVertexAO !== undefined) {
      gl.disableVertexAttribArray(shaderProgram.aVertexAO);
      gl.vertexAttrib1f(shaderProgram.aVertexAO, 1.0);
    }
    if (shaderProgram.aVertexEmissive !== -1 && shaderProgram.aVertexEmissive !== undefined) {
      gl.disableVertexAttribArray(shaderProgram.aVertexEmissive);
      gl.vertexAttrib1f(shaderProgram.aVertexEmissive, 0.0);
    }

    if (shaderProgram.uUseTileOverlay) {
      gl.uniform1f(shaderProgram.uUseTileOverlay, 0.0);
    }

    for (let i = 0; i < zone.objectList.length; i++) {
      zone.objectList[i].draw();
    }
    for (let i = 0; i < zone.spriteList.length; i++) {
      zone.spriteList[i].draw(zone.engine);
    }

    rm.mvPopMatrix();
    return;
  }

  const camDir = zone.engine.renderManager.camera.cameraDir;
  const drawForward = camDir === 'N' || camDir === 'NE' || camDir === 'NW' || camDir === 'E';

  if (drawForward) {
    let si = 0;
    let oi = 0;
    for (let j = 0; j < zone.size[1]; j++) {
      zone.drawRow(j, zone._selectedSet, zone._highlight, rm, shaderProgram, pickerProgram, gl);
      while (oi < zone.objectList.length && zone.objectList[oi].pos.y - zone.bounds[1] <= j)
        zone.objectList[oi++].draw();
      while (si < zone.spriteList.length && zone.spriteList[si].pos.y - zone.bounds[1] <= j)
        zone.spriteList[si++].draw(zone.engine);
    }
    while (oi < zone.objectList.length) zone.objectList[oi++].draw();
    while (si < zone.spriteList.length) zone.spriteList[si++].draw(zone.engine);
  } else {
    let si = zone.spriteList.length - 1;
    let oi = zone.objectList.length - 1;
    for (let j = zone.size[1] - 1; j >= 0; j--) {
      zone.drawRow(j, zone._selectedSet, zone._highlight, rm, shaderProgram, pickerProgram, gl);
      while (oi >= 0 && zone.objectList[oi].pos.y - zone.bounds[1] >= j)
        zone.objectList[oi--].draw();
      while (si >= 0 && zone.spriteList[si].pos.y - zone.bounds[1] >= j)
        zone.spriteList[si--].draw(zone.engine);
    }
    while (oi >= 0) zone.objectList[oi--].draw();
    while (si >= 0) zone.spriteList[si--].draw(zone.engine);
  }

  rm.mvPopMatrix();
}
