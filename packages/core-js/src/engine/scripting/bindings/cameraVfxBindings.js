import { normalizeZoneLight } from '../../core/render/lighting/LightManager.js';
import { applyPostEffects } from '../../core/scene/zone/ZonePostEffects.js';
import { Direction } from '../../utils/enums.js';
import { debugWarn } from '../../utils/debugLogger.js';

/**
 * PixoScript bindings for camera controls, lighting, atmosphere, fog,
 * post-processing effects, particles, and time scaling.
 * @param {{ engine: GLEngine, toPlainVal: any, toLuaVal: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createRenderBindings({ engine, toPlainVal, toLuaVal }) {
  return {
    screen_shake: (intensity = 0.25, duration = 220) => {
      const ce = engine.renderManager?.cameraEffects;
      if (ce && typeof ce.startShake === 'function') {
        ce.startShake({
          intensity: Number(intensity) || 0.25,
          duration: (Number(duration) || 220) / 1000,
        });
      }
    },
    hit_stop: (ms = 80) => engine.hitStop?.(ms),
    set_time_scale: (scale = 1.0, durationMs = 0) => engine.setTimeScale?.(scale, durationMs),
    camera_snap_yaw: (deltaDeg = 90) => engine.renderManager?.camera?.snapYaw?.(deltaDeg),
    camera_cycle_pitch: () => engine.renderManager?.camera?.cyclePitchPreset?.(),
    camera_push_cutaway: opts => {
      engine.renderManager?.camera?.pushCutaway?.(toPlainVal(opts) || {});
    },
    camera_pop_cutaway: (durationMs = 280) =>
      engine.renderManager?.camera?.popCutaway?.(durationMs),
    camera_hd2d_preset: () => engine.renderManager?.camera?.applyHD2DPreset?.(),
    camera_focus: (targetOrX, yOrOpts, z, opts) => {
      const cam = engine.renderManager?.camera;
      if (!cam || typeof cam.focusOn !== 'function') return false;
      if (typeof targetOrX === 'number') {
        const cfg = toPlainVal(opts) || {};
        return cam.focusOn([targetOrX, Number(yOrOpts) || 0, Number(z) || 0], cfg);
      }
      const plainTarget = typeof targetOrX === 'string' ? targetOrX : toPlainVal(targetOrX);
      const cfg = toPlainVal(yOrOpts) || {};
      return cam.focusOn(plainTarget, cfg);
    },
    camera_reset: (durationMs = 280) => {
      engine.renderManager?.camera?.reset?.(Number(durationMs) || 280);
    },
    camera_set_angle: (yawDeg, pitchDeg, distance, durationMs = 0) => {
      engine.renderManager?.camera?.setAngles?.(
        yawDeg !== undefined && yawDeg !== null ? Number(yawDeg) : undefined,
        pitchDeg !== undefined && pitchDeg !== null ? Number(pitchDeg) : undefined,
        distance !== undefined && distance !== null ? Number(distance) : undefined,
        Number(durationMs) || 0
      );
    },
    camera_set_mode: (mode, opts) => {
      engine.renderManager?.camera?.setMode?.(String(mode || 'fixed'), toPlainVal(opts) || {});
    },
    camera_snapshot: () => {
      const snap = engine.renderManager?.camera?.snapshot?.();
      return snap ? toLuaVal(snap) : null;
    },
    camera_restore: (snapTbl, durationMs = 280) => {
      const snap = toPlainVal(snapTbl);
      if (snap) {
        engine.renderManager?.camera?.restore?.(snap, { durationMs: Number(durationMs) || 280 });
      }
    },
    camera_orbit: (dYaw = 0, dPitch = 0) => {
      engine.renderManager?.camera?.orbitBy?.(Number(dYaw) || 0, Number(dPitch) || 0);
    },
    camera_pan: (dx = 0, dy = 0) => {
      engine.renderManager?.camera?.panBy?.(Number(dx) || 0, Number(dy) || 0);
    },
    camera_zoom: (delta = 0) => {
      engine.renderManager?.camera?.zoom?.(Number(delta) || 0);
    },
    get_camera_yaw: () => engine.renderManager?.camera?.getEffectiveYawDeg?.() ?? 0,
    get_movement_config: () => {
      const m = engine.spritz?.manifest?.settings?.movement || {};
      const z = engine.spritz?.world?.currentZone?.movement || {};
      return toLuaVal({
        mode: (z.mode ?? m.mode) === 'free-roam' ? 'free-roam' : 'snap-to-tile',
        basis: (z.basis ?? m.basis) === 'camera' ? 'camera' : 'tile',
        diagonals: (z.diagonals ?? m.diagonals) !== false,
        speed: Number(z.speed ?? m.speed) || 3.5,
      });
    },
    camera_move_relative: (dx = 0, dy = 0) => {
      const m = engine.spritz?.manifest?.settings?.movement;
      const z = engine.spritz?.world?.currentZone?.movement;
      const basis = z?.basis ?? m?.basis ?? (m || z ? 'tile' : 'camera');
      const diagonals = (z?.diagonals ?? m?.diagonals) !== false;
      const cam = engine.renderManager?.camera;
      const yawDeg = cam?.getEffectiveYawDeg?.() ?? null;
      const [wx, wy] = Direction.resolveMovementVector(
        Number(dx) || 0,
        Number(dy) || 0,
        basis,
        cam?.cameraDir || 'N',
        yawDeg,
        diagonals
      );
      if (basis === 'tile') {
        const len = Math.hypot(wx, wy);
        return toLuaVal({
          x: Math.round(wx),
          y: Math.round(wy),
          fx: len > 0 ? wx / len : 0,
          fy: len > 0 ? wy / len : 0,
        });
      }
      return toLuaVal({ x: Math.round(wx), y: Math.round(wy), fx: wx, fy: wy });
    },
    set_atmosphere: cfgTbl => {
      const cfg = toPlainVal(cfgTbl) || {};
      const zone = engine.spritz?.world?.currentZone;
      if (zone?.applyAtmosphere) {
        zone.atmosphere = cfg;
        zone.applyAtmosphere(cfg);
      }
    },
    set_fog: fogTbl => {
      const fog = toPlainVal(fogTbl) || {};
      const rm = engine.renderManager;
      if (!rm) return;
      rm.fogEnabled = fog.enabled !== undefined ? Boolean(fog.enabled) : true;
      if (fog.color) rm.fogColor = Array.isArray(fog.color) ? fog.color : Object.values(fog.color);
      if (fog.near !== undefined) rm.fogNear = Number(fog.near);
      if (fog.far !== undefined) rm.fogFar = Number(fog.far);
      rm.fogConfig = {
        enabled: rm.fogEnabled,
        color: rm.fogColor,
        near: rm.fogNear,
        far: rm.fogFar,
      };
    },
    add_emitter: (id, cfgTbl) => {
      const cfg = toPlainVal(cfgTbl) || {};
      return engine.renderManager?.particleManager?.addEmitter?.(String(id), cfg);
    },
    remove_emitter: id => {
      engine.renderManager?.particleManager?.removeEmitter?.(String(id));
    },
    add_light: (id, cfgTbl) => {
      const lm = engine.renderManager?.lightManager;
      if (!lm) return false;
      const cfg = toPlainVal(cfgTbl) || {};
      const nl = normalizeZoneLight({ id: String(id), ...cfg });
      lm.addLight(
        nl.id,
        nl.pos || [0, 0, 2],
        nl.color,
        nl.attenuation || [1, 0.14, 0.03],
        nl.direction || [0, 0, -1],
        nl.density ?? 1,
        nl.scatteringCoefficients || [0.1, 0.1, 0.1],
        nl.enabled !== false,
        nl.flicker || null,
        nl.type,
        nl.angle
      );
      return true;
    },
    update_light: (id, patchTbl) => {
      const lm = engine.renderManager?.lightManager;
      if (!lm) return false;
      const patch = toPlainVal(patchTbl) || {};
      if (typeof lm.updateLight === 'function') {
        return lm.updateLight(String(id), patch);
      }
      const light = lm.lights?.[String(id)];
      if (!light) return false;
      Object.assign(light, patch);
      return true;
    },
    remove_light: id => {
      const lm = engine.renderManager?.lightManager;
      if (!lm) return false;
      if (typeof lm.removeLight === 'function') {
        lm.removeLight(String(id));
        return true;
      }
      if (lm.lights && String(id) in lm.lights) {
        delete lm.lights[String(id)];
        return true;
      }
      return false;
    },
    set_post_processing: cfgTbl => {
      const em = engine.renderManager?.effectManager;
      if (!em) return false;
      const raw = toPlainVal(cfgTbl) || {};
      const cfg = {};
      for (const [k, v] of Object.entries(raw)) {
        if (k !== 'pipeline' && v && typeof v === 'object' && !Array.isArray(v)) {
          cfg[k] = { enabled: v.enabled !== false, ...v };
        } else {
          cfg[k] = v;
        }
      }
      const zone = engine.spritz?.world?.currentZone;
      if (zone) zone.postProcessing = cfg;
      applyPostEffects(em, cfg, zone?.atmosphere || {}, false);
      return true;
    },
    set_post_effect: (name, paramsTbl) => {
      const em = engine.renderManager?.effectManager;
      if (!em) return false;
      const params = toPlainVal(paramsTbl) || {};
      if (typeof em.applyEffect === 'function') {
        return em.applyEffect(String(name), params);
      }
      if (typeof em.enableEffect === 'function') {
        em.enableEffect(String(name));
        em.setEffectParams?.(String(name), params);
        return true;
      }
      return false;
    },
    disable_post_effect: name => {
      const em = engine.renderManager?.effectManager;
      if (!em || typeof em.disableEffect !== 'function') return false;
      em.disableEffect(String(name));
      return true;
    },
    tween_post_effect: (name, paramsTbl, durationMs = 400, disableOnComplete = false) => {
      const em = engine.renderManager?.effectManager;
      if (!em || typeof em.tweenEffectParams !== 'function') return false;
      return em.tweenEffectParams(
        String(name),
        toPlainVal(paramsTbl) || {},
        Number(durationMs) || 400,
        Boolean(disableOnComplete)
      );
    },
    set_bloom: (cfgOrIntensity = {}, threshold, radius, duration) => {
      const em = engine.renderManager?.effectManager;
      if (!em) return false;
      const cfg =
        typeof cfgOrIntensity === 'number'
          ? {
              intensity: cfgOrIntensity,
              ...(threshold !== undefined ? { threshold } : {}),
              ...(radius !== undefined ? { radius } : {}),
              ...(duration !== undefined ? { duration } : {}),
            }
          : typeof cfgOrIntensity === 'boolean'
            ? { enabled: cfgOrIntensity }
            : toPlainVal(cfgOrIntensity) || {};
      if (cfg.enabled === false) {
        em.disableEffect?.('bloom');
        return true;
      }
      const params = {
        ...(cfg.threshold !== undefined ? { uThreshold: Number(cfg.threshold) } : {}),
        ...(cfg.intensity !== undefined ? { uIntensity: Number(cfg.intensity) } : {}),
        ...(cfg.radius !== undefined ? { uRadius: Number(cfg.radius) } : {}),
      };
      const dur = Number(cfg.duration ?? 0);
      if (dur > 0 && em.tweenEffectParams) {
        return em.tweenEffectParams('bloom', params, dur);
      }
      return em.applyEffect?.('bloom', params) ?? false;
    },
    set_focal_shift: (cfgOrY = {}, range, blur, bokeh, duration) => {
      const em = engine.renderManager?.effectManager;
      if (!em) return false;
      const cfg =
        typeof cfgOrY === 'number'
          ? {
              focusY: cfgOrY,
              ...(range !== undefined ? { focusRange: range } : {}),
              ...(blur !== undefined ? { blurAmount: blur } : {}),
              ...(bokeh !== undefined ? { bokehBoost: bokeh } : {}),
              ...(duration !== undefined ? { duration } : {}),
            }
          : typeof cfgOrY === 'boolean'
            ? { enabled: cfgOrY }
            : toPlainVal(cfgOrY) || {};
      if (cfg.enabled === false) {
        em.disableEffect?.('focalShift');
        return true;
      }
      const params = {
        uFocusY: Number(cfg.focusY ?? cfg.y ?? 0.5),
        uFocusRange: Number(cfg.focusRange ?? cfg.range ?? 0.22),
        uBlurAmount: Number(cfg.blurAmount ?? cfg.blur ?? 1.8),
        uBokehBoost: Number(cfg.bokehBoost ?? cfg.bokeh ?? 0.5),
        uTiltAngle: Number(cfg.tiltAngle ?? cfg.tilt ?? 0.0),
        ...(cfg.useDepth !== undefined ? { uUseDepth: cfg.useDepth ? 1.0 : 0.0 } : {}),
        ...(cfg.focusDistance !== undefined ? { uFocusDistance: Number(cfg.focusDistance) } : {}),
        ...(cfg.focusDepthRange !== undefined
          ? { uFocusDepthRange: Number(cfg.focusDepthRange) }
          : {}),
      };
      const dur = Number(cfg.duration ?? 0);
      if (dur > 0 && em.tweenEffectParams) {
        return em.tweenEffectParams('focalShift', params, dur);
      }
      return em.applyEffect?.('focalShift', params) ?? false;
    },
    set_skybox: async shaderName => {
      const sky = engine.renderManager?.skyboxManager;
      if (!sky || typeof sky.setSkyboxShader !== 'function') return false;
      await sky.setSkyboxShader(String(shaderName || 'cosmic'));
      return true;
    },
    set_skybox_params: (paramsTbl = {}) => {
      const sky = engine.renderManager?.skyboxManager;
      if (!sky || typeof sky.setSkyboxParams !== 'function') return false;
      sky.setSkyboxParams(toPlainVal(paramsTbl) || {});
      return true;
    },
    set_atmosphere_preset: (preset, overridesTbl) => {
      const zone = engine.spritz?.world?.currentZone;
      if (!zone || typeof zone.applyAtmosphere !== 'function') return false;
      const overrides = toPlainVal(overridesTbl) || {};
      zone.applyAtmosphere({ preset: String(preset || 'clear'), ...overrides });
      return true;
    },
    register_vfx_definition: defTbl => {
      const def = toPlainVal(defTbl);
      if (!def || typeof def !== 'object') return null;
      try {
        const ids = engine.registerVfxDefinitions?.(def);
        return Array.isArray(ids) ? ids[0] || null : ids || null;
      } catch (e) {
        debugWarn('cameraVfxBindings', '[register_vfx_definition] failed:', e);
        return null;
      }
    },
    list_pixel_vfx: category => {
      const list = engine.listPixelVfx?.(category ? String(category) : null) || [];
      return toLuaVal ? toLuaVal(list) : list;
    },
    clear_pixel_vfx: kind => {
      try {
        engine.clearPixelVfx?.(kind ? String(kind) : null);
        return true;
      } catch (e) {
        debugWarn('cameraVfxBindings', '[clear_pixel_vfx] failed:', e);
        return false;
      }
    },
    pause_pixel_vfx: (paused = true) => {
      engine.pausePixelVfx?.(Boolean(paused));
      return true;
    },
    set_pixel_vfx_time_scale: (scale = 1) => {
      engine.setPixelVfxTimeScale?.(Number(scale));
      return true;
    },
    flash_screen: (
      colorOrR = [1, 1, 1],
      durationOrG = 220,
      intensityOrB = 0.85,
      posDuration,
      posIntensity
    ) => {
      let col;
      let dur;
      let inten;
      if (typeof colorOrR === 'number') {
        col = [colorOrR, Number(durationOrG ?? 1), Number(intensityOrB ?? 1)];
        dur = Math.max(40, Number(posDuration) || 220);
        inten = Number(posIntensity) || 0.85;
      } else {
        col = Array.isArray(colorOrR) ? colorOrR : Object.values(toPlainVal(colorOrR) || [1, 1, 1]);
        dur = Math.max(40, Number(durationOrG) || 220);
        inten = Number(intensityOrB) || 0.85;
      }
      engine.renderManager?.cameraEffects?.flash?.({
        color: [col[0] ?? 1, col[1] ?? 1, col[2] ?? 1, 1],
        duration: dur / 1000,
      });
      const em = engine.renderManager?.effectManager;
      if (em?.applyEffect) {
        em.applyEffect('colorGrade', {
          uFlash: inten,
          uFlashColor: [col[0] ?? 1, col[1] ?? 1, col[2] ?? 1],
        });
        em.tweenEffectParams?.('colorGrade', { uFlash: 0.0 }, dur, false);
      }
      return true;
    },
    pulse_radial_blur: (strength = 0.08, durationMs = 350, centerTbl = [0.5, 0.5]) => {
      const em = engine.renderManager?.effectManager;
      if (!em?.applyEffect) return false;
      const center = Array.isArray(centerTbl)
        ? centerTbl
        : Object.values(toPlainVal(centerTbl) || [0.5, 0.5]);
      em.applyEffect('radialBlur', {
        uCenter: [center[0] ?? 0.5, center[1] ?? 0.5],
        uStrength: Number(strength) || 0.08,
        uEdgeDarken: 0.35,
      });
      em.tweenEffectParams?.(
        'radialBlur',
        { uStrength: 0.0, uEdgeDarken: 0.0 },
        Number(durationMs) || 350,
        true
      );
      return true;
    },
    pulse_chromatic: (amount = 0.02, durationMs = 280) => {
      const em = engine.renderManager?.effectManager;
      if (!em?.applyEffect) return false;
      em.applyEffect('chromaticAberration', {
        uAmount: Number(amount) || 0.02,
        uDirection: [0, 0],
      });
      em.tweenEffectParams?.(
        'chromaticAberration',
        { uAmount: 0.0 },
        Number(durationMs) || 280,
        true
      );
      return true;
    },
    clear_post_effects: () => {
      const em = engine.renderManager?.effectManager;
      if (!em || typeof em.clearEffects !== 'function') return false;
      em.clearEffects();
      return true;
    },
    spawn_decal: (optsTbl = {}) => {
      const dm = engine.renderManager?.decalManager;
      if (!dm || typeof dm.addDecal !== 'function') return null;
      const decal = dm.addDecal(toPlainVal(optsTbl) || {});
      return decal?.id ?? null;
    },
    remove_decal: idOrDecal => {
      const dm = engine.renderManager?.decalManager;
      if (!dm || typeof dm.removeDecal !== 'function') return false;
      const id =
        idOrDecal && typeof idOrDecal === 'object' ? idOrDecal.id : String(idOrDecal ?? '');
      return id ? dm.removeDecal(id) : false;
    },
    get_decal_count: () => {
      const dm = engine.renderManager?.decalManager;
      return Array.isArray(dm?.decals) ? dm.decals.length : 0;
    },
    clear_decals: () => {
      const dm = engine.renderManager?.decalManager;
      if (!dm || typeof dm.clear !== 'function') return false;
      dm.clear();
      return true;
    },
    trigger_haptics: (intensityOrOpts = 0.5, durationMs = 80) => {
      const im = engine.inputManager;
      if (!im || typeof im.triggerHaptics !== 'function') return false;
      const arg =
        typeof intensityOrOpts === 'object' && intensityOrOpts !== null
          ? toPlainVal(intensityOrOpts) || {}
          : Number(intensityOrOpts);
      return im.triggerHaptics(arg, Number(durationMs) || 80);
    },
    squash_sprite: (spriteId, scaleX = 1.22, scaleY = 0.78, durationMs = 160) => {
      const zone = engine.spritz?.world?.currentZone;
      if (!zone) return false;
      const targetId = String(spriteId || 'avatar');
      let sprite = null;
      if (targetId === 'avatar' && engine.spritz?.world?.avatar) {
        sprite = engine.spritz.world.avatar;
      } else if (Array.isArray(zone.spriteList)) {
        sprite = zone.spriteList.find(s => s?.id === targetId || s?.name === targetId) || null;
      }
      if (!sprite || typeof sprite.triggerSquashStretch !== 'function') return false;
      sprite.triggerSquashStretch(
        Number(scaleX) || 1.22,
        Number(scaleY) || 0.78,
        Number(durationMs) || 160
      );
      return true;
    },
  };
}
