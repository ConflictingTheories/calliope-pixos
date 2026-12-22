/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure deterministic evaluator for SpritzCut 2.0 (`.pxc`) event streams.
 * Shared between `core-js` runtime (`PxcPlayer`) and Studio `CutscenePlayer`
 * so timeline scrubbing reproduces exact cumulative stage, camera, movement,
 * atmosphere, lighting, and post-FX state.
 */

import { resolveAtmosphereConfig } from '../scene/atmospherePresets.js';
import { parseVec } from './handlers/cameraAtmosphereHandlers.js';
import {
  evaluateEasing,
  parseWaypointTokens,
  sampleMovementPath,
} from './handlers/stageFlowHandlers.js';

export { evaluateEasing, parseWaypointTokens, sampleMovementPath };

/**
 * Project map grid coordinates `(x, y)` onto percentage stage coordinates `[10..90]`, `[18..76]`
 * without modulo wraparound.
 *
 * @param {number} x - Map grid X coordinate
 * @param {number} y - Map grid Y coordinate
 * @param {number} [mapWidth=20] - Map width in tiles
 * @param {number} [mapHeight=16] - Map height in tiles
 * @returns {{ x: number, y: number }} Stage percentage coordinates
 */
export function projectMapCoordsToStage(x, y, mapWidth = 20, mapHeight = 16) {
  const numX = Number(x);
  const numY = Number(y);
  const w = Math.max(1, Number(mapWidth) || 20);
  const h = Math.max(1, Number(mapHeight) || 16);
  const normX = Number.isFinite(numX) ? Math.max(0, Math.min(1, numX / w)) : 0.5;
  const normY = Number.isFinite(numY) ? Math.max(0, Math.min(1, numY / h)) : 0.5;
  return {
    x: Math.round((10 + normX * 80) * 100) / 100,
    y: Math.round((18 + normY * 58) * 100) / 100,
  };
}

/**
 * Inverse-project stage percentage coordinates `[10..90]`, `[18..76]` back to map grid cells.
 * Used by interactive graphical stage controls (dragging actors, plotting waypoints).
 *
 * @param {number} stageX - Stage X percentage [0..100]
 * @param {number} stageY - Stage Y percentage [0..100]
 * @param {number} [mapWidth=20]
 * @param {number} [mapHeight=16]
 * @returns {{ x: number, y: number }}
 */
export function unprojectStageToMapCoords(stageX, stageY, mapWidth = 20, mapHeight = 16) {
  const w = Math.max(1, Number(mapWidth) || 20);
  const h = Math.max(1, Number(mapHeight) || 16);
  const normX = Math.max(0, Math.min(1, (Number(stageX) - 10) / 80));
  const normY = Math.max(0, Math.min(1, (Number(stageY) - 18) / 58));
  return {
    x: Math.round(normX * w * 10) / 10,
    y: Math.round(normY * h * 10) / 10,
  };
}

/**
 * Compute camera transform delta for a single `@camera` event.
 *
 * @param {{ x: number, y: number, scale: number, rotate: number, focusX?: number|null, focusY?: number|null, pitch?: number|null, distance?: number|null }} current
 * @param {string} subcmd
 * @param {Array<any>} [params=[]]
 * @param {Record<string, any>} [args={}]
 * @returns {{ x: number, y: number, scale: number, rotate: number, focusX?: number|null, focusY?: number|null, pitch?: number|null, distance?: number|null }}
 */
