/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Studio Editor / scene debug overlay pass extracted from `DebugOverlayRenderer.js`.
 */

import { inBounds, getEffectiveCellTopZ } from '../render/ViewportMeshBuilder.js';
import {
  GEO_COLOR_RGB,
  LAYER_MARKER_COLORS,
  isPortalSprite,
  renderDebugMarker,
  renderTriggerVolume,
} from './DebugOverlayRenderer.js';

/**
 * Renders all Studio Editor / scene debug overlays (missing cells, hover/select
 * halos, cell attributes, ground contact shadows, entity/light/emitter markers,
 * and trigger volumes) using the canonical shader program.
 * @param {Object} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Object} info
 * @param {Object} scene
 * @param {Function} [renderModelMesh] - Optional callback `(obj, mesh, isSelected) => void`
 * @param {Function} [renderSpriteMesh] - Optional callback `(entity, spritePreview, isSelected) => boolean`
 */
export function renderEditorOverlays(
  state,
  gl,
  info,
  scene,
  renderModelMesh = null,
  renderSpriteMesh = null
) {
  const {
    cells = [],
    heights = [],
    attributes = [],
    selectedCell = null,
    hoveredCell = null,
    hoveredEntity = null,
    editorMode = 'tiles',
    currentTool = 'paint',
    currentHeight = 0,
    placementSnapPreset = 'floor_center',
    selectedSprite = null,
    selectedObject = null,
    selectedLight = null,
    tiles = {},
    geometry = {},
    sprites = [],
    objects = [],
    animatedTiles = [],
    lights = [],
    atmosphere = null,
    shadowsEnabled = true,
    emitters = [],
    decals = [],
    triggerVolumes = [],
    reverbZones = [],
    modelMeshCache = null,
    spritePreviewCache = null,
    markerVisibility = null,
  } = scene;

  const showMarkers = layerKey => markerVisibility?.[layerKey] !== false;

  // Disable grid/heatmap while rendering overlay gizmos
  if (info.uShowGrid) gl.uniform1f(info.uShowGrid, 0.0);
  if (info.uHeightHeatmap) gl.uniform1f(info.uHeightHeatmap, 0.0);

  for (const [mx, my, mz] of state.staticMesh?.missingCells || []) {
    renderDebugMarker(state, gl, info, [mx, my, mz + 0.04], [0.95, 0.25, 0.25], {
      size: 0.72,
      height: 0.14,
    });
  }

  // Mode-aware hovered cell footprint & snap ghost preview
  if (hoveredCell && inBounds(cells, hoveredCell.x, hoveredCell.y)) {
    const hz = Math.max(
      0,
      getEffectiveCellTopZ(cells, heights, tiles, geometry, hoveredCell.x, hoveredCell.y)
    );
    const isErase = editorMode === 'tiles' && currentTool === 'erase';
    const isHeight = editorMode === 'tiles' && currentTool === 'height';
    const footprintColor = isErase
      ? [0.95, 0.34, 0.34]
      : isHeight
        ? [0.98, 0.78, 0.25]
        : [0.31, 0.76, 0.97];
    renderDebugMarker(state, gl, info, [hoveredCell.x, hoveredCell.y, hz + 0.025], footprintColor, {
      size: 0.98,
      height: 0.05,
      alpha: isErase ? 0.55 : 0.42,
      unlit: true,
    });
    if (editorMode === 'tiles' && (isHeight || currentTool === 'paint')) {
      const targetZ = Math.max(0, Number(currentHeight) || 0);
      if (Math.abs(targetZ - hz) > 0.05) {
        renderDebugMarker(
          state,
          gl,
          info,
          [hoveredCell.x, hoveredCell.y, targetZ + 0.02],
          isHeight ? [0.98, 0.82, 0.32] : [0.38, 0.85, 0.98],
          {
            size: 0.88,
            height: 0.04,
            alpha: 0.35,
            unlit: true,
          }
        );
      }
    }
    if (
      editorMode === 'sprites' ||
      editorMode === 'portals' ||
      editorMode === 'objects' ||
      editorMode === 'lights' ||
      editorMode === 'animatedTiles'
    ) {
      const snapOffsets = {
        north_wall: [0, 0.34],
        south_wall: [0, -0.34],
        east_wall: [0.34, 0],
        west_wall: [-0.34, 0],
      };
      const [ox, oy] = snapOffsets[placementSnapPreset] || [0, 0];
      const ghostColor = LAYER_MARKER_COLORS[editorMode] || LAYER_MARKER_COLORS.lights;
      const ghostZ = Math.max(hz, Number(currentHeight) || 0);
      renderDebugMarker(
        state,
        gl,
        info,
        [hoveredCell.x + ox, hoveredCell.y + oy, ghostZ + 0.02],
        ghostColor,
        {
          size: 0.46,
          height: 0.03,
          alpha: 0.45,
          unlit: true,
        }
      );
      renderDebugMarker(
        state,
        gl,
        info,
        [hoveredCell.x + ox, hoveredCell.y + oy, ghostZ + 0.18],
        ghostColor,
        {
          size: 0.3,
          height: 0.42,
          alpha: 0.65,
          unlit: true,
          shape: 'diamond',
        }
      );
    }
  }

  // Selected cell halo
  if (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y)) {
    const sz = Math.max(
      0,
      getEffectiveCellTopZ(cells, heights, tiles, geometry, selectedCell.x, selectedCell.y)
    );
    renderDebugMarker(
      state,
      gl,
      info,
      [selectedCell.x, selectedCell.y, sz + 0.04],
      [1.0, 0.85, 0.25],
      {
        size: 0.94,
        height: 0.08,
      }
    );
  }

  // Cell attribute overlays
  for (let ay = 0; ay < attributes.length; ay++) {
    const row = attributes[ay];
    if (!Array.isArray(row)) continue;
    for (let ax = 0; ax < row.length; ax++) {
      const attr = row[ax];
      if (!attr) continue;
      const az = Math.max(0, getEffectiveCellTopZ(cells, heights, tiles, geometry, ax, ay));
      if (attr.geoColor && GEO_COLOR_RGB[attr.geoColor]) {
        renderDebugMarker(state, gl, info, [ax, ay, az + 0.015], GEO_COLOR_RGB[attr.geoColor], {
          size: 0.86,
          height: 0.02,
        });
      }
      if (attr.walkable === false) {
        renderDebugMarker(state, gl, info, [ax, ay, az + 0.032], [0.92, 0.22, 0.22], {
          size: 0.42,
          height: 0.035,
        });
      }
      if (attr.basePanel) {
        renderDebugMarker(state, gl, info, [ax, ay, az + 0.05], [0.22, 0.88, 0.98], {
          size: 0.62,
          height: 0.045,
        });
      }
      if (
        attr.invisible &&
        (attr.elevationType === 'overpass' || attr.elevationType === 'bridge') &&
        typeof attr.upperZ === 'number'
      ) {
        renderDebugMarker(state, gl, info, [ax, ay, attr.upperZ], [0.32, 0.88, 0.95], {
          size: 0.9,
          height: 0.03,
        });
      }
    }
  }

  // Ground contact shadow preview decals
  const shadowCfg =
    typeof atmosphere?.shadows === 'boolean'
      ? { enabled: atmosphere.shadows }
      : atmosphere?.shadows && typeof atmosphere.shadows === 'object'
        ? atmosphere.shadows
        : { enabled: true };
  const shadowsOn = shadowsEnabled !== false && shadowCfg.enabled !== false;
  const shadowStrength = Math.max(0, Math.min(1, Number(shadowCfg.strength ?? 0.55)));
  const isPixelVfxShadow = shadowCfg.spriteShadowMode === 'pixel-vfx';
  const sunDirRaw = Array.isArray(atmosphere?.sunDirection)
    ? atmosphere.sunDirection
    : [0.45, -0.55, 0.72];
  const sunZ = Math.max(0.25, Math.abs(sunDirRaw[2] ?? 0.72));
  const maxStretch = Number(shadowCfg.pixelVfx?.maxStretch ?? 2.2);
  const castOx = Math.max(-maxStretch, Math.min(maxStretch, -(sunDirRaw[0] ?? 0.45) / sunZ)) * 0.28;
  const castOy =
    Math.max(-maxStretch, Math.min(maxStretch, -(sunDirRaw[1] ?? -0.55) / sunZ)) * 0.28;

  const renderGroundShadow = (pos, radius, isPixelStyle) => {
    if (!shadowsOn || shadowStrength <= 0.01 || !Array.isArray(pos)) return;
    const rawX = pos[0] ?? 0;
    const rawY = pos[1] ?? 0;
    let baseZ = pos[2];
    if (typeof baseZ !== 'number' || !Number.isFinite(baseZ)) {
      const topZ = getEffectiveCellTopZ(
        cells,
        heights,
        tiles,
        geometry,
        Math.floor(rawX),
        Math.floor(rawY)
      );
      baseZ = topZ <= -1.99 ? 0 : topZ;
    }
    const sx = rawX + castOx;
    const sy = rawY + castOy;
    const sz = baseZ + 0.012;
    const alpha = shadowStrength * (isPixelStyle ? 0.85 : 0.72);
    if (isPixelStyle) {
      renderDebugMarker(state, gl, info, [sx, sy, sz], [0.06, 0.06, 0.1], {
        size: radius * 1.15,
        height: 0.01,
        alpha,
        unlit: true,
      });
      renderDebugMarker(state, gl, info, [sx, sy, sz + 0.002], [0.03, 0.03, 0.06], {
        size: radius * 0.78,
        height: 0.01,
        alpha,
        unlit: true,
      });
    } else {
      renderDebugMarker(state, gl, info, [sx, sy, sz], [0.05, 0.06, 0.1], {
        size: radius * 1.05,
        height: 0.01,
        alpha,
        unlit: true,
      });
    }
  };

  const resolveMarkerPos = (pos, defaultZOffset = 0) => {
    const rx = Array.isArray(pos) ? Number(pos[0]) || 0 : 0;
    const ry = Array.isArray(pos) ? Number(pos[1]) || 0 : 0;
    const hasExplicitZ =
      Array.isArray(pos) && typeof pos[2] === 'number' && Number.isFinite(pos[2]);
    let rz = hasExplicitZ ? pos[2] : 0;
    if (!hasExplicitZ && cells.length > 0) {
      const topZ = getEffectiveCellTopZ(
        cells,
        heights,
        tiles,
        geometry,
        Math.floor(rx),
        Math.floor(ry)
      );
      rz = topZ <= -1.99 ? 0 : topZ;
    }
    return [rx, ry, rz + defaultZOffset];
  };

  const renderEntityToken = (
    pos,
    color,
    {
      isSel = false,
      isHov = false,
      size = 0.3,
      height = 0.42,
      floatZ = 0.16,
      groundPad = true,
      unlit = false,
      centered = false,
    } = {}
  ) => {
    const basePos = resolveMarkerPos(pos, 0);
    if (groundPad) {
      renderDebugMarker(state, gl, info, [basePos[0], basePos[1], basePos[2] + 0.02], color, {
        size: isSel ? 0.56 : isHov ? 0.5 : 0.42,
        height: 0.03,
        alpha: isSel ? 0.85 : isHov ? 0.7 : 0.45,
        unlit: true,
        centered,
      });
    }
    renderDebugMarker(state, gl, info, [basePos[0], basePos[1], basePos[2] + floatZ], color, {
      size: isSel ? size * 1.2 : isHov ? size * 1.12 : size,
      height: isSel ? height * 1.2 : isHov ? height * 1.12 : height,
      unlit: unlit || isSel || isHov,
      shape: 'diamond',
      centered,
    });
  };

  const getSpriteVisualTop = (entity, spritePreview) => {
    const defScale = Array.isArray(spritePreview?.scale) ? spritePreview.scale : [1, 1, 1];
    const entScale = Array.isArray(entity?.scale)
      ? entity.scale
      : typeof entity?.scale === 'number'
        ? [entity.scale, entity.scale, entity.scale]
        : [1, 1, 1];
    const sz =
      (Number(defScale[2]) || Number(defScale[1]) || 1) *
      (Number(entScale[2]) || Number(entScale[1]) || 1);
    return Math.max(0.4, Math.min(4.0, 1.15 * sz));
  };

  const getModelVisualTop = (obj, mesh) => {
    const norm = Number.isFinite(mesh?.normScale) && mesh.normScale > 0 ? mesh.normScale : 1;
    const scaleArr = Array.isArray(obj?.scale)
      ? obj.scale
      : typeof obj?.scale === 'number'
        ? [obj.scale, obj.scale, obj.scale]
        : [1, 1, 1];
    const b = mesh?.bounds;
    let rawTop = 1.0;
    if (b) {
      if (mesh.modelSpace === 'y-up') {
        rawTop = b.maxY > 0.05 ? b.maxY : Math.max(0.5, b.maxY - b.minY);
        rawTop *= norm * (Number(scaleArr[1]) || 1);
      } else {
        rawTop = b.maxZ > 0.05 ? b.maxZ : Math.max(0.5, b.maxZ - b.minZ);
        rawTop *= norm * (Number(scaleArr[2]) || 1);
      }
    } else {
      rawTop = Math.max(0.6, norm * (Number(scaleArr[2]) || Number(scaleArr[1]) || 1));
    }
    return Math.max(0.45, Math.min(4.5, rawTop));
  };

  sprites.forEach((sprite, idx) => {
    if (!sprite) return;
    const portal = isPortalSprite(sprite);
    const layerKey = portal ? 'portals' : 'sprites';
    const isSel = selectedSprite === idx;
    const isHov =
      !isSel &&
      hoveredEntity &&
      hoveredEntity.index === idx &&
      (hoveredEntity.kind === 'sprite' || hoveredEntity.kind === 'portal');
    if (shadowCfg.castFromSprites !== false) {
      renderGroundShadow(sprite.pos, isSel ? 0.56 : 0.44, isPixelVfxShadow);
    }
    const spritePreview = spritePreviewCache?.get(sprite?.type);
    const renderedSprite =
      spritePreview && typeof renderSpriteMesh === 'function'
        ? renderSpriteMesh(sprite, spritePreview, isSel, isHov)
        : false;
    if (showMarkers(layerKey)) {
      const tokenColor = isSel
        ? [1.0, 0.9, 0.32]
        : isHov
          ? [0.42, 0.92, 1.0]
          : LAYER_MARKER_COLORS[layerKey];
      if (renderedSprite) {
        renderEntityToken(sprite.pos, tokenColor, {
          isSel,
          isHov,
          size: portal ? 0.28 : 0.24,
          height: portal ? 0.38 : 0.32,
          floatZ: getSpriteVisualTop(sprite, spritePreview) + 0.16,
          groundPad: false,
          unlit: true,
        });
      } else {
        renderEntityToken(sprite.pos, tokenColor, {
          isSel,
          isHov,
          size: portal ? 0.34 : 0.3,
          height: portal ? 0.48 : 0.42,
        });
      }
    }
  });

  objects.forEach((obj, idx) => {
    if (!obj) return;
    const isSel = selectedObject === idx;
    const isHov = !isSel && hoveredEntity?.kind === 'object' && hoveredEntity.index === idx;
    if (shadowCfg.castFromObjects !== false) {
      renderGroundShadow(obj.pos, isSel ? 0.62 : 0.52, false);
    }
    const previewMesh = modelMeshCache?.get(obj.type);
    let renderedKind = null;
    let spritePreview = null;
    if (previewMesh && previewMesh.vertexCount > 0 && typeof renderModelMesh === 'function') {
      renderModelMesh(obj, previewMesh, isSel, isHov);
      renderedKind = 'model';
    } else {
      spritePreview = spritePreviewCache?.get(obj?.type);
      if (spritePreview && typeof renderSpriteMesh === 'function') {
        if (renderSpriteMesh(obj, spritePreview, isSel, isHov)) {
          renderedKind = 'sprite';
        }
      }
    }
    if (showMarkers('objects')) {
      const tokenColor = isSel
        ? [1.0, 0.9, 0.32]
        : isHov
          ? [0.42, 0.92, 1.0]
          : LAYER_MARKER_COLORS.objects;
      if (renderedKind === 'model') {
        renderEntityToken(obj.pos, tokenColor, {
          isSel,
          isHov,
          size: 0.26,
          height: 0.34,
          floatZ: getModelVisualTop(obj, previewMesh) + 0.18,
          groundPad: false,
          unlit: true,
        });
      } else if (renderedKind === 'sprite') {
        renderEntityToken(obj.pos, tokenColor, {
          isSel,
          isHov,
          size: 0.24,
          height: 0.32,
          floatZ: getSpriteVisualTop(obj, spritePreview) + 0.16,
          groundPad: false,
          unlit: true,
        });
      } else {
        renderEntityToken(obj.pos, tokenColor, { isSel, isHov, size: 0.32, height: 0.42 });
      }
    }
  });

  if (showMarkers('animatedTiles')) {
    animatedTiles.forEach(tile => {
      if (!tile) return;
      renderEntityToken(tile.pos, LAYER_MARKER_COLORS.animatedTiles, {
        size: 0.24,
        height: 0.3,
        floatZ: 0.14,
        groundPad: true,
        unlit: true,
      });
    });
  }

  if (showMarkers('effects')) {
    (emitters || []).forEach(em => {
      const ep = Array.isArray(em.position)
        ? em.position
        : Array.isArray(em.pos)
          ? em.pos
          : [0, 0, 1];
      const isFractional = !Number.isInteger(ep[0]) || !Number.isInteger(ep[1]);
      renderEntityToken(ep, LAYER_MARKER_COLORS.effects, {
        size: 0.24,
        height: 0.32,
        floatZ: 0,
        groundPad: false,
        unlit: true,
        centered: isFractional,
      });
    });

    (decals || []).forEach(dec => {
      if (!dec || typeof dec !== 'object') return;
      const dp = Array.isArray(dec.pos) ? dec.pos : [0, 0, 0];
      const col = Array.isArray(dec.color) ? dec.color : LAYER_MARKER_COLORS.effects;
      const is255 = col.some(c => typeof c === 'number' && c > 1);
      const rgb = is255 ? [col[0] / 255, col[1] / 255, col[2] / 255] : col;
      renderDebugMarker(state, gl, info, [dp[0] ?? 0, dp[1] ?? 0, (dp[2] ?? 0) + 0.02], rgb, {
        size: Math.max(0.35, Number(dec.size) || 1.0),
        height: 0.025,
        alpha: Math.max(0.25, Math.min(0.85, Number(dec.opacity) || 0.7)),
        unlit: true,
      });
    });

    if (Array.isArray(triggerVolumes) && triggerVolumes.length > 0) {
      triggerVolumes.forEach(vol =>
        renderTriggerVolume(state, gl, info, vol, LAYER_MARKER_COLORS.effects)
      );
    }
    if (Array.isArray(reverbZones) && reverbZones.length > 0) {
      reverbZones.forEach(rz => {
        const r = Math.max(1, Number(rz?.radius) || 4);
        renderTriggerVolume(
          state,
          gl,
          info,
          {
            x: (Number(rz?.x) || 0) - r,
            y: (Number(rz?.y) || 0) - r,
            w: r * 2,
            h: r * 2,
          },
          LAYER_MARKER_COLORS.effects,
          0.24
        );
      });
    }
  }

  if (showMarkers('lights')) {
    lights.forEach((light, idx) => {
      if (!light) return;
      const isSel = selectedLight === idx;
      const isHov = !isSel && hoveredEntity?.kind === 'light' && hoveredEntity.index === idx;
      const lp = Array.isArray(light.pos) ? light.pos : [0, 0, 0];
      const isFractional = !Number.isInteger(lp[0]) || !Number.isInteger(lp[1]);
      const tokenColor = isSel
        ? [1.0, 0.96, 0.45]
        : isHov
          ? [0.42, 0.92, 1.0]
          : light.enabled !== false
            ? LAYER_MARKER_COLORS.lights
            : [0.42, 0.44, 0.48];
      renderEntityToken(lp, tokenColor, {
        isSel,
        isHov,
        size: 0.26,
        height: 0.34,
        floatZ: 0,
        groundPad: false,
        unlit: true,
        centered: isFractional,
      });
    });
  }
}
