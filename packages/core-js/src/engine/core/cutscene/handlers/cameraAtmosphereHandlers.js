import {
  ATMOSPHERE_PRESETS,
  ATMOSPHERE_ALIASES,
  resolveAtmosphereConfig,
} from '../../scene/atmospherePresets.js';

/**
 * Parses vec.
 * @param {string} raw - Raw.
 * @param {string} fallback - Fallback.
 * @returns {number[]}
 */
export function parseVec(raw, fallback) {
  if (Array.isArray(raw)) return raw.map(Number);
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[()[\]]/g, '').trim();
    if (cleaned.startsWith('#') && cleaned.length === 7) {
      return [
        parseInt(cleaned.slice(1, 3), 16) / 255,
        parseInt(cleaned.slice(3, 5), 16) / 255,
        parseInt(cleaned.slice(5, 7), 16) / 255,
      ];
    }
    const nums = cleaned.split(',').map(Number);
    if (nums.length > 0 && nums.every(n => Number.isFinite(n))) return nums;
  }
  return fallback;
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} subcmd - Subcmd.
 * @param {{ map?: any }} [params] - Params.
 * @param {{ intensity?: any, duration?: number, distance?: any, yaw?: any, [key: string]: any }} [args] - Args.
 * @returns {Promise<void>}
 */
