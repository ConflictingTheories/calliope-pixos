/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure easing and Catmull-Rom spline path utilities for cutscene actor movement.
 * Shared across `stageFlowHandlers.js`, `PxcEvaluator.js`, and Studio stage gizmos.
 */

/**
 * Evaluate a normalized easing curve for cutscene movement & camera rails.
 * @param {number} t - Progress in [0, 1].
 * @param {string} [ease='smoothstep'] - Easing curve name.
 * @returns {number}
 */
export function evaluateEasing(t, ease = 'smoothstep') {
  const u = Math.max(0, Math.min(1, Number(t) || 0));
  switch (String(ease || 'smoothstep').toLowerCase()) {
    case 'linear':
      return u;
    case 'quadin':
    case 'easein':
      return u * u;
    case 'quadout':
    case 'easeout':
      return u * (2 - u);
    case 'quadinout':
    case 'easeinout':
      return u < 0.5 ? 2 * u * u : -1 + (4 - 2 * u) * u;
    case 'smoothstep':
    default:
      return u * u * (3 - 2 * u);
  }
}

/**
 * Parse a list of `(x,y)` or `(x,y,z)` waypoint tokens into `{ x, y, z }` points.
 * @param {Array<string>} tokens
 * @returns {Array<{ x: number, y: number, z: number|null }>}
 */
export function parseWaypointTokens(tokens = []) {
  const out = [];
  for (const raw of tokens || []) {
    const cleaned = String(raw || '')
      .replace(/[()[\]]/g, '')
      .trim();
    if (!cleaned) continue;
    const nums = cleaned.split(',').map(Number);
    if (nums.length >= 2 && nums.every(n => Number.isFinite(n))) {
      out.push({ x: nums[0], y: nums[1], z: nums.length >= 3 ? nums[2] : null });
    }
  }
  return out;
}

/**
 * Sample a Catmull-Rom spline through 2+ waypoints at progress `u` in [0, 1].
 * @param {Array<{ x: number, y: number, z?: number|null }>} waypoints
 * @param {number} u
 * @param {string} [ease='smoothstep']
 * @returns {{ x: number, y: number, z: number|null }}
 */
export function sampleMovementPath(waypoints, u, ease = 'smoothstep') {
  if (!Array.isArray(waypoints) || waypoints.length === 0) {
    return { x: 0, y: 0, z: null };
  }
  if (waypoints.length === 1) {
    return { x: waypoints[0].x, y: waypoints[0].y, z: waypoints[0].z ?? null };
  }
  const eased = evaluateEasing(u, ease);
  const n = waypoints.length - 1;
  const scaled = Math.max(0, Math.min(n, eased * n));
  const idx = Math.min(n - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const p0 = waypoints[Math.max(0, idx - 1)];
  const p1 = waypoints[idx];
  const p2 = waypoints[Math.min(n, idx + 1)];
  const p3 = waypoints[Math.min(n, idx + 2)];

  const cr = (a, b, c, d, t) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
    );
  };

  const hasZ = Number.isFinite(p1.z) && Number.isFinite(p2.z);
  return {
    x: cr(p0.x, p1.x, p2.x, p3.x, localT),
    y: cr(p0.y, p1.y, p2.y, p3.y, localT),
    z: hasZ ? cr(p0.z ?? p1.z, p1.z, p2.z, p3.z ?? p2.z, localT) : null,
  };
}

/**
 * Resolve cardinal facing direction from a 2D delta vector.
 * @param {number} dx
 * @param {number} dy
 * @returns {'N'|'S'|'E'|'W'|null}
 */
export function facingFromDelta(dx, dy) {
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'E' : 'W';
  return dy > 0 ? 'S' : 'N';
}