export function reduceCameraCommand(current, subcmd, params = [], args = {}, opts = {}) {
  const base = current || { x: 0, y: 0, scale: 1, rotate: 0, roll: 0, yaw: 0 };
  const cmd = String(subcmd || '').toLowerCase();

  if (cmd === 'pop' || cmd === 'reset') {
    return {
      x: 0,
      y: 0,
      scale: 1,
      rotate: 0,
      roll: 0,
      yaw: 0,
      focusX: null,
      focusY: null,
      focusZ: null,
      pitch: null,
      distance: null,
    };
  }
  if (cmd === 'zoom') {
    const dist = Number(params[0] ?? args.distance ?? 10);
    const safeDist = Math.max(1, Number.isFinite(dist) ? dist : 10);
    const scale = Math.max(0.5, Math.min(2.5, 10 / safeDist));
    return {
      ...base,
      scale,
      distance: safeDist,
      ...(args.pitch !== undefined ? { pitch: Number(args.pitch) } : {}),
      ...(args.yaw !== undefined ? { yaw: Number(args.yaw) } : {}),
      ...(args.roll !== undefined
        ? {
            roll: Math.max(-45, Math.min(45, Number(args.roll) || 0)),
            rotate: Math.max(-45, Math.min(45, Number(args.roll) || 0)),
          }
        : {}),
    };
  }
  if (cmd === 'pan') {
    if (args.x !== undefined || args.y !== undefined) {
      const fx = args.x !== undefined ? Number(args.x) : base.focusX;
      const fy = args.y !== undefined ? Number(args.y) : base.focusY;
      const fz = args.z !== undefined ? Number(args.z) : base.focusZ;
      return {
        ...base,
        ...(Number.isFinite(fx)
          ? { focusX: fx, x: Math.max(-240, Math.min(240, (fx - 8) * 6)) }
          : {}),
        ...(Number.isFinite(fy)
          ? { focusY: fy, y: Math.max(-180, Math.min(180, -(fy - 6) * 6)) }
          : {}),
        ...(Number.isFinite(fz) ? { focusZ: fz } : {}),
      };
    }
    // Match cameraAtmosphereHandlers.js: `@camera pan <deg>` calls `cam.snapYaw(deg, dur)`
    // which snaps `(currentYaw + deg)` to the nearest 90° increment.
    const deg = Number(params[0] ?? args.yaw ?? 90);
    const safeDeg = Number.isFinite(deg) ? deg : 90;
    const snappedYaw = Math.round(((Number(base.yaw) || 0) + safeDeg) / 90) * 90;
    const offset = Math.max(-240, Math.min(240, snappedYaw * 1.5));
    return {
      ...base,
      x: offset,
      yaw: snappedYaw,
    };
  }
  if (cmd === 'move') {
    const fx = Number(params[0] ?? args.x);
    const fy = Number(params[1] ?? args.y);
    if (Number.isFinite(fx) && Number.isFinite(fy)) {
      return {
        ...base,
        focusX: fx,
        focusY: fy,
        x: Math.max(-240, Math.min(240, (fx - 8) * 6)),
        y: Math.max(-180, Math.min(180, -(fy - 6) * 6)),
      };
    }
    return base;
  }
  if (cmd === 'roll') {
    const deg = Number(params[0] ?? args.angle ?? args.roll ?? 0);
    const clamped = Number.isFinite(deg) ? Math.max(-45, Math.min(45, deg)) : 0;
    return { ...base, roll: clamped, rotate: clamped };
  }
  if (cmd === 'pitch') {
    const deg = Number(params[0] ?? args.angle ?? args.pitch ?? 42);
    const clamped = Number.isFinite(deg) ? Math.max(10, Math.min(82, deg)) : 42;
    return { ...base, pitch: clamped };
  }
  if (cmd === 'yaw' || cmd === 'orbit') {
    const yawDeg = Number(params[0] ?? args.yaw ?? base.yaw ?? 0);
    const pitchDeg =
      params[1] !== undefined
        ? Number(params[1])
        : args.pitch !== undefined
          ? Number(args.pitch)
          : base.pitch;
    const rollDeg = args.roll !== undefined ? Number(args.roll) : base.roll;
    const dist = args.distance !== undefined ? Number(args.distance) : base.distance;
    return {
      ...base,
      yaw: Number.isFinite(yawDeg) ? yawDeg : base.yaw || 0,
      ...(Number.isFinite(pitchDeg) ? { pitch: Math.max(10, Math.min(82, pitchDeg)) } : {}),
      ...(Number.isFinite(rollDeg)
        ? {
            roll: Math.max(-45, Math.min(45, rollDeg)),
            rotate: Math.max(-45, Math.min(45, rollDeg)),
          }
        : {}),
      ...(Number.isFinite(dist) && dist > 0
        ? { distance: dist, scale: Math.max(0.5, Math.min(2.5, 10 / dist)) }
        : {}),
    };
  }
  if (cmd === 'tilt' || cmd === 'rotate') {
    const deg = Number(params[0] ?? args.angle ?? args.roll ?? args.pitch ?? 0);
    const clamped = Number.isFinite(deg) ? Math.max(-45, Math.min(45, deg)) : 0;
    return {
      ...base,
      roll: clamped,
      rotate: clamped,
      ...(args.pitch !== undefined && Number.isFinite(Number(args.pitch))
        ? { pitch: Math.max(10, Math.min(82, Number(args.pitch))) }
        : {}),
    };
  }
  if (cmd === 'focus') {
    const rawTarget = args.target ?? params[0];
    let fx = args.x !== undefined ? Number(args.x) : null;
    let fy = args.y !== undefined ? Number(args.y) : null;
    if ((fx === null || fy === null) && rawTarget !== undefined) {
      const coords = String(rawTarget)
        .replace(/[()[\]]/g, '')
        .split(',')
        .map(Number);
      if (coords.length >= 2 && coords.every(n => Number.isFinite(n))) {
        fx = coords[0];
        fy = coords[1];
      }
    }
    const dist = args.distance !== undefined ? Number(args.distance) : base.distance;
    const scale =
      Number.isFinite(dist) && dist > 0 ? Math.max(0.5, Math.min(2.5, 10 / dist)) : base.scale;
    const extraAngles = {
      ...(args.yaw !== undefined && Number.isFinite(Number(args.yaw))
        ? { yaw: Number(args.yaw) }
        : {}),
      ...(args.pitch !== undefined && Number.isFinite(Number(args.pitch))
        ? { pitch: Math.max(10, Math.min(82, Number(args.pitch))) }
        : {}),
      ...(args.roll !== undefined && Number.isFinite(Number(args.roll))
        ? {
            roll: Math.max(-45, Math.min(45, Number(args.roll))),
            rotate: Math.max(-45, Math.min(45, Number(args.roll))),
          }
        : {}),
    };
    if (Number.isFinite(fx) && Number.isFinite(fy)) {
      return {
        ...base,
        ...extraAngles,
        scale,
        distance: Number.isFinite(dist) ? dist : base.distance,
        focusX: fx,
        focusY: fy,
        x: Math.max(-240, Math.min(240, (fx - 8) * 6)),
        y: Math.max(-180, Math.min(180, -(fy - 6) * 6)),
      };
    }
    return { ...base, ...extraAngles, scale };
  }
  if (cmd === 'rail' || cmd === 'spline') {
    const pts = parseWaypointTokens(params);
    if (pts.length > 0) {
      const samplePt = opts.railSample === 'start' ? pts[0] : pts[pts.length - 1];
      const dist = args.distance !== undefined ? Number(args.distance) : base.distance;
      const scale =
        Number.isFinite(dist) && dist > 0 ? Math.max(0.5, Math.min(2.5, 16.5 / dist)) : base.scale;
      // Match runtime cameraAtmosphereHandlers.js: `cam.yaw = Number(args.yaw)` and
      // `cam.pitch = Number(args.pitch)` invoke Camera's radian setters (`rad * 180 / Math.PI`,
      // pitch clamped [5..82]), producing the exact in-game cinematic lens angles.
      const radToDeg = 180 / Math.PI;
      const railYawDeg =
        args.yaw !== undefined && Number.isFinite(Number(args.yaw))
          ? Number(args.yaw) * radToDeg
          : undefined;
      const railPitchDeg =
        args.pitch !== undefined && Number.isFinite(Number(args.pitch))
          ? Math.max(5, Math.min(82, Number(args.pitch) * radToDeg))
          : undefined;
      return {
        ...base,
        scale,
        distance: Number.isFinite(dist) ? dist : base.distance,
        focusX: samplePt.x,
        focusY: samplePt.y,
        ...(Number.isFinite(samplePt.z) ? { focusZ: samplePt.z } : {}),
        ...(railYawDeg !== undefined ? { yaw: railYawDeg } : {}),
        ...(railPitchDeg !== undefined ? { pitch: railPitchDeg } : {}),
        ...(args.roll !== undefined && Number.isFinite(Number(args.roll))
          ? {
              roll: Math.max(-45, Math.min(45, Number(args.roll))),
              rotate: Math.max(-45, Math.min(45, Number(args.roll))),
            }
          : {}),
        x: Math.max(-240, Math.min(240, (samplePt.x - 8) * 6)),
        y: Math.max(-180, Math.min(180, -(samplePt.y - 6) * 6)),
      };
    }
    return base;
  }
  if (cmd === 'target') {
    const raw = args.target ?? params[0] ?? '';
    const coords = String(raw)
      .replace(/[()[\]]/g, '')
      .split(',')
      .map(Number);
    if (coords.length >= 2 && coords.every(n => Number.isFinite(n))) {
      return {
        ...base,
        focusX: coords[0],
        focusY: coords[1],
        x: Math.max(-240, Math.min(240, (coords[0] - 8) * 6)),
        y: Math.max(-180, Math.min(180, -(coords[1] - 6) * 6)),
      };
    }
  }
  return base;
}