export async function handleCameraCommand(player, subcmd, params = [], args = {}) {
  const cam = player.engine?.renderManager?.camera;
  const ce = player.engine?.renderManager?.cameraEffects;
  const cmd = String(subcmd || '').toLowerCase();
  if (cmd === 'shake') {
    const intensity = Number(params[0] ?? args.intensity ?? 0.3);
    const durationSec = Number(params[1] ?? args.duration ?? 300) / 1000;
    ce?.startShake?.({ intensity, duration: durationSec });
    player._cutsceneChangedCamera = true;
  } else if (cmd === 'zoom') {
    const dist = Number(params[0] ?? args.distance ?? 10);
    cam?.pushCutaway?.({
      distance: dist,
      ...(args.yaw !== undefined ? { yaw: Number(args.yaw) } : {}),
      ...(args.pitch !== undefined ? { pitch: Number(args.pitch) } : {}),
      ...(args.fov !== undefined ? { fov: Number(args.fov) } : {}),
      durationMs: Number(args.duration ?? 300),
    });
    player._cutsceneChangedCamera = true;
  } else if (cmd === 'pan') {
    cam?.snapYaw?.(Number(params[0] ?? 90), Number(args.duration ?? 250));
    player._cutsceneChangedCamera = true;
  } else if (cmd === 'pop') {
    cam?.popCutaway?.(Number(params[0] ?? args.duration ?? 280));
  } else if (cmd === 'bind' || cmd === 'follow') {
    const targetId = params[0] ?? args.target ?? args.id ?? 'avatar';
    const durationMs = Number(args.duration ?? 250);
    cam?.bindTarget?.(targetId, { snap: durationMs <= 0 });
    player._cutsceneReboundCamera = true;
  } else if (cmd === 'unbind') {
    cam?.unbindTarget?.();
    player._cutsceneReboundCamera = true;
  } else if (cmd === 'focus') {
    const rawTarget = params[0] ?? args.target;
    const durationMs = Number(args.duration ?? 350);
    const opts = {
      durationMs,
      ...(args.distance !== undefined ? { distance: Number(args.distance) } : {}),
      ...(args.yaw !== undefined ? { yaw: Number(args.yaw) } : {}),
      ...(args.pitch !== undefined ? { pitch: Number(args.pitch) } : {}),
    };
    if (typeof rawTarget === 'string' && !rawTarget.includes(',')) {
      cam?.focusOn?.(rawTarget, opts);
    } else {
      const coords = parseVec(rawTarget, null);
      if (coords && coords.length >= 2) {
        cam?.focusOn?.([coords[0], coords[1], coords[2] ?? 0], opts);
      }
    }
    player._cutsceneChangedCamera = true;
  } else if (cmd === 'reset') {
    const durationMs = Number(params[0] ?? args.duration ?? 280);
    if (player._live3dActivated) {
      cam?.disableOrbitMode?.();
      player._live3dActivated = false;
    }
    ce?.stopShake?.();
    ce?.resetZoom?.();
    if (player._cameraSnapshot) {
      cam?.restore?.(player._cameraSnapshot, {
        durationMs,
        preserveBinding: player._cutsceneReboundCamera,
      });
    } else {
      cam?.clearCutaways?.(durationMs);
    }
    player._cutsceneChangedCamera = false;
  } else if (cmd === 'target' || args.target !== undefined) {
    const rawTarget = args.target ?? params[0];
    const coords = Array.isArray(rawTarget)
      ? rawTarget.map(Number)
      : String(rawTarget ?? '')
          .replace(/[()]/g, '')
          .split(',')
          .map(Number);
    if (coords.length >= 2 && coords.every(n => Number.isFinite(n))) {
      const target = [coords[0], coords[1], coords[2] ?? 0];
      const durationMs = Number(args.duration ?? 400);
      if (typeof cam?.pushCutaway === 'function') {
        cam.pushCutaway({
          target,
          ...(args.distance !== undefined ? { distance: Number(args.distance) } : {}),
          ...(args.yaw !== undefined ? { yaw: Number(args.yaw) } : {}),
          ...(args.pitch !== undefined ? { pitch: Number(args.pitch) } : {}),
          durationMs,
        });
      } else if (cam?.cameraTarget) {
        cam.cameraTarget.x = target[0];
        cam.cameraTarget.y = target[1];
        cam.cameraTarget.z = target[2];
        cam.updateViewFromAngles?.();
      }
      player._cutsceneChangedCamera = true;
    }
  } else if ((cmd === 'spline' || cmd === 'rail') && cam) {
    const keyframes = params
      .map(tok => tok.replace(/[()]/g, '').split(',').map(Number))
      .filter(coords => coords.length >= 2 && coords.every(n => !Number.isNaN(n)))
      .map(c => ({ x: c[0], y: c[1], z: c[2] ?? 0 }));
    if (keyframes.length < 2) return;

    player._cutsceneChangedCamera = true;
    const durationMs = Math.max(50, Number(args.duration ?? 1200));
    const steps = Math.max(2, Math.round(durationMs / 32));
    const catmullRom = (p0, p1, p2, p3, t) => {
      const t2 = t * t;
      const t3 = t2 * t;
      return (
        0.5 *
        (2 * p1 +
          (-p0 + p2) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
          (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
      );
    };

    const sampleSpline = u => {
      const n = keyframes.length - 1;
      const scaled = Math.max(0, Math.min(n, u * n));
      const idx = Math.min(n - 1, Math.floor(scaled));
      const localT = scaled - idx;
      const p0 = keyframes[Math.max(0, idx - 1)];
      const p1 = keyframes[idx];
      const p2 = keyframes[Math.min(n, idx + 1)];
      const p3 = keyframes[Math.min(n, idx + 2)];
      return {
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
        y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
      };
    };

    if (args.distance !== undefined) cam.cameraDistance = Number(args.distance);
    if (args.yaw !== undefined) cam.yaw = Number(args.yaw);
    if (args.pitch !== undefined) cam.pitch = Number(args.pitch);

    const applyFocus = pt => {
      if (typeof cam._setFocusPoint === 'function') {
        cam._setFocusPoint(pt.x, pt.y, pt.z);
      } else if (cam.cameraTarget) {
        cam.cameraTarget.x = pt.x;
        cam.cameraTarget.y = pt.y;
        cam.cameraTarget.z = pt.z;
      }
      cam.updateViewFromAngles?.();
    };

    const gen = player._playGen;
    const prevRigManaged = cam._rigManaged;
    const prevRailActive = cam._railActive;
    cam._rigManaged = true;
    cam._railActive = true;
    cam._rigTween = null;
    cam._yawTargetDeg = undefined;
    cam._pitchTargetDeg = undefined;
    try {
      for (let s = 1; s <= steps; s++) {
        const active =
          typeof player.isRunActive === 'function'
            ? player.isRunActive(gen)
            : !player.skipRequested && player.playbackMachine.matches('playing');
        if (!active) break;
        const rawU = s / steps;
        const smoothU = rawU * rawU * (3 - 2 * rawU);
        applyFocus(sampleSpline(smoothU));
        await player.wait(Math.round(durationMs / steps));
      }
      if (gen === player._playGen) {
        applyFocus(keyframes[keyframes.length - 1]);
      }
    } finally {
      if (gen === player._playGen) {
        cam._rigManaged = prevRigManaged;
        cam._railActive = prevRailActive;
      }
    }
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} subcmd - Subcmd.
 * @param {Array} [params] - Params.
 * @param {{ color?: string, duration?: number, intensity?: any, effect?: any, name?: string }} [args] - Args.
 */
export function handleEffectCommand(player, subcmd, params = [], args = {}) {
  const em = player.engine?.renderManager?.effectManager;
  const ce = player.engine?.renderManager?.cameraEffects;
  if (!em && !ce) return;
  const cmd = String(subcmd || '').trim();
  if (cmd === 'flash') {
    const col = parseVec(args.color, [1, 1, 1, 1]);
    ce?.flash?.({
      color: col,
      duration: Number(params[0] ?? args.duration ?? 200) / 1000,
    });
    if (em?.applyEffect) {
      const dur = Number(params[0] ?? args.duration ?? 200);
      em.applyEffect('colorGrade', {
        uFlash: Number(args.intensity ?? 0.85),
        uFlashColor: col.slice(0, 3),
      });
      em.tweenEffectParams?.('colorGrade', { uFlash: 0.0 }, dur, false);
    }
  } else if (cmd === 'clear') {
    em?.clearEffects?.();
  } else if (cmd === 'disable' || cmd === 'off') {
    const target = params[0] || args.effect || args.name;
    if (target) em?.disableEffect?.(target);
  } else if (cmd) {
    const uniformParams = {};
    for (const [k, v] of Object.entries(args || {})) {
      if (k === 'duration' || k === 'effect' || k === 'name') continue;
      uniformParams[k] = typeof v === 'string' && v.includes(',') ? parseVec(v, v) : v;
    }
    const dur = Number(args.duration ?? 0);
    if (dur > 0 && em?.tweenEffectParams && Object.keys(uniformParams).length > 0) {
      em.tweenEffectParams(cmd, uniformParams, dur);
    } else {
      em?.applyEffect?.(cmd, Object.keys(uniformParams).length > 0 ? uniformParams : null);
    }
  }
}

export { ATMOSPHERE_PRESETS, ATMOSPHERE_ALIASES };

/**
 * @param {PxcPlayer} player - Player.
 * @param {boolean} enabled - Enabled.
 * @param {{ color?: string, near?: any, far?: any }} [args] - Args.
 */
export function handleFogCommand(player, enabled, args = {}) {
  const rm = player.engine?.renderManager;
  if (!rm) return;
  rm.fogEnabled = Boolean(enabled);
  if (args.color !== undefined) rm.fogColor = parseVec(args.color, [0.08, 0.08, 0.16]);
  if (args.near !== undefined) rm.fogNear = Number(args.near);
  if (args.far !== undefined) rm.fogFar = Number(args.far);
  rm.fogConfig = {
    enabled: rm.fogEnabled,
    color: rm.fogColor,
    near: rm.fogNear,
    far: rm.fogFar,
  };
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {boolean} enabled - Enabled.
 * @param {{ threshold?: any, intensity?: any, radius?: number, duration?: number }} [args] - Args.
 */
export function handleBloomCommand(player, enabled, args = {}) {
  const em = player.engine?.renderManager?.effectManager;
  if (!em) return;
  if (!enabled) {
    em.disableEffect?.('bloom');
    return;
  }
  const params = {
    ...(args.threshold !== undefined ? { uThreshold: Number(args.threshold) } : {}),
    ...(args.intensity !== undefined ? { uIntensity: Number(args.intensity) } : {}),
    ...(args.radius !== undefined ? { uRadius: Number(args.radius) } : {}),
  };
  const dur = Number(args.duration ?? 0);
  if (dur > 0 && em.tweenEffectParams && Object.keys(params).length > 0) {
    em.tweenEffectParams('bloom', params, dur);
  } else if (em.applyEffect) {
    em.applyEffect('bloom', params);
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {boolean} enabled - Enabled.
 * @param {{ y?: number, focusY?: any, range?: any, focusRange?: any, [key: string]: any }} [args] - Args.
 */
export function handleFocalCommand(player, enabled, args = {}) {
  const em = player.engine?.renderManager?.effectManager;
  if (!em) return;
  if (!enabled) {
    em.disableEffect?.('focalShift');
    return;
  }
  const params = {
    uFocusY: Number(args.y ?? args.focusY ?? 0.5),
    uFocusRange: Number(args.range ?? args.focusRange ?? 0.22),
    uBlurAmount: Number(args.blur ?? args.blurAmount ?? 1.8),
    uBokehBoost: Number(args.bokeh ?? args.bokehBoost ?? 0.5),
    uTiltAngle: Number(args.tilt ?? args.tiltAngle ?? 0.0),
  };
  const dur = Number(args.duration ?? 0);
  if (dur > 0 && em.tweenEffectParams) {
    em.tweenEffectParams('focalShift', params, dur);
  } else if (em.applyEffect) {
    em.applyEffect('focalShift', params);
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {*} preset - Preset.
 * @param {Object} [args] - Args.
 */
export function handleAtmosphereCommand(player, preset, args = {}) {
  const zone = player.engine?.spritz?.world?.currentZone;
  const rm = player.engine?.renderManager;
  const em = rm?.effectManager;
  const base = resolveAtmosphereConfig(preset);
  const cfg = { ...base, ...args };
  if (zone?.applyAtmosphere) {
    zone.applyAtmosphere(cfg);
  }
  if (
    cfg.fogColor !== undefined ||
    cfg.fogNear !== undefined ||
    cfg.fogFar !== undefined ||
    cfg.fogEnabled !== undefined
  ) {
    player.handleFogCommand(cfg.fogEnabled !== false, {
      color: cfg.fogColor,
      near: cfg.fogNear,
      far: cfg.fogFar,
    });
  }
  if (cfg.bloom !== undefined) {
    player.handleBloomCommand(Number(cfg.bloom) > 0, {
      intensity: Number(cfg.bloom),
      threshold: cfg.bloomThreshold ?? 0.68,
      radius: cfg.bloomRadius ?? 2.0,
    });
  }
  if (cfg.vignette !== undefined && em?.applyEffect) {
    em.applyEffect('vignette', {
      uIntensity: Number(cfg.vignette),
      uSoftness: Number(cfg.vignetteSoftness ?? 0.62),
    });
  }
  if (cfg.focalY !== undefined || cfg.focalBlur !== undefined) {
    player.handleFocalCommand(Number(cfg.focalBlur ?? 1.4) > 0, {
      y: cfg.focalY ?? 0.5,
      range: cfg.focalRange ?? 0.22,
      blur: cfg.focalBlur ?? 1.4,
      duration: cfg.duration ?? 350,
    });
  }
  if ((cfg.saturation !== undefined || cfg.contrast !== undefined) && em?.applyEffect) {
    em.applyEffect('colorGrade', {
      ...(cfg.saturation !== undefined ? { uSaturation: Number(cfg.saturation) } : {}),
      ...(cfg.contrast !== undefined ? { uContrast: Number(cfg.contrast) } : {}),
    });
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} shaderName - Shader name.
 * @param {{ timeScale?: number, speed?: number, tint?: any, density?: any, sunDir?: any }} [args] - Args.
 * @returns {Promise<void>}
 */
export async function handleSkyboxCommand(player, shaderName, args = {}) {
  const sky = player.engine?.renderManager?.skyboxManager;
  if (!sky || typeof sky.setSkyboxShader !== 'function') return;
  await sky.setSkyboxShader(String(shaderName || 'cosmic'));
  const params = {};
  if (args.timeScale !== undefined) params.timeScale = Number(args.timeScale);
  if (args.speed !== undefined) params.timeScale = Number(args.speed);
  if (args.tint !== undefined) params.tint = parseVec(args.tint, [1, 1, 1]);
  if (args.density !== undefined) params.density = Number(args.density);
  if (args.sunDir !== undefined) params.sunDir = parseVec(args.sunDir, [0.4, -0.6, 0.7]);
  if (Object.keys(params).length > 0 && typeof sky.setSkyboxParams === 'function') {
    sky.setSkyboxParams(params);
  }
}

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} subcmd - Subcmd.
 * @param {string} id - ID.
 * @param {{ pos?: { x: number, y: number, z?: number }, position?: { x: number, y: number, z?: number }, color?: string, intensity?: any, [key: string]: any }} [args] - Args.
 */
export function handleLightCommand(player, subcmd, id, args = {}) {
  const lm = player.engine?.renderManager?.lightManager;
  if (!lm) return;
  const lightId = String(id || 'cutscene_light');
  if (subcmd === 'remove' || subcmd === 'off') {
    if (typeof lm.removeLight === 'function') lm.removeLight(lightId);
    else if (lm.lights && lightId in lm.lights) delete lm.lights[lightId];
    return;
  }
  const pos = parseVec(args.pos ?? args.position, [0, 0, 2]);
  const color = parseVec(args.color, [1, 1, 1]);
  if (subcmd === 'update' && typeof lm.updateLight === 'function') {
    lm.updateLight(lightId, {
      ...(args.pos || args.position ? { position: pos } : {}),
      ...(args.color ? { color } : {}),
      ...(args.intensity !== undefined ? { density: Number(args.intensity) } : {}),
    });
    return;
  }
  if (typeof lm.addLight === 'function') {
    lm.addLight(
      lightId,
      pos,
      color,
      parseVec(args.attenuation, [1, 0.12, 0.02]),
      parseVec(args.direction, [0, 0, -1]),
      Number(args.intensity ?? args.density ?? 1.2),
      parseVec(args.scattering, [0.1, 0.1, 0.1]),
      true,
      args.flicker || null
    );
  }
}
