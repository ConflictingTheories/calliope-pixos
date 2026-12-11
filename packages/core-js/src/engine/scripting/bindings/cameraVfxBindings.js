/**
 * PixoScript bindings for camera controls, lighting, atmosphere, fog,
 * post-processing effects, particles, and time scaling.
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
    camera_move_relative: (dx = 0, dy = 0) => {
      const yawDeg = engine.renderManager?.camera?.getEffectiveYawDeg?.() ?? 0;
      const rad = (yawDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const wx = cos * dx + sin * dy;
      const wy = -sin * dx + cos * dy;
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
      const pos = Array.isArray(cfg.pos) ? cfg.pos : cfg.position || [0, 0, 2];
      const color = Array.isArray(cfg.color) ? cfg.color : [1, 1, 1];
      lm.addLight(
        String(id),
        pos,
        color,
        cfg.attenuation || [1, 0.14, 0.03],
        cfg.direction || [0, 0, -1],
        cfg.density ?? cfg.intensity ?? 1,
        cfg.scatteringCoefficients || [0.1, 0.1, 0.1],
        cfg.enabled !== false,
        cfg.flicker || null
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
    set_post_effect: (name, paramsTbl) => {
      const em = engine.renderManager?.effectManager;
      if (!em || typeof em.applyEffect !== 'function') return false;
      em.applyEffect(String(name), toPlainVal(paramsTbl) || {});
      return true;
    },
    clear_post_effects: () => {
      const em = engine.renderManager?.effectManager;
      if (!em || typeof em.clearEffects !== 'function') return false;
      em.clearEffects();
      return true;
    },
  };
}
