import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  evaluateOpeningCutsceneState,
  projectMapCoordsToStage,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';

import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';
import {
  hasPixelVfx,
  registerPxfxSource,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  UnifiedWebGLRenderer,
  buildViewportCameraMatrices,
  projectWorldToScreenPercent,
  screenToCell,
  getEffectiveCellTopZ,
} from 'pixospritz-core/engine/core/render/UnifiedWebGLRenderer.js';
import { loadViewportAtlasTexture } from 'pixospritz-core/engine/core/render/UnifiedViewportRenderer.js';
import './CutscenePlayer.css';
import { sampleCutsceneParticles3D } from './cutscenePreviewHelpers.js';
import CutsceneHudOverlay from './CutsceneHudOverlay.jsx';
import CutsceneStageOverlay from './CutsceneStageOverlay.jsx';
import {
  CutsceneSpeechAndFallbackActors,
  CutsceneDamagePopupsLayer,
} from './CutsceneFallbackLayers.jsx';
import { buildStagePostFxStyle } from './cutsceneStageCompositor.js';
import {
  resolveCutsceneEditorAsset,
  createCutscenePreviewEngine,
} from './cutsceneAssetResolver.js';
import { runCutsceneVideoExport } from './cutsceneExportController.js';
import { buildCutsceneStageCallbacks } from './cutsceneStageCallbacks.js';
import { applyCutsceneStageCamera } from './cutsceneCameraController.js';
import { startCutsceneVfxOverlayLoop } from './cutsceneVfxCanvasRenderer.js';
import { resolvePreviewSpriteFrame } from '../character-builder/characterPreviewRenderer.js';
import {
  buildCutsceneRenderCamera,
  computeCameraFrustumWorld,
  projectFrustumToStage,
} from './model/cameraFrustumMath.js';
import { buildTransitionOverlayStyle } from './model/transitionPreviewStyle.js';

import {
  resolveActorAnimatedUv,
  buildMapSeedActors,
  buildDefaultMapCamera,
} from './cutscenePlayerHelpers.js';

/**
 * React CutscenePlayer component backed by the canonical core-js `PxcPlayer`,
 * pure `PxcEvaluator`, and `UnifiedWebGLRenderer` (with full tileset atlas,
 * 3D block geometry, dynamic lights, atmosphere, and post-FX parity).
 * Includes interactive Director controls for actor placement, spline movement
 * paths, and camera rails, plus true multi-layer composite video export.
 */
