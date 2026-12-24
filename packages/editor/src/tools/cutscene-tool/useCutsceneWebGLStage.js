/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Studio – Cutscene WebGL2 Stage Hook
 * ---------------------------------------------------------------
 * Owns UnifiedWebGLRenderer lifecycle, tileset atlas loading, 3D
 * sprite billboard preview cache, diorama/game camera frustum math,
 * and the rAF animation loop for CutscenePlayer.
 */

import { useEffect, useMemo } from 'react';
import directionsSpec from 'pixospritz-specs/constants/directions.json';
import {
  UnifiedWebGLRenderer,
  buildViewportCameraMatrices,
  getEffectiveCellTopZ,
} from 'pixospritz-core/engine/core/render/viewport/UnifiedWebGLRenderer.js';
import { loadViewportAtlasTexture } from 'pixospritz-core/engine/core/render/viewport/UnifiedViewportRenderer.js';
import { sampleCutsceneParticles3D } from './cutscenePreviewHelpers.js';
import { resolvePreviewSpriteFrame } from '../character-builder/characterPreviewRenderer.js';
import {
  buildCutsceneRenderCamera,
  computeCameraFrustumWorld,
  projectFrustumToStage,
} from './model/cameraFrustumMath.js';
import { resolveActorAnimatedUv } from './cutscenePlayerHelpers.js';

const ALL_SPRITE_DIRS = directionsSpec.spriteSheetRowOrder;

/**
 * Manages the 2.5HD WebGL2 stage canvas, camera bundles, frustum projection,
 * and animated render loop for CutscenePlayer.
 * @param {object} opts
 * @returns {object}
 */
