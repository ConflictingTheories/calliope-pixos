import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  evaluateOpeningCutsceneState,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';

import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';
import {
  projectWorldToScreenPercent,
  screenToCell,
  getEffectiveCellTopZ,
} from 'pixospritz-core/engine/core/render/UnifiedWebGLRenderer.js';
import './CutscenePlayer.css';
import { useCutsceneStageState } from './useCutsceneStageState.js';
import { useCutsceneWebGLStage } from './useCutsceneWebGLStage.js';
import { useCutsceneActorSprites } from './useCutsceneActorSprites.js';
import { applyCutsceneScrub } from './cutsceneScrubController.js';
import {
  spawnCutscenePreviewVfx,
  promptCutsceneChoice,
  waitForCutsceneStageInput,
  animateCutsceneTransition,
} from './cutsceneInteractionHelpers.js';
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
import { buildTransitionOverlayStyle } from './model/transitionPreviewStyle.js';
import { buildMapSeedActors, buildDefaultMapCamera } from './cutscenePlayerHelpers.js';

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
    const {
      events,
      setEvents,
      portraitSrc,
      setPortraitSrc,
      cutinSrc,
      setCutinSrc,
      backdropSrc,
      setBackdropSrc,
      backdropOptions,
      setBackdropOptions,
      speaker,
      setSpeaker,
      dialogueText,
      setDialogueText,
      playing,
      setPlaying,
      cutinVisible,
      setCutinVisible,
      portraitVisible,
      setPortraitVisible,
      castSlots,
      setCastSlots,
      currentExpression,
      setCurrentExpression,
      activeSubtitle,
      setActiveSubtitle,
      activeVoice,
      setActiveVoice,
      lipSyncLevel,
      setLipSyncLevel,
      sceneMode,
      setSceneMode,
    } = useCutsceneStageState();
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

    const {
      resolvedDioramaCamera,
      effectivePerspective,
      cutsceneCameraBundle,
      liveCameraBundle,
      projectedCameraFrustum,
    } = useCutsceneWebGLStage({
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
    });

    useCutsceneActorSprites({
      liveActors,
      liveMapData,
      actorSprites,
      setActorSprites,
      charSpriteMapRef,
      assetLoader,
      resolveEditorAsset,
    });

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

    function spawnPreviewVfx(params) {
      return spawnCutscenePreviewVfx(params, {
        assetLoader,
        stopFlag,
        playing,
        nextIdRef,
        liveActorsRef,
        mapWidth,
        mapHeight,
        setActiveVfxList,
        scheduleTimer,
      });
    }

    function scrubToEvent(targetIdx) {
      return applyCutsceneScrub(targetIdx, {
        events,
        internalStop,
        setScrubIndex,
        onActiveEventChange,
        mapWidth,
        mapHeight,
        onSwitchZone,
        initialZoneRef,
        liveMapName,
        liveMapData,
        setSceneMode,
        setLiveActors,
        setActorPaths,
        setCameraRail,
        setLiveBubbles,
        setBaseCamera,
        setShakeOffset,
        setLiveAtmosphere,
        setLivePostProcessing,
        setLiveLights,
        setCurrentExpression,
        setActiveSubtitle,
        setActiveVoice,
        setLipSyncLevel,
        setSpeaker,
        setDialogueText,
        setZoneBanner,
        setBackdropOptions,
        resolveEditorAsset,
        setCastSlots,
        setPendingChoice,
        setActiveVfxList,
        nextIdRef,
        setBackdropSrc,
        setPortraitVisible,
        setCutinVisible,
        setCutinSrc,
        setPortraitSrc,
      });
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
      return promptCutsceneChoice(options, { setPendingChoice, waitInputCleanupRef });
    }

    function waitStageInput() {
      return waitForCutsceneStageInput({ stopFlag, stageRef, waitInputCleanupRef });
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

    function runAnimatedTransition(
      effect = 'fade',
      direction = 'out',
      durationMs = 450,
      { onMidpoint = null } = {}
    ) {
      return animateCutsceneTransition(
        { effect, direction, durationMs, onMidpoint },
        { stopFlag, playing, setTransitionOverlay, waitMs }
      );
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
