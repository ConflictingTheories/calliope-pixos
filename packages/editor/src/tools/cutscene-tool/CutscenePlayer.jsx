import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import { User } from 'lucide-react';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  parseWaypointTokens,
  projectMapCoordsToStage,
  reduceCameraCommand,
  sampleMovementPath,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import { resolveAtmosphereConfig } from 'pixospritz-core/engine/core/scene/atmospherePresets.js';
import { parseVec } from 'pixospritz-core/engine/core/cutscene/handlers/cameraAtmosphereHandlers.js';
import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';
import { createPixelVfx, hasPixelVfx } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  ASPECT_PRESETS,
  DeterministicFrameExporter,
  drawAspectFrame,
} from 'pixospritz-core/engine/core/render/FrameCapture.js';
import {
  UnifiedWebGLRenderer,
  buildViewportCameraMatrices,
} from 'pixospritz-core/engine/core/render/UnifiedWebGLRenderer.js';
import { loadViewportAtlasTexture } from 'pixospritz-core/engine/core/render/UnifiedViewportRenderer.js';
import './CutscenePlayer.css';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';
import {
  getVfxPalette,
  generatePlaceholder,
  generateBackdropPlaceholder,
} from './cutscenePreviewHelpers.js';
import CutsceneHudOverlay from './CutsceneHudOverlay.jsx';
import CutsceneStageOverlay from './CutsceneStageOverlay.jsx';

/**
 * Compute CSS visual filter & overlay metadata from live post-processing state
 * so `@bloom`, `@focal`, `@atmosphere`, and `@effect` visibly render in both
 * live 2.5HD diorama mode and illustration backdrop mode.
 */