export function useCutsceneWebGLStage({
  webglStageCanvasRef,
  webglRendererRef,
  renderWebGLStageRef,
  sceneMode,
  backdropSrc,
  liveMapData,
  assetLoader,
  actorSprites,
  liveActors,
  mapWidth,
  mapHeight,
  baseCamera,
  dioramaCamera,
  shakeOffset,
  stageCanvasSize,
  setStageCanvasSize,
  viewPerspective,
  playing,
  isExporting,
  activeVfxList,
  liveAtmosphere,
  livePostProcessing,
  liveLights,
}) {
  // Initialize canonical 2.5HD WebGL2 stage via UnifiedWebGLRenderer
  useEffect(() => {
    const canvas = webglStageCanvasRef.current;
    if (!canvas || sceneMode !== 'live' || backdropSrc || !(liveMapData?.cells?.length > 0)) {
      renderWebGLStageRef.current = null;
      return undefined;
    }
    const renderer = new UnifiedWebGLRenderer();
    const ok = renderer.init(canvas, {
      antialias: false,
      alpha: true,
      depth: true,
      preserveDrawingBuffer: true,
    });
    let cancelAtlas = null;
    let disposed = false;

    if (ok) {
      webglRendererRef.current = renderer;
      const rawAtlas =
        liveMapData?.textureAtlas ||
        liveMapData?.tileset?.src ||
        liveMapData?.tileset?.image ||
        null;
      if (rawAtlas) {
        (async () => {
          let atlasUrl = rawAtlas;
          if (
            typeof rawAtlas === 'string' &&
            !/^(?:https?:|blob:|data:)/i.test(rawAtlas) &&
            typeof assetLoader === 'function'
          ) {
            try {
              const loaded = await assetLoader(rawAtlas);
              if (loaded) atlasUrl = loaded;
            } catch {
              /* keep rawAtlas */
            }
          }
          if (disposed || !webglRendererRef.current) return;
          cancelAtlas = loadViewportAtlasTexture(renderer.state, atlasUrl, () => {
            renderWebGLStageRef.current?.();
          });
        })();
      }
    } else {
      renderer.dispose();
    }
    return () => {
      disposed = true;
      cancelAtlas?.();
      renderWebGLStageRef.current = null;
      renderer.dispose();
      if (webglRendererRef.current === renderer) {
        webglRendererRef.current = null;
      }
    };
  }, [
    sceneMode,
    backdropSrc,
    liveMapData,
    assetLoader,
    webglStageCanvasRef,
    webglRendererRef,
    renderWebGLStageRef,
  ]);

  // Build 3D WebGL2 sprite billboard preview cache from resolved actor sprites
  const spritePreviewCache = useMemo(() => {
    const cache = new Map();
    for (const [id, entry] of Object.entries(actorSprites || {})) {
      const url = typeof entry === 'string' ? entry : entry?.url;
      const def = typeof entry === 'object' ? entry?.def : null;
      if (!url) continue;
      const actor = liveActors?.[id];
      const uvByDir = {};
      let aspectRatio = 0.85;
      if (def?.tileSize && def?.sheetSize) {
        const sheetW = Math.max(1, Number(def.sheetSize[0]) || 1);
        const sheetH = Math.max(1, Number(def.sheetSize[1]) || 1);
        for (const dir of ALL_SPRITE_DIRS) {
          const slice = resolvePreviewSpriteFrame(def, dir, actor?.anim || 'idle', 0);
          const u0 = slice.sx / sheetW;
          const v0 = slice.sy / sheetH;
          const u1 = (slice.sx + slice.sw) / sheetW;
          const v1 = (slice.sy + slice.sh) / sheetH;
          uvByDir[dir] = slice.mirrorX ? [u1, v0, u0, v1] : [u0, v0, u1, v1];
          if (dir === 'S') {
            aspectRatio = slice.sw / Math.max(1, slice.sh);
          }
        }
      }
      cache.set(id, {
        textureDataUrl: url,
        aspectRatio,
        uvByDir,
        defaultUv: uvByDir.S || [0, 0, 1, 1],
        scale: def?.scale || [1, 1, 1],
        worldSize: Array.isArray(def?.worldSize) ? def.worldSize : null,
      });
    }
    return cache;
  }, [actorSprites, liveActors]);

  // Convert live cutscene actors into 3D scene sprite entities
  const sceneSprites3D = useMemo(() => {
    return Object.values(liveActors || {})
      .filter(a => a && a.visible !== false)
      .map(a => ({
        id: a.id,
        type: a.id,
        pos: [
          Number.isFinite(a.mapX) ? a.mapX : mapWidth / 2,
          Number.isFinite(a.mapY) ? a.mapY : mapHeight / 2,
          ...(Number.isFinite(a.mapZ) ? [a.mapZ] : []),
        ],
        facing: a.facing || 'S',
        anim: a.anim || 'idle',
      }));
  }, [liveActors, mapWidth, mapHeight]);

  // Default Diorama overview camera
  const defaultDioramaCamera = useMemo(
    () => ({
      focusX: mapWidth / 2,
      focusY: mapHeight / 2,
      focusZ: 0,
      distance: Math.max(22, Math.round(Math.max(mapWidth, mapHeight) * 1.35)),
      yaw: -26,
      pitch: 32,
      roll: 0,
      fov: 45,
      x: 0,
      y: 0,
      scale: 1,
      rotate: 0,
    }),
    [mapWidth, mapHeight]
  );

  const resolvedDioramaCamera = dioramaCamera || defaultDioramaCamera;
  const effectivePerspective = playing || isExporting ? 'game' : viewPerspective;

  const cutsceneCameraBundle = useMemo(() => {
    const cam = buildCutsceneRenderCamera(baseCamera, shakeOffset, mapWidth, mapHeight);
    const w = stageCanvasSize.width || 640;
    const h = stageCanvasSize.height || 360;
    const matrices = buildViewportCameraMatrices(cam, '3D', w, h);
    return { cam, ...matrices };
  }, [baseCamera, shakeOffset, mapWidth, mapHeight, stageCanvasSize]);

  const dioramaCameraBundle = useMemo(() => {
    const cam = buildCutsceneRenderCamera(
      resolvedDioramaCamera,
      { x: 0, y: 0, rotate: 0 },
      mapWidth,
      mapHeight
    );
    const w = stageCanvasSize.width || 640;
    const h = stageCanvasSize.height || 360;
    const matrices = buildViewportCameraMatrices(cam, '3D', w, h);
    return { cam, ...matrices };
  }, [resolvedDioramaCamera, mapWidth, mapHeight, stageCanvasSize]);

  const liveCameraBundle =
    effectivePerspective === 'game' ? cutsceneCameraBundle : dioramaCameraBundle;

  const projectedCameraFrustum = useMemo(() => {
    if (effectivePerspective !== 'diorama' || playing) return null;
    const frustumWorld = computeCameraFrustumWorld(
      cutsceneCameraBundle.cam,
      cutsceneCameraBundle.aspect || 16 / 9
    );
    const projected = projectFrustumToStage(
      frustumWorld,
      dioramaCameraBundle.projectionMatrix,
      dioramaCameraBundle.viewMatrix
    );
    return projected ? { ...projected, world: frustumWorld } : null;
  }, [effectivePerspective, playing, cutsceneCameraBundle, dioramaCameraBundle]);

  // Render live 2.5HD WebGL2 frame with automatic rAF animation loop
  useEffect(() => {
    const resolveGroundZ = (mx, my) =>
      Math.max(
        0,
        getEffectiveCellTopZ(
          liveMapData?.cells || [],
          liveMapData?.heights || [],
          liveMapData?.tiles || {},
          liveMapData?.geometry || {},
          Math.floor(mx),
          Math.floor(my)
        )
      );

    const renderStage = (nowMs = performance.now()) => {
      const renderer = webglRendererRef.current;
      const canvas = webglStageCanvasRef.current;
      if (!renderer?.gl || !canvas || !(liveMapData?.cells?.length > 0)) return;
      const rect = canvas.getBoundingClientRect?.();
      if (rect && rect.width > 32 && rect.height > 32) {
        const targetW = Math.round(rect.width);
        const targetH = Math.round(rect.height);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          if (typeof renderer.resize === 'function') {
            renderer.resize(targetW, targetH);
          } else {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          setStageCanvasSize(prev =>
            prev.width === targetW && prev.height === targetH
              ? prev
              : { width: targetW, height: targetH }
          );
        }
      }
      const gl = renderer.gl;
      const { cam } = liveCameraBundle;
      const { projectionMatrix, viewMatrix, cameraPos } = buildViewportCameraMatrices(
        cam,
        '3D',
        canvas.width || 640,
        canvas.height || 360
      );
      if (liveMapData?.skyboxTextureUrl) {
        gl.clearColor(0.0, 0.0, 0.0, 0.0);
      } else {
        gl.clearColor(0.05, 0.07, 0.14, 1.0);
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const elapsedSec = nowMs * 0.001;
      const animatedSprites3D = sceneSprites3D.map(sp => {
        const entry = actorSprites?.[sp.id];
        const def = typeof entry === 'object' ? entry?.def : null;
        const animFrame = resolveActorAnimatedUv(def, sp.facing, sp.anim, elapsedSec);
        return animFrame?.uv ? { ...sp, uv: animFrame.uv } : sp;
      });
      const particles3D =
        activeVfxList.length > 0
          ? sampleCutsceneParticles3D(activeVfxList, nowMs, resolveGroundZ)
          : [];

      const mergedLights = [...(liveMapData.lights || []), ...(liveLights || [])];
      const mergedAtmosphere =
        liveAtmosphere || liveMapData.atmosphere
          ? { ...(liveMapData.atmosphere || {}), ...(liveAtmosphere || {}) }
          : null;
      const mergedPostProcessing = {
        ...(liveMapData.postProcessing || {}),
        ...(livePostProcessing?.bloom !== null ? { bloom: livePostProcessing.bloom } : {}),
        ...(livePostProcessing?.focal !== null ? { focal: livePostProcessing.focal } : {}),
        effects: {
          ...(liveMapData.postProcessing?.effects || {}),
          ...(livePostProcessing?.effects || {}),
        },
      };

      renderer.renderFrame(
        projectionMatrix,
        viewMatrix,
        cam,
        {
          cells: liveMapData.cells,
          heights: liveMapData.heights || [],
          attributes: liveMapData.attributes || [],
          tiles: liveMapData.tiles || {},
          geometry: liveMapData.geometry || {},
          tileset: liveMapData.tileset || null,
          sprites: animatedSprites3D,
          spritePreviewCache,
          modelMeshCache: liveMapData.modelMeshCache || null,
          particles3D,
          markerVisibility: {
            objects: false,
            sprites: false,
            portals: false,
            animatedTiles: false,
            lights: false,
            effects: false,
          },
          lights: mergedLights,
          objects: liveMapData.objects || [],
          atmosphere: mergedAtmosphere,
          postProcessing: mergedPostProcessing,
          lightsEnabled: true,
          shadowsEnabled: true,
          texturesEnabled: true,
          atmosphereEnabled: true,
          viewMode: '3D',
          cameraPos,
          onTextureLoaded: () => renderWebGLStageRef.current?.(),
        },
        { onTextureLoaded: () => renderWebGLStageRef.current?.() }
      );
    };
    renderWebGLStageRef.current = renderStage;
    if (!playing) {
      renderStage(performance.now());
    }
  }, [
    sceneMode,
    backdropSrc,
    liveMapData,
    liveCameraBundle,
    sceneSprites3D,
    actorSprites,
    spritePreviewCache,
    activeVfxList,
    playing,
    liveAtmosphere,
    livePostProcessing,
    liveLights,
    webglRendererRef,
    webglStageCanvasRef,
    renderWebGLStageRef,
    setStageCanvasSize,
  ]);

  const hasAnimatedActor = useMemo(
    () =>
      sceneSprites3D.some(sp => {
        const entry = actorSprites?.[sp.id];
        const def = typeof entry === 'object' ? entry?.def : null;
        const frame = resolveActorAnimatedUv(def, sp.facing, sp.anim, 0);
        return (frame?.frameCount || 1) > 1;
      }),
    [sceneSprites3D, actorSprites]
  );
  const hasActive3DVfx = useMemo(
    () => activeVfxList.some(fx => !fx.use2dPixelVfx),
    [activeVfxList]
  );
  const needsLoop =
    sceneMode === 'live' &&
    !backdropSrc &&
    liveMapData?.cells?.length > 0 &&
    (hasActive3DVfx || hasAnimatedActor || playing);

  // Single stable rAF loop during playback/animation so camera & actor state updates
  // never tear down and double-render on every 25-32ms React commit.
  useEffect(() => {
    if (!needsLoop || typeof requestAnimationFrame !== 'function') return undefined;
    let rafId = null;
    const tick = ts => {
      renderWebGLStageRef.current?.(ts || performance.now());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [needsLoop, renderWebGLStageRef]);

  return {
    resolvedDioramaCamera,
    effectivePerspective,
    cutsceneCameraBundle,
    liveCameraBundle,
    projectedCameraFrustum,
  };
}