const VALID_CAST_SLOTS = ['left', 'center', 'right'];
const AUTO_CAST_ORDER = ['left', 'right', 'center'];

function normalizeCastSlot(raw) {
  const s = String(raw || '').toLowerCase();
  if (VALID_CAST_SLOTS.includes(s)) return s;
  return null;
}

function assignCastSlot(state, actor, portraitUrl, expression = null, explicitSlot = null) {
  const slots = state.castSlots;
  const actorKey = String(actor || '').toUpperCase();
  let slot = normalizeCastSlot(explicitSlot);
  if (!slot && actorKey) {
    slot =
      VALID_CAST_SLOTS.find(k => String(slots[k]?.actor || '').toUpperCase() === actorKey) || null;
  }
  if (!slot) {
    slot = AUTO_CAST_ORDER.find(k => !slots[k]) || 'left';
  }
  for (const k of VALID_CAST_SLOTS) {
    if (slots[k]) slots[k] = { ...slots[k], active: false };
  }
  slots[slot] = {
    actor: actor || slots[slot]?.actor || '—',
    portraitUrl: portraitUrl ?? slots[slot]?.portraitUrl ?? null,
    expression: expression ?? slots[slot]?.expression ?? null,
    slot,
    active: true,
  };
  return slot;
}

function collectSpriteMaxCoords(list, acc) {
  for (const ev of list || []) {
    if (!ev) continue;
    if (ev.type === 'parallel' && Array.isArray(ev.events)) {
      collectSpriteMaxCoords(ev.events, acc);
      continue;
    }
    if (ev.type === 'sprite' && Array.isArray(ev.params)) {
      if (ev.subcmd === 'path' || ev.subcmd === 'spline') {
        for (const pt of parseWaypointTokens(ev.params)) {
          acc.maxX = Math.max(acc.maxX, pt.x + 2);
          acc.maxY = Math.max(acc.maxY, pt.y + 2);
        }
      } else if (ev.params.length >= 2) {
        const px = Number(ev.params[0]);
        const py = Number(ev.params[1]);
        if (Number.isFinite(px)) acc.maxX = Math.max(acc.maxX, px + 2);
        if (Number.isFinite(py)) acc.maxY = Math.max(acc.maxY, py + 2);
      }
    }
  }
}

