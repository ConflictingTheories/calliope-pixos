/**
 * Zone activation / deactivation lifecycle helpers.
 * Tears down and restores lights, emitters, trigger volumes, and physics bodies
 * when switching between zones so inactive zones never linger or compete.
 */

import { normalizeZoneLight } from '@Engine/core/render/LightManager.js';

/**
 * Executes deactivate zone.
 * @param {Zone} zone - Zone.
 */
export function deactivateZone(zone) {
  zone._active = false;
  if (zone.audio) zone.audio.pauseAudio?.();
  if (zone._ambientSourceId && zone.engine?.audioSystem?.stop) {
    zone.engine.audioSystem.stop(zone._ambientSourceId);
    zone._ambientSourceId = null;
  }
  const rm = zone.engine?.renderManager;
  const pm = rm?.particleManager;
  const lm = rm?.lightManager;
  const dm = rm?.decalManager;
  const phys = zone.engine?.physicsManager;
  pm?.removeByPrefix?.(`zone:${zone.id}:`);
  lm?.removeByPrefix?.(`tile:${zone.id}:`);
  dm?.removeByPrefix?.(`zone:${zone.id}:`);
  if (Array.isArray(zone.lights)) {
    for (const l of zone.lights) {
      if (l?.id) lm?.removeLight?.(l.id);
    }
  }
  phys?.removeTriggerVolumesByPrefix?.(`zone:${zone.id}:`);
  if (Array.isArray(zone.spriteList)) {
    for (const s of zone.spriteList) {
      if (!s) continue;
      phys?.removeBody?.(s);
      if (s.isLit && s.id) lm?.removeLight?.(s.id);
    }
  }
  if (Array.isArray(zone.objectList)) {
    for (const o of zone.objectList) {
      if (!o) continue;
      phys?.removeStaticBody?.(o);
      if (o.isLit && o.id) lm?.removeLight?.(o.id);
    }
  }
}

/**
 * Executes activate zone.
 * @param {Zone} zone - Zone.
 */
export function activateZone(zone) {
  zone._active = true;
  const rm = zone.engine?.renderManager;
  const lm = rm?.lightManager;
  const phys = zone.engine?.physicsManager;
  if (Array.isArray(zone.lights) && lm?.addLight) {
    for (const l of zone.lights) {
      if (!l) continue;
      const nl = normalizeZoneLight(l);
      lm.addLight(
        nl.id,
        nl.pos,
        nl.color,
        nl.attenuation,
        nl.direction,
        nl.density,
        nl.scatteringCoefficients,
        nl.enabled,
        nl.flicker,
        nl.type,
        nl.angle
      );
    }
  }
  if (Array.isArray(zone.spriteList)) {
    for (const s of zone.spriteList) {
      if (!s || s.removed || s.visible === false) continue;
      if (s.loaded !== false) phys?.addBody?.(s);
      if (s.isLit && lm?.addLight && s.pos) {
        s.lightIndex = lm.addLight(
          s.id,
          s.pos.toArray ? s.pos.toArray() : s.pos,
          s.lightColor,
          s.attenuation ?? [1.0, 0.22, 0.12],
          s.direction,
          s.density,
          s.scatteringCoefficients,
          true
        );
      }
    }
  }
  if (Array.isArray(zone.objectList)) {
    for (const o of zone.objectList) {
      if (!o || o.removed || o.visible === false) continue;
      const isSolid = o.contactMode !== 'none' && o.blocking !== false;
      if (o.loaded !== false && isSolid) phys?.addStaticBody?.(o);
      if (o.isLit && lm?.addLight && o.pos) {
        o.lightIndex = lm.addLight(
          o.id,
          o.pos.toArray ? o.pos.toArray() : o.pos,
          o.lightColor,
          o.attenuation,
          o.direction,
          o.density,
          o.scatteringCoefficients,
          true
        );
      }
    }
  }
  if (Array.isArray(zone._triggerVolumeSpecs) && phys?.addTriggerVolume) {
    phys.removeTriggerVolumesByPrefix?.(`zone:${zone.id}:`);
    for (const spec of zone._triggerVolumeSpecs) {
      if (spec) phys.addTriggerVolume(spec);
    }
  }
  if (typeof zone.applyAtmosphere === 'function') {
    zone.applyAtmosphere(zone.atmosphere);
  }
  if (typeof zone.spawnZoneEmitters === 'function') {
    zone.spawnZoneEmitters();
  }
  if (zone.audio) zone.audio.playAudio?.();
}
