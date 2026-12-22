// Headless UV, map-actor seeding, and default camera helpers extracted from CutscenePlayer.
import { resolvePreviewSpriteFrame } from '../character-builder/characterPreviewRenderer.js';
import { projectMapCoordsToStage } from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';

export function resolveActorAnimatedUv(def, facing = 'S', anim = 'idle', elapsedSec = 0) {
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

export function buildMapSeedActors(liveMapData, mapWidth, mapHeight) {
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

export function buildDefaultMapCamera(liveMapData, mapWidth, mapHeight) {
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