function createInitialEvaluatorState(index) {
  return {
    index,
    mode: 'backdrop',
    zoneId: null,
    backdropUrl: null,
    backdropOptions: null,
    characters: {},
    portraitUrl: null,
    portraitVisible: false,
    castSlots: { left: null, center: null, right: null },
    cutinUrl: null,
    cutinVisible: false,
    expression: null,
    subtitle: null,
    voice: null,
    actors: {},
    actorPaths: {},
    cameraRail: null,
    bubbles: {},
    camera: {
      x: 0,
      y: 0,
      scale: 1,
      rotate: 0,
      roll: 0,
      yaw: 0,
      focusX: null,
      focusY: null,
      focusZ: null,
      pitch: null,
      distance: null,
    },
    atmosphere: null,
    postProcessing: {
      bloom: null,
      focal: null,
      effects: {},
    },
    lights: [],
    vfx: [],
    transition: null,
    audio: { bgm: null, lastSfx: null },
    flags: {},
    choice: null,
    speaker: '—',
    dialogueText: '',
    banner: null,
  };
}

function applyEventToState(state, ev, { isTarget, nearTarget, mapWidth, mapHeight, railSample }) {
  if (!ev) return;

  switch (ev.type) {
    case 'parallel':
      if (Array.isArray(ev.events)) {
        for (const child of ev.events) {
          applyEventToState(state, child, {
            isTarget,
            nearTarget,
            mapWidth,
            mapHeight,
            railSample,
          });
        }
      }
      break;

    case 'mode':
      state.mode = ev.mode === 'live' ? 'live' : 'backdrop';
      if (state.mode === 'live') {
        state.backdropUrl = null;
        state.backdropOptions = null;
      }
      break;

    case 'live3d':
      state.mode = ev.enabled ? 'live' : 'backdrop';
      if (ev.enabled) {
        state.backdropUrl = null;
        state.backdropOptions = null;
      }
      break;

    case 'stagemode':
      state.mode = ev.options?.enabled === false ? 'backdrop' : 'live';
      break;

    case 'backdrop': {
      const url = ev.url && String(ev.url).toLowerCase() !== 'none' ? ev.url : null;
      state.backdropUrl = url;
      state.backdropOptions = url ? { ...(ev.options || {}) } : null;
      state.mode = url ? 'backdrop' : 'live';
      break;
    }

    case 'char':
      if (ev.name) {
        state.characters[ev.name.toUpperCase()] = {
          name: ev.name,
          sprite: ev.sprite || ev.options?.sprite || null,
          portrait: ev.portrait || ev.options?.portrait || ev.sprite || null,
          slot: normalizeCastSlot(ev.options?.slot || ev.options?.pos),
        };
      }
      break;

    case 'speaker': {
      const actorName = ev.actor || ev.name || '';
      if (actorName) {
        const key = actorName.toUpperCase();
        const charInfo = state.characters[key] || {};
        const slot = normalizeCastSlot(ev.meta?.slot || ev.meta?.pos || charInfo.slot);
        const portrait = ev.meta?.portrait || charInfo.portrait || null;
        state.characters[key] = { ...charInfo, name: actorName, portrait, slot };
        state.speaker = actorName;
        if (portrait) {
          assignCastSlot(state, actorName, portrait, state.expression, slot);
        }
      }
      break;
    }

    case 'emotion': {
      const expr = String(ev.expression || 'neutral').toLowerCase();
      state.expression = expr !== 'neutral' ? expr : null;
      const targetKey = String(ev.actor || '').toUpperCase();
      for (const k of VALID_CAST_SLOTS) {
        const entry = state.castSlots[k];
        if (!entry) continue;
        if (targetKey ? String(entry.actor || '').toUpperCase() === targetKey : entry.active) {
          state.castSlots[k] = { ...entry, expression: state.expression };
        }
      }
      break;
    }

    case 'subtitle': {
      const rawSub = String(ev.text || '').trim();
      const isClear =
        !rawSub || rawSub.toLowerCase() === 'clear' || rawSub.toLowerCase() === 'none';
      state.subtitle = isClear
        ? null
        : { text: rawSub, speaker: ev.speaker || state.speaker || null };
      break;
    }

    case 'voice':
      state.voice = ev.target
        ? { target: ev.target, actor: ev.actor || state.speaker || null }
        : null;
      break;

    case 'sprite': {
      state.mode = 'live';
      const id = ev.targetId || 'actor';
      const cur = state.actors[id] || {
        id,
        x: 50,
        y: 55,
        mapX: mapWidth / 2,
        mapY: mapHeight / 2,
        mapZ: 0,
        facing: 'S',
        anim: 'idle',
        visible: true,
      };
      const { subcmd, params = [] } = ev;
      const next = { ...cur };
      if ((subcmd === 'path' || subcmd === 'spline') && params.length > 0) {
        const pts = parseWaypointTokens(params);
        if (pts.length > 0) {
          state.actorPaths[id] = {
            waypoints: pts,
            ease: ev.args?.ease || 'smoothstep',
            duration: Number(ev.args?.duration) || 1200,
          };
          const endPt = pts[pts.length - 1];
          const prevPt = pts.length > 1 ? pts[pts.length - 2] : { x: cur.mapX, y: cur.mapY };
          const dx = endPt.x - prevPt.x;
          const dy = endPt.y - prevPt.y;
          if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 1e-4) {
            next.facing = dx > 0 ? 'E' : 'W';
          } else if (Math.abs(dy) > 1e-4) {
            next.facing = dy > 0 ? 'S' : 'N';
          }
          const projected = projectMapCoordsToStage(endPt.x, endPt.y, mapWidth, mapHeight);
          next.x = projected.x;
          next.y = projected.y;
          next.mapX = endPt.x;
          next.mapY = endPt.y;
          if (Number.isFinite(endPt.z)) next.mapZ = endPt.z;
          next.anim = 'walk';
        }
      } else if (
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
        if (params[2] !== undefined && Number.isFinite(Number(params[2]))) {
          next.mapZ = Number(params[2]);
        }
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
      state.actors[id] = next;
      break;
    }

    case 'bubble':
      state.mode = 'live';
      if (ev.spriteId) {
        state.bubbles[ev.spriteId] = ev.text || '';
      }
      break;

    case 'camera':
      state.camera = reduceCameraCommand(state.camera, ev.subcmd, ev.params, ev.args, {
        railSample,
      });
      if (ev.subcmd === 'bind' || ev.subcmd === 'follow') {
        state.mode = 'live';
      } else if (ev.subcmd === 'rail' || ev.subcmd === 'spline') {
        const pts = parseWaypointTokens(ev.params || []);
        if (pts.length > 0) {
          state.cameraRail = {
            waypoints: pts,
            duration: Number(ev.args?.duration) || 1200,
          };
        }
      } else if (isTarget && ev.subcmd === 'focus') {
        state.banner = '🎯 Camera focus';
      }
      break;

    case 'atmosphere': {
      const base = resolveAtmosphereConfig(ev.preset);
      state.atmosphere = {
        ...(state.atmosphere || {}),
        ...base,
        ...(ev.args || {}),
        preset: ev.preset || base?.preset || 'custom',
      };
      if (state.atmosphere.bloom !== undefined) {
        state.postProcessing.bloom = {
          enabled: Number(state.atmosphere.bloom) > 0,
          intensity: Number(state.atmosphere.bloom),
          threshold: Number(state.atmosphere.bloomThreshold ?? 0.68),
          radius: Number(state.atmosphere.bloomRadius ?? 2.0),
        };
      }
      if (state.atmosphere.focalBlur !== undefined) {
        state.postProcessing.focal = {
          enabled: Number(state.atmosphere.focalBlur) > 0,
          focusY: Number(state.atmosphere.focalY ?? 0.5),
          focusRange: Number(state.atmosphere.focalRange ?? 0.22),
          blurAmount: Number(state.atmosphere.focalBlur ?? 1.4),
        };
      }
      break;
    }

    case 'fog': {
      const fogColor =
        ev.args?.color !== undefined ? parseVec(ev.args.color, [0.08, 0.08, 0.16]) : undefined;
      state.atmosphere = {
        ...(state.atmosphere || {}),
        fogEnabled: ev.enabled !== false,
        ...(fogColor ? { fogColor } : {}),
        ...(ev.args?.near !== undefined ? { fogNear: Number(ev.args.near) } : {}),
        ...(ev.args?.far !== undefined ? { fogFar: Number(ev.args.far) } : {}),
      };
      break;
    }

    case 'skybox':
      state.atmosphere = {
        ...(state.atmosphere || {}),
        skybox: ev.shader || 'cosmic',
      };
      break;

    case 'bloom':
      state.postProcessing.bloom =
        ev.enabled === false
          ? { enabled: false, intensity: 0 }
          : {
              enabled: true,
              intensity: Number(ev.args?.intensity ?? 0.8),
              threshold: Number(ev.args?.threshold ?? 0.65),
              radius: Number(ev.args?.radius ?? 2.0),
            };
      break;

    case 'focal':
      state.postProcessing.focal =
        ev.enabled === false
          ? { enabled: false, blurAmount: 0 }
          : {
              enabled: true,
              focusY: Number(ev.args?.y ?? ev.args?.focusY ?? 0.5),
              focusRange: Number(ev.args?.range ?? ev.args?.focusRange ?? 0.22),
              blurAmount: Number(ev.args?.blur ?? ev.args?.blurAmount ?? 1.8),
              bokehBoost: Number(ev.args?.bokeh ?? ev.args?.bokehBoost ?? 0.5),
            };
      break;

    case 'effect': {
      const sub = String(ev.subcmd || '').toLowerCase();
      if (sub === 'clear') {
        state.postProcessing.effects = {};
      } else if (sub === 'disable' || sub === 'off') {
        const target = ev.params?.[0] || ev.args?.effect || ev.args?.name;
        if (target) delete state.postProcessing.effects[target];
      } else if (sub) {
        state.postProcessing.effects[sub] = { ...(ev.args || {}), params: ev.params || [] };
      }
      break;
    }

    case 'light': {
      const lid = String(ev.id || 'cutscene_light');
      if (ev.subcmd === 'remove' || ev.subcmd === 'off') {
        state.lights = state.lights.filter(l => l.id !== lid);
      } else {
        const pos = parseVec(ev.args?.pos ?? ev.args?.position, [mapWidth / 2, mapHeight / 2, 2]);
        const color = parseVec(ev.args?.color, [1, 0.9, 0.7]);
        const intensity = Number(ev.args?.intensity ?? ev.args?.density ?? 1.2);
        const idx = state.lights.findIndex(l => l.id === lid);
        const entry = { id: lid, position: pos, color, intensity, density: intensity };
        if (idx >= 0) state.lights[idx] = { ...state.lights[idx], ...entry };
        else state.lights.push(entry);
      }
      break;
    }

    case 'transition': {
      const effect = String(ev.effect || ev.options?.effect || 'fade').toLowerCase();
      const durationMs = Number(ev.options?.duration) || 300;
      if (
        effect === 'fadeoutbackdrop' ||
        effect === 'fade' ||
        effect === 'fade-out' ||
        effect === 'fade_out'
      ) {
        state.backdropUrl = null;
        state.backdropOptions = null;
      } else if (effect === 'wipe') {
        state.portraitVisible = false;
        state.cutinVisible = false;
      }
      if (isTarget) {
        state.transition = { effect, direction: ev.direction || 'out', durationMs };
        state.banner = `✨ Transition: ${effect}`;
      }
      break;
    }

    case 'vfx':
      if (isTarget || nearTarget) {
        const tid = ev.targetId || ev.args?.target || ev.args?.targetId || null;
        const targetActor = tid ? state.actors[tid] : null;
        const vx = Number.isFinite(Number(ev.x))
          ? Number(ev.x)
          : Number.isFinite(targetActor?.mapX)
            ? targetActor.mapX
            : mapWidth / 2;
        const vy = Number.isFinite(Number(ev.y))
          ? Number(ev.y)
          : Number.isFinite(targetActor?.mapY)
            ? targetActor.mapY
            : mapHeight / 2;
        const vz = Number.isFinite(Number(ev.z))
          ? Number(ev.z)
          : Number.isFinite(targetActor?.mapZ)
            ? targetActor.mapZ + 0.7
            : 1;
        const projected = projectMapCoordsToStage(vx, vy, mapWidth, mapHeight);
        state.vfx.push({
          preset: ev.preset || 'spark',
          x: projected.x,
          y: projected.y,
          mapX: vx,
          mapY: vy,
          z: vz,
          targetId: tid,
        });
      }
      break;

    case 'audio': {
      const sub = String(ev.subcmd || '').toLowerCase();
      if (sub === 'stop') {
        state.audio.bgm = null;
      } else if (sub === 'sfx') {
        state.audio.lastSfx = ev.target || null;
      } else if (sub === 'play' || sub === 'crossfade') {
        state.audio.bgm = ev.target || null;
      }
      break;
    }

    case 'set':
      if (ev.key) {
        state.flags[ev.key] = ev.value;
        if (isTarget) state.banner = `🏷️ ${ev.key} = ${ev.value}`;
      }
      break;

    case 'hook': {
      const action = String(ev.action || '');
      if (action === 'setFlag' && ev.args?.name) {
        state.flags[ev.args.name] = ev.args.value ?? true;
        if (isTarget) state.banner = `🚩 ${ev.args.name} = ${ev.args.value ?? true}`;
      } else if (action === 'playBgm' && ev.args?.name) {
        state.audio.bgm = ev.args.name;
      } else if (action === 'stopBgm') {
        state.audio.bgm = null;
      } else if (action === 'playSfx' && ev.args?.name) {
        state.audio.lastSfx = ev.args.name;
      }
      break;
    }

    case 'choice':
      if (isTarget) {
        state.choice = { options: Array.isArray(ev.options) ? ev.options : [] };
      }
      break;

    case 'dialogue': {
      const actor = ev.actor || '—';
      const charInfo = state.characters[actor.toUpperCase()];
      const rawPortrait =
        ev.meta?.portrait || ev.meta?.sprite || charInfo?.portrait || charInfo?.sprite || null;
      const expr =
        ev.meta?.expression && ev.meta.expression !== 'neutral' ? ev.meta.expression : null;
      state.speaker = actor;
      state.dialogueText = ev.text || '';
      state.expression = expr;
      if (ev.isCutin) {
        state.cutinUrl = rawPortrait;
        state.cutinVisible = Boolean(rawPortrait);
        state.portraitVisible = false;
      } else {
        state.portraitUrl = rawPortrait;
        state.portraitVisible = Boolean(rawPortrait);
        state.cutinVisible = false;
        if (rawPortrait) {
          assignCastSlot(
            state,
            actor,
            rawPortrait,
            expr,
            ev.meta?.slot || ev.meta?.pos || charInfo?.slot || null
          );
        }
      }
      break;
    }

    case 'text':
      state.speaker = ev.args?.speaker || ev.args?.actor || '—';
      state.dialogueText = ev.raw || '';
      break;

    case 'zone':
      state.zoneId = ev.zoneId || null;
      if (isTarget) {
        state.banner = `Transition → ${ev.zoneId || 'zone'} (${ev.options?.effect || 'fade'})`;
      }
      break;

    default:
      break;
  }
}

