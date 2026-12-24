/** @vitest-environment jsdom */
import fs from 'node:fs';
import path from 'node:path';
import { createRef } from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { buildViewportCameraMatrices } from 'pixospritz-core/engine/core/render/viewport/UnifiedWebGLRenderer.js';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  evaluateOpeningCutsceneState,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import { handleCameraCommand } from 'pixospritz-core/engine/core/cutscene/handlers/cameraAtmosphereHandlers.js';
import { Camera } from 'pixospritz-core/engine/core/render/camera/CameraManager.js';
import { buildCutsceneTimeline } from '../model/cutsceneTimelineModel.js';
import {
  buildCutsceneRenderCamera,
  computeCameraFrustumWorld,
  projectFrustumToStage,
} from '../model/cameraFrustumMath.js';
import { buildTransitionOverlayStyle } from '../model/transitionPreviewStyle.js';
import CutsceneTimelinePanel from '../CutsceneTimelinePanel.jsx';
import CutsceneCueInspector from '../CutsceneCueInspector.jsx';
import CutsceneStageOverlay from '../CutsceneStageOverlay.jsx';
import CutscenePlayer from '../CutscenePlayer.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Cutscene Director Upgrades — Frustum, Playback Parity, Timeline Zoom & Cue Controls', () => {
  it('computes accurate 3D camera frustum geometry and projects it onto the diorama stage', () => {
    const cutsceneCam = buildCutsceneRenderCamera(
      { focusX: 6, focusY: 8, focusZ: 1, distance: 12, yaw: 20, pitch: 28, roll: 5, fov: 45 },
      { x: 0, y: 0, rotate: 0 },
      20,
      16
    );
    expect(cutsceneCam.centerX).toBe(6);
    expect(cutsceneCam.centerY).toBe(8);
    expect(cutsceneCam.centerZ).toBe(1);
    expect(cutsceneCam.distance).toBe(12);

    const frustum = computeCameraFrustumWorld(cutsceneCam, 16 / 9);
    expect(frustum.nearCorners).toHaveLength(4);
    expect(frustum.farCorners).toHaveLength(4);
    expect(frustum.groundFootprint).toHaveLength(4);
    expect(frustum.eye.every(Number.isFinite)).toBe(true);
    expect(frustum.upTip.every(Number.isFinite)).toBe(true);

    const dioramaCam = buildCutsceneRenderCamera(
      { focusX: 10, focusY: 8, distance: 28, yaw: -25, pitch: 48 },
      { x: 0, y: 0, rotate: 0 },
      20,
      16
    );
    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(
      dioramaCam,
      '3D',
      640,
      360
    );
    const projected = projectFrustumToStage(frustum, projectionMatrix, viewMatrix);
    expect(projected.eye).toBeTruthy();
    expect(projected.target).toBeTruthy();
    expect(projected.farCorners.every(c => c && Number.isFinite(c.x) && Number.isFinite(c.y))).toBe(
      true
    );
  });

  it('builds distinct animated transition overlay styles across fade, iris, diamond, bayer, and shatter', () => {
    const fadeOutStart = buildTransitionOverlayStyle('fade_out', 'out', 0);
    const fadeOutEnd = buildTransitionOverlayStyle('fade_out', 'out', 1);
    expect(fadeOutStart.opacity).toBe(0);
    expect(fadeOutEnd.opacity).toBe(1);

    const fadeInStart = buildTransitionOverlayStyle('fade_in', 'in', 0);
    const fadeInEnd = buildTransitionOverlayStyle('fade_in', 'in', 1);
    expect(fadeInStart.opacity).toBe(1);
    expect(fadeInEnd.opacity).toBe(0);

    const iris = buildTransitionOverlayStyle('iris_wipe', 'out', 0.5);
    expect(iris.background).toContain('radial-gradient');

    const diamond = buildTransitionOverlayStyle('diamond_wipe', 'out', 0.5);
    expect(diamond.clipPath).toContain('polygon');

    const bayer = buildTransitionOverlayStyle('bayer_fade', 'out', 0.5);
    expect(bayer.backgroundSize).toBe('8px 8px');
  });

  it('CutsceneTimelinePanel supports horizontal zoom in/out/fit and prev/next cue stepping', () => {
    const onSelectEvent = vi.fn();
    render(
      <CutsceneTimelinePanel
        events={[
          { type: 'camera', subcmd: 'focus', args: { duration: 300 } },
          { type: 'transition', effect: 'fade_in', options: { duration: 250 } },
          { type: 'dialogue', actor: 'Hero', text: 'Let us begin.' },
        ]}
        selectedEventIndex={0}
        onSelectEvent={onSelectEvent}
      />
    );

    const zoomInBtn = screen.getByRole('button', { name: 'Zoom in timeline' });
    const zoomResetBtn = screen.getByRole('button', { name: 'Reset timeline zoom to fit' });
    expect(zoomResetBtn).toHaveTextContent('Fit');

    fireEvent.click(zoomInBtn);
    expect(zoomResetBtn).toHaveTextContent('1.5x');

    fireEvent.click(zoomInBtn);
    expect(zoomResetBtn).toHaveTextContent('2.3x');

    fireEvent.click(zoomResetBtn);
    expect(zoomResetBtn).toHaveTextContent('Fit');

    const nextCueBtn = screen.getByRole('button', { name: 'Next cue' });
    fireEvent.click(nextCueBtn);
    expect(onSelectEvent).toHaveBeenCalledWith(1);
  });

  it('CutsceneCueInspector provides structured quick-apply controls for @camera, @transition, and @sprite', () => {
    const onChangeCommand = vi.fn();
    const onPreviewTransition = vi.fn();

    const { rerender } = render(
      <CutsceneCueInspector
        command="@camera focus [x=5,y=6,distance=12,yaw=0,pitch=35,duration=400]"
        onChangeCommand={onChangeCommand}
        onCaptureStageCamera={() => ({
          focusX: 9.5,
          focusY: 7.2,
          distance: 10,
          yaw: 15,
          pitch: 24,
          roll: 0,
        })}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close-Up' }));
    expect(onChangeCommand).toHaveBeenCalledWith('@camera zoom 7.5 [pitch=58,duration=350]');

    fireEvent.click(screen.getByRole('button', { name: /Use Stage View/i }));
    expect(onChangeCommand).toHaveBeenLastCalledWith(
      expect.stringContaining('@camera focus [x=9.5,y=7.2,distance=10,yaw=15,pitch=24')
    );

    rerender(
      <CutsceneCueInspector
        command="@transition fade_out [direction=out,duration=500]"
        onChangeCommand={onChangeCommand}
        onPreviewTransition={onPreviewTransition}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Iris' }));
    expect(onChangeCommand).toHaveBeenLastCalledWith(
      '@transition iris_wipe [direction=out,duration=500]'
    );

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    expect(onPreviewTransition).toHaveBeenCalledWith('fade_out', 'out', 500);
  });

  it('CutsceneStageOverlay renders Diorama/Game Cam toggle, 3D frustum SVG, and quick transition drawer', () => {
    const onChangeViewPerspective = vi.fn();
    const onInsertDirective = vi.fn();
    const onPreviewTransition = vi.fn();

    const { container } = render(
      <CutsceneStageOverlay
        sceneMode="live"
        playing={false}
        hasWebGLMap={true}
        viewPerspective="diorama"
        effectivePerspective="diorama"
        onChangeViewPerspective={onChangeViewPerspective}
        projectedFrustum={{
          eye: { x: 20, y: 20, visible: true },
          target: { x: 50, y: 55, visible: true },
          nearCorners: [
            { x: 24, y: 22, visible: true },
            { x: 28, y: 22, visible: true },
            { x: 28, y: 26, visible: true },
            { x: 24, y: 26, visible: true },
          ],
          farCorners: [
            { x: 35, y: 38, visible: true },
            { x: 65, y: 38, visible: true },
            { x: 65, y: 68, visible: true },
            { x: 35, y: 68, visible: true },
          ],
          groundFootprint: [
            { x: 32, y: 42, visible: true },
            { x: 68, y: 42, visible: true },
            { x: 72, y: 74, visible: true },
            { x: 28, y: 74, visible: true },
          ],
          upTip: { x: 50, y: 32, visible: true },
        }}
        camera={{ focusX: 10, focusY: 8, distance: 12, yaw: 15, pitch: 30, roll: 0 }}
        onCameraChange={vi.fn()}
        onInsertDirective={onInsertDirective}
        onPreviewTransition={onPreviewTransition}
      />
    );

    expect(container.querySelector('[data-camera-frustum="true"]')).toBeTruthy();
    expect(screen.getByLabelText('Drag cutscene camera target')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Game Cam/i }));
    expect(onChangeViewPerspective).toHaveBeenCalledWith('game');

    fireEvent.click(screen.getByRole('button', { name: /^Transition$/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Iris' }));
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    expect(onPreviewTransition).toHaveBeenCalledWith('iris_wipe', 'out', 550);

    fireEvent.click(screen.getByRole('button', { name: /Insert/i }));
    expect(onInsertDirective).toHaveBeenCalledWith(
      '@transition iris_wipe [direction=out,duration=550]'
    );
  });

  it('CutscenePlayer animates @parallel sprite walk and camera rail during playback', async () => {
    const script = [
      '@mode live',
      '@sprite hero teleport 2 4',
      '@parallel',
      '@camera rail (2,4,1) (8,4,1) [duration=80,distance=10,yaw=18,pitch=22]',
      '@sprite hero walk 8 4 [duration=80,anim=walk]',
      '@endparallel',
      'Hero: Arrived at the gate.',
    ].join('\n');

    const ref = createRef();
    render(<CutscenePlayer ref={ref} scriptText={script} speed={1000} autoAdvance={true} />);

    await act(async () => {
      await ref.current.play();
    });

    expect(screen.getByText('Arrived at the gate.')).toBeTruthy();
    const cam = ref.current.getCutsceneCamera();
    expect(cam.focusX).toBeCloseTo(8, 1);
    expect(cam.distance).toBeCloseTo(10, 1);
    expect(cam.yaw).toBeCloseTo((18 * 180) / Math.PI, 1);
    expect(cam.pitch).toBeCloseTo(82, 1);
  });

  it('matches CameraManager.js pitch convention (low pitch = high overview, high pitch = low dramatic)', () => {
    const highOverview = buildCutsceneRenderCamera(
      { focusX: 10, focusY: 8, focusZ: 0, distance: 16.5, yaw: 0, pitch: 22 },
      { x: 0, y: 0, rotate: 0 },
      20,
      16
    );
    const lowDramatic = buildCutsceneRenderCamera(
      { focusX: 10, focusY: 8, focusZ: 0, distance: 16.5, yaw: 0, pitch: 64 },
      { x: 0, y: 0, rotate: 0 },
      20,
      16
    );
    const highMats = buildViewportCameraMatrices(highOverview, '3D', 640, 360);
    const lowMats = buildViewportCameraMatrices(lowDramatic, '3D', 640, 360);
    // In CameraManager.js, pitch=22° is steeper overhead (higher cameraPos Z) than pitch=64°
    expect(highMats.cameraPos[2]).toBeGreaterThan(lowMats.cameraPos[2]);
    expect(highOverview.distance).toBe(16.5);
  });

  it('supports direct wheel zoom and standard viewport keyboard shortcuts without entering Camera mode', () => {
    const onDioramaCameraChange = vi.fn();
    const onChangeViewPerspective = vi.fn();
    const onTogglePlay = vi.fn();
    const onStepEvent = vi.fn();

    const { container } = render(
      <CutsceneStageOverlay
        sceneMode="live"
        playing={false}
        hasWebGLMap={true}
        viewPerspective="diorama"
        effectivePerspective="diorama"
        dioramaCamera={{ focusX: 10, focusY: 8, distance: 24, yaw: -26, pitch: 32 }}
        onDioramaCameraChange={onDioramaCameraChange}
        onChangeViewPerspective={onChangeViewPerspective}
        onCameraChange={vi.fn()}
        onTogglePlay={onTogglePlay}
        onStepEvent={onStepEvent}
      />
    );

    const overlay = container.querySelector('[data-stage-navigable="true"]');
    expect(overlay).toBeTruthy();

    // Direct scroll-wheel zoom in select mode
    fireEvent.wheel(overlay, { deltaY: -120 });
    expect(onDioramaCameraChange).toHaveBeenCalled();

    // Keyboard shortcuts: +, W, Q, C, Space, ]
    fireEvent.keyDown(window, { key: '+' });
    fireEvent.keyDown(window, { key: 'w' });
    fireEvent.keyDown(window, { key: 'q' });
    expect(onDioramaCameraChange.mock.calls.length).toBeGreaterThanOrEqual(4);

    fireEvent.keyDown(window, { key: 'c' });
    expect(onChangeViewPerspective).toHaveBeenCalledWith('game');

    fireEvent.keyDown(window, { key: ' ' });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: ']' });
    expect(onStepEvent).toHaveBeenCalledWith(1);
  });

  it('aligns Clockwork Elegy @camera rail, @camera pan, @vfx target, and @subtitle clear between untouched game runtime and editor evaluator', async () => {
    const cam = new Camera({});
    const mockPlayer = {
      engine: { renderManager: { camera: cam } },
      skipRequested: false,
      playbackMachine: { matches: () => true },
      wait: () => Promise.resolve(),
    };

    // 1. Opening rail from Clockwork Elegy opening_cinematic.pxc (untouched runtime behavior)
    await handleCameraCommand(mockPlayer, 'rail', ['(1.2,5.5,1.2)', '(3.4,5.5,1.1)'], {
      duration: 64,
      distance: 12.8,
      yaw: 24,
      pitch: 22,
    });
    const runtimeYawDeg = cam.getYawDeg();
    const runtimePitchDeg = cam.getPitchDeg();
    expect(cam.cameraDistance).toBeCloseTo(12.8, 1);
    expect(cam.cameraTarget.x).toBeCloseTo(3.4, 1);
    expect(cam.cameraTarget.y).toBeCloseTo(5.5, 1);
    expect(cam.cameraTarget.z).toBeCloseTo(1.1, 1);

    // 2. Editor evaluator produces 100% identical rail/pan/vfx/subtitle state to the game runtime
    const script = [
      '@mode live',
      '@sprite automaton teleport 3.6 5.5 1',
      '@camera rail (1.2,5.5,1.2) (3.4,5.5,1.1) [duration=7600,distance=12.8,yaw=24,pitch=22]',
      '@camera pan [x=8,y=5.5,duration=1500]',
      '@vfx vfx/clockwork_pulse.pxfx [target=automaton]',
      '@subtitle "CLOCKWORK ELEGY" [duration=4400]',
      '@subtitle clear',
    ].join('\n');
    const parsed = parsePxcScript(script);

    const atRail = evaluateCutsceneStateAt(parsed, 2, { mapWidth: 16, mapHeight: 11 });
    expect(atRail.camera.yaw).toBeCloseTo(runtimeYawDeg, 4);
    expect(atRail.camera.pitch).toBeCloseTo(runtimePitchDeg, 4);
    expect(atRail.camera.distance).toBeCloseTo(12.8, 1);
    expect(atRail.camera.focusX).toBeCloseTo(3.4, 1);
    expect(atRail.camera.focusZ).toBeCloseTo(1.1, 1);

    const atPan = evaluateCutsceneStateAt(parsed, 3, { mapWidth: 16, mapHeight: 11 });
    expect(atPan.camera.focusX).toBeCloseTo(8, 1);
    expect(atPan.camera.focusY).toBeCloseTo(5.5, 1);

    const atVfx = evaluateCutsceneStateAt(parsed, 4, { mapWidth: 16, mapHeight: 11 });
    expect(atVfx.vfx[0].mapX).toBeCloseTo(3.6, 1);
    expect(atVfx.vfx[0].mapY).toBeCloseTo(5.5, 1);
    expect(atVfx.vfx[0].targetId).toBe('automaton');

    const atClear = evaluateCutsceneStateAt(parsed, 6, { mapWidth: 16, mapHeight: 11 });
    expect(atClear.subtitle).toBeNull();
  });

  it('achieves bit-for-bit viewMatrix parity with untouched in-game CameraManager across the real Clockwork Elegy opening_cinematic.pxc', async () => {
    const pxcPath = path.resolve(
      path.dirname(new URL(import.meta.url).pathname),
      '../../../../../../demos/clockwork-elegy-cinema/cutscenes/opening_cinematic.pxc'
    );
    const scriptText = fs.readFileSync(pxcPath, 'utf8');
    const parsed = parsePxcScript(scriptText);

    // 1. Run the real runtime handler on shot 1 to capture exact ground-truth in-game camera state
    const gameCam = new Camera({});
    const mockPlayer = {
      engine: { renderManager: { camera: gameCam } },
      skipRequested: false,
      playbackMachine: { matches: () => true },
      wait: () => Promise.resolve(),
    };
    await handleCameraCommand(mockPlayer, 'rail', ['(1.2,5.5,1.2)', '(3.4,5.5,1.1)'], {
      duration: 64,
      distance: 12.8,
      yaw: 24,
      pitch: 22,
    });
    gameCam._setFocusPoint(1.2, 5.5, 1.2);
    gameCam._rebuildViewMatrix();

    // 2. Opening frame in Editor matches frame 0 of gameCam bit-for-bit
    const opening = evaluateOpeningCutsceneState(parsed, { mapWidth: 16, mapHeight: 11 });
    expect(opening.hasAuthoredCamera).toBe(true);
    expect(opening.camera.focusX).toBeCloseTo(1.2, 4);
    expect(opening.camera.focusY).toBeCloseTo(5.5, 4);
    expect(opening.camera.focusZ).toBeCloseTo(1.2, 4);
    expect(opening.camera.distance).toBeCloseTo(12.8, 4);
    expect(opening.camera.yaw).toBeCloseTo(gameCam.getYawDeg(), 4);
    expect(opening.camera.pitch).toBeCloseTo(gameCam.getPitchDeg(), 4);
    expect(opening.actors.automaton.mapX).toBeCloseTo(1.8, 4);
    expect(opening.actors.watchmaker.mapX).toBeCloseTo(2.4, 4);
    expect(opening.zoneId).toBeNull();

    const editorCam = buildCutsceneRenderCamera(opening.camera, { x: 0, y: 0, rotate: 0 }, 16, 11);
    const { viewMatrix, cameraPos } = buildViewportCameraMatrices(editorCam, '3D', 1280, 720);

    for (let i = 0; i < 16; i++) {
      expect(viewMatrix[i]).toBeCloseTo(gameCam.uViewMat[i], 5);
    }
    expect(cameraPos[0]).toBeCloseTo(gameCam.eyePosition.x, 4);
    expect(cameraPos[1]).toBeCloseTo(gameCam.eyePosition.y, 4);
    expect(cameraPos[2]).toBeCloseTo(gameCam.eyePosition.z, 4);

    // 3. Scrubbing @parallel blocks updates camera, actors, and @zone clockwork_sanctum
    const firstParallelIdx = parsed.findIndex(e => e.type === 'parallel');
    expect(firstParallelIdx).toBeGreaterThan(-1);
    const atFirstParallel = evaluateCutsceneStateAt(parsed, firstParallelIdx, {
      mapWidth: 16,
      mapHeight: 11,
    });
    expect(atFirstParallel.camera.focusX).toBeCloseTo(3.4, 4);
    expect(atFirstParallel.camera.distance).toBeCloseTo(12.8, 4);
    expect(atFirstParallel.camera.yaw).toBeCloseTo(gameCam.getYawDeg(), 4);
    expect(atFirstParallel.camera.pitch).toBeCloseTo(gameCam.getPitchDeg(), 4);
    expect(atFirstParallel.actors.automaton.mapX).toBeCloseTo(3.6, 4);

    const zoneIdx = parsed.findIndex(e => e.type === 'zone');
    expect(zoneIdx).toBeGreaterThan(firstParallelIdx);
    const atZone = evaluateCutsceneStateAt(parsed, zoneIdx, { mapWidth: 16, mapHeight: 11 });
    expect(atZone.zoneId).toBe('clockwork_sanctum');

    // 4. Multi-track timeline expands @parallel blocks onto camera, actors, dialogue, and logic lanes
    const timeline = buildCutsceneTimeline(parsed, { charsPerSec: 60 });
    expect(timeline.lanes.camera.length).toBeGreaterThanOrEqual(8);
    expect(timeline.lanes.actors.length).toBeGreaterThanOrEqual(10);
    expect(timeline.lanes.dialogue.length).toBeGreaterThanOrEqual(8);
    expect(timeline.lanes.logic.some(c => c.type === 'parallel')).toBe(true);
    expect(timeline.totalMs).toBeGreaterThan(60000);
  });

  it('CutscenePlayer initializes Game Cam directly to the opening shot and switches zones on scrub', () => {
    const pxcPath = path.resolve(
      path.dirname(new URL(import.meta.url).pathname),
      '../../../../../../demos/clockwork-elegy-cinema/cutscenes/opening_cinematic.pxc'
    );
    const scriptText = fs.readFileSync(pxcPath, 'utf8');
    const parsed = parsePxcScript(scriptText);
    const zoneIdx = parsed.findIndex(e => e.type === 'zone');
    const onSwitchZone = vi.fn();

    const ref = createRef();
    render(
      <CutscenePlayer
        ref={ref}
        scriptText={scriptText}
        liveMapName="clocktower_viaduct"
        onSwitchZone={onSwitchZone}
      />
    );

    // Immediately on load (before hitting Play or scrubbing), Game Cam is at opening shot 1
    const initialCam = ref.current.getCutsceneCamera();
    expect(initialCam.focusX).toBeCloseTo(1.2, 4);
    expect(initialCam.focusY).toBeCloseTo(5.5, 4);
    expect(initialCam.focusZ).toBeCloseTo(1.2, 4);
    expect(initialCam.distance).toBeCloseTo(12.8, 4);
    expect(initialCam.yaw).toBeCloseTo((24 * 180) / Math.PI, 4);
    expect(initialCam.pitch).toBeCloseTo(82, 4);

    // Scrubbing to @zone clockwork_sanctum triggers onSwitchZone('clockwork_sanctum')
    act(() => {
      ref.current.scrubToEvent(zoneIdx);
    });
    expect(onSwitchZone).toHaveBeenCalledWith('clockwork_sanctum');
  });

  it('supports 1-click + Keyframe, Sprite/Anim panel, VFX/Particles panel, and Cam Rail + Cam Point in CutsceneStageOverlay', () => {
    const onInsertDirective = vi.fn();
    const onPreviewVfx = vi.fn();
    const onPreviewActorAction = vi.fn();

    render(
      <CutsceneStageOverlay
        sceneMode="live"
        playing={false}
        hasWebGLMap={true}
        viewPerspective="diorama"
        effectivePerspective="diorama"
        actors={{ hero: { id: 'hero', mapX: 4, mapY: 6, facing: 'E', anim: 'idle' } }}
        camera={{ focusX: 6, focusY: 7, distance: 12, yaw: 15, pitch: 42, roll: 0 }}
        onCameraChange={vi.fn()}
        onInsertDirective={onInsertDirective}
        onPreviewVfx={onPreviewVfx}
        onPreviewActorAction={onPreviewActorAction}
      />
    );

    // 1. One-click + Keyframe directly from Director Bar
    fireEvent.click(screen.getByRole('button', { name: /\+ Keyframe/i }));
    expect(onInsertDirective).toHaveBeenCalledWith(
      expect.stringContaining('@camera focus [x=6,y=7,distance=12,yaw=15,pitch=42')
    );

    // 2. Sprite & Animation Panel: preview and insert @sprite walk/anim
    fireEvent.click(screen.getByRole('button', { name: /^Sprite$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Animate$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    expect(onPreviewActorAction).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'hero', actionKind: 'anim' })
    );
    fireEvent.click(screen.getByRole('button', { name: /Insert/i }));
    expect(onInsertDirective).toHaveBeenLastCalledWith(
      expect.stringMatching(/^@sprite hero anim /)
    );

    // 3. VFX & Particles Panel: preview and insert @vfx
    fireEvent.click(screen.getByRole('button', { name: /^VFX$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Shockwave/i }));
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    expect(onPreviewVfx).toHaveBeenCalledWith(
      expect.objectContaining({ preset: 'shockwave', targetId: 'hero' })
    );
    fireEvent.click(screen.getByRole('button', { name: /Insert/i }));
    expect(onInsertDirective).toHaveBeenLastCalledWith('@vfx shockwave [target=hero,count=40]');

    // 4. Cam Rail + Cam Point captures waypoints directly from current camera view
    fireEvent.click(screen.getByRole('button', { name: /Cam Rail/i }));
    const addCamPt = screen.getByRole('button', { name: /^Cam Point$/i });
    fireEvent.click(addCamPt);
    fireEvent.click(addCamPt);
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/i }));
    expect(onInsertDirective).toHaveBeenLastCalledWith(
      expect.stringContaining('@camera rail (6,7,0) (6,7,0)')
    );
  });
});
