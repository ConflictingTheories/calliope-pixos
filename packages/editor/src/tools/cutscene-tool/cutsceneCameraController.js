import { lerpScalar, radToDeg } from 'pixospritz-math';
import {
  evaluateEasing,
  parseWaypointTokens,
  reduceCameraCommand,
  sampleMovementPath,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';

/**
 * Smoothly tweens the CutscenePlayer camera state toward `targetCam` over `durationMs`.
 */
export async function animateCutsceneCameraTween({
  targetCam,
  durationMs = 350,
  baseCameraRef,
  mapWidth,
  mapHeight,
  stopFlag,
  cameraAnimGenRef = null,
  setBaseCamera,
  waitMs,
}) {
  const myGen = cameraAnimGenRef ? ++cameraAnimGenRef.current : null;
  const isSuperseded = () =>
    Boolean(stopFlag.current || (cameraAnimGenRef && cameraAnimGenRef.current !== myGen));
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

  if (dur <= 30 || isSuperseded()) {
    if (!isSuperseded()) setBaseCamera(targetCam);
    return;
  }

  const steps = Math.max(3, Math.min(90, Math.round(dur / 25)));
  const stepMs = Math.max(12, Math.round(dur / steps));
  for (let s = 1; s <= steps; s++) {
    if (isSuperseded()) break;
    const u = evaluateEasing(s / steps, 'smoothstep');
    const rollVal = lerpScalar(sRoll, tRoll, u);
    setBaseCamera(prev => ({
      ...prev,
      focusX: lerpScalar(sFx, tFx, u),
      focusY: lerpScalar(sFy, tFy, u),
      focusZ: lerpScalar(sFz, tFz, u),
      distance: lerpScalar(sDist, tDist, u),
      yaw: lerpScalar(sYaw, tYaw, u),
      pitch: lerpScalar(sPitch, tPitch, u),
      roll: rollVal,
      rotate: rollVal,
      x: lerpScalar(sX, tX, u),
      y: lerpScalar(sY, tY, u),
      scale: lerpScalar(sScale, tScale, u),
    }));
    if (s < steps) await waitMs(stepMs);
  }
  if (!isSuperseded()) {
    setBaseCamera(targetCam);
  }
}

/**
 * Executes a `@camera` directive against the CutscenePlayer stage state (shake,
 * spline/rail, bind/follow, or tweened camera transform).
 */
export async function applyCutsceneStageCamera(
  { subcmd, params = [], args = {} },
  {
    baseCameraRef,
    shakeIntervalRef,
    live3dOrbitIntervalRef = null,
    stopFlag,
    cameraAnimGenRef = null,
    mapWidth,
    mapHeight,
    setBaseCamera,
    setShakeOffset,
    setCameraRail,
    setSceneMode,
    scheduleTimer,
    waitMs,
  }
) {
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
  // Stop any continuous @live3d orbit timer before a scripted camera rail/tween takes control
  // so two 32ms camera loops never fight over baseCamera on alternating frames.
  if (live3dOrbitIntervalRef?.current) {
    clearInterval(live3dOrbitIntervalRef.current);
    live3dOrbitIntervalRef.current = null;
  }
  if (cmd === 'rail' || cmd === 'spline') {
    const pts = parseWaypointTokens(params);
    if (pts.length >= 2) {
      const railDur = Math.max(120, Number(args.duration) || 1200);
      setCameraRail({ waypoints: pts, duration: railDur });
      const startCam = baseCameraRef.current || {};
      const railDist =
        args.distance !== undefined && Number.isFinite(Number(args.distance))
          ? Number(args.distance)
          : Number.isFinite(startCam.distance)
            ? startCam.distance
            : 16.5 / Math.max(0.25, startCam.scale || 1);
      const railYaw =
        args.yaw !== undefined && Number.isFinite(Number(args.yaw))
          ? radToDeg(Number(args.yaw))
          : Number.isFinite(startCam.yaw)
            ? startCam.yaw
            : 0;
      const railPitch =
        args.pitch !== undefined && Number.isFinite(Number(args.pitch))
          ? Math.max(5, Math.min(82, radToDeg(Number(args.pitch))))
          : Number.isFinite(startCam.pitch)
            ? startCam.pitch
            : 42;
      const railRoll =
        args.roll !== undefined && Number.isFinite(Number(args.roll))
          ? Number(args.roll)
          : Number.isFinite(startCam.roll)
            ? startCam.roll
            : 0;

      const myGen = cameraAnimGenRef ? ++cameraAnimGenRef.current : null;
      const isSuperseded = () =>
        Boolean(stopFlag.current || (cameraAnimGenRef && cameraAnimGenRef.current !== myGen));
      const steps = Math.max(6, Math.min(180, Math.round(railDur / 32)));
      const stepMs = Math.max(16, Math.round(railDur / steps));
      for (let s = 0; s <= steps; s++) {
        if (isSuperseded()) break;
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
  await animateCutsceneCameraTween({
    targetCam,
    durationMs,
    baseCameraRef,
    mapWidth,
    mapHeight,
    stopFlag,
    cameraAnimGenRef,
    setBaseCamera,
    waitMs,
  });
}