/**
 * Deterministically evaluate cumulative cutscene stage state up to `targetIndex`.
 * Handles nested `@parallel ... @endparallel` blocks and tracks active `@zone` switches.
 *
 * @param {Array<object>} events - Parsed `.pxc` event list from `parsePxcScript`
 * @param {number} targetIndex - Inclusive 0-based event index to evaluate to
 * @param {{ mapWidth?: number, mapHeight?: number, railSample?: 'start'|'end' }} [options={}]
 */
export function evaluateCutsceneStateAt(events, targetIndex, options = {}) {
  const list = Array.isArray(events) ? events : [];
  const clamped =
    list.length > 0 ? Math.max(0, Math.min(list.length - 1, Number(targetIndex) || 0)) : -1;

  // Infer map dimensions from options or max sprite coordinates in script
  const coordAcc = {
    maxX: Number(options.mapWidth) || 0,
    maxY: Number(options.mapHeight) || 0,
  };
  if (!coordAcc.maxX || !coordAcc.maxY) {
    collectSpriteMaxCoords(list, coordAcc);
  }
  const mapWidth = Math.max(20, coordAcc.maxX || 20);
  const mapHeight = Math.max(16, coordAcc.maxY || 16);

  const state = createInitialEvaluatorState(clamped);

  for (let i = 0; i <= clamped; i++) {
    const ev = list[i];
    if (!ev) continue;
    const isTarget = i === clamped;

    if (isTarget) {
      state.choice = null;
      state.transition = null;
      state.banner = null;
      state.vfx = [];
    }

    applyEventToState(state, ev, {
      isTarget,
      nearTarget: clamped - i <= 1,
      mapWidth,
      mapHeight,
      railSample: isTarget && options.railSample ? options.railSample : 'end',
    });
  }

  return state;
}