const CutscenePlayer = forwardRef(
  (
    {
      scriptText,
      documentPath = null,
      speed = 60,
      autoAdvance = false,
      onPlayStart,
      onPlayStop,
      assetLoader,
      onExportProgress,
      liveMapData = null,
      liveMapName = null,
      stageDimensions = null,
      documentAssetRevision = 0,
      onInsertDirective = null,
      onUpdateSelectedDirective = null,
      selectedEvent = null,
      onActiveEventChange = null,
      onSwitchZone = null,
      onStepEvent = null,
      showSafeZones = false,
    },
    ref
  ) => {
    const [events, setEvents] = useState([]);
    const [portraitSrc, setPortraitSrc] = useState(null);
    const [cutinSrc, setCutinSrc] = useState(null);
    const [backdropSrc, setBackdropSrc] = useState(null);
    const [backdropOptions, setBackdropOptions] = useState(null);
    const [speaker, setSpeaker] = useState('—');
    const [dialogueText, setDialogueText] = useState('(press Play)');
    const [playing, setPlaying] = useState(false);
    const [cutinVisible, setCutinVisible] = useState(false);
    const [portraitVisible, setPortraitVisible] = useState(false);
    const [castSlots, setCastSlots] = useState({ left: null, center: null, right: null });
    const [currentExpression, setCurrentExpression] = useState(null);
    const [activeSubtitle, setActiveSubtitle] = useState(null);
    const [activeVoice, setActiveVoice] = useState(null);
    const [lipSyncLevel, setLipSyncLevel] = useState(0);
    const [sceneMode, setSceneMode] = useState('backdrop');
    const [liveActors, setLiveActors] = useState({});
    const [actorSprites, setActorSprites] = useState({});
    const [actorPaths, setActorPaths] = useState({});
    const [cameraRail, setCameraRail] = useState(null);
    const [liveBubbles, setLiveBubbles] = useState({});
    const [scrubIndex, setScrubIndex] = useState(-1);
    const [pendingChoice, setPendingChoice] = useState(null);
    const [zoneBanner, setZoneBanner] = useState(null);
    const [isExporting, setIsExporting] = useState(false);
    const [viewPerspective, setViewPerspective] = useState('diorama'); // 'diorama' | 'game'
    const [baseCamera, setBaseCamera] = useState({
      x: 0,
      y: 0,
      scale: 1,
      rotate: 0,
      roll: 0,
      yaw: 0,
      focusX: null,
      focusY: null,
      focusZ: 0,
      pitch: null,
      distance: null,
      fov: 45,
    });
    const [dioramaCamera, setDioramaCamera] = useState(null);
    const [stageCanvasSize, setStageCanvasSize] = useState({ width: 640, height: 360 });
    const [shakeOffset, setShakeOffset] = useState({ x: 0, y: 0, rotate: 0 });
    const [liveAtmosphere, setLiveAtmosphere] = useState(null);
    const [livePostProcessing, setLivePostProcessing] = useState({
      bloom: null,
      focal: null,
      effects: {},
    });
    const [liveLights, setLiveLights] = useState([]);
    const [screenFlash, setScreenFlash] = useState(null);
    const [transitionOverlay, setTransitionOverlay] = useState(null);
    const [activeVfxList, setActiveVfxList] = useState([]);
    const [damagePopups, setDamagePopups] = useState([]);

    const playerRef = useRef(null);
    const stopFlag = useRef(false);
    const initialZoneRef = useRef(liveMapName || null);
    const resourceCache = useRef({});
    const imageObjCacheRef = useRef(new Map());
    const charSpriteMapRef = useRef({});
    const stageRef = useRef(null);
    const webglStageCanvasRef = useRef(null);
    const webglRendererRef = useRef(null);
    const renderWebGLStageRef = useRef(null);
    const vfxCanvasRef = useRef(null);
    const exportContextRef = useRef(null);
    const waitInputCleanupRef = useRef(null);
    const pendingTimersRef = useRef(new Set());
    const shakeIntervalRef = useRef(null);
    const live3dOrbitIntervalRef = useRef(null);
    const baseCameraRef = useRef(baseCamera);
    baseCameraRef.current = baseCamera;
    const liveActorsRef = useRef(liveActors);
    liveActorsRef.current = liveActors;
    const nextIdRef = useRef(1);
    const previewFlagsRef = useRef(new Map());
    const previewAudioRef = useRef({ bgm: null, bgmAudio: null, sfxAudios: new Set() });
    const exportAudioBusRef = useRef(null);
    const lipSyncIntervalRef = useRef(null);

    // Live refs for zero-DOM-scraping composite video export
    const exportStateRef = useRef({});
    exportStateRef.current = {
      backdropSrc,
      portraitSrc,
      portraitVisible,
      castSlots,
      currentExpression,
      activeSubtitle,
      activeVoice,
      cutinSrc,
      cutinVisible,
      speaker,
      dialogueText,
      sceneMode,
      liveActors,
      actorSprites,
      screenFlash,
      transitionOverlay,
    };

    const mapWidth = liveMapData?.cells?.[0]?.length || 20;
    const mapHeight = liveMapData?.cells?.length || 16;

    const clearResourceCache = () => {
      Object.values(resourceCache.current).forEach(url => {
        if (typeof url === 'string' && url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            /* ignore */
          }
        }
      });
      resourceCache.current = {};
      imageObjCacheRef.current.clear();
    };

    const scheduleTimer = (fn, ms) => {
      const id = setTimeout(() => {
        pendingTimersRef.current.delete(id);
        fn();
      }, ms);
      pendingTimersRef.current.add(id);
      return id;
    };

    const waitMs = ms =>
      new Promise(resolve => {
        if (stopFlag.current || !ms || ms <= 0) {
          resolve();
          return;
        }
        scheduleTimer(resolve, ms);
      });

    const clearPendingInteractions = () => {
      if (waitInputCleanupRef.current) {
        try {
          waitInputCleanupRef.current();
        } catch {
          /* ignore */
        }
        waitInputCleanupRef.current = null;
      }
      if (shakeIntervalRef.current) {
        clearInterval(shakeIntervalRef.current);
        shakeIntervalRef.current = null;
      }
      if (live3dOrbitIntervalRef.current) {
        clearInterval(live3dOrbitIntervalRef.current);
        live3dOrbitIntervalRef.current = null;
      }
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      setScreenFlash(null);
      setTransitionOverlay(null);
      for (const timerId of pendingTimersRef.current) {
        clearTimeout(timerId);
      }
      pendingTimersRef.current.clear();
      if (previewAudioRef.current.bgmAudio) {
        try {
          previewAudioRef.current.bgmAudio.pause();
          previewAudioRef.current.bgmAudio.src = '';
        } catch {
          /* ignore */
        }
        previewAudioRef.current.bgmAudio = null;
        previewAudioRef.current.bgm = null;
      }
      if (previewAudioRef.current.sfxAudios?.size) {
        for (const el of previewAudioRef.current.sfxAudios) {
          try {
            el.pause();
            el.src = '';
          } catch {
            /* ignore */
          }
        }
        previewAudioRef.current.sfxAudios.clear();
      }
    };

    useEffect(() => {
      clearResourceCache();
      setActorSprites({});
    }, [documentPath, assetLoader, liveMapData, documentAssetRevision, stageDimensions]);

    useEffect(() => {
      return () => {
        stopFlag.current = true;
        playerRef.current?.stop();
        playerRef.current = null;
        clearPendingInteractions();
        clearResourceCache();
        if (exportContextRef.current?.stopRecording) {
          exportContextRef.current.stopRecording();
        }
        if (exportContextRef.current?.OriginalAudio) {
          window.Audio = exportContextRef.current.OriginalAudio;
          exportContextRef.current = null;
        }
        webglRendererRef.current?.dispose?.();
        webglRendererRef.current = null;
      };
    }, []);

    // Initialize canonical 2.5HD WebGL2 stage via UnifiedWebGLRenderer (preserving
    // UnifiedViewportRenderer's static terrain mesh, tileset atlas, heights, lights & shadows).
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
    }, [sceneMode, backdropSrc, liveMapData, assetLoader]);

    const ALL_SPRITE_DIRS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];

    // Build 3D WebGL2 sprite billboard preview cache from resolved actor sprites so actors
    // render directly inside the 3D scene with depth, lighting, and ground shadows.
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

    // Convert live cutscene actors into 3D scene sprite entities for UnifiedWebGLRenderer.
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

    // Default Diorama overview camera (wide elevated framing so the cutscene camera & frustum are clearly visible).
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
    // During playback or video export, ALWAYS render through the actual in-game cutscene camera lens.
    const effectivePerspective = playing || isExporting ? 'game' : viewPerspective;

    // Authored Cutscene Camera (exact in-game lens)
    const cutsceneCameraBundle = useMemo(() => {
      const cam = buildCutsceneRenderCamera(baseCamera, shakeOffset, mapWidth, mapHeight);
      const w = stageCanvasSize.width || 640;
      const h = stageCanvasSize.height || 360;
      const matrices = buildViewportCameraMatrices(cam, '3D', w, h);
      return { cam, ...matrices };
    }, [baseCamera, shakeOffset, mapWidth, mapHeight, stageCanvasSize]);

    // Diorama Overview Camera (free Director orbit/pan/zoom)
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

    // Active camera driving the WebGL2 viewport, 3D overlays, and ray-picking.
    const liveCameraBundle =
      effectivePerspective === 'game' ? cutsceneCameraBundle : dioramaCameraBundle;

    // Project the Cutscene Camera's 3D frustum pyramid onto the Diorama viewport
    // so authors always see where the game camera is and exactly what it is looking at.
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

    // Render live 2.5HD WebGL2 frame (terrain, animated 3D actors, in-scene 3D VFX particles,
    // objects, lights, shadows, atmosphere & post-FX) with automatic rAF animation loop.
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
      renderStage(performance.now());

      const hasAnimatedActor = sceneSprites3D.some(sp => {
        const entry = actorSprites?.[sp.id];
        const def = typeof entry === 'object' ? entry?.def : null;
        const frame = resolveActorAnimatedUv(def, sp.facing, sp.anim, 0);
        return (frame?.frameCount || 1) > 1;
      });
      const hasActive3DVfx = activeVfxList.some(fx => !fx.use2dPixelVfx);
      const needsLoop =
        sceneMode === 'live' &&
        !backdropSrc &&
        liveMapData?.cells?.length > 0 &&
        (hasActive3DVfx || hasAnimatedActor || playing);

      if (!needsLoop || typeof requestAnimationFrame !== 'function') return undefined;
      let rafId = null;
      const tick = ts => {
        renderStage(ts || performance.now());
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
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
    ]);

    // Resolve real sprite artwork + sprite sheet metadata for actors on stage so live preview
    // slices the exact single facing frame instead of rendering an entire 8x4 spritesheet.
    useEffect(() => {
      const actorIds = Object.keys(liveActors || {});
      if (actorIds.length === 0) return undefined;
      let cancelled = false;
      (async () => {
        for (const id of actorIds) {
          if (actorSprites[id] !== undefined) continue;
          const charRef = charSpriteMapRef.current[id.toUpperCase()];
          const mapSpr = (liveMapData?.sprites || []).find(
            s => s?.id === id || s?.name === id || s?.type === id
          );
          const candidate =
            charRef?.sprite || charRef?.portrait || mapSpr?.src || mapSpr?.type || `sprites/${id}`;
          let spriteMeta = null;
          if (typeof assetLoader === 'function' && candidate) {
            const clean = String(candidate).replace(/^\/+/, '');
            const jsonCand = clean.endsWith('.json')
              ? clean
              : clean.startsWith('sprites/')
                ? `${clean}.json`
                : `sprites/${clean}.json`;
            try {
              const jsonUri = await assetLoader(jsonCand);
              if (jsonUri) {
                const res = await fetch(jsonUri);
                const parsedDef = await res.json();
                if (parsedDef && typeof parsedDef === 'object' && parsedDef.src) {
                  const imgUrl = await resolveEditorAsset(parsedDef.src, false, {
                    allowPlaceholder: false,
                  });
                  if (imgUrl) spriteMeta = { url: imgUrl, def: parsedDef };
                }
              }
            } catch {
              /* fall back to direct image lookup */
            }
          }
          if (!spriteMeta) {
            const resolved = await resolveEditorAsset(candidate, false, {
              allowPlaceholder: false,
            });
            if (resolved) spriteMeta = { url: resolved, def: null };
          }
          if (!cancelled) {
            setActorSprites(prev =>
              prev[id] !== undefined ? prev : { ...prev, [id]: spriteMeta }
            );
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [liveActors, liveMapData, actorSprites, assetLoader]);

    // Canvas particle renderer for PixelVfx presets (3D-projected) and 2D backdrop fallback VFX.
    // In 3D WebGL mode, standard particle VFX render natively in-scene via UnifiedWebGLRenderer.
    useEffect(
      () =>
        startCutsceneVfxOverlayLoop({
          canvas: vfxCanvasRef.current,
          activeVfxList,
          sceneMode,
          backdropSrc,
          liveMapData,
          liveCameraBundle,
        }),
      [activeVfxList, sceneMode, backdropSrc, liveMapData, liveCameraBundle]
    );

    useEffect(() => {
      if (scriptText !== undefined && scriptText !== null) {
        const parsed = parsePxcScript(scriptText || '');
        setEvents(parsed);
        const charMap = {};
        for (const ev of parsed) {
          if (ev.type === 'char' && ev.name) {
            charMap[ev.name.toUpperCase()] = { sprite: ev.sprite, portrait: ev.portrait };
          }
        }
        charSpriteMapRef.current = charMap;

        const seeded = buildMapSeedActors(liveMapData, mapWidth, mapHeight);
        if (scrubIndex >= 0 && parsed.length > 0) {
          const clamped = Math.min(scrubIndex, parsed.length - 1);
          const evaluated = evaluateCutsceneStateAt(parsed, clamped, { mapWidth, mapHeight });
          setSceneMode(evaluated.mode);
          setLiveActors({ ...seeded, ...(evaluated.actors || {}) });
          setActorPaths(evaluated.actorPaths || {});
          setCameraRail(evaluated.cameraRail || null);
          setLiveBubbles(evaluated.bubbles);
          setBaseCamera(evaluated.camera);
          setLiveAtmosphere(evaluated.atmosphere || null);
          setLivePostProcessing(
            evaluated.postProcessing || { bloom: null, focal: null, effects: {} }
          );
          setLiveLights(evaluated.lights || []);
          setSpeaker(evaluated.speaker);
          setDialogueText(evaluated.dialogueText);
        } else {
          const explicitMode = parsed.find(e => e.type === 'mode')?.mode;
          const hasBackdropCmd = parsed.some(
            e => e.type === 'backdrop' && e.url && String(e.url).toLowerCase() !== 'none'
          );
          const initialMode =
            explicitMode ||
            (!hasBackdropCmd && liveMapData?.cells?.length > 0 ? 'live' : 'backdrop');
          resetDisplay(initialMode);
          if (parsed.length > 0) {
            const opening = evaluateOpeningCutsceneState(parsed, {
              mapWidth,
              mapHeight,
            });
            setActorPaths(opening.actorPaths || {});
            setCameraRail(opening.cameraRail || null);
            if (opening.hasAuthoredCamera) {
              setBaseCamera(opening.camera);
            }
            if (opening.atmosphere) setLiveAtmosphere(opening.atmosphere);
            if (opening.postProcessing) setLivePostProcessing(opening.postProcessing);
            if (opening.lights?.length) setLiveLights(opening.lights);
            if (initialMode === 'live') {
              setLiveActors({ ...seeded, ...(opening.actors || {}) });
            }
          } else if (initialMode === 'live') {
            setLiveActors(seeded);
          }
        }
      }
    }, [scriptText]);

    // Remember the initial zone map when a cutscene document first loads so scrubbing back
    // before a @zone directive restores the original map cleanly.
    useEffect(() => {
      initialZoneRef.current = liveMapName || null;
    }, [documentPath]);

    useEffect(() => {
      if (!initialZoneRef.current && liveMapName) {
        initialZoneRef.current = liveMapName;
      }
    }, [liveMapName]);

    // When liveMapData finishes loading asynchronously, promote scripts without an
    // explicit @backdrop/@mode backdrop directly into Live 2.5HD mode and seed map actors.
    useEffect(() => {
      if (!(liveMapData?.cells?.length > 0) || backdropSrc) return;
      const explicitMode = events.find(e => e.type === 'mode')?.mode;
      const hasBackdropCmd = events.some(
        e => e.type === 'backdrop' && e.url && String(e.url).toLowerCase() !== 'none'
      );
      if (!explicitMode && !hasBackdropCmd && sceneMode !== 'live') {
        setSceneMode('live');
      }
      const seeded = buildMapSeedActors(liveMapData, mapWidth, mapHeight);
      if (Object.keys(seeded).length > 0) {
        setLiveActors(prev => ({ ...seeded, ...prev }));
      }
    }, [liveMapData, backdropSrc, events, sceneMode, mapWidth, mapHeight]);

    useImperativeHandle(ref, () => ({
      play() {
        return internalPlay();
      },
      stop() {
        internalStop();
      },
      skip() {
        internalSkip();
      },
      scrubToEvent(idx) {
        scrubToEvent(idx);
      },
      previewTransition(effect = 'fade', direction = 'out', durationMs = 550) {
        return runAnimatedTransition(effect, direction, durationMs);
      },
      getCutsceneCamera() {
        return baseCameraRef.current;
      },
      setCutsceneCamera(next) {
        setBaseCamera(prev => (typeof next === 'function' ? next(prev) : { ...prev, ...next }));
      },
      setViewPerspective(mode) {
        setViewPerspective(mode === 'game' ? 'game' : 'diorama');
      },
      async exportVideo(options) {
        return internalExport(options);
      },
      isExporting() {
        return isExporting;
      },
    }));

    function resetDisplay(initialMode = 'backdrop') {
      setBackdropSrc(null);
      setBackdropOptions(null);
      setPortraitSrc(null);
      setCutinSrc(null);
      setSpeaker('—');
      setDialogueText('(press Play)');
      setCutinVisible(false);
      setPortraitVisible(false);
      setCastSlots({ left: null, center: null, right: null });
      setCurrentExpression(null);
      setActiveSubtitle(null);
      setActiveVoice(null);
      setLipSyncLevel(0);
      if (lipSyncIntervalRef.current) {
        clearInterval(lipSyncIntervalRef.current);
        lipSyncIntervalRef.current = null;
      }
      setSceneMode(initialMode);
      setLiveActors({});
      setLiveBubbles({});
      setScrubIndex(-1);
      setPendingChoice(null);
      setZoneBanner(null);
      setBaseCamera(buildDefaultMapCamera(liveMapData, mapWidth, mapHeight));
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      setLiveAtmosphere(null);
      setLivePostProcessing({ bloom: null, focal: null, effects: {} });
      setLiveLights([]);
      setScreenFlash(null);
      setTransitionOverlay(null);
      setActiveVfxList([]);
      setDamagePopups([]);
    }

    async function ensurePxfxRegistered(rawPreset) {
      const p = String(rawPreset || '').trim();
      if (!p || !/\.pxfx$/i.test(p) || hasPixelVfx(p)) return p;
      if (typeof assetLoader !== 'function') return p;
      try {
        const uri = await assetLoader(p);
        if (!uri) return p;
        const resp = await fetch(uri);
        const src = await resp.text();
        if (src) {
          const id = registerPxfxSource(src, p);
          if (id) return id;
        }
      } catch {
        /* fall back to generic particle preset */
      }
      return p;
    }

    async function spawnPreviewVfx({
      preset,
      x,
      y,
      z,
      targetId = null,
      duration = 750,
      count = 20,
      args = {},
    }) {
      const resolvedPreset = await ensurePxfxRegistered(preset || 'spark');
      if (stopFlag.current && playing) return;
      const id = nextIdRef.current++;
      const actor = targetId ? liveActorsRef.current?.[targetId] : null;
      const mapX = Number.isFinite(Number(x))
        ? Number(x)
        : Number.isFinite(actor?.mapX)
          ? actor.mapX
          : mapWidth / 2;
      const mapY = Number.isFinite(Number(y))
        ? Number(y)
        : Number.isFinite(actor?.mapY)
          ? actor.mapY
          : mapHeight / 2;
      const mapZ = Number.isFinite(Number(z))
        ? Number(z)
        : Number.isFinite(actor?.mapZ)
          ? actor.mapZ + 0.75
          : 0.65;
      const projected = projectMapCoordsToStage(mapX, mapY, mapWidth, mapHeight);
      const isPx = hasPixelVfx(resolvedPreset);
      const effectiveDur = Math.max(duration || 750, isPx ? 1100 : 750);
      const instance = {
        id,
        preset: resolvedPreset,
        x: projected.x,
        y: projected.y,
        mapX,
        mapY,
        z: mapZ,
        use2dPixelVfx: isPx,
        count,
        args,
        seed: id,
        startedAt: performance.now(),
        duration: effectiveDur,
      };
      setActiveVfxList(prev => [...prev, instance]);
      scheduleTimer(() => {
        setActiveVfxList(prev => prev.filter(item => item.id !== id));
      }, effectiveDur);
    }

    function scrubToEvent(targetIdx) {
      if (!events.length) return;
      internalStop();
      const clamped = Math.max(0, Math.min(events.length - 1, targetIdx));
      setScrubIndex(clamped);
      onActiveEventChange?.(clamped);

      const evaluated = evaluateCutsceneStateAt(events, clamped, { mapWidth, mapHeight });
      if (typeof onSwitchZone === 'function') {
        const desiredZone = evaluated.zoneId || initialZoneRef.current;
        if (desiredZone && desiredZone !== liveMapName) {
          onSwitchZone(desiredZone);
        }
      }
      const seeded = buildMapSeedActors(liveMapData, mapWidth, mapHeight);
      setSceneMode(evaluated.mode);
      setLiveActors({ ...seeded, ...(evaluated.actors || {}) });
      setActorPaths(evaluated.actorPaths || {});
      setCameraRail(evaluated.cameraRail || null);
      setLiveBubbles(evaluated.bubbles);
      const hasEvaluatedCam =
        evaluated.camera &&
        (Number.isFinite(evaluated.camera.focusX) ||
          Number.isFinite(evaluated.camera.distance) ||
          Number.isFinite(evaluated.camera.pitch));
      if (hasEvaluatedCam) {
        setBaseCamera(evaluated.camera);
      } else {
        const opening = evaluateOpeningCutsceneState(events, { mapWidth, mapHeight });
        setBaseCamera(
          opening.hasAuthoredCamera
            ? opening.camera
            : buildDefaultMapCamera(liveMapData, mapWidth, mapHeight)
        );
      }
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      setLiveAtmosphere(evaluated.atmosphere || null);
      setLivePostProcessing(evaluated.postProcessing || { bloom: null, focal: null, effects: {} });
      setLiveLights(evaluated.lights || []);
      setCurrentExpression(evaluated.expression);
      setActiveSubtitle(evaluated.subtitle || null);
      setActiveVoice(evaluated.voice || null);
      setLipSyncLevel(0);
      setSpeaker(evaluated.speaker);
      setDialogueText(evaluated.dialogueText);
      setZoneBanner(evaluated.banner);
      setBackdropOptions(evaluated.backdropOptions || null);

      const evalSlots = evaluated.castSlots || { left: null, center: null, right: null };
      const slotKeys = ['left', 'center', 'right'];
      const hasAnyEvalSlot = slotKeys.some(k => evalSlots[k]?.portraitUrl);
      if (hasAnyEvalSlot) {
        Promise.all(
          slotKeys.map(async k => {
            const entry = evalSlots[k];
            if (!entry) return [k, null];
            const resolvedUrl = entry.portraitUrl
              ? await resolveEditorAsset(entry.portraitUrl, false)
              : null;
            return [k, { ...entry, portraitSrc: resolvedUrl || entry.portraitUrl || null }];
          })
        ).then(entries => {
          setCastSlots(Object.fromEntries(entries));
        });
      } else {
        setCastSlots({ left: null, center: null, right: null });
      }

      if (evaluated.choice?.options?.length) {
        setPendingChoice({
          options: evaluated.choice.options,
          onSelect: () => setPendingChoice(null),
        });
      } else {
        setPendingChoice(null);
      }

      if (evaluated.vfx.length > 0) {
        const now = performance.now();
        setActiveVfxList(
          evaluated.vfx.map((fx, idx) => ({
            id: nextIdRef.current++,
            preset: fx.preset,
            x: fx.x,
            y: fx.y,
            mapX: Number.isFinite(fx.mapX) ? fx.mapX : mapWidth / 2,
            mapY: Number.isFinite(fx.mapY) ? fx.mapY : mapHeight / 2,
            z: Number.isFinite(fx.z) ? fx.z : 0.65,
            use2dPixelVfx: hasPixelVfx(fx.preset),
            count: 20,
            seed: idx + 1,
            startedAt: now,
            duration: 1200,
          }))
        );
      } else {
        setActiveVfxList([]);
      }

      if (evaluated.backdropUrl) {
        resolveEditorAsset(evaluated.backdropUrl, true).then(url => {
          setBackdropSrc(url);
        });
      } else {
        setBackdropSrc(null);
      }

      if (evaluated.cutinVisible && evaluated.cutinUrl) {
        setPortraitVisible(false);
        setCutinVisible(true);
        resolveEditorAsset(evaluated.cutinUrl, false).then(url => {
          setCutinSrc(url);
        });
      } else if (evaluated.portraitVisible && evaluated.portraitUrl) {
        setCutinVisible(false);
        setPortraitVisible(true);
        resolveEditorAsset(evaluated.portraitUrl, false).then(url => {
          setPortraitSrc(url);
        });
      } else {
        setPortraitVisible(false);
        setCutinVisible(false);
      }
    }

    function resolveEditorAsset(path, isBackdrop = false, { allowPlaceholder = true } = {}) {
      return resolveCutsceneEditorAsset({
        path,
        isBackdrop,
        allowPlaceholder,
        assetLoader,
        cache: resourceCache.current,
      });
    }

    function showChoicePrompt(options) {
      if (!Array.isArray(options) || options.length === 0) return Promise.resolve(0);
      return new Promise(resolve => {
        const finish = idx => {
          setPendingChoice(null);
          if (waitInputCleanupRef.current === cancel) waitInputCleanupRef.current = null;
          resolve(idx);
        };
        const cancel = () => {
          setPendingChoice(null);
          resolve(0);
        };
        waitInputCleanupRef.current = cancel;
        setPendingChoice({ options, onSelect: finish });
      });
    }

    function waitStageInput() {
      return new Promise(resolve => {
        if (stopFlag.current) {
          resolve();
          return;
        }
        const cleanup = () => {
          window.removeEventListener('pointerdown', onPointerDown);
          window.removeEventListener('keydown', onKeyDown);
          if (waitInputCleanupRef.current === cleanup) waitInputCleanupRef.current = null;
        };
        const finish = () => {
          cleanup();
          resolve();
        };
        const onPointerDown = e => {
          if (stageRef.current && !stageRef.current.contains(e.target)) return;
          if (e.target && typeof e.target.closest === 'function') {
            if (e.target.closest('[data-player-control]')) return;
          }
          finish();
        };
        const onKeyDown = e => {
          const t = e.target;
          if (
            t &&
            (t.tagName === 'INPUT' ||
              t.tagName === 'TEXTAREA' ||
              t.tagName === 'SELECT' ||
              t.isContentEditable)
          ) {
            return;
          }
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
            finish();
          }
        };
        waitInputCleanupRef.current = cleanup;
        window.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('keydown', onKeyDown);
      });
    }

    function createPreviewEngine() {
      return createCutscenePreviewEngine({
        previewFlagsRef,
        previewAudioRef,
        exportAudioBusRef,
        resolveAsset: resolveEditorAsset,
        liveMapName,
        mapWidth,
        mapHeight,
      });
    }

    async function runAnimatedTransition(
      effect = 'fade',
      direction = 'out',
      durationMs = 450,
      { onMidpoint = null } = {}
    ) {
      const name = String(effect || 'fade').toLowerCase();
      const dur = Math.max(80, Number(durationMs) || 400);
      const steps = Math.max(6, Math.min(60, Math.round(dur / 24)));
      const stepMs = Math.max(12, Math.round(dur / steps));
      let midpointFired = false;
      for (let s = 0; s <= steps; s++) {
        if (stopFlag.current && playing) break;
        const progress = s / steps;
        setTransitionOverlay({ effect: name, direction, duration: dur, progress });
        if (!midpointFired && progress >= 0.5 && typeof onMidpoint === 'function') {
          midpointFired = true;
          onMidpoint();
        }
        if (s < steps) await waitMs(stepMs);
      }
      setTransitionOverlay(null);
    }

    function applyStageCamera(subcmd, params = [], args = {}) {
      return applyCutsceneStageCamera(
        { subcmd, params, args },
        {
          baseCameraRef,
          shakeIntervalRef,
          stopFlag,
          mapWidth,
          mapHeight,
          setBaseCamera,
          setShakeOffset,
          setCameraRail,
          setSceneMode,
          scheduleTimer,
          waitMs,
        }
      );
    }

    function buildStageCallbacks(options = {}) {
      return buildCutsceneStageCallbacks(
        {
          events,
          mapWidth,
          mapHeight,
          speaker,
          stopFlag,
          liveActorsRef,
          live3dOrbitIntervalRef,
          lipSyncIntervalRef,
          nextIdRef,
          resolveEditorAsset,
          showChoicePrompt,
          waitStageInput,
          waitMs,
          scheduleTimer,
          runAnimatedTransition,
          applyStageCamera,
          spawnPreviewVfx,
          onActiveEventChange,
          onSwitchZone,
          setBackdropSrc,
          setBackdropOptions,
          setSceneMode,
          setCutinSrc,
          setCutinVisible,
          setPortraitSrc,
          setPortraitVisible,
          setCastSlots,
          setCurrentExpression,
          setSpeaker,
          setDialogueText,
          setScrubIndex,
          setBaseCamera,
          setActorPaths,
          setLiveActors,
          setLiveBubbles,
          setZoneBanner,
          setShakeOffset,
          setDamagePopups,
          setLiveAtmosphere,
          setLivePostProcessing,
          setLiveLights,
          setActiveSubtitle,
          setActiveVoice,
          setLipSyncLevel,
          setScreenFlash,
        },
        options
      );
    }

    async function internalPlay({ forExport = false, onStepProgress = null } = {}) {
      if (!scriptText && !events.length) return;
      internalStop();
      if (!forExport && onPlayStart) onPlayStart();
      stopFlag.current = false;
      setPlaying(true);
      const explicitMode = events.find(e => e.type === 'mode')?.mode;
      const hasBackdropCmd = events.some(
        e => e.type === 'backdrop' && e.url && String(e.url).toLowerCase() !== 'none'
      );
      const initialMode =
        explicitMode || (!hasBackdropCmd && liveMapData?.cells?.length > 0 ? 'live' : 'backdrop');
      resetDisplay(initialMode);
      if (initialMode === 'live') {
        const seeded = buildMapSeedActors(liveMapData, mapWidth, mapHeight);
        if (Object.keys(seeded).length > 0) {
          setLiveActors(seeded);
        }
        const opening = evaluateOpeningCutsceneState(events, { mapWidth, mapHeight });
        if (opening.hasAuthoredCamera) {
          setBaseCamera(opening.camera);
        }
      }

      const previewEngine = createPreviewEngine();
      const player = new PxcPlayer(
        previewEngine,
        buildStageCallbacks({ forExport, onStepProgress })
      );
      const baseSpeedCps = typeof speed === 'function' ? speed() : speed;
      const msPerChar = Math.max(1, Math.round(1000 / Math.max(1, Number(baseSpeedCps) || 60)));
      player.setSpeed(msPerChar);
      player.setAutoAdvance(forExport ? true : Boolean(autoAdvance), forExport ? 300 : 120);
      playerRef.current = player;

      try {
        await player.playCutscene(scriptText || '');
      } finally {
        if (playerRef.current === player) {
          playerRef.current = null;
        }
        setPendingChoice(null);
        setPlaying(false);
        if (!forExport && onPlayStop) onPlayStop();
      }
    }

    function internalStop() {
      stopFlag.current = true;
      if (lipSyncIntervalRef.current) {
        clearInterval(lipSyncIntervalRef.current);
        lipSyncIntervalRef.current = null;
      }
      setLipSyncLevel(0);
      if (playerRef.current) {
        playerRef.current.stop();
        playerRef.current = null;
      }
      setPlaying(false);
      clearPendingInteractions();
    }

    function internalSkip() {
      stopFlag.current = true;
      if (playerRef.current) {
        playerRef.current.skip();
        playerRef.current.stop();
        playerRef.current = null;
      }
      setPlaying(false);
      clearPendingInteractions();
      resetDisplay();
      setSpeaker('(skipped)');
      setDialogueText('');
    }

    async function internalExport({ aspect = '16:9', format = 'auto', fit = 'cover' } = {}) {
      return runCutsceneVideoExport({
        aspect,
        format,
        fit,
        eventsLength: events.length,
        stageEl: stageRef.current,
        setIsExporting,
        onExportProgress,
        exportAudioBusRef,
        exportContextRef,
        exportStateRef,
        renderWebGLStageRef,
        webglStageCanvasRef,
        vfxCanvasRef,
        imageObjCacheRef,
        runPlayback: internalPlay,
        waitMs,
      });
    }

    const handleMoveActor = useCallback(
      (actorId, { x, y, stageX, stageY, commit }) => {
        setLiveActors(prev => {
          const cur = prev[actorId] || { id: actorId, facing: 'S', anim: 'idle', visible: true };
          return { ...prev, [actorId]: { ...cur, x: stageX, y: stageY, mapX: x, mapY: y } };
        });
        if (commit && typeof onInsertDirective === 'function') {
          onInsertDirective(`@sprite ${actorId} walk ${x} ${y} [duration=550,ease=smoothstep]`);
        }
      },
      [onInsertDirective]
    );

    const handleResetCamera = useCallback(() => {
      setBaseCamera(buildDefaultMapCamera(liveMapData, mapWidth, mapHeight));
    }, [liveMapData, mapWidth, mapHeight]);

    const composedX = baseCamera.x + shakeOffset.x;
    const composedY = baseCamera.y + shakeOffset.y;
    const composedScale = baseCamera.scale;
    const composedRoll = (baseCamera.roll ?? baseCamera.rotate ?? 0) + shakeOffset.rotate;
    const isShaking = shakeOffset.x !== 0 || shakeOffset.y !== 0 || shakeOffset.rotate !== 0;
    const postFxStyle = buildStagePostFxStyle(liveAtmosphere, livePostProcessing);
    const hasWebGLMap = sceneMode === 'live' && !backdropSrc && liveMapData?.cells?.length > 0;

    const projectWorldPoint3D = useCallback(
      (mx, my, mz = 0) => {
        if (!hasWebGLMap) return null;
        const topZ =
          mz ||
          Math.max(
            0,
            getEffectiveCellTopZ(
              liveMapData.cells,
              liveMapData.heights || [],
              liveMapData.tiles || {},
              liveMapData.geometry || {},
              Math.floor(mx),
              Math.floor(my)
            )
          );
        const projected = projectWorldToScreenPercent(
          mx + 0.5,
          my + 0.5,
          topZ,
          liveCameraBundle.projectionMatrix,
          liveCameraBundle.viewMatrix
        );
        return projected ? { x: projected.x, y: projected.y } : null;
      },
      [hasWebGLMap, liveMapData, liveCameraBundle]
    );

    const unprojectStagePoint3D = useCallback(
      (stageX, stageY, rect) => {
        if (!hasWebGLMap || !webglStageCanvasRef.current || !rect?.width || !rect?.height) {
          return null;
        }
        const screenX = (stageX / 100) * rect.width;
        const screenY = (stageY / 100) * rect.height;
        const cell = screenToCell(
          screenX,
          screenY,
          liveCameraBundle.cam,
          webglStageCanvasRef.current,
          {
            cells: liveMapData.cells,
            heights: liveMapData.heights || [],
            tiles: liveMapData.tiles || {},
            geometry: liveMapData.geometry || {},
            viewMode: '3D',
          }
        );
        return cell ? { x: cell.x, y: cell.y } : null;
      },
      [hasWebGLMap, liveCameraBundle, liveMapData]
    );

    return (
      <div ref={stageRef} data-cutscene-stage="true" className="cutscene-player__stage">
        {/* Inner scene viewport (WebGL2 renders terrain, 3D billboard actors, shadows, lights, and native 3D camera roll in-scene; CSS drives fallback/backdrop mode) */}
        <div
          data-scene-viewport="true"
          data-webgl-3d={hasWebGLMap ? 'true' : 'false'}
          data-camera-roll={Math.round(composedRoll)}
          className={`cutscene-player__viewport${isShaking ? ' is-shaking' : ''}`}
          style={{
            ...(hasWebGLMap
              ? {}
              : {
                  transform: `translate(${composedX}px, ${composedY}px) scale(${composedScale}) rotate(${composedRoll}deg)`,
                }),
            ...(postFxStyle || {}),
          }}
        >
          <div
            id="backdrop"
            className={`cutscene-player__backdrop${backdropSrc ? ' is-visible' : ''}`}
            style={{
              backgroundImage: backdropSrc ? `url("${backdropSrc}")` : 'none',
              backgroundSize: backdropOptions?.fit === 'contain' ? 'contain' : 'cover',
              transitionDuration: backdropOptions?.fadeIn
                ? `${Number(backdropOptions.fadeIn)}ms`
                : undefined,
            }}
          />
          {sceneMode === 'live' && !backdropSrc && !(liveMapData?.cells?.length > 0) && (
            <div className="world cutscene-player__world">
              <div className="platform cutscene-player__platform" />
            </div>
          )}
          {hasWebGLMap && (
            <div
              aria-label="In-context 3D map backdrop"
              className="cutscene-player__map-backdrop"
              style={
                liveMapData?.skyboxTextureUrl
                  ? {
                      backgroundImage: `url("${liveMapData.skyboxTextureUrl}")`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }
                  : undefined
              }
            >
              <canvas
                ref={webglStageCanvasRef}
                data-webgl-stage="true"
                width={640}
                height={360}
                aria-label="2.5HD WebGL cutscene stage"
                className="cutscene-player__webgl-stage"
              />
              {liveMapName && <div className="cutscene-player__map-badge">Map: {liveMapName}</div>}
            </div>
          )}
          <CutsceneSpeechAndFallbackActors
            hasWebGLMap={hasWebGLMap}
            sceneMode={sceneMode}
            backdropSrc={backdropSrc}
            liveBubbles={liveBubbles}
            liveActors={liveActors}
            actorSprites={actorSprites}
            mapWidth={mapWidth}
            mapHeight={mapHeight}
            projectWorldPoint3D={projectWorldPoint3D}
          />

          {/* Focal Shift (tilt-shift DoF) visual preview band */}
          {livePostProcessing?.focal?.enabled && (
            <div
              className="cutscene-player__focal-overlay"
              aria-hidden="true"
              style={{
                '--focal-y': `${Math.round((livePostProcessing.focal.focusY ?? 0.5) * 100)}%`,
                '--focal-blur': `${Math.min(6, Number(livePostProcessing.focal.blurAmount ?? 1.8))}px`,
              }}
            />
          )}

          {/* Vignette / Fog atmospheric tint overlay */}
          {(livePostProcessing?.effects?.vignette || liveAtmosphere?.vignette > 0) && (
            <div className="cutscene-player__vignette-overlay" aria-hidden="true" />
          )}

          {/* Screen flash overlay */}
          {screenFlash && (
            <div
              className="cutscene-player__flash-overlay"
              aria-hidden="true"
              style={{
                background: screenFlash.color || '#ffffff',
                opacity: screenFlash.opacity ?? 0.85,
              }}
            />
          )}

          {/* Animated Transition overlay */}
          {transitionOverlay && (
            <div
              data-transition-effect={transitionOverlay.effect}
              className={`cutscene-player__transition-overlay cutscene-player__transition-overlay--${transitionOverlay.effect}`}
              aria-hidden="true"
              style={buildTransitionOverlayStyle(
                transitionOverlay.effect,
                transitionOverlay.direction,
                transitionOverlay.progress ?? 0.65
              )}
            />
          )}

          {/* Concurrent particle VFX canvas overlay */}
          <canvas
            ref={vfxCanvasRef}
            aria-label="VFX preview layer"
            className="cutscene-player__vfx-canvas"
          />
          <CutsceneDamagePopupsLayer
            damagePopups={damagePopups}
            hasWebGLMap={hasWebGLMap}
            projectWorldPoint3D={projectWorldPoint3D}
          />
        </div>

        {/* Interactive Director Gizmo Overlay (Diorama/Game View Switch, 3D Camera Frustum, Quick Camera & Transition Controls, Actor Drag, Splines) */}
        <CutsceneStageOverlay
          sceneMode={sceneMode}
          playing={playing}
          hasWebGLMap={hasWebGLMap}
          viewPerspective={viewPerspective}
          effectivePerspective={effectivePerspective}
          onChangeViewPerspective={setViewPerspective}
          dioramaCamera={resolvedDioramaCamera}
          onDioramaCameraChange={setDioramaCamera}
          onResetDioramaCamera={() => setDioramaCamera(null)}
          projectedFrustum={hasWebGLMap ? projectedCameraFrustum : null}
          cutsceneCameraWorld={cutsceneCameraBundle.cam}
          selectedEvent={selectedEvent}
          onUpdateSelectedDirective={onUpdateSelectedDirective}
          onPreviewTransition={(effect, dir, dur) => runAnimatedTransition(effect, dir, dur)}
          mapWidth={mapWidth}
          mapHeight={mapHeight}
          actors={liveActors}
          actorPaths={actorPaths}
          camera={baseCamera}
          cameraRail={cameraRail}
          atmosphere={liveAtmosphere}
          postProcessing={livePostProcessing}
          lightsCount={(liveMapData?.lights?.length || 0) + (liveLights?.length || 0)}
          onInsertDirective={onInsertDirective}
          onMoveActor={handleMoveActor}
          onCameraChange={setBaseCamera}
          onResetCamera={handleResetCamera}
          onTogglePlay={() => (playing ? internalStop() : internalPlay())}
          onStepEvent={onStepEvent}
          projectWorldPoint={hasWebGLMap ? projectWorldPoint3D : null}
          unprojectStagePoint={hasWebGLMap ? unprojectStagePoint3D : null}
        />

        <CutsceneHudOverlay
          portraitVisible={portraitVisible}
          portraitSrc={portraitSrc}
          castSlots={castSlots}
          currentExpression={currentExpression}
          activeSubtitle={activeSubtitle}
          activeVoice={activeVoice}
          lipSyncLevel={lipSyncLevel}
          showSafeZones={showSafeZones}
          cutinVisible={cutinVisible}
          cutinSrc={cutinSrc}
          sceneMode={sceneMode}
          effectivePerspective={effectivePerspective}
          backdropSrc={backdropSrc}
          zoneBanner={zoneBanner}
          pendingChoice={pendingChoice}
          speaker={speaker}
          dialogueText={dialogueText}
          eventsLength={events.length}
          scrubIndex={scrubIndex}
          playing={playing}
          onScrub={scrubToEvent}
          onPlay={() => internalPlay()}
          onStop={() => internalStop()}
          onSkip={() => internalSkip()}
        />
      </div>
    );
  }
);

CutscenePlayer.displayName = 'CutscenePlayer';

export default CutscenePlayer;
