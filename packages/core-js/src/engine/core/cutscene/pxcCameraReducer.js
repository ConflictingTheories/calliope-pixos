/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { radToDeg } from 'pixospritz-math';
import { parseWaypointTokens } from './handlers/stageFlowHandlers.js';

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
      const railYawDeg =
        args.yaw !== undefined && Number.isFinite(Number(args.yaw))
          ? radToDeg(Number(args.yaw))
          : undefined;
      const railPitchDeg =
        args.pitch !== undefined && Number.isFinite(Number(args.pitch))
          ? Math.max(5, Math.min(82, radToDeg(Number(args.pitch))))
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
