/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Built-in procedural reverb presets for 2.5HD environments.
 */
export const REVERB_PRESETS = {
  none: { duration: 0, decay: 1, wet: 0 },
  outdoor: { duration: 0.45, decay: 4.5, wet: 0.1 },
  room: { duration: 0.85, decay: 3.2, wet: 0.22 },
  hall: { duration: 1.8, decay: 2.2, wet: 0.38 },
  cavern: { duration: 3.2, decay: 1.5, wet: 0.58 },
  cathedral: { duration: 4.0, decay: 1.4, wet: 0.65 },
};

/**
 * Sets reverb wet/dry mix amount (0..1) on an AudioSystem instance.
 * @param {import('./AudioSystem.js').default} audio
 * @param {number} amount
 */
export function setReverbAmount(audio, amount) {
  if (audio.reverbGain) {
    audio.reverbGain.gain.value = Math.max(0, Math.min(1, amount));
  }
}

/**
 * Generates a stereo decaying noise impulse response buffer.
 * @param {import('./AudioSystem.js').default} audio
 * @param {number} [duration=2]
 * @param {number} [decay=2]
 * @returns {AudioBuffer|null}
 */
export function createImpulseResponse(audio, duration = 2, decay = 2) {
  if (!audio.context || typeof audio.context.createBuffer !== 'function') return null;

  const sampleRate = audio.context.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * duration));
  const impulse = audio.context.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel++) {
    const channelData = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }

  return impulse;
}

/**
 * Enables convolver reverb on an AudioSystem instance.
 * @param {import('./AudioSystem.js').default} audio
 * @param {AudioBuffer|null} [impulse=null]
 */
export function enableReverb(audio, impulse = null) {
  if (!audio.context || typeof audio.context.createConvolver !== 'function') return;

  if (audio.reverb) {
    try {
      audio.masterGain?.disconnect(audio.reverbGain);
    } catch {
      /* ignore */
    }
    try {
      audio.reverbGain?.disconnect(audio.reverb);
    } catch {
      /* ignore */
    }
    try {
      audio.reverb.disconnect();
    } catch {
      /* ignore */
    }
  }

  audio.reverb = audio.context.createConvolver();
  audio.reverb.buffer = impulse || createImpulseResponse(audio);

  audio.reverbGain.gain.value = 0.3;
  audio.masterGain.connect(audio.reverbGain);
  audio.reverbGain.connect(audio.reverb);
  audio.reverb.connect(audio.compressor);
}

/**
 * Disables reverb on an AudioSystem instance.
 * @param {import('./AudioSystem.js').default} audio
 */
export function disableReverb(audio) {
  audio.activeReverbPreset = 'none';
  if (audio.reverbGain) {
    audio.reverbGain.gain.value = 0;
  }
}

/**
 * Applies a named environmental reverb preset (`none`, `outdoor`, `room`, `hall`, `cavern`, `cathedral`).
 * @param {import('./AudioSystem.js').default} audio
 * @param {string} presetName
 * @param {number} [wetOverride]
 * @returns {boolean}
 */
export function setReverbPreset(audio, presetName, wetOverride) {
  const key = String(presetName || 'none').toLowerCase();
  const spec = REVERB_PRESETS[key];
  if (!spec) return false;
  audio.activeReverbPreset = key;
  if (key === 'none' || (wetOverride !== undefined && Number(wetOverride) <= 0)) {
    disableReverb(audio);
    return true;
  }
  const wet = Math.max(0, Math.min(1, wetOverride !== undefined ? Number(wetOverride) : spec.wet));
  if (audio.context) {
    let ir = audio._impulseCache.get(key);
    if (!ir) {
      ir = createImpulseResponse(audio, spec.duration, spec.decay);
      if (ir) audio._impulseCache.set(key, ir);
    }
    if (ir) {
      enableReverb(audio, ir);
      setReverbAmount(audio, wet);
    }
  }
  return true;
}

/**
 * Registers a spatial 3D reverb zone sphere.
 * @param {import('./AudioSystem.js').default} audio
 * @param {string} id
 * @param {Record<string, any>} [cfg={}]
 * @returns {object|null}
 */
export function addReverbZone(audio, id, cfg = {}) {
  if (!id) return null;
  const rawPos = cfg.pos || [cfg.x ?? 0, cfg.y ?? 0, cfg.z ?? 0];
  const zone = {
    id: String(id),
    x: Number(rawPos[0]) || 0,
    y: Number(rawPos[1]) || 0,
    z: Number(rawPos[2]) || 0,
    radius: Math.max(0.5, Number(cfg.radius) || 6),
    preset: String(cfg.preset || 'hall').toLowerCase(),
    wet: cfg.wet !== undefined ? Number(cfg.wet) : undefined,
    priority: Number(cfg.priority) || 0,
  };
  audio.reverbZones.set(zone.id, zone);
  return zone;
}

/**
 * Evaluates registered reverb zones against a listener position and applies the highest-priority match.
 * @param {import('./AudioSystem.js').default} audio
 * @param {number} x
 * @param {number} y
 * @param {number} [z=0]
 * @returns {string}
 */
export function updateReverbZones(audio, x, y, z = 0) {
  let best = null;
  let bestDistSq = Infinity;
  for (const zone of audio.reverbZones.values()) {
    const dx = x - zone.x;
    const dy = y - zone.y;
    const dz = z - zone.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 <= zone.radius * zone.radius) {
      if (
        !best ||
        zone.priority > best.priority ||
        (zone.priority === best.priority && d2 < bestDistSq)
      ) {
        best = zone;
        bestDistSq = d2;
      }
    }
  }
  const targetPreset = best ? best.preset : 'none';
  if (targetPreset !== audio.activeReverbPreset) {
    setReverbPreset(audio, targetPreset, best?.wet);
  }
  return audio.activeReverbPreset;
}