function buildStagePostFxStyle(atmosphere, postProcessing) {
  const filters = [];
  const effects = postProcessing?.effects || {};
  if (postProcessing?.bloom?.enabled) {
    const intensity = Math.min(1.5, Number(postProcessing.bloom.intensity ?? 0.8));
    filters.push(`brightness(${(1 + intensity * 0.14).toFixed(2)})`);
    filters.push(`contrast(${(1 + intensity * 0.08).toFixed(2)})`);
    filters.push(`saturate(${(1 + intensity * 0.12).toFixed(2)})`);
  }
  if (effects.sepia) filters.push(`sepia(${Number(effects.sepia.intensity ?? 0.75)})`);
  if (effects.noir || effects.grayscale) {
    filters.push(`grayscale(${Number((effects.noir || effects.grayscale).intensity ?? 0.9)})`);
  }
  if (effects.blur) {
    filters.push(`blur(${Number(effects.blur.radius ?? effects.blur.amount ?? 2.5)}px)`);
  }
  if (atmosphere?.preset === 'dusk' || atmosphere?.preset === 'sunset') {
    filters.push('sepia(0.16) saturate(1.15)');
  } else if (atmosphere?.preset === 'night' || atmosphere?.preset === 'void') {
    filters.push('brightness(0.84) contrast(1.08)');
  } else if (atmosphere?.preset === 'dawn') {
    filters.push('brightness(1.05) saturate(1.08)');
  }
  return filters.length > 0 ? { filter: filters.join(' ') } : undefined;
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
    const [currentExpression, setCurrentExpression] = useState(null);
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
    const [baseCamera, setBaseCamera] = useState({
      x: 0,
      y: 0,
      scale: 1,
      rotate: 0,
      focusX: null,
      focusY: null,
      pitch: null,
      distance: null,
    });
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
    const nextIdRef = useRef(1);
    const previewFlagsRef = useRef(new Map());
    const previewAudioRef = useRef({ bgm: null, bgmAudio: null, sfxAudios: new Set() });

    // Live refs for zero-DOM-scraping composite video export
    const exportStateRef = useRef({});
    exportStateRef.current = {
      backdropSrc,
      portraitSrc,
      portraitVisible,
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
    }, [documentPath, assetLoader, documentAssetRevision, stageDimensions]);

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

    // Render live 2.5HD WebGL2 frame whenever camera, shake, atmosphere, post-FX, or lights change.
    useEffect(() => {
      const renderStage = () => {
        const renderer = webglRendererRef.current;
        const canvas = webglStageCanvasRef.current;
        if (!renderer?.gl || !canvas || !(liveMapData?.cells?.length > 0)) return;
        const rect = canvas.getBoundingClientRect?.();
        if (rect && rect.width > 32 && rect.height > 32) {
          const targetW = Math.round(rect.width);
          const targetH = Math.round(rect.height);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
        }
        const gl = renderer.gl;
        const centerX = Number.isFinite(baseCamera.focusX)
          ? baseCamera.focusX - shakeOffset.x * 0.04
          : mapWidth / 2 - (baseCamera.x + shakeOffset.x) * 0.04;
        const centerY = Number.isFinite(baseCamera.focusY)
          ? baseCamera.focusY - shakeOffset.y * 0.04
          : mapHeight / 2 - (baseCamera.y + shakeOffset.y) * 0.04;
        const distance = Number.isFinite(baseCamera.distance)
          ? Math.max(4, baseCamera.distance)
          : Math.max(4, 18 / Math.max(0.25, baseCamera.scale || 1));
        const pitchRad = Number.isFinite(baseCamera.pitch)
          ? Math.max(0.25, Math.min(1.4, (baseCamera.pitch * Math.PI) / 180))
          : 0.72;
        const cam = {
          centerX,
          centerY,
          centerZ: 0,
          distance,
          angleX: pitchRad,
          angleY: ((baseCamera.rotate + shakeOffset.rotate) * Math.PI) / 180,
          fov: 45,
        };
        const { projectionMatrix, viewMatrix, cameraPos } = buildViewportCameraMatrices(
          cam,
          '3D',
          canvas.width || 640,
          canvas.height || 360
        );
        gl.clearColor(0.05, 0.07, 0.14, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const mergedLights = [...(liveMapData.lights || []), ...(liveLights || [])];
        const mergedAtmosphere =
          liveAtmosphere || liveMapData.atmosphere
            ? { ...(liveMapData.atmosphere || {}), ...(liveAtmosphere || {}) }
            : null;

        renderer.renderFrame(projectionMatrix, viewMatrix, cam, {
          cells: liveMapData.cells,
          heights: liveMapData.heights || [],
          attributes: liveMapData.attributes || [],
          tiles: liveMapData.tiles || {},
          geometry: liveMapData.geometry || {},
          tileset: liveMapData.tileset || null,
          lights: mergedLights,
          objects: liveMapData.objects || [],
          atmosphere: mergedAtmosphere,
          postProcessing: livePostProcessing,
          lightsEnabled: true,
          shadowsEnabled: true,
          texturesEnabled: true,
          atmosphereEnabled: true,
          viewMode: '3D',
          cameraPos,
        });
      };
      renderWebGLStageRef.current = renderStage;
      renderStage();
    }, [
      sceneMode,
      backdropSrc,
      liveMapData,
      mapWidth,
      mapHeight,
      baseCamera,
      shakeOffset,
      liveAtmosphere,
      livePostProcessing,
      liveLights,
    ]);

    // Resolve real sprite artwork for actors on stage so live preview renders crisp
    // pixel-art characters instead of bare text badges whenever assets exist.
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
          const resolved = await resolveEditorAsset(candidate, false, { allowPlaceholder: false });
          if (!cancelled) {
            setActorSprites(prev =>
              prev[id] !== undefined ? prev : { ...prev, [id]: resolved || null }
            );
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [liveActors, liveMapData, actorSprites]);

    // Canvas particle renderer for concurrent preview VFX instances.
    useEffect(() => {
      const canvas = vfxCanvasRef.current;
      if (!canvas) return undefined;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;

      if (activeVfxList.length === 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return undefined;
      }

      let rafId = null;
      const instances = activeVfxList.map(fx => ({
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
          const cx = (fx.x / 100) * w;
          const cy = (fx.y / 100) * h;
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
    }, [activeVfxList]);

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

        if (scrubIndex >= 0 && parsed.length > 0) {
          const clamped = Math.min(scrubIndex, parsed.length - 1);
          const evaluated = evaluateCutsceneStateAt(parsed, clamped, { mapWidth, mapHeight });
          setSceneMode(evaluated.mode);
          setLiveActors(evaluated.actors);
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
          // Populate initial paths/rails from the full script so Director gizmos show them immediately
          if (parsed.length > 0) {
            const fullEval = evaluateCutsceneStateAt(parsed, parsed.length - 1, {
              mapWidth,
              mapHeight,
            });
            setActorPaths(fullEval.actorPaths || {});
            setCameraRail(fullEval.cameraRail || null);
            if (initialMode === 'live') {
              setLiveActors(fullEval.actors || {});
            }
          }
        }
      }
    }, [scriptText]);

    // When liveMapData finishes loading asynchronously, promote scripts without an
    // explicit @backdrop/@mode backdrop directly into Live 2.5HD mode.
    useEffect(() => {
      if (!(liveMapData?.cells?.length > 0) || backdropSrc) return;
      const explicitMode = events.find(e => e.type === 'mode')?.mode;
      const hasBackdropCmd = events.some(
        e => e.type === 'backdrop' && e.url && String(e.url).toLowerCase() !== 'none'
      );
      if (!explicitMode && !hasBackdropCmd && sceneMode !== 'live') {
        setSceneMode('live');
      }
    }, [liveMapData, backdropSrc, events, sceneMode]);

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
      setCurrentExpression(null);
      setSceneMode(initialMode);
      setLiveActors({});
      setLiveBubbles({});
      setScrubIndex(-1);
      setPendingChoice(null);
      setZoneBanner(null);
      setBaseCamera({
        x: 0,
        y: 0,
        scale: 1,
        rotate: 0,
        focusX: null,
        focusY: null,
        pitch: null,
        distance: null,
      });
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      setLiveAtmosphere(null);
      setLivePostProcessing({ bloom: null, focal: null, effects: {} });
      setLiveLights([]);
      setScreenFlash(null);
      setTransitionOverlay(null);
      setActiveVfxList([]);
      setDamagePopups([]);
    }

    function spawnPreviewVfx({ preset, x, y, z, duration = 750, count = 20, args = {} }) {
      const id = nextIdRef.current++;
      const projected =
        x !== undefined && y !== undefined
          ? projectMapCoordsToStage(x, y, mapWidth, mapHeight)
          : { x: 50, y: 45 };
      const instance = {
        id,
        preset: preset || 'spark',
        x: projected.x,
        y: projected.y,
        z: Number(z ?? 1),
        count,
        args,
        seed: id,
        startedAt: performance.now(),
        duration,
      };
      setActiveVfxList(prev => [...prev, instance]);
      scheduleTimer(() => {
        setActiveVfxList(prev => prev.filter(item => item.id !== id));
      }, duration);
    }

    function scrubToEvent(targetIdx) {
      if (!events.length) return;
      internalStop();
      const clamped = Math.max(0, Math.min(events.length - 1, targetIdx));
      setScrubIndex(clamped);

      const evaluated = evaluateCutsceneStateAt(events, clamped, { mapWidth, mapHeight });
      setSceneMode(evaluated.mode);
      setLiveActors(evaluated.actors);
      setActorPaths(evaluated.actorPaths || {});
      setCameraRail(evaluated.cameraRail || null);
      setLiveBubbles(evaluated.bubbles);
      setBaseCamera(evaluated.camera);
      setShakeOffset({ x: 0, y: 0, rotate: 0 });
      setLiveAtmosphere(evaluated.atmosphere || null);
      setLivePostProcessing(evaluated.postProcessing || { bloom: null, focal: null, effects: {} });
      setLiveLights(evaluated.lights || []);
      setCurrentExpression(evaluated.expression);
      setSpeaker(evaluated.speaker);
      setDialogueText(evaluated.dialogueText);
      setZoneBanner(evaluated.banner);
      setBackdropOptions(evaluated.backdropOptions || null);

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
            z: fx.z,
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
          audio.loop = loop;
          audio.volume = loop ? 0.5 : 0.7;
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

    function applyStageCamera(subcmd, params = [], args = {}) {
      const cmd = String(subcmd || '').toLowerCase();
      const durationMs = Number(args.duration ?? params[1] ?? 300);
      if (cmd === 'shake') {
        const intensity = Number(params[0] ?? args.intensity ?? 8);
        if (shakeIntervalRef.current) clearInterval(shakeIntervalRef.current);
        shakeIntervalRef.current = setInterval(() => {
          if (stopFlag.current) {
            clearInterval(shakeIntervalRef.current);
            shakeIntervalRef.current = null;
            setShakeOffset({ x: 0, y: 0, rotate: 0 });
            return;
          }
          const dx = (Math.random() - 0.5) * intensity * 2;
          const dy = (Math.random() - 0.5) * intensity * 2;
          const dr = (Math.random() - 0.5) * Math.min(3, intensity * 0.2);
          setShakeOffset({ x: dx, y: dy, rotate: dr });
        }, 25);
        scheduleTimer(() => {
          if (shakeIntervalRef.current) {
            clearInterval(shakeIntervalRef.current);
            shakeIntervalRef.current = null;
          }
          setShakeOffset({ x: 0, y: 0, rotate: 0 });
        }, durationMs);
        return;
      }
      if (cmd === 'rail' || cmd === 'spline') {
        const pts = parseWaypointTokens(params);
        if (pts.length >= 2) {
          setCameraRail({ waypoints: pts, duration: durationMs || 1200 });
          const steps = Math.max(4, Math.round((durationMs || 1200) / 40));
          for (let s = 1; s <= steps; s++) {
            scheduleTimer(
              () => {
                if (stopFlag.current) return;
                const pt = sampleMovementPath(pts, s / steps, 'smoothstep');
                setBaseCamera(prev => ({
                  ...prev,
                  focusX: pt.x,
                  focusY: pt.y,
                  x: Math.max(-180, Math.min(180, (pt.x - 8) * 6)),
                  y: Math.max(-120, Math.min(120, -(pt.y - 6) * 6)),
                }));
              },
              Math.round((s / steps) * (durationMs || 1200))
            );
          }
        }
        return;
      }
      if (cmd === 'bind' || cmd === 'follow') {
        setSceneMode('live');
        return;
      }
      setBaseCamera(prev => reduceCameraCommand(prev, cmd, params, args));
    }

    function buildStageCallbacks({ forExport = false, onStepProgress = null } = {}) {
      let processedEvents = 0;
      const totalEvents = Math.max(1, events.length);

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
        onDialogueStart: ({ actor, portraitUrl, expression, isCutin }) => {
          if (isCutin) {
            setCutinSrc(portraitUrl || null);
            setCutinVisible(Boolean(portraitUrl));
            setPortraitVisible(false);
          } else {
            setPortraitSrc(portraitUrl || null);
            setPortraitVisible(Boolean(portraitUrl));
            setCutinVisible(false);
          }
          setCurrentExpression(expression && expression !== 'neutral' ? expression : null);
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
          const duration = resolved.durationMs || 300;
          setTransitionOverlay({ effect: name, direction: resolved.direction || 'out', duration });
          if (
            name === 'fadeoutbackdrop' ||
            name === 'fade' ||
            name === 'fade-out' ||
            name === 'fade_out'
          ) {
            await waitMs(Math.round(duration * 0.5));
            setBackdropSrc(null);
            await waitMs(Math.round(duration * 0.5));
          } else if (name === 'wipe') {
            setCutinVisible(false);
            setPortraitVisible(false);
            await waitMs(duration);
          } else {
            await waitMs(duration);
          }
          setTransitionOverlay(null);
        },
        onEvent: async ev => {
          processedEvents += 1;
          setScrubIndex(Math.min(processedEvents - 1, totalEvents - 1));
          if (onStepProgress) {
            onStepProgress(processedEvents, totalEvents);
          }
          switch (ev.type) {
            case 'mode':
              setSceneMode(ev.mode || 'backdrop');
              if (ev.mode === 'live') setBackdropSrc(null);
              break;
            case 'live3d':
              setSceneMode(ev.enabled ? 'live' : 'backdrop');
              if (ev.enabled) setBackdropSrc(null);
              break;
            case 'stagemode':
              setSceneMode('live');
              break;
            case 'sprite': {
              setSceneMode('live');
              const id = ev.targetId || 'actor';
              const { subcmd, params = [], args = {} } = ev;
              if ((subcmd === 'path' || subcmd === 'spline') && params.length > 0) {
                const pts = parseWaypointTokens(params);
                if (pts.length > 0) {
                  const ease = args.ease || 'smoothstep';
                  const dur = Math.max(150, Number(args.duration) || 1200);
                  setActorPaths(prev => ({
                    ...prev,
                    [id]: { waypoints: pts, ease, duration: dur },
                  }));
                  const steps = Math.max(4, Math.round(dur / 40));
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
                        anim: 'walk',
                        visible: true,
                      };
                      const dx = pt.x - (cur.mapX ?? pt.x);
                      const dy = pt.y - (cur.mapY ?? pt.y);
                      const facing =
                        Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 1e-3
                          ? dx > 0
                            ? 'E'
                            : 'W'
                          : Math.abs(dy) > 1e-3
                            ? dy > 0
                              ? 'S'
                              : 'N'
                            : cur.facing;
                      return {
                        ...prev,
                        [id]: {
                          ...cur,
                          x: projected.x,
                          y: projected.y,
                          mapX: pt.x,
                          mapY: pt.y,
                          facing,
                          anim: s === steps ? 'idle' : 'walk',
                        },
                      };
                    });
                    await waitMs(Math.round(dur / steps));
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
                if (
                  (subcmd === 'walk' || subcmd === 'move' || subcmd === 'teleport') &&
                  params.length >= 2
                ) {
                  const mx = Number(params[0]);
                  const my = Number(params[1]);
                  const projected = projectMapCoordsToStage(mx, my, mapWidth, mapHeight);
                  next.x = projected.x;
                  next.y = projected.y;
                  if (Number.isFinite(mx)) next.mapX = mx;
                  if (Number.isFinite(my)) next.mapY = my;
                  next.anim = subcmd === 'walk' ? 'walk' : 'idle';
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
              await waitMs(Number(ev.options?.duration) || 450);
              setZoneBanner(null);
              break;
            }
            case 'camera':
              applyStageCamera(ev.subcmd, ev.params, ev.args);
              break;
            case 'vfx':
              spawnPreviewVfx({
                preset: ev.preset || 'spark',
                x: ev.x,
                y: ev.y,
                z: ev.z,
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
              const projected =
                ev.x !== undefined && ev.y !== undefined
                  ? projectMapCoordsToStage(ev.x, ev.y, mapWidth, mapHeight)
                  : { x: 50, y: 30 };
              setDamagePopups(prev => [
                ...prev,
                { id: popupId, x: projected.x, y: projected.y, amount, kind, color },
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
            case 'effect': {
              const sub = String(ev.subcmd || '').toLowerCase();
              if (sub === 'flash') {
                const dur = Number(ev.params?.[0] ?? ev.args?.duration ?? 200);
                const color = ev.args?.color || '#ffffff';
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
      const exporter = new DeterministicFrameExporter(outCanvas, {
        width,
        height,
        fps: targetFps,
        bitrate: 4_500_000,
        format,
      });

      let rafId = null;
      let frameCount = 0;
      const drawCompositeFrame = () => {
        renderWebGLStageRef.current?.();
        outCtx.fillStyle = '#0a0a12';
        outCtx.fillRect(0, 0, width, height);

        const snap = exportStateRef.current;

        // 1. Backdrop OR Live 2.5HD WebGL2 stage
        if (snap.backdropSrc) {
          const bgImg = getCachedImageElement(snap.backdropSrc);
          if (bgImg) {
            outCtx.drawImage(bgImg, 0, 0, width, height);
          }
        } else if (webglStageCanvasRef.current?.width > 0) {
          const framed = drawAspectFrame(webglStageCanvasRef.current, aspect, { fit });
          if (framed) outCtx.drawImage(framed, 0, 0, width, height);
        }

        // 2. Live actor sprites
        if (snap.sceneMode === 'live' && !snap.backdropSrc) {
          for (const actor of Object.values(snap.liveActors || {})) {
            if (actor.visible === false) continue;
            const ax = (actor.x / 100) * width;
            const ay = (actor.y / 100) * height;
            const sprUrl = snap.actorSprites?.[actor.id];
            const sprImg = sprUrl ? getCachedImageElement(sprUrl) : null;
            if (sprImg) {
              const sw = Math.round(height * 0.14);
              const sh = Math.round(sw * (sprImg.naturalHeight / Math.max(1, sprImg.naturalWidth)));
              outCtx.imageSmoothingEnabled = false;
              outCtx.drawImage(sprImg, ax - sw / 2, ay - sh, sw, sh);
            } else {
              outCtx.fillStyle = 'rgba(56, 189, 248, 0.85)';
              outCtx.beginPath();
              outCtx.arc(ax, ay, 14, 0, Math.PI * 2);
              outCtx.fill();
            }
          }
        }

        // 3. Pixel VFX canvas layer
        if (vfxCanvasRef.current && vfxCanvasRef.current.width > 0) {
          outCtx.drawImage(vfxCanvasRef.current, 0, 0, width, height);
        }

        // 4. Screen flash / transition overlay
        if (snap.screenFlash) {
          outCtx.save();
          outCtx.globalAlpha = snap.screenFlash.opacity ?? 0.75;
          outCtx.fillStyle = snap.screenFlash.color || '#ffffff';
          outCtx.fillRect(0, 0, width, height);
          outCtx.restore();
        }

        // 5. Cut-in or Portrait
        if (snap.cutinVisible && snap.cutinSrc) {
          const ciImg = getCachedImageElement(snap.cutinSrc);
          if (ciImg) {
            const cw = Math.round(width * 0.52);
            const ch = Math.round(height * 0.52);
            outCtx.drawImage(ciImg, (width - cw) / 2, Math.round(height * 0.08), cw, ch);
          }
        } else if (snap.portraitVisible && snap.portraitSrc) {
          const pImg = getCachedImageElement(snap.portraitSrc);
          if (pImg) {
            const ps = Math.round(height * 0.24);
            outCtx.drawImage(pImg, 36, height - Math.round(height * 0.22) - ps - 32, ps, ps);
          }
        }

        // 6. Dialogue HUD (directly from React state refs, zero DOM scraping)
        if (snap.dialogueText && snap.dialogueText !== '(press Play)') {
          const barH = Math.round(height * 0.22);
          const barY = height - barH - 24;
          outCtx.fillStyle = 'rgba(10, 12, 22, 0.88)';
          outCtx.fillRect(32, barY, width - 64, barH);
          outCtx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
          outCtx.lineWidth = 2;
          outCtx.strokeRect(32, barY, width - 64, barH);
          if (snap.speaker && snap.speaker !== '—') {
            outCtx.fillStyle = '#f5b841';
            outCtx.font = `bold ${Math.round(height * 0.032)}px system-ui, sans-serif`;
            outCtx.fillText(snap.speaker, 52, barY + Math.round(barH * 0.34));
          }
          outCtx.fillStyle = '#f0f0f5';
          outCtx.font = `${Math.round(height * 0.03)}px system-ui, sans-serif`;
          outCtx.fillText(snap.dialogueText.slice(0, 110), 52, barY + Math.round(barH * 0.72));
        }

        exporter.captureFrame();
        frameCount += 1;
        rafId = requestAnimationFrame(drawCompositeFrame);
      };

      try {
        exporter.start();
        exportContextRef.current = {
          stopRecording: () => {
            if (rafId) cancelAnimationFrame(rafId);
            exporter.cancel();
          },
        };
        drawCompositeFrame();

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
      exportContextRef.current = null;
      setIsExporting(false);

      const blob = result?.blob;
      const exportExt = result?.format || 'mp4';
      if (blob) {
        downloadBlob(blob, `cutscene-export-${Date.now()}.${exportExt}`, { revokeMs: 60000 });
      }
      onExportProgress?.({
        status: 'complete',
        progress: 100,
        message: `Export complete! ${frameCount} frames (${result?.mode || 'webcodecs'})`,
      });

      return {
        success: Boolean(blob),
        frames: frameCount,
        duration: frameCount / targetFps,
        size: blob?.size || 0,
        format: exportExt,
        mode: result?.mode || 'webcodecs',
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

    const composedX = baseCamera.x + shakeOffset.x;
    const composedY = baseCamera.y + shakeOffset.y;
    const composedScale = baseCamera.scale;
    const composedRotate = baseCamera.rotate + shakeOffset.rotate;
    const isShaking = shakeOffset.x !== 0 || shakeOffset.y !== 0 || shakeOffset.rotate !== 0;
    const postFxStyle = buildStagePostFxStyle(liveAtmosphere, livePostProcessing);
    const hasWebGLMap = sceneMode === 'live' && !backdropSrc && liveMapData?.cells?.length > 0;

    return (
      <div ref={stageRef} data-cutscene-stage="true" className="cutscene-player__stage">
        {/* Inner scene viewport (WebGL handles its own camera in live map mode; CSS transform drives backdrop/fallback mode) */}
        <div
          data-scene-viewport="true"
          className={`cutscene-player__viewport${isShaking ? ' is-shaking' : ''}`}
          style={{
            ...(hasWebGLMap
              ? {}
              : {
                  transform: `translate(${composedX}px, ${composedY}px) scale(${composedScale}) rotate(${composedRotate}deg)`,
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
            <div aria-label="In-context 3D map backdrop" className="cutscene-player__map-backdrop">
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
          {sceneMode === 'live' && !backdropSrc && Object.keys(liveActors).length > 0 && (
            <div className="cutscene-player__actors-layer">
              {Object.values(liveActors)
                .filter(a => a.visible !== false)
                .map(actor => {
                  const spriteUrl = actorSprites[actor.id];
                  const isFlipped = actor.facing === 'W';
                  const isWalking = actor.anim === 'walk';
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
                          <img
                            src={spriteUrl}
                            alt={actor.id}
                            className={`cutscene-player__sprite-img${isFlipped ? ' is-flipped' : ''}`}
                          />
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

          {/* Transition overlay */}
          {transitionOverlay && (
            <div
              className={`cutscene-player__transition-overlay cutscene-player__transition-overlay--${transitionOverlay.effect}`}
              aria-hidden="true"
              style={{ transitionDuration: `${transitionOverlay.duration || 300}ms` }}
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
              {damagePopups.map(dp => (
                <div
                  key={dp.id}
                  className="cutscene-player__damage-popup"
                  style={{
                    left: `${dp.x || 50}%`,
                    top: `${dp.y || 30}%`,
                    color: dp.color || '#ffffff',
                  }}
                >
                  {dp.amount}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Interactive Director Gizmo Overlay (Actor Drag, Spline Paths, Camera Rails, Live FX) */}
        <CutsceneStageOverlay
          sceneMode={sceneMode}
          playing={playing}
          mapWidth={mapWidth}
          mapHeight={mapHeight}
          actors={liveActors}
          actorPaths={actorPaths}
          cameraRail={cameraRail}
          atmosphere={liveAtmosphere}
          postProcessing={livePostProcessing}
          lightsCount={(liveMapData?.lights?.length || 0) + (liveLights?.length || 0)}
          onInsertDirective={onInsertDirective}
          onMoveActor={handleMoveActor}
        />

        <CutsceneHudOverlay
          portraitVisible={portraitVisible}
          portraitSrc={portraitSrc}
          currentExpression={currentExpression}
          cutinVisible={cutinVisible}
          cutinSrc={cutinSrc}
          sceneMode={sceneMode}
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