/**
 * Evaluates the exact opening frame of a cutscene (frame 0): initial actor placements
 * (`teleport`, `face`, `animate`), initial atmosphere/lighting, and the opening camera
 * framing (sampling the START waypoint of the first `@camera rail` / `@camera` cue
 * before any `@zone` transition or actor walk completes).
 *
 * @param {Array<object>} events - Parsed `.pxc` event list
 * @param {{ mapWidth?: number, mapHeight?: number }} [options={}]
 */
export function evaluateOpeningCutsceneState(events, options = {}) {
  const list = Array.isArray(events) ? events : [];
  const coordAcc = {
    maxX: Number(options.mapWidth) || 0,
    maxY: Number(options.mapHeight) || 0,
  };
  if (!coordAcc.maxX || !coordAcc.maxY) {
    collectSpriteMaxCoords(list, coordAcc);
  }
  const mapWidth = Math.max(20, coordAcc.maxX || 20);
  const mapHeight = Math.max(16, coordAcc.maxY || 16);

  const state = createInitialEvaluatorState(0);
  let hasCamera = false;

  const isPositioningCamera = ev => {
    if (!ev || ev.type !== 'camera') return false;
    const sub = String(ev.subcmd || '').toLowerCase();
    return sub !== 'shake' && sub !== 'bind' && sub !== 'follow' && sub !== 'unbind';
  };

  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!ev) continue;
    if (ev.type === 'zone') break;

    if (ev.type === 'parallel' && Array.isArray(ev.events)) {
      const camChild = ev.events.find(isPositioningCamera);
      for (const child of ev.events) {
        if (child?.type === 'sprite') {
          const sub = String(child.subcmd || '').toLowerCase();
          // Keep opening actor positions (ignore walk/path inside the opening parallel shot)
          if (sub === 'walk' || sub === 'move' || sub === 'path' || sub === 'spline') continue;
        }
        if (child?.type === 'subtitle' || child?.type === 'dialogue') continue;
        applyEventToState(state, child, {
          isTarget: false,
          nearTarget: false,
          mapWidth,
          mapHeight,
          railSample: 'start',
        });
      }
      if (camChild) {
        hasCamera = true;
        break;
      }
      continue;
    }

    if (ev.type === 'sprite') {
      const sub = String(ev.subcmd || '').toLowerCase();
      if (sub === 'walk' || sub === 'move' || sub === 'path' || sub === 'spline') {
        if (hasCamera) break;
        continue;
      }
    }

    if (ev.type === 'dialogue' || ev.type === 'subtitle' || ev.type === 'wait') {
      if (hasCamera) break;
      continue;
    }

    applyEventToState(state, ev, {
      isTarget: false,
      nearTarget: false,
      mapWidth,
      mapHeight,
      railSample: 'start',
    });

    if (isPositioningCamera(ev)) {
      hasCamera = true;
      break;
    }
  }

  state.hasAuthoredCamera = hasCamera;
  return state;
}

export default {
  evaluateCutsceneStateAt,
  evaluateOpeningCutsceneState,
  evaluateEasing,
  parseWaypointTokens,
  projectMapCoordsToStage,
  reduceCameraCommand,
  sampleMovementPath,
  unprojectStageToMapCoords,
};
