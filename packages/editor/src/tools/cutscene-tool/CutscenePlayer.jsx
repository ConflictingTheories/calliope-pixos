import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { User } from 'lucide-react';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  evaluateOpeningCutsceneState,
  evaluateEasing,
  parseWaypointTokens,
  projectMapCoordsToStage,
  reduceCameraCommand,
  sampleMovementPath,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import { resolveAtmosphereConfig } from 'pixospritz-core/engine/core/scene/atmospherePresets.js';
import { parseVec } from 'pixospritz-core/engine/core/cutscene/handlers/cameraAtmosphereHandlers.js';
import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';
import {
  createPixelVfx,
  hasPixelVfx,
  registerPxfxSource,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  ASPECT_PRESETS,
  DeterministicFrameExporter,
  createAudioCaptureBus,
} from 'pixospritz-core/engine/core/render/FrameCapture.js';
import {
  UnifiedWebGLRenderer,
  buildViewportCameraMatrices,
  projectWorldToScreenPercent,
  screenToCell,
  getEffectiveCellTopZ,
} from 'pixospritz-core/engine/core/render/UnifiedWebGLRenderer.js';
import { loadViewportAtlasTexture } from 'pixospritz-core/engine/core/render/UnifiedViewportRenderer.js';
import './CutscenePlayer.css';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';
import {
  getVfxPalette,
  sampleCutsceneParticles3D,
  generatePlaceholder,
  generateBackdropPlaceholder,
} from './cutscenePreviewHelpers.js';
import CutsceneHudOverlay from './CutsceneHudOverlay.jsx';
import CutsceneStageOverlay from './CutsceneStageOverlay.jsx';
import { buildStagePostFxStyle, drawCompositeExportFrame } from './cutsceneStageCompositor.js';
import { resolvePreviewSpriteFrame } from '../character-builder/characterPreviewRenderer.js';
import {
  buildCutsceneRenderCamera,
  computeCameraFrustumWorld,
  projectFrustumToStage,
} from './model/cameraFrustumMath.js';
import { buildTransitionOverlayStyle } from './model/transitionPreviewStyle.js';

function resolveActorAnimatedUv(def, facing = 'S', anim = 'idle', elapsedSec = 0) {
  if (!def?.tileSize || !def?.sheetSize) return null;
  const sheetW = Math.max(1, Number(def.sheetSize[0]) || 1);
  const sheetH = Math.max(1, Number(def.sheetSize[1]) || 1);
  const fps =
    Number(def?.animations?.[anim]?.fps) ||
    (anim === 'walk' || anim === 'run' || anim === 'attack' ? 8 : 4);
  const frameStep = Math.floor(Math.max(0, elapsedSec) * Math.max(1, fps));
  const slice = resolvePreviewSpriteFrame(def, facing, anim, frameStep);
  const u0 = slice.sx / sheetW;
  const v0 = slice.sy / sheetH;
  const u1 = (slice.sx + slice.sw) / sheetW;
  const v1 = (slice.sy + slice.sh) / sheetH;
  return {
    uv: slice.mirrorX ? [u1, v0, u0, v1] : [u0, v0, u1, v1],
    frameCount: slice.frameCount || 1,
  };
}

function buildMapSeedActors(liveMapData, mapWidth, mapHeight) {
  const seeded = {};
  const list = Array.isArray(liveMapData?.sprites) ? liveMapData.sprites : [];
  for (const sp of list) {
    if (!sp) continue;
    const id = String(sp.id || sp.name || sp.type || '').trim();
    if (!id) continue;
    const pos = Array.isArray(sp.pos) ? sp.pos : [sp.x ?? mapWidth / 2, sp.y ?? mapHeight / 2];
    const mx = Number(pos[0]);
    const my = Number(pos[1]);
    const mz = pos[2] !== undefined ? Number(pos[2]) : undefined;
    if (!Number.isFinite(mx) || !Number.isFinite(my)) continue;
    const projected = projectMapCoordsToStage(mx, my, mapWidth, mapHeight);
    seeded[id] = {
      id,
      x: projected.x,
      y: projected.y,
      mapX: mx,
      mapY: my,
      ...(Number.isFinite(mz) ? { mapZ: mz } : {}),
      facing: sp.facing || 'S',
      anim: sp.animation || 'idle',
      visible: sp.visible !== false,
    };
  }
  return seeded;
}

