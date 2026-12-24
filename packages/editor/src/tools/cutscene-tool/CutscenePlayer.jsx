import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import './CutscenePlayer.css';
import { useCutsceneStageState } from './useCutsceneStageState.js';
import { useCutsceneWebGLStage } from './useCutsceneWebGLStage.js';
import { useCutsceneActorSprites } from './useCutsceneActorSprites.js';
import { useCutscenePlaybackController } from './useCutscenePlaybackController.js';
import { useCutsceneDirectorActions } from './useCutsceneDirectorActions.js';
import CutsceneHudOverlay from './CutsceneHudOverlay.jsx';
import CutsceneStageOverlay from './CutsceneStageOverlay.jsx';
import CutsceneStageViewport from './CutsceneStageViewport.jsx';
import { buildStagePostFxStyle } from './cutsceneStageCompositor.js';
import { startCutsceneVfxOverlayLoop } from './cutsceneVfxCanvasRenderer.js';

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
      exportAspect = 'free',
      vfxFiles = [],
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

    const charSpriteMapRef = useRef({});
    const stageRef = useRef(null);
    const webglStageCanvasRef = useRef(null);
    const webglRendererRef = useRef(null);
    const renderWebGLStageRef = useRef(null);
    const vfxCanvasRef = useRef(null);
    const baseCameraRef = useRef(baseCamera);
    baseCameraRef.current = baseCamera;
    const liveActorsRef = useRef(liveActors);
    liveActorsRef.current = liveActors;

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

    const {
      scheduleTimer,
      resolveEditorAsset,
      spawnPreviewVfx,
      scrubToEvent,
      runAnimatedTransition,
      internalPlay,
      internalStop,
      internalSkip,
      internalExport,
    } = useCutscenePlaybackController({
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
      charSpriteMapRef,
      stageRef,
      webglStageCanvasRef,
      webglRendererRef,
      renderWebGLStageRef,
      vfxCanvasRef,
      baseCameraRef,
      liveActorsRef,
      exportStateRef,
    });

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

    const composedX = baseCamera.x + shakeOffset.x;
    const composedY = baseCamera.y + shakeOffset.y;
    const composedScale = baseCamera.scale;
    const composedRoll = (baseCamera.roll ?? baseCamera.rotate ?? 0) + shakeOffset.rotate;
    const isShaking = shakeOffset.x !== 0 || shakeOffset.y !== 0 || shakeOffset.rotate !== 0;
    const postFxStyle = buildStagePostFxStyle(liveAtmosphere, livePostProcessing);
    const hasWebGLMap = sceneMode === 'live' && !backdropSrc && liveMapData?.cells?.length > 0;

    const {
      handleMoveActor,
      handleResetCamera,
      handlePreviewActorAction,
      projectWorldPoint3D,
      unprojectStagePoint3D,
    } = useCutsceneDirectorActions({
      hasWebGLMap,
      liveMapData,
      mapWidth,
      mapHeight,
      liveCameraBundle,
      webglStageCanvasRef,
      onInsertDirective,
      setLiveActors,
      setLiveBubbles,
      setBaseCamera,
      scheduleTimer,
    });

    return (
      <div ref={stageRef} data-cutscene-stage="true" className="cutscene-player__stage">
        <CutsceneStageViewport
          hasWebGLMap={hasWebGLMap}
          composedX={composedX}
          composedY={composedY}
          composedScale={composedScale}
          composedRoll={composedRoll}
          isShaking={isShaking}
          postFxStyle={postFxStyle}
          backdropSrc={backdropSrc}
          backdropOptions={backdropOptions}
          sceneMode={sceneMode}
          liveMapData={liveMapData}
          liveMapName={liveMapName}
          webglStageCanvasRef={webglStageCanvasRef}
          liveBubbles={liveBubbles}
          liveActors={liveActors}
          actorSprites={actorSprites}
          mapWidth={mapWidth}
          mapHeight={mapHeight}
          projectWorldPoint3D={projectWorldPoint3D}
          livePostProcessing={livePostProcessing}
          liveAtmosphere={liveAtmosphere}
          screenFlash={screenFlash}
          transitionOverlay={transitionOverlay}
          vfxCanvasRef={vfxCanvasRef}
          damagePopups={damagePopups}
        />

        {/* Interactive Director Gizmo Overlay (Diorama/Game View Switch, 3D Camera Frustum, Quick Camera, Sprite, VFX & Transition Controls, Actor Drag, Splines) */}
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
          onPreviewVfx={params => spawnPreviewVfx(params)}
          onPreviewActorAction={handlePreviewActorAction}
          vfxFiles={vfxFiles}
          viewportFrame={exportAspect}
          showSafeZones={showSafeZones}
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
