/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Studio – Cutscene Scrub Controller
 * ---------------------------------------------------------------
 * Applies evaluated cutscene state at an arbitrary timeline index
 * during interactive scrubbing in CutscenePlayer.
 */

import {
  evaluateCutsceneStateAt,
  evaluateOpeningCutsceneState,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import { hasPixelVfx } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import { buildMapSeedActors, buildDefaultMapCamera } from './cutscenePlayerHelpers.js';

/**
 * Scrubs the CutscenePlayer stage to `targetIdx` and hydrates all visual layers.
 * @param {number} targetIdx
 * @param {object} ctx
 */
export function applyCutsceneScrub(targetIdx, ctx) {
  const {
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
  } = ctx;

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