function buildDefaultMapCamera(liveMapData, mapWidth, mapHeight) {
  const boundSprite = Array.isArray(liveMapData?.sprites)
    ? liveMapData.sprites.find(s => s?.bindCamera)
    : null;
  const mapCam = liveMapData?.camera || {};
  const focusX = Number.isFinite(Number(boundSprite?.pos?.[0]))
    ? Number(boundSprite.pos[0])
    : Number.isFinite(Number(mapCam.focusX))
      ? Number(mapCam.focusX)
      : null;
  const focusY = Number.isFinite(Number(boundSprite?.pos?.[1]))
    ? Number(boundSprite.pos[1])
    : Number.isFinite(Number(mapCam.focusY))
      ? Number(mapCam.focusY)
      : null;
  const focusZ = Number.isFinite(Number(boundSprite?.pos?.[2]))
    ? Number(boundSprite.pos[2])
    : Number.isFinite(Number(mapCam.focusZ))
      ? Number(mapCam.focusZ)
      : 0;
  return {
    x: 0,
    y: 0,
    scale: 1,
    rotate: 0,
    roll: Number.isFinite(Number(mapCam.roll)) ? Number(mapCam.roll) : 0,
    yaw: Number.isFinite(Number(mapCam.yaw)) ? Number(mapCam.yaw) : 0,
    focusX,
    focusY,
    focusZ,
    pitch: Number.isFinite(Number(mapCam.pitch)) ? Number(mapCam.pitch) : 42,
    distance: Number.isFinite(Number(mapCam.distance)) ? Number(mapCam.distance) : 16.5,
    fov: Number.isFinite(Number(mapCam.fov)) ? Number(mapCam.fov) : 45,
  };
}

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
    useEffect(() => {
      const canvas = vfxCanvasRef.current;
      if (!canvas) return undefined;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;

      const isWebGL3D = sceneMode === 'live' && !backdropSrc && liveMapData?.cells?.length > 0;
      const canvasVfx = isWebGL3D
        ? activeVfxList.filter(fx => hasPixelVfx(fx.preset))
        : activeVfxList;

      if (canvasVfx.length === 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return undefined;
      }

      let rafId = null;
      const instances = canvasVfx.map(fx => ({
        ...fx,
        effect: null,
        frame: null,
        offscreen: null,
        offCtx: null,
      }));

      const renderFrame = ts => {
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width || 640));
        const h = Math.max(1, Math.round(rect.height || 360));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.clearRect(0, 0, w, h);
        const now = ts || performance.now();

        for (const fx of instances) {
          const elapsed = Math.max(0, now - fx.startedAt);
          let stageX = fx.x;
          let stageY = fx.y;
          if (isWebGL3D && Number.isFinite(fx.mapX) && Number.isFinite(fx.mapY)) {
            const groundZ = Math.max(
              0,
              getEffectiveCellTopZ(
                liveMapData.cells,
                liveMapData.heights || [],
                liveMapData.tiles || {},
                liveMapData.geometry || {},
                Math.floor(fx.mapX),
                Math.floor(fx.mapY)
              )
            );
            const proj = projectWorldToScreenPercent(
              fx.mapX + 0.5,
              fx.mapY + 0.5,
              groundZ + (Number.isFinite(fx.z) ? fx.z : 0.75),
              liveCameraBundle.projectionMatrix,
              liveCameraBundle.viewMatrix
            );
            if (proj) {
              stageX = proj.x;
              stageY = proj.y;
            }
          }
          const cx = (stageX / 100) * w;
          const cy = (stageY / 100) * h;
          const progress = Math.min(1, elapsed / Math.max(200, fx.duration || 800));
          const palette = getVfxPalette(fx.preset);

          if (hasPixelVfx(fx.preset)) {
            if (!fx.effect || fx.frame?.w !== w || fx.frame?.h !== h) {
              fx.effect = createPixelVfx(fx.preset, {
                x: cx,
                y: cy,
                count: fx.count,
                seed: fx.seed,
                duration: (fx.duration || 800) / 1000,
                ...(fx.args || {}),
              });
              fx.frame = { w, h, data: new Uint32Array(w * h) };
              if (typeof document !== 'undefined') {
                fx.offscreen = document.createElement('canvas');
                fx.offscreen.width = w;
                fx.offscreen.height = h;
                fx.offCtx = fx.offscreen.getContext('2d');
              }
            }
            fx.frame.data.fill(0);
            fx.effect.seek(elapsed / 1000);
            fx.effect.draw(fx.frame, 'back');
            fx.effect.draw(fx.frame, 'front');
            if (fx.offCtx && fx.offscreen) {
              const img = fx.offCtx.createImageData(w, h);
              new Uint32Array(img.data.buffer).set(fx.frame.data);
              fx.offCtx.putImageData(img, 0, 0);
              ctx.drawImage(fx.offscreen, 0, 0);
            }
            continue;
          }

          const count = fx.count || 20;
          ctx.save();
          ctx.globalAlpha = Math.max(0, (1 - progress) * 0.75);
          ctx.strokeStyle = palette[0];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, 8 + progress * 48, 0, Math.PI * 2);
          ctx.stroke();

          for (let p = 0; p < count; p++) {
            const angle = (p / count) * Math.PI * 2 + (fx.seed || 0) * 0.7;
            const speedFactor = 0.5 + ((p * 37) % 10) / 10;
            const dist = progress * 56 * speedFactor;
            const px = cx + Math.cos(angle) * dist;
            const py = cy + Math.sin(angle) * dist - progress * 14;
            const size = Math.max(2, Math.round((1 - progress * 0.65) * 6));
            ctx.fillStyle = palette[p % palette.length];
            ctx.globalAlpha = Math.max(0, 1 - progress);
            ctx.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
          }

          ctx.globalAlpha = Math.max(0, 1 - progress * 0.85);
          ctx.font = 'bold 10px system-ui, sans-serif';
          ctx.fillStyle = palette[0];
          ctx.textAlign = 'center';
          ctx.fillText(String(fx.preset || 'vfx'), cx, cy - 20 - progress * 10);
          ctx.restore();
        }

        rafId = requestAnimationFrame(renderFrame);
      };

      rafId = requestAnimationFrame(renderFrame);
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }, [activeVfxList, sceneMode, backdropSrc, liveMapData, liveCameraBundle]);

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

    async function resolveEditorAsset(path, isBackdrop = false, { allowPlaceholder = true } = {}) {
      if (!path) return null;
      const cacheKey = `${allowPlaceholder ? 'p:' : 'r:'}${path}`;
      if (resourceCache.current[cacheKey]) return resourceCache.current[cacheKey];

      if (path.startsWith('data:') && !path.startsWith('data:image/')) {
        if (!allowPlaceholder) return null;
        const name = path.replace('data:', '');
        const placeholder = isBackdrop
          ? generateBackdropPlaceholder(name)
          : generatePlaceholder(name);
        resourceCache.current[cacheKey] = placeholder;
        return placeholder;
      }

      if (/^(?:https?:|blob:|data:image\/)/i.test(path)) {
        resourceCache.current[cacheKey] = path;
        return path;
      }

      const tryLoad = async p => {
        if (typeof assetLoader !== 'function') return null;
        try {
          return await assetLoader(p);
        } catch {
          return null;
        }
      };

      if (!isBackdrop && path.endsWith('.json')) {
        const jsonUrl = await tryLoad(path);
        if (jsonUrl) {
          try {
            const response = await fetch(jsonUrl);
            const spriteData = await response.json();
            const rel = spriteData?.portraitSrc || spriteData?.src;
            if (rel) {
              const resolvedPath = path.replace(/[^/]+$/, rel);
              const imgUrl = await tryLoad(resolvedPath);
              if (imgUrl) {
                resourceCache.current[cacheKey] = imgUrl;
                return imgUrl;
              }
            }
          } catch {
            // Fall through
          }
        }
      } else {
        const directUrl = await tryLoad(path);
        if (directUrl) {
          resourceCache.current[cacheKey] = directUrl;
          return directUrl;
        }

        if (!isBackdrop && !/\.[a-z0-9]{2,5}$/i.test(path)) {
          const isPortraitRef = path.includes('portrait');
          const candidates = isPortraitRef
            ? [`textures/${path}.gif`, `${path}.gif`, `textures/${path}.png`, `${path}.png`]
            : [`${path}.gif`, `${path}.png`, `textures/${path}.gif`, `${path}.json`];
          for (const candidate of candidates) {
            const url = await tryLoad(candidate);
            if (!url) continue;
            if (candidate.endsWith('.json')) {
              try {
                const res = await fetch(url);
                const data = await res.json();
                const rel = data?.portraitSrc || data?.src;
                if (rel) {
                  const imgUrl = await tryLoad(candidate.replace(/[^/]+$/, rel));
                  if (imgUrl) {
                    resourceCache.current[cacheKey] = imgUrl;
                    return imgUrl;
                  }
                }
              } catch {
                continue;
              }
            } else {
              resourceCache.current[cacheKey] = url;
              return url;
            }
          }
        }
      }

      if (!allowPlaceholder) return null;
      const name = path.split('/').pop() || (isBackdrop ? 'BACKDROP' : 'SPRITE');
      const placeholder = isBackdrop
        ? generateBackdropPlaceholder(name)
        : generatePlaceholder(name);
      resourceCache.current[cacheKey] = placeholder;
      return placeholder;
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
      const store = {
        get: key => previewFlagsRef.current.get(key),
        set: (key, val) => {
          previewFlagsRef.current.set(key, val);
        },
        has: key => previewFlagsRef.current.has(key),
      };

      const stopBgmAudio = () => {
        if (previewAudioRef.current.bgmAudio) {
          try {
            previewAudioRef.current.bgmAudio.pause();
            previewAudioRef.current.bgmAudio.src = '';
          } catch {
            /* ignore */
          }
          previewAudioRef.current.bgmAudio = null;
        }
        previewAudioRef.current.bgm = null;
      };

      const playAudioAsset = async (target, { loop = false } = {}) => {
        if (!target || typeof Audio === 'undefined') return null;
        let url = await resolveEditorAsset(target, false);
        if ((!url || url.startsWith('data:image/svg+xml')) && !target.startsWith('audio/')) {
          url = await resolveEditorAsset(`audio/${target}`, false);
        }
        if (!url || url.startsWith('data:image/svg+xml')) return null;
        try {
          const audio = new Audio(url);
          audio.crossOrigin = 'anonymous';
          audio.loop = loop;
          audio.volume = loop ? 0.5 : 0.7;
          if (exportAudioBusRef.current) {
            exportAudioBusRef.current.connectMediaElement(audio);
          }
          if (loop) {
            stopBgmAudio();
            previewAudioRef.current.bgm = target;
            previewAudioRef.current.bgmAudio = audio;
          } else {
            previewAudioRef.current.sfxAudios.add(audio);
            audio.addEventListener(
              'ended',
              () => {
                previewAudioRef.current.sfxAudios.delete(audio);
              },
              { once: true }
            );
          }
          audio.play().catch(() => {});
          return audio;
        } catch {
          return null;
        }
      };

      const audioSystem = {
        playMusic: async target => playAudioAsset(target, { loop: true }),
        stopMusic: () => stopBgmAudio(),
        play: async target => playAudioAsset(target, { loop: false }),
      };

      return {
        store,
        audioSystem,
        spritz: {
          world: {
            currentZone: {
              name: liveMapName || 'preview',
              width: mapWidth,
              height: mapHeight,
            },
          },
        },
      };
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

    async function animateCameraTween(targetCam, durationMs = 350) {
      const dur = Math.max(0, Number(durationMs) || 0);
      const start = { ...(baseCameraRef.current || {}) };
      const resolveNum = (val, fallback) => (Number.isFinite(Number(val)) ? Number(val) : fallback);
      const sFx = resolveNum(start.focusX, mapWidth / 2);
      const sFy = resolveNum(start.focusY, mapHeight / 2);
      const sFz = resolveNum(start.focusZ, 0);
      const sDist = resolveNum(start.distance, 18 / Math.max(0.25, start.scale || 1));
      const sYaw = resolveNum(start.yaw, 0);
      const sPitch = resolveNum(start.pitch, 42);
      const sRoll = resolveNum(start.roll ?? start.rotate, 0);
      const sX = resolveNum(start.x, 0);
      const sY = resolveNum(start.y, 0);
      const sScale = resolveNum(start.scale, 1);

      const tFx = resolveNum(targetCam.focusX, mapWidth / 2);
      const tFy = resolveNum(targetCam.focusY, mapHeight / 2);
      const tFz = resolveNum(targetCam.focusZ, sFz);
      const tDist = resolveNum(targetCam.distance, 18 / Math.max(0.25, targetCam.scale || 1));
      const tYaw = resolveNum(targetCam.yaw, sYaw);
      const tPitch = resolveNum(targetCam.pitch, sPitch);
      const tRoll = resolveNum(targetCam.roll ?? targetCam.rotate, sRoll);
      const tX = resolveNum(targetCam.x, sX);
      const tY = resolveNum(targetCam.y, sY);
      const tScale = resolveNum(targetCam.scale, sScale);

      if (dur <= 30 || stopFlag.current) {
        setBaseCamera(targetCam);
        return;
      }

      const steps = Math.max(3, Math.min(90, Math.round(dur / 25)));
      const stepMs = Math.max(12, Math.round(dur / steps));
      const lerp = (a, b, u) => a + (b - a) * u;
      for (let s = 1; s <= steps; s++) {
        if (stopFlag.current) break;
        const u = evaluateEasing(s / steps, 'smoothstep');
        const rollVal = lerp(sRoll, tRoll, u);
        setBaseCamera(prev => ({
          ...prev,
          focusX: lerp(sFx, tFx, u),
          focusY: lerp(sFy, tFy, u),
          focusZ: lerp(sFz, tFz, u),
          distance: lerp(sDist, tDist, u),
          yaw: lerp(sYaw, tYaw, u),
          pitch: lerp(sPitch, tPitch, u),
          roll: rollVal,
          rotate: rollVal,
          x: lerp(sX, tX, u),
          y: lerp(sY, tY, u),
          scale: lerp(sScale, tScale, u),
        }));
        if (s < steps) await waitMs(stepMs);
      }
      if (!stopFlag.current) {
        setBaseCamera(targetCam);
      }
    }

    async function applyStageCamera(subcmd, params = [], args = {}) {
      const cmd = String(subcmd || '').toLowerCase();
      const durationMs = Number(args.duration ?? (cmd === 'shake' ? params[1] : undefined) ?? 350);
      if (cmd === 'shake') {
        const intensity = Number(params[0] ?? args.intensity ?? 8);
        const shakeDur = Math.max(60, Number(args.duration ?? params[1] ?? 300));
        if (shakeIntervalRef.current) clearInterval(shakeIntervalRef.current);
        shakeIntervalRef.current = setInterval(() => {
          if (stopFlag.current) {
            clearInterval(shakeIntervalRef.current);
            shakeIntervalRef.current = null;
            setShakeOffset({ x: 0, y: 0, rotate: 0 });
            return;
          }
          const amp = intensity < 2 ? intensity * 14 : intensity;
          const dx = (Math.random() - 0.5) * amp * 2;
          const dy = (Math.random() - 0.5) * amp * 2;
          const dr = (Math.random() - 0.5) * Math.min(3, amp * 0.2);
          setShakeOffset({ x: dx, y: dy, rotate: dr });
        }, 25);
        scheduleTimer(() => {
          if (shakeIntervalRef.current) {
            clearInterval(shakeIntervalRef.current);
            shakeIntervalRef.current = null;
          }
          setShakeOffset({ x: 0, y: 0, rotate: 0 });
        }, shakeDur);
        return;
      }
      if (cmd === 'rail' || cmd === 'spline') {
        const pts = parseWaypointTokens(params);
        if (pts.length >= 2) {
          const railDur = Math.max(120, Number(args.duration) || 1200);
          setCameraRail({ waypoints: pts, duration: railDur });
          const startCam = baseCameraRef.current || {};
          // Match runtime cameraAtmosphereHandlers.js: `cam.yaw = Number(args.yaw)` and
          // `cam.pitch = Number(args.pitch)` invoke Camera's radian setters (`rad * 180 / Math.PI`,
          // pitch clamped [5..82]), keeping the Editor Game Cam 100% identical to Play Game.
          const radToDeg = 180 / Math.PI;
          const railDist =
            args.distance !== undefined && Number.isFinite(Number(args.distance))
              ? Number(args.distance)
              : Number.isFinite(startCam.distance)
                ? startCam.distance
                : 16.5 / Math.max(0.25, startCam.scale || 1);
          const railYaw =
            args.yaw !== undefined && Number.isFinite(Number(args.yaw))
              ? Number(args.yaw) * radToDeg
              : Number.isFinite(startCam.yaw)
                ? startCam.yaw
                : 0;
          const railPitch =
            args.pitch !== undefined && Number.isFinite(Number(args.pitch))
              ? Math.max(5, Math.min(82, Number(args.pitch) * radToDeg))
              : Number.isFinite(startCam.pitch)
                ? startCam.pitch
                : 42;
          const railRoll =
            args.roll !== undefined && Number.isFinite(Number(args.roll))
              ? Number(args.roll)
              : Number.isFinite(startCam.roll)
                ? startCam.roll
                : 0;

          const steps = Math.max(6, Math.min(180, Math.round(railDur / 32)));
          const stepMs = Math.max(16, Math.round(railDur / steps));
          for (let s = 0; s <= steps; s++) {
            if (stopFlag.current) break;
            const pt = sampleMovementPath(pts, s / steps, 'smoothstep');
            setBaseCamera(prev => ({
              ...prev,
              focusX: pt.x,
              focusY: pt.y,
              focusZ: Number.isFinite(pt.z) ? pt.z : (prev.focusZ ?? 0),
              distance: railDist,
              scale: Math.max(0.5, Math.min(2.5, 16.5 / Math.max(1, railDist))),
              yaw: railYaw,
              pitch: railPitch,
              roll: railRoll,
              rotate: railRoll,
              x: Math.max(-180, Math.min(180, (pt.x - mapWidth / 2) * 6)),
              y: Math.max(-120, Math.min(120, -(pt.y - mapHeight / 2) * 6)),
            }));
            if (s < steps) await waitMs(stepMs);
          }
        }
        return;
      }
      if (cmd === 'bind' || cmd === 'follow') {
        setSceneMode('live');
        return;
      }
      const targetCam = reduceCameraCommand(baseCameraRef.current, cmd, params, args);
      await animateCameraTween(targetCam, durationMs);
    }

    function buildStageCallbacks({ forExport = false, onStepProgress = null } = {}) {
      let processedEvents = 0;
      const totalEvents = Math.max(1, events.length);
      const parallelChildren = new WeakSet();

      return {
        skipImagePreload: true,
        assetLoader: resolveEditorAsset,
        onBackdropChange: (url, options, resolvedUrl) => {
          if (!url) {
            setBackdropSrc(null);
            setBackdropOptions(null);
            setSceneMode('live');
          } else {
            setSceneMode('backdrop');
            setBackdropSrc(resolvedUrl || url);
            setBackdropOptions(options || null);
          }
        },
        onDialogueStart: ({ actor, portraitUrl, expression, isCutin, slot }) => {
          const resolvedExpr = expression && expression !== 'neutral' ? expression : null;
          if (isCutin) {
            setCutinSrc(portraitUrl || null);
            setCutinVisible(Boolean(portraitUrl));
            setPortraitVisible(false);
          } else {
            setPortraitSrc(portraitUrl || null);
            setPortraitVisible(Boolean(portraitUrl));
            setCutinVisible(false);
            if (portraitUrl && actor) {
              setCastSlots(prev => {
                const next = { left: null, center: null, right: null };
                const actorKey = String(actor).toUpperCase();
                let targetSlot = ['left', 'center', 'right'].includes(
                  String(slot || '').toLowerCase()
                )
                  ? String(slot).toLowerCase()
                  : null;
                if (!targetSlot) {
                  targetSlot =
                    ['left', 'center', 'right'].find(
                      k => String(prev[k]?.actor || '').toUpperCase() === actorKey
                    ) ||
                    ['left', 'right', 'center'].find(k => !prev[k]) ||
                    'left';
                }
                for (const k of ['left', 'center', 'right']) {
                  if (prev[k]) next[k] = { ...prev[k], active: false };
                }
                next[targetSlot] = {
                  actor,
                  portraitUrl,
                  portraitSrc: portraitUrl,
                  expression: resolvedExpr,
                  slot: targetSlot,
                  active: true,
                };
                return next;
              });
            }
          }
          setCurrentExpression(resolvedExpr);
          setSpeaker(actor || '—');
          setDialogueText('');
        },
        onDialogueProgress: ({ displayedText }) => {
          setDialogueText(displayedText);
        },
        onChoiceShow: options => (forExport ? Promise.resolve(0) : showChoicePrompt(options)),
        onWaitForInput: () => (forExport ? waitMs(400) : waitStageInput()),
        onTransition: async resolved => {
          const name = String(
            resolved.requestedEffect || resolved.effect || resolved.type || 'fade'
          ).toLowerCase();
          const duration = resolved.durationMs || 350;
          const direction = resolved.direction || 'out';
          const clearBackdropAtMidpoint =
            name === 'fadeoutbackdrop' ||
            name === 'fade' ||
            name === 'fade-out' ||
            name === 'fade_out';
          const clearPortraitsAtMidpoint = name === 'wipe';
          await runAnimatedTransition(name, direction, duration, {
            onMidpoint: () => {
              if (clearBackdropAtMidpoint) setBackdropSrc(null);
              if (clearPortraitsAtMidpoint) {
                setCutinVisible(false);
                setPortraitVisible(false);
              }
            },
          });
        },
        onEvent: async ev => {
          if (ev?.type === 'parallel' && Array.isArray(ev.events)) {
            for (const child of ev.events) {
              if (child && typeof child === 'object') parallelChildren.add(child);
            }
          }
          if (!ev || !parallelChildren.has(ev)) {
            processedEvents += 1;
            const nextIdx = Math.min(processedEvents - 1, totalEvents - 1);
            setScrubIndex(nextIdx);
            onActiveEventChange?.(nextIdx);
            if (onStepProgress) {
              onStepProgress(processedEvents, totalEvents);
            }
          }
          switch (ev.type) {
            case 'mode':
              setSceneMode(ev.mode || 'backdrop');
              if (ev.mode === 'live') setBackdropSrc(null);
              break;
            case 'live3d':
              setSceneMode(ev.enabled ? 'live' : 'backdrop');
              if (ev.enabled) {
                setBackdropSrc(null);
                setBaseCamera(prev => ({ ...prev, distance: 15 }));
                if (live3dOrbitIntervalRef.current) clearInterval(live3dOrbitIntervalRef.current);
                live3dOrbitIntervalRef.current = setInterval(() => {
                  if (stopFlag.current) {
                    clearInterval(live3dOrbitIntervalRef.current);
                    live3dOrbitIntervalRef.current = null;
                    return;
                  }
                  setBaseCamera(prev => ({
                    ...prev,
                    yaw: ((prev.yaw || 0) + 0.55) % 360,
                  }));
                }, 32);
              } else if (live3dOrbitIntervalRef.current) {
                clearInterval(live3dOrbitIntervalRef.current);
                live3dOrbitIntervalRef.current = null;
              }
              break;
            case 'stagemode':
              setSceneMode('live');
              break;
            case 'sprite': {
              setSceneMode('live');
              const id = ev.targetId || 'actor';
              const { subcmd, params = [], args = {} } = ev;
              const resolveFacing = (dx, dy, fallback, cx, cy) => {
                const lookId = args.lookAt || args.lookat;
                if (lookId && liveActorsRef.current?.[lookId]) {
                  const other = liveActorsRef.current[lookId];
                  const ldx = (other.mapX ?? cx) - cx;
                  const ldy = (other.mapY ?? cy) - cy;
                  if (Math.abs(ldx) >= Math.abs(ldy) && Math.abs(ldx) > 1e-3) {
                    return ldx > 0 ? 'E' : 'W';
                  }
                  if (Math.abs(ldy) > 1e-3) return ldy > 0 ? 'S' : 'N';
                }
                if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 1e-3) {
                  return dx > 0 ? 'E' : 'W';
                }
                if (Math.abs(dy) > 1e-3) return dy > 0 ? 'S' : 'N';
                return fallback;
              };
              if ((subcmd === 'path' || subcmd === 'spline') && params.length > 0) {
                const pts = parseWaypointTokens(params);
                if (pts.length > 0) {
                  const ease = args.ease || 'smoothstep';
                  const dur = Math.max(150, Number(args.duration) || 1200);
                  setActorPaths(prev => ({
                    ...prev,
                    [id]: { waypoints: pts, ease, duration: dur },
                  }));
                  const steps = Math.max(4, Math.min(180, Math.round(dur / 32)));
                  const stepMs = Math.max(16, Math.round(dur / steps));
                  for (let s = 1; s <= steps; s++) {
                    if (stopFlag.current) break;
                    const pt = sampleMovementPath(pts, s / steps, ease);
                    const projected = projectMapCoordsToStage(pt.x, pt.y, mapWidth, mapHeight);
                    setLiveActors(prev => {
                      const cur = prev[id] || {
                        id,
                        x: projected.x,
                        y: projected.y,
                        mapX: pt.x,
                        mapY: pt.y,
                        facing: 'S',
                        anim: args.anim || 'walk',
                        visible: true,
                      };
                      const facing = resolveFacing(
                        pt.x - (cur.mapX ?? pt.x),
                        pt.y - (cur.mapY ?? pt.y),
                        cur.facing,
                        pt.x,
                        pt.y
                      );
                      return {
                        ...prev,
                        [id]: {
                          ...cur,
                          x: projected.x,
                          y: projected.y,
                          mapX: pt.x,
                          mapY: pt.y,
                          ...(Number.isFinite(pt.z) ? { mapZ: pt.z } : {}),
                          facing,
                          anim: s === steps ? 'idle' : args.anim || 'walk',
                        },
                      };
                    });
                    if (s < steps) await waitMs(stepMs);
                  }
                }
                break;
              }
              if ((subcmd === 'walk' || subcmd === 'move') && params.length >= 2) {
                const tx = Number(params[0]);
                const ty = Number(params[1]);
                const tz = params[2] !== undefined ? Number(params[2]) : undefined;
                if (Number.isFinite(tx) && Number.isFinite(ty)) {
                  const existing = liveActorsRef.current?.[id];
                  const startX = Number.isFinite(existing?.mapX) ? existing.mapX : tx;
                  const startY = Number.isFinite(existing?.mapY) ? existing.mapY : ty;
                  const startZ = Number.isFinite(existing?.mapZ) ? existing.mapZ : (tz ?? 0);
                  const dx = tx - startX;
                  const dy = ty - startY;
                  const dz = Number.isFinite(tz) ? tz - startZ : 0;
                  const dur = Math.max(0, Number(args.duration ?? (subcmd === 'walk' ? 550 : 350)));
                  const ease = args.ease || 'smoothstep';
                  const walkAnim = args.anim || (subcmd === 'walk' ? 'walk' : 'idle');
                  if (
                    dur <= 30 ||
                    stopFlag.current ||
                    (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4)
                  ) {
                    const projected = projectMapCoordsToStage(tx, ty, mapWidth, mapHeight);
                    setLiveActors(prev => ({
                      ...prev,
                      [id]: {
                        ...(prev[id] || { id, facing: 'S', visible: true }),
                        x: projected.x,
                        y: projected.y,
                        mapX: tx,
                        mapY: ty,
                        ...(Number.isFinite(tz) ? { mapZ: tz } : {}),
                        facing: resolveFacing(dx, dy, prev[id]?.facing || 'S', tx, ty),
                        anim: 'idle',
                      },
                    }));
                  } else {
                    const steps = Math.max(3, Math.min(180, Math.round(dur / 32)));
                    const stepMs = Math.max(16, Math.round(dur / steps));
                    for (let s = 1; s <= steps; s++) {
                      if (stopFlag.current) break;
                      const u = evaluateEasing(s / steps, ease);
                      const nx = startX + dx * u;
                      const ny = startY + dy * u;
                      const nz = startZ + dz * u;
                      const projected = projectMapCoordsToStage(nx, ny, mapWidth, mapHeight);
                      setLiveActors(prev => ({
                        ...prev,
                        [id]: {
                          ...(prev[id] || { id, facing: 'S', visible: true }),
                          x: projected.x,
                          y: projected.y,
                          mapX: nx,
                          mapY: ny,
                          ...(Number.isFinite(tz) ? { mapZ: nz } : {}),
                          facing: resolveFacing(dx, dy, prev[id]?.facing || 'S', nx, ny),
                          anim: s === steps ? 'idle' : walkAnim,
                        },
                      }));
                      if (s < steps) await waitMs(stepMs);
                    }
                  }
                }
                break;
              }
              setLiveActors(prev => {
                const cur = prev[id] || {
                  id,
                  x: 50,
                  y: 55,
                  mapX: mapWidth / 2,
                  mapY: mapHeight / 2,
                  facing: 'S',
                  anim: 'idle',
                  visible: true,
                };
                const next = { ...cur };
                if (subcmd === 'teleport' && params.length >= 2) {
                  const mx = Number(params[0]);
                  const my = Number(params[1]);
                  const mz = params[2] !== undefined ? Number(params[2]) : undefined;
                  const projected = projectMapCoordsToStage(mx, my, mapWidth, mapHeight);
                  next.x = projected.x;
                  next.y = projected.y;
                  if (Number.isFinite(mx)) next.mapX = mx;
                  if (Number.isFinite(my)) next.mapY = my;
                  if (Number.isFinite(mz)) next.mapZ = mz;
                  next.anim = 'idle';
                } else if (subcmd === 'face' && params[0]) {
                  next.facing = params[0];
                } else if ((subcmd === 'animate' || subcmd === 'anim') && params[0]) {
                  next.anim = params[0];
                } else if (subcmd === 'hide') {
                  next.visible = false;
                } else if (subcmd === 'show') {
                  next.visible = true;
                }
                return { ...prev, [id]: next };
              });
              break;
            }
            case 'bubble': {
              setSceneMode('live');
              setLiveBubbles(prev => ({ ...prev, [ev.spriteId]: ev.text || '' }));
              const dur = Number(ev.duration) || 2200;
              scheduleTimer(() => {
                setLiveBubbles(prev => {
                  const next = { ...prev };
                  delete next[ev.spriteId];
                  return next;
                });
              }, dur);
              break;
            }
            case 'zone': {
              setZoneBanner(
                `Transition → ${ev.zoneId || 'zone'} (${ev.options?.effect || 'fade'})`
              );
              await runAnimatedTransition(
                ev.options?.effect || 'fade',
                'out',
                Number(ev.options?.duration) || 450,
                {
                  onMidpoint: () => {
                    if (ev.zoneId && typeof onSwitchZone === 'function') {
                      onSwitchZone(ev.zoneId);
                    }
                  },
                }
              );
              setZoneBanner(null);
              break;
            }
            case 'camera':
              await applyStageCamera(ev.subcmd, ev.params, ev.args);
              break;
            case 'vfx':
              spawnPreviewVfx({
                preset: ev.preset || 'spark',
                x: ev.x,
                y: ev.y,
                z: ev.z,
                targetId: ev.targetId || ev.args?.target || ev.args?.targetId || null,
                count: Number(ev.args?.count) || 20,
                duration: Number(ev.args?.duration) || 750,
                args: ev.args || {},
              });
              break;
            case 'hitstop': {
              const dur = Number(ev.duration ?? ev.args?.duration ?? 90);
              setShakeOffset({ x: 2, y: -2, rotate: 0.4 });
              await waitMs(dur);
              setShakeOffset({ x: 0, y: 0, rotate: 0 });
              break;
            }
            case 'damage': {
              const amount = ev.amount ?? 0;
              const kind = ev.kind || 'damage';
              const color = kind === 'crit' ? '#fbbf24' : '#ffffff';
              const popupId = nextIdRef.current++;
              const mapX = Number.isFinite(Number(ev.x)) ? Number(ev.x) : mapWidth / 2;
              const mapY = Number.isFinite(Number(ev.y)) ? Number(ev.y) : mapHeight / 2;
              const projected =
                ev.x !== undefined && ev.y !== undefined
                  ? projectMapCoordsToStage(mapX, mapY, mapWidth, mapHeight)
                  : { x: 50, y: 30 };
              setDamagePopups(prev => [
                ...prev,
                {
                  id: popupId,
                  x: projected.x,
                  y: projected.y,
                  mapX,
                  mapY,
                  mapZ: Number(ev.z ?? 1.4),
                  amount,
                  kind,
                  color,
                },
              ]);
              scheduleTimer(() => {
                setDamagePopups(prev => prev.filter(p => p.id !== popupId));
              }, 1000);
              break;
            }
            case 'set':
              setZoneBanner(`${ev.key} = ${ev.value}`);
              scheduleTimer(() => setZoneBanner(null), 280);
              break;
            case 'hook':
              if (ev.action === 'runScript') {
                setZoneBanner(`runScript ${ev.args?.name || ev.args?.script || ''}`.trim());
                scheduleTimer(() => setZoneBanner(null), 400);
              }
              break;
            case 'atmosphere': {
              const base = resolveAtmosphereConfig(ev.preset);
              const nextAtm = {
                ...base,
                ...(ev.args || {}),
                preset: ev.preset || base?.preset || 'custom',
              };
              setLiveAtmosphere(prev => ({ ...(prev || {}), ...nextAtm }));
              if (nextAtm.bloom !== undefined) {
                setLivePostProcessing(prev => ({
                  ...prev,
                  bloom: {
                    enabled: Number(nextAtm.bloom) > 0,
                    intensity: Number(nextAtm.bloom),
                    threshold: Number(nextAtm.bloomThreshold ?? 0.68),
                  },
                }));
              }
              break;
            }
            case 'fog': {
              const fogColor =
                ev.args?.color !== undefined
                  ? parseVec(ev.args.color, [0.08, 0.08, 0.16])
                  : undefined;
              setLiveAtmosphere(prev => ({
                ...(prev || {}),
                fogEnabled: ev.enabled !== false,
                ...(fogColor ? { fogColor } : {}),
                ...(ev.args?.near !== undefined ? { fogNear: Number(ev.args.near) } : {}),
                ...(ev.args?.far !== undefined ? { fogFar: Number(ev.args.far) } : {}),
              }));
              break;
            }
            case 'skybox':
              setLiveAtmosphere(prev => ({ ...(prev || {}), skybox: ev.shader || 'cosmic' }));
              break;
            case 'bloom':
              setLivePostProcessing(prev => ({
                ...prev,
                bloom:
                  ev.enabled === false
                    ? { enabled: false, intensity: 0 }
                    : {
                        enabled: true,
                        intensity: Number(ev.args?.intensity ?? 0.8),
                        threshold: Number(ev.args?.threshold ?? 0.65),
                        radius: Number(ev.args?.radius ?? 2.0),
                      },
              }));
              break;
            case 'focal':
              setLivePostProcessing(prev => ({
                ...prev,
                focal:
                  ev.enabled === false
                    ? { enabled: false, blurAmount: 0 }
                    : {
                        enabled: true,
                        focusY: Number(ev.args?.y ?? ev.args?.focusY ?? 0.5),
                        focusRange: Number(ev.args?.range ?? ev.args?.focusRange ?? 0.22),
                        blurAmount: Number(ev.args?.blur ?? ev.args?.blurAmount ?? 1.8),
                      },
              }));
              break;
            case 'light': {
              const lid = String(ev.id || 'cutscene_light');
              setLiveLights(prev => {
                if (ev.subcmd === 'remove' || ev.subcmd === 'off') {
                  return prev.filter(l => l.id !== lid);
                }
                const pos = parseVec(ev.args?.pos ?? ev.args?.position, [
                  mapWidth / 2,
                  mapHeight / 2,
                  2,
                ]);
                const color = parseVec(ev.args?.color, [1, 0.9, 0.7]);
                const intensity = Number(ev.args?.intensity ?? ev.args?.density ?? 1.2);
                const entry = { id: lid, position: pos, color, intensity, density: intensity };
                const idx = prev.findIndex(l => l.id === lid);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = { ...copy[idx], ...entry };
                  return copy;
                }
                return [...prev, entry];
              });
              break;
            }
            case 'emotion': {
              const expr = String(ev.expression || 'neutral').toLowerCase();
              const resolvedExpr = expr !== 'neutral' ? expr : null;
              setCurrentExpression(resolvedExpr);
              const targetKey = String(ev.actor || '').toUpperCase();
              setCastSlots(prev => {
                const next = { ...prev };
                for (const k of ['left', 'center', 'right']) {
                  const entry = next[k];
                  if (!entry) continue;
                  if (
                    targetKey ? String(entry.actor || '').toUpperCase() === targetKey : entry.active
                  ) {
                    next[k] = { ...entry, expression: resolvedExpr };
                  }
                }
                return next;
              });
              break;
            }
            case 'subtitle': {
              const rawSub = String(ev.text || '').trim();
              const isClear =
                !rawSub || rawSub.toLowerCase() === 'clear' || rawSub.toLowerCase() === 'none';
              const nextSub = isClear
                ? null
                : { text: rawSub, speaker: ev.speaker || speaker || null };
              setActiveSubtitle(nextSub);
              if (nextSub && Number(ev.duration) > 0) {
                scheduleTimer(() => setActiveSubtitle(null), Number(ev.duration));
              }
              break;
            }
            case 'voice': {
              setActiveVoice(
                ev.target ? { target: ev.target, actor: ev.actor || speaker || null } : null
              );
              if (lipSyncIntervalRef.current) {
                clearInterval(lipSyncIntervalRef.current);
                lipSyncIntervalRef.current = null;
              }
              if (ev.target) {
                let tick = 0;
                setLipSyncLevel(0.6);
                lipSyncIntervalRef.current = setInterval(() => {
                  if (stopFlag.current) {
                    clearInterval(lipSyncIntervalRef.current);
                    lipSyncIntervalRef.current = null;
                    setLipSyncLevel(0);
                    return;
                  }
                  tick += 1;
                  setLipSyncLevel(0.25 + ((Math.sin(tick * 1.7) + 1) / 2) * 0.75);
                }, 95);
                scheduleTimer(
                  () => {
                    if (lipSyncIntervalRef.current) {
                      clearInterval(lipSyncIntervalRef.current);
                      lipSyncIntervalRef.current = null;
                    }
                    setLipSyncLevel(0);
                  },
                  Number(ev.duration) || 2200
                );
              } else {
                setLipSyncLevel(0);
              }
              break;
            }
            case 'effect': {
              const sub = String(ev.subcmd || '').toLowerCase();
              if (sub === 'flash') {
                const dur = Number(ev.params?.[0] ?? ev.args?.duration ?? 200);
                let color = ev.args?.color || '#ffffff';
                if (typeof color === 'string' && !color.startsWith('#') && color.includes(',')) {
                  const rgb = parseVec(color, [1, 1, 1]);
                  const scale = rgb.some(v => v > 1) ? 1 : 255;
                  color = `rgb(${Math.round((rgb[0] ?? 1) * scale)}, ${Math.round((rgb[1] ?? 1) * scale)}, ${Math.round((rgb[2] ?? 1) * scale)})`;
                }
                setScreenFlash({ color, opacity: Number(ev.args?.intensity ?? 0.85) });
                scheduleTimer(() => setScreenFlash(null), dur);
              } else if (sub === 'clear') {
                setLivePostProcessing(prev => ({ ...prev, effects: {} }));
              } else if (sub === 'disable' || sub === 'off') {
                const target = ev.params?.[0] || ev.args?.effect || ev.args?.name;
                if (target) {
                  setLivePostProcessing(prev => {
                    const nextEffects = { ...(prev.effects || {}) };
                    delete nextEffects[target];
                    return { ...prev, effects: nextEffects };
                  });
                }
              } else if (sub) {
                setLivePostProcessing(prev => ({
                  ...prev,
                  effects: { ...(prev.effects || {}), [sub]: { ...(ev.args || {}) } },
                }));
              }
              break;
            }
            default:
              break;
          }
          if (forExport) {
            await waitMs(50);
          }
        },
      };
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

    const getCachedImageElement = url => {
      if (!url || typeof Image === 'undefined') return null;
      const existing = imageObjCacheRef.current.get(url);
      if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      imageObjCacheRef.current.set(url, img);
      return img.complete && img.naturalWidth > 0 ? img : null;
    };

    // ==========================================================================
    // True Multi-Layer Composite Video Export (Backdrop + WebGL + Sprites + VFX + HUD)
    // ==========================================================================
    async function internalExport({ aspect = '16:9', format = 'auto', fit = 'cover' } = {}) {
      if (!events.length || !stageRef.current) {
        return null;
      }

      setIsExporting(true);
      onExportProgress?.({
        status: 'initializing',
        progress: 0,
        message: 'Initializing 2.5HD cutscene capture...',
      });

      const aspectSpec = ASPECT_PRESETS[aspect] || ASPECT_PRESETS['16:9'];
      const width = aspectSpec.width || 1280;
      const height = aspectSpec.height || 720;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = width;
      outCanvas.height = height;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) {
        setIsExporting(false);
        return null;
      }

      const targetFps = 30;
      const frameIntervalMs = 1000 / targetFps;
      const audioBus = createAudioCaptureBus();
      exportAudioBusRef.current = audioBus;
      if (audioBus) {
        await audioBus.resume();
      }
      const exporter = new DeterministicFrameExporter(outCanvas, {
        width,
        height,
        fps: targetFps,
        bitrate: 4_500_000,
        format,
        audioStream: audioBus?.stream || null,
        realtime: true,
      });

      let rafId = null;
      let frameCount = 0;
      let lastFrameTime = 0;
      const renderAndCapture = () => {
        renderWebGLStageRef.current?.();
        drawCompositeExportFrame({
          outCtx,
          width,
          height,
          aspect,
          fit,
          snap: exportStateRef.current,
          webglCanvas: webglStageCanvasRef.current,
          vfxCanvas: vfxCanvasRef.current,
          getCachedImageElement,
        });
        exporter.captureFrame();
        frameCount += 1;
      };
      const tickExport = now => {
        if (!lastFrameTime || now - lastFrameTime >= frameIntervalMs) {
          lastFrameTime = now - ((now - lastFrameTime) % frameIntervalMs || 0);
          renderAndCapture();
        }
        rafId = requestAnimationFrame(tickExport);
      };

      try {
        exporter.start();
        exportContextRef.current = {
          stopRecording: () => {
            if (rafId) cancelAnimationFrame(rafId);
            exporter.cancel();
            exportAudioBusRef.current?.dispose();
            exportAudioBusRef.current = null;
          },
        };
        renderAndCapture();
        lastFrameTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        rafId = requestAnimationFrame(tickExport);

        await internalPlay({
          forExport: true,
          onStepProgress: (processed, total) => {
            const progress = 5 + Math.round((processed / Math.max(1, total)) * 85);
            onExportProgress?.({
              status: 'recording',
              progress,
              message: `Recording event ${processed} of ${total}`,
              event: processed,
              total,
            });
          },
        });
        await waitMs(350);
      } catch (err) {
        if (rafId) cancelAnimationFrame(rafId);
        exporter.cancel();
        exportAudioBusRef.current?.dispose();
        exportAudioBusRef.current = null;
        setIsExporting(false);
        onExportProgress?.({
          status: 'error',
          progress: 0,
          message: err?.message || 'Export failed.',
        });
        return null;
      }

      if (rafId) cancelAnimationFrame(rafId);
      onExportProgress?.({
        status: 'finalizing',
        progress: 94,
        message: 'Finalizing video...',
      });
      const result = await exporter.finish();
      exportAudioBusRef.current?.dispose();
      exportAudioBusRef.current = null;
      exportContextRef.current = null;
      setIsExporting(false);

      const blob = result?.blob;
      const exportExt = result?.format || 'webm';
      if (blob) {
        downloadBlob(blob, `cutscene-export-${Date.now()}.${exportExt}`, { revokeMs: 60000 });
      }
      onExportProgress?.({
        status: 'complete',
        progress: 100,
        message: `Export complete! ${frameCount} frames (${result?.hasAudio ? 'video+audio' : 'video'}, ${result?.mode || 'mediarecorder'})`,
      });

      return {
        success: Boolean(blob),
        frames: frameCount,
        duration: frameCount / targetFps,
        size: blob?.size || 0,
        format: exportExt,
        hasAudio: Boolean(result?.hasAudio),
        mode: result?.mode || 'mediarecorder',
      };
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
          {/* In 3D WebGL mode, actors render natively inside the 3D scene; only floating speech bubbles project over their 3D heads */}
          {hasWebGLMap && Object.keys(liveBubbles).length > 0 && (
            <div className="cutscene-player__actors-layer">
              {Object.entries(liveBubbles).map(([actorId, text]) => {
                const actor = liveActors[actorId];
                if (!actor || actor.visible === false) return null;
                const pos = projectWorldPoint3D(
                  actor.mapX ?? mapWidth / 2,
                  actor.mapY ?? mapHeight / 2,
                  (actor.mapZ ?? 0) + 1.35
                ) || { x: actor.x, y: actor.y };
                return (
                  <div
                    key={`bubble-${actorId}`}
                    className="cutscene-player__actor"
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  >
                    <div className="cutscene-player__bubble">{text}</div>
                  </div>
                );
              })}
            </div>
          )}
          {/* 2D fallback actors layer only when no 3D WebGL2 map is loaded */}
          {sceneMode === 'live' &&
            !backdropSrc &&
            !hasWebGLMap &&
            Object.keys(liveActors).length > 0 && (
              <div className="cutscene-player__actors-layer">
                {Object.values(liveActors)
                  .filter(a => a.visible !== false)
                  .map(actor => {
                    const spriteEntry = actorSprites[actor.id];
                    const spriteUrl =
                      typeof spriteEntry === 'string' ? spriteEntry : spriteEntry?.url;
                    const spriteDef = typeof spriteEntry === 'object' ? spriteEntry?.def : null;
                    const isWalking = actor.anim === 'walk';
                    let sliceStyle = null;
                    let isFlipped = actor.facing === 'W';
                    if (spriteUrl && spriteDef?.tileSize && spriteDef?.sheetSize) {
                      const slice = resolvePreviewSpriteFrame(
                        spriteDef,
                        actor.facing || 'S',
                        actor.anim || 'idle',
                        0
                      );
                      const tw = Math.max(1, slice.sw);
                      const th = Math.max(1, slice.sh);
                      const sheetW = Math.max(tw, Number(spriteDef.sheetSize[0]) || tw);
                      const sheetH = Math.max(th, Number(spriteDef.sheetSize[1]) || th);
                      const displayH = 72;
                      const scale = displayH / th;
                      const displayW = Math.round(tw * scale);
                      isFlipped = Boolean(slice.mirrorX);
                      sliceStyle = {
                        width: `${displayW}px`,
                        height: `${displayH}px`,
                        backgroundImage: `url("${spriteUrl}")`,
                        backgroundSize: `${Math.round(sheetW * scale)}px ${Math.round(sheetH * scale)}px`,
                        backgroundPosition: `${-Math.round(slice.sx * scale)}px ${-Math.round(slice.sy * scale)}px`,
                        backgroundRepeat: 'no-repeat',
                      };
                    }
                    return (
                      <div
                        key={actor.id}
                        className={`cutscene-player__actor${spriteUrl ? ' cutscene-player__actor--sprite' : ''}${isWalking ? ' is-walking' : ''}`}
                        style={{ left: `${actor.x}%`, top: `${actor.y}%` }}
                      >
                        {liveBubbles[actor.id] && (
                          <div className="cutscene-player__bubble">{liveBubbles[actor.id]}</div>
                        )}
                        {spriteUrl ? (
                          <div className="cutscene-player__sprite-wrap">
                            {sliceStyle ? (
                              <div
                                role="img"
                                aria-label={actor.id}
                                className={`cutscene-player__sprite-img${isFlipped ? ' is-flipped' : ''}`}
                                style={sliceStyle}
                              />
                            ) : (
                              <img
                                src={spriteUrl}
                                alt={actor.id}
                                className={`cutscene-player__sprite-img${isFlipped ? ' is-flipped' : ''}`}
                              />
                            )}
                            <div className="cutscene-player__sprite-shadow" aria-hidden="true" />
                            <div className="cutscene-player__sprite-tag">{actor.id}</div>
                          </div>
                        ) : (
                          <>
                            <div className="cutscene-player__actor-name">
                              <User size={11} aria-hidden="true" /> {actor.id}
                            </div>
                            <div className="cutscene-player__actor-meta">
                              {actor.facing} · {actor.anim}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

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
          {damagePopups.length > 0 && (
            <div className="cutscene-player__damage-layer">
              {damagePopups.map(dp => {
                const pos =
                  hasWebGLMap && Number.isFinite(dp.mapX) && Number.isFinite(dp.mapY)
                    ? projectWorldPoint3D(dp.mapX, dp.mapY, dp.mapZ ?? 1.4) || {
                        x: dp.x || 50,
                        y: dp.y || 30,
                      }
                    : { x: dp.x || 50, y: dp.y || 30 };
                return (
                  <div
                    key={dp.id}
                    className="cutscene-player__damage-popup"
                    style={{
                      left: `${pos.x}%`,
                      top: `${pos.y}%`,
                      color: dp.color || '#ffffff',
                    }}
                  >
                    {dp.amount}
                  </div>
                );
              })}
            </div>
          )}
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
