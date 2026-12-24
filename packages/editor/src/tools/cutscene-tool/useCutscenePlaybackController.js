import { useEffect, useRef } from 'react';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  evaluateOpeningCutsceneState,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import PxcPlayer from 'pixospritz-core/engine/core/cutscene/PxcPlayer.js';
import { applyCutsceneScrub } from './cutsceneScrubController.js';
import {
  spawnCutscenePreviewVfx,
  promptCutsceneChoice,
  waitForCutsceneStageInput,
  animateCutsceneTransition,
} from './cutsceneInteractionHelpers.js';
import {
  resolveCutsceneEditorAsset,
  createCutscenePreviewEngine,
} from './cutsceneAssetResolver.js';
import { runCutsceneVideoExport } from './cutsceneExportController.js';
import { buildCutsceneStageCallbacks } from './cutsceneStageCallbacks.js';
import { applyCutsceneStageCamera } from './cutsceneCameraController.js';
import { buildMapSeedActors, buildDefaultMapCamera } from './cutscenePlayerHelpers.js';

/**
 * Manages cutscene script parsing, playback/scrub/export orchestration,
 * timer/audio/resource cleanup, and stage callback wiring for `CutscenePlayer`.
 *
 * @param {object} params
 * @returns {object} Playback, scrub, transition, VFX, and export handlers.
 */
export function useCutscenePlaybackController({
  scriptText,
  documentPath,
  speed,
  autoAdvance,
  onPlayStart,
  onPlayStop,
  assetLoader,
  onExportProgress,
  liveMapData,
  liveMapName,
  stageDimensions,
  documentAssetRevision,
  onActiveEventChange,
  onSwitchZone,
  mapWidth,
  mapHeight,
  // Stage state & setters
  events,
  setEvents,
  backdropSrc,
  setBackdropSrc,
  setBackdropOptions,
  setPortraitSrc,
  setCutinSrc,
  speaker,
  setSpeaker,
  setDialogueText,
  playing,
  setPlaying,
  setCutinVisible,
  setPortraitVisible,
  setCastSlots,
  setCurrentExpression,
  setActiveSubtitle,
  setActiveVoice,
  setLipSyncLevel,
  sceneMode,
  setSceneMode,
  setLiveActors,
  setActorSprites,
  setActorPaths,
  setCameraRail,
  setLiveBubbles,
  scrubIndex,
  setScrubIndex,
  setPendingChoice,
  setZoneBanner,
  setIsExporting,
  setBaseCamera,
  setShakeOffset,
  setLiveAtmosphere,
  setLivePostProcessing,
  setLiveLights,
  setScreenFlash,
  setTransitionOverlay,
  setActiveVfxList,
  setDamagePopups,
  // Shared stage refs
  charSpriteMapRef,
  stageRef,
  webglStageCanvasRef,
  webglRendererRef,
  renderWebGLStageRef,
  vfxCanvasRef,
  baseCameraRef,
  liveActorsRef,
  exportStateRef,
}) {
  const playerRef = useRef(null);
  const stopFlag = useRef(false);
  const initialZoneRef = useRef(liveMapName || null);
  const resourceCache = useRef({});
  const imageObjCacheRef = useRef(new Map());
  const exportContextRef = useRef(null);
  const waitInputCleanupRef = useRef(null);
  const pendingTimersRef = useRef(new Set());
  const shakeIntervalRef = useRef(null);
  const live3dOrbitIntervalRef = useRef(null);
  const cameraAnimGenRef = useRef(0);
  const nextIdRef = useRef(1);
  const previewFlagsRef = useRef(new Map());
  const previewAudioRef = useRef({ bgm: null, bgmAudio: null, sfxAudios: new Set() });
  const exportAudioBusRef = useRef(null);
  const lipSyncIntervalRef = useRef(null);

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
          explicitMode || (!hasBackdropCmd && liveMapData?.cells?.length > 0 ? 'live' : 'backdrop');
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

  function resetDisplay(initialMode = 'backdrop') {
    setBackdropSrc(null);
    setBackdropOptions(null);
    setPortraitSrc(null);
    setCutinSrc(null);
    setSpeaker('');
    setDialogueText('');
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

  function resolveEditorAsset(path, isBackdrop = false, { allowPlaceholder = true } = {}) {
    return resolveCutsceneEditorAsset({
      path,
      isBackdrop,
      allowPlaceholder,
      assetLoader,
      cache: resourceCache.current,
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
        live3dOrbitIntervalRef,
        stopFlag,
        cameraAnimGenRef,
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
    const player = new PxcPlayer(previewEngine, buildStageCallbacks({ forExport, onStepProgress }));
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
    cameraAnimGenRef.current += 1;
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

  return {
    scheduleTimer,
    resolveEditorAsset,
    spawnPreviewVfx,
    scrubToEvent,
    runAnimatedTransition,
    internalPlay,
    internalStop,
    internalSkip,
    internalExport,
  };
}
