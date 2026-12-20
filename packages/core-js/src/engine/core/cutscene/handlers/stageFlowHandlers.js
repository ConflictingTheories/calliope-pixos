import { debug } from '../../../utils/debugLogger.js';
import { resolveTransition } from '../../render/TransitionManager.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';

/**
 * Evaluates condition.
 * @param {PxcPlayer} player - Player.
 * @param {string} [expr] - Expr.
 * @returns {boolean}
 */
export function evaluateCondition(player, expr = '') {
  const vars = player._vars || player.variables || {};
  const world =
    player.engine?.getContext?.()?.world || player.engine?.spritz?.world || player.engine?.world;
  const charMgr = world?.characters || null;
  const unitDb = player.engine?.unitDatabase || null;

  const getSheet = charId =>
    charMgr?.getCharacter?.(charId) ||
    unitDb?.getSheet?.(charId) ||
    unitDb?.getUnit?.(charId)?.sheet ||
    null;

  const checkHasItem = (charId, itemId) => {
    const sheet = charId ? getSheet(charId) : null;
    if (sheet && typeof sheet.hasItem === 'function') return sheet.hasItem(itemId);
    if (charMgr) {
      for (const s of charMgr.characters.values()) {
        if (s.hasItem?.(itemId)) return true;
      }
    }
    const inv = player.engine?.store?.get?.('inventory');
    if (Array.isArray(inv)) return inv.includes(itemId);
    return false;
  };

  const readVar = rawKey => {
    const k = String(rawKey || '').trim();
    const fnMatch = k.match(/^(has_item|has_status|stat)\(([^,)]+)(?:,\s*([^)]+))?\)$/);
    if (fnMatch) {
      const [, fnName, arg1, arg2] = fnMatch;
      const a1 = arg1.trim().replace(/^["']|["']$/g, '');
      const a2 = arg2 ? arg2.trim().replace(/^["']|["']$/g, '') : null;
      if (fnName === 'has_item') {
        return a2 ? checkHasItem(a1, a2) : checkHasItem(null, a1);
      }
      if (fnName === 'has_status') {
        const sheet = getSheet(a1);
        return Boolean(sheet?.hasStatus?.(a2));
      }
      if (fnName === 'stat') {
        const sheet = getSheet(a1);
        const derived = sheet?.getDerivedStats?.();
        return derived?.[a2] ?? derived?.[a2?.toLowerCase()] ?? derived?.[a2?.toUpperCase()];
      }
    }

    if (k.startsWith('item:')) {
      return checkHasItem(null, k.slice(5));
    }
    if (k.startsWith('inventory.')) {
      return checkHasItem(null, k.slice(10));
    }

    const parts = k.split('.');
    if (parts.length >= 2) {
      const sheet = getSheet(parts[0]);
      if (sheet) {
        if (parts[1] === 'level') return sheet.level;
        if (parts[1] === 'stats' && parts[2]) {
          const derived = sheet.getDerivedStats?.();
          return (
            derived?.[parts[2]] ??
            derived?.[parts[2].toLowerCase()] ??
            derived?.[parts[2].toUpperCase()]
          );
        }
        if (parts[1] === 'resources' && parts[2]) {
          return sheet.resources?.[parts[2]] ?? sheet.resources?.[parts[2].toLowerCase()];
        }
      }
    }

    if (k in vars) return vars[k];
    if (player.engine?.stateRegistry?.hasFlag?.(k)) {
      return player.engine.stateRegistry.getFlag(k);
    }
    if (player.engine?.store?.has?.(k)) return player.engine.store.get(k);
    if (player.engine?.store?.get) {
      try {
        const v = player.engine.store.get(k);
        if (v !== undefined) return v;
      } catch {
        // Store.get throws when key is absent; treat as undefined
      }
    }
    return undefined;
  };

  const m = String(expr)
    .trim()
    .match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
  if (!m) {
    const val = readVar(String(expr).trim());
    return Boolean(val && val !== 'false' && val !== '0');
  }
  const [, key, op, rawRhs] = m;
  const lhs = readVar(key);
  const rhsClean = rawRhs.trim().replace(/^["']|["']$/g, '');
  const lhsNum = Number(lhs);
  const rhsNum = Number(rhsClean);
  const bothNumeric =
    lhs !== undefined && lhs !== '' && !Number.isNaN(lhsNum) && !Number.isNaN(rhsNum);
  const a = bothNumeric ? lhsNum : String(lhs ?? '');
  const b = bothNumeric ? rhsNum : rhsClean;
  switch (op) {
    case '==':
      return a === b;
    case '!=':
      return a !== b;
    case '>':
      return a > b;
    case '<':
      return a < b;
    case '>=':
      return a >= b;
    case '<=':
      return a <= b;
    default:
      return false;
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} zoneId - Zone ID.
 * @param {{ effect?: any, duration?: number }} [options] - Options.
 * @returns {Promise<void>}
 */
export async function handleZoneCommand(player, zoneId, options = {}) {
  if (!zoneId) return;
  const world = player.engine?.getContext?.()?.world || player.engine?.spritz?.world;
  if (!world) return;
  player._cutsceneChangedZone = true;
  const effect = options.effect || 'fade';
  const duration = Number(options.duration ?? 450);
  const rm = player.engine?.renderManager;
  if (rm?.startTransition && effect !== 'none') {
    await rm.startTransition({ effect, direction: 'out', duration: Math.round(duration / 2) });
  }
  const zip = world.spritz?.zip || player.engine?.spritz?.zip;
  if (zip && typeof world.loadZoneFromZip === 'function') {
    await world.loadZoneFromZip(zoneId, zip, false, null);
  } else if (typeof world.loadZone === 'function') {
    await world.loadZone(zoneId);
  }
  if (rm?.startTransition && effect !== 'none') {
    await rm.startTransition({ effect, direction: 'in', duration: Math.round(duration / 2) });
  }
}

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
 * Shared by runtime `PxcPlayer`, deterministic `PxcEvaluator`, and Studio stage gizmos.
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
function facingFromDelta(dx, dy) {
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'E' : 'W';
  return dy > 0 ? 'S' : 'N';
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} targetId - Target ID.
 * @param {string} subcmd - Subcmd.
 * @param {Array} [params] - Params.
 * @param {{ name?: string, duration?: number, ease?: string, speed?: number, lookAt?: string, anim?: string }} [args] - Args.
 * @returns {Promise<void>}
 */
export async function handleSpriteCommand(player, targetId, subcmd, params = [], args = {}) {
  const world = player.engine?.getContext?.()?.world || player.engine?.spritz?.world;
  const zone = world?.currentZone;
  const spr = zone?.getSpriteById?.(targetId) || world?.spriteDict?.[targetId];
  if (!spr) return;
  const cmd = String(subcmd || '').toLowerCase();
  const resolveLookAtFacing = (cx, cy) => {
    const lookTargetId = args.lookAt || args.lookat;
    if (!lookTargetId) return null;
    const other = zone?.getSpriteById?.(lookTargetId) || world?.spriteDict?.[lookTargetId];
    if (!other?.pos) return null;
    return facingFromDelta((other.pos.x ?? cx) - cx, (other.pos.y ?? cy) - cy);
  };

  if ((cmd === 'animate' || cmd === 'anim') && (params[0] || args.name)) {
    spr.playAnimation?.(args.name || params[0]);
  } else if (cmd === 'face' && params[0]) {
    spr.setFacing?.(params[0]);
  } else if (cmd === 'hide') {
    spr.visible = false;
  } else if (cmd === 'show') {
    spr.visible = true;
  } else if (cmd === 'teleport' && params.length >= 2) {
    const tx = Number(params[0]);
    const ty = Number(params[1]);
    const tz =
      params[2] !== undefined
        ? Number(params[2])
        : (zone?.getHeight?.(tx, ty, spr.pos?.z) ?? spr.pos?.z ?? 0);
    if (spr.pos) {
      spr.pos.x = tx;
      spr.pos.y = ty;
      spr.pos.z = tz;
    }
  } else if (cmd === 'path' || cmd === 'spline') {
    const parsedPts = parseWaypointTokens(params);
    if (parsedPts.length === 0) return;
    const startPt = {
      x: spr.pos?.x ?? parsedPts[0].x,
      y: spr.pos?.y ?? parsedPts[0].y,
      z: spr.pos?.z ?? parsedPts[0].z ?? null,
    };
    const firstDist = Math.hypot(parsedPts[0].x - startPt.x, parsedPts[0].y - startPt.y);
    const waypoints = firstDist > 0.05 ? [startPt, ...parsedPts] : parsedPts;
    if (waypoints.length < 2) {
      const only = waypoints[0];
      if (spr.pos) {
        spr.pos.x = only.x;
        spr.pos.y = only.y;
        const hz = only.z ?? zone?.getHeight?.(only.x, only.y, spr.pos.z);
        if (typeof hz === 'number' && !Number.isNaN(hz)) spr.pos.z = hz;
      }
      return;
    }
    const ease = args.ease || 'smoothstep';
    const totalLen = waypoints.reduce(
      (acc, pt, i) =>
        i === 0 ? 0 : acc + Math.hypot(pt.x - waypoints[i - 1].x, pt.y - waypoints[i - 1].y),
      0
    );
    const speed = Number(args.speed);
    const durationMs =
      args.duration !== undefined
        ? Math.max(50, Number(args.duration) || 800)
        : Number.isFinite(speed) && speed > 0
          ? Math.max(100, Math.round((totalLen / speed) * 1000))
          : Math.max(400, Math.round(totalLen * 220));
    const steps = Math.max(2, Math.round(durationMs / 32));
    spr.playAnimation?.(args.anim || 'walk');
    let prevX = waypoints[0].x;
    let prevY = waypoints[0].y;
    for (let s = 1; s <= steps; s++) {
      if (player.skipRequested || !player.playbackMachine.matches('playing')) break;
      const pt = sampleMovementPath(waypoints, s / steps, ease);
      const face = resolveLookAtFacing(pt.x, pt.y) || facingFromDelta(pt.x - prevX, pt.y - prevY);
      if (face) spr.setFacing?.(face);
      prevX = pt.x;
      prevY = pt.y;
      if (spr.pos) {
        spr.pos.x = pt.x;
        spr.pos.y = pt.y;
        const hz = pt.z ?? zone?.getHeight?.(pt.x, pt.y, spr.pos.z);
        if (typeof hz === 'number' && !Number.isNaN(hz)) spr.pos.z = hz;
      }
      await player.wait(Math.round(durationMs / steps));
    }
    const endPt = waypoints[waypoints.length - 1];
    if (spr.pos) {
      spr.pos.x = endPt.x;
      spr.pos.y = endPt.y;
      const hz = endPt.z ?? zone?.getHeight?.(endPt.x, endPt.y, spr.pos.z);
      if (typeof hz === 'number' && !Number.isNaN(hz)) spr.pos.z = hz;
    }
    spr.playAnimation?.('idle');
  } else if ((cmd === 'walk' || cmd === 'move') && params.length >= 2) {
    const tx = Number(params[0]);
    const ty = Number(params[1]);
    const startX = spr.pos?.x ?? tx;
    const startY = spr.pos?.y ?? ty;
    const dx = tx - startX;
    const dy = ty - startY;
    const dist = Math.hypot(dx, dy);
    const speed = Number(args.speed);
    const durationMs =
      args.duration !== undefined
        ? Number(args.duration)
        : Number.isFinite(speed) && speed > 0 && dist > 0
          ? Math.max(100, Math.round((dist / speed) * 1000))
          : cmd === 'walk'
            ? 550
            : 350;
    const ease = args.ease || 'linear';
    const initialFace = resolveLookAtFacing(startX, startY) || facingFromDelta(dx, dy);
    if (initialFace) spr.setFacing?.(initialFace);
    if (cmd === 'walk' || typeof spr.arcMoveTo !== 'function') {
      spr.playAnimation?.(args.anim || 'walk');
      const steps = Math.max(1, Math.round(durationMs / 32));
      for (let s = 1; s <= steps; s++) {
        if (player.skipRequested || !player.playbackMachine.matches('playing')) break;
        const t = evaluateEasing(s / steps, ease);
        const nx = startX + dx * t;
        const ny = startY + dy * t;
        const lookFace = resolveLookAtFacing(nx, ny);
        if (lookFace) spr.setFacing?.(lookFace);
        if (spr.pos) {
          spr.pos.x = nx;
          spr.pos.y = ny;
          const hz = zone?.getHeight?.(nx, ny, spr.pos.z);
          if (typeof hz === 'number' && !Number.isNaN(hz)) spr.pos.z = hz;
        }
        await player.wait(Math.round(durationMs / steps));
      }
      if (spr.pos) {
        spr.pos.x = tx;
        spr.pos.y = ty;
        const hz = zone?.getHeight?.(tx, ty, spr.pos.z);
        if (typeof hz === 'number' && !Number.isNaN(hz)) spr.pos.z = hz;
      }
      spr.playAnimation?.('idle');
    } else {
      spr.arcMoveTo({ x: tx, y: ty }, { durationMs });
      await player.wait(durationMs);
    }
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {*} events - Events.
 * @returns {Promise<void>}
 */
export async function handleParallel(player, events) {
  if (!Array.isArray(events) || events.length === 0) return;
  const promises = events.map(evt => player.handleEvent(evt));
  await Promise.allSettled(promises);
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {number} duration - Duration.
 */
export function handleHitstop(player, duration) {
  const ms = Number(duration) || 150;
  if (ms > 0 && player.engine?.hitStop) {
    player.engine.hitStop(ms);
    debug('PxcPlayer', `Hit-stop: ${ms}ms`);
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} unitId - Unit ID.
 * @param {{ duration?: number, distance?: any, yaw?: any, pitch?: any, [key: string]: any }} [options] - Options.
 * @returns {Promise<void>}
 */
export async function handleStageMode(player, unitId, options = {}) {
  const cam = player.engine?.renderManager?.camera;
  const ce = player.engine?.renderManager?.cameraEffects;
  const zone = player.engine?.spritz?.world?.currentZone;
  const duration = Number(options.duration ?? 500);

  if (unitId && zone) {
    const spr = zone.getSpriteById?.(unitId);
    if (spr) {
      player._cutsceneChangedCamera = true;
      cam?.pushCutaway?.({
        target: [spr.pos?.x ?? 0, spr.pos?.y ?? 0, spr.pos?.z ?? 0],
        distance: Number(options.distance ?? 8),
        yaw: Number(options.yaw ?? 0),
        pitch: Number(options.pitch ?? 45),
        durationMs: duration,
      });
      if (options.flash) {
        ce?.flash?.({ color: options.flashColor || [1, 1, 1, 1], duration: 0.15 });
      }
      if (options.hitstop) {
        player.engine?.hitStop(options.hitstop);
      }
    }
  }

  await player.wait(duration);
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {boolean} enabled - Enabled.
 */
export function handleLive3d(player, enabled) {
  const cam = player.engine?.renderManager?.camera;
  if (!cam) return;

  if (enabled) {
    player._live3dActivated = true;
    player._cutsceneChangedCamera = true;
    cam.enableOrbitMode?.({
      autoRotate: true,
      speed: 0.3,
      minPitch: 20,
      maxPitch: 70,
      distance: 15,
    });
    debug('PxcPlayer', 'Live 3D Stage Mode: ENABLED');
  } else {
    player._live3dActivated = false;
    cam.disableOrbitMode?.();
    debug('PxcPlayer', 'Live 3D Stage Mode: DISABLED');
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {*} actor - Actor.
 * @param {*} verb - Verb.
 * @param {{ duration?: number, x?: number, y?: number, intensity?: any }} [args] - Args.
 * @returns {Promise<void>}
 */
export async function doAction(player, actor, verb, args = {}) {
  debug('PxcPlayer', 'Action:', actor, verb, args);

  const world = player.engine?.getContext?.()?.world || player.engine?.spritz?.world;
  const zone = world?.currentZone;
  const spr = actor ? zone?.getSpriteById?.(actor) || world?.spriteDict?.[actor] : null;
  const durationMs = Number(args.duration ?? 300);

  switch (verb) {
    case 'moveTo': {
      const tx = args.x !== undefined ? Number(args.x) : undefined;
      const ty = args.y !== undefined ? Number(args.y) : undefined;
      if (spr && Number.isFinite(tx) && Number.isFinite(ty)) {
        await handleSpriteCommand(player, actor, 'walk', [tx, ty], {
          ...args,
          duration: durationMs,
        });
      } else {
        await player.wait(durationMs);
      }
      break;
    }
    case 'fadeIn': {
      if (spr) spr.visible = true;
      await player.wait(Number(args.duration ?? 500));
      break;
    }
    case 'fadeOut': {
      await player.wait(Number(args.duration ?? 500));
      if (spr) spr.visible = false;
      break;
    }
    case 'shake': {
      const ce = player.engine?.renderManager?.cameraEffects;
      const dur = Number(args.duration ?? 200);
      const intensity = Number(args.intensity ?? 0.3);
      if (ce?.startShake) {
        ce.startShake({ intensity, duration: dur / 1000 });
        player._cutsceneChangedCamera = true;
      }
      await player.wait(dur);
      break;
    }
    default:
      console.warn('[PxcPlayer] Unknown action verb:', verb);
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} action - Action.
 * @param {{ name?: string, value?: any }} args - Args.
 * @returns {Promise<void>}
 */
export async function doHook(player, action, args) {
  debug('PxcPlayer', 'Hook:', action, args);

  switch (action) {
    case 'playBgm':
      player.playBgm(args.name);
      break;

    case 'playSfx':
      player.playSfx(args.name);
      break;

    case 'playVoice':
      await player.playVoiceBlocking(args.name);
      break;

    case 'stopBgm':
      player.stopBgm();
      break;

    case 'stopAll':
      player.stopAll();
      break;

    case 'setFlag':
      if (player.engine?.store && args.name) {
        player.engine.store.set(args.name, args.value ?? true);
      }
      break;

    case 'runScript': {
      const scriptRef = args?.name || args?.path;
      if (scriptRef) {
        try {
          if (typeof player.engine?.spritz?.interpreter?.runScript === 'function') {
            await player.engine.spritz.interpreter.runScript(scriptRef);
          } else {
            const zip = player.engine?.spritz?.zip || player.engine?.spritz?.world?.zip;
            const entry =
              zip?.file?.(scriptRef) ||
              zip?.file?.(`scripts/${scriptRef}.pxs`) ||
              zip?.file?.(`triggers/${scriptRef}.pxs`);
            if (entry && typeof entry.async === 'function') {
              const interpreter = new PixoScriptInterpreter(player.engine);
              const zone = player.engine?.spritz?.world?.currentZone || null;
              interpreter.setScope({ _this: zone, zone, map: zone });
              interpreter.initLibrary();
              await interpreter.run(await entry.async('string'));
            }
          }
        } catch (err) {
          console.warn('[PxcPlayer] Script execution failed:', scriptRef, err);
        }
      }
      break;
    }

    default:
      console.warn('[PxcPlayer] Unknown hook action:', action);
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {*} effect - Effect.
 * @param {Object} [options] - Options.
 * @returns {Promise<void>}
 */
export async function doTransition(player, effect, options = {}) {
  debug('PxcPlayer', 'Transition:', effect, options);
  const resolved = resolveTransition(effect, options);
  if (resolved.kind === 'none') return;

  if (resolved.unknown) {
    console.warn(`[PxcPlayer] Unknown transition effect "${effect}"; falling back to "fade".`);
  }

  if (typeof player.callbacks.onTransition === 'function') {
    await player.callbacks.onTransition(resolved, options);
    return;
  }

  if (resolved.kind === 'pixel' && typeof player.engine?.playPixelTransition === 'function') {
    await player.engine.playPixelTransition(resolved.type, {
      ...options,
      direction: resolved.direction,
      duration: resolved.durationMs,
    });
    return;
  }

  if (player.engine?.renderManager?.startTransition) {
    await player.engine.renderManager.startTransition({
      ...options,
      effect: resolved.effect || 'fade',
      direction: resolved.direction,
      duration: resolved.durationMs,
    });
  } else {
    await player.wait(resolved.durationMs);
  }
}
