/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Starts a synchronized group of interactive music stems (e.g. `{ base, combat, melody }`).
 * @param {import('./AudioSystem.js').default} audio
 * @param {string} groupId
 * @param {Record<string, string|AudioBuffer>} [stems]
 * @param {object} [options]
 * @returns {Promise<boolean>}
 */
export async function playStems(audio, groupId, stems = {}, options = {}) {
  if (!groupId || !stems || typeof stems !== 'object') return false;
  if (!audio.context) await audio.init();
  if (!audio.context) return false;
  if (audio.context.state === 'suspended') {
    await audio.resume().catch(() => {});
  }

  const channel = audio.channels.get('music');
  if (!channel) return false;

  audio.stopMusic(options.fadeOut ?? 0.3);
  audio.stopStems(groupId, 0);

  const entries = Object.entries(stems);
  if (entries.length === 0) return false;

  const decoded = await Promise.all(
    entries.map(async ([name, src]) => {
      const buffer = typeof src === 'string' ? await audio.loadBuffer(src) : src;
      return { name, src, buffer };
    })
  );

  const valid = decoded.filter(d => d.buffer);
  if (valid.length === 0) return false;

  const { loop = true, loopStart = 0, loopEnd = 0, fadeIn = 0.25, weights = {} } = options;
  const startAt = audio.context.currentTime + 0.05;
  const groupMap = new Map();

  for (const { name, src, buffer } of valid) {
    const meta = typeof src === 'string' ? audio.trackMetadata.get(src) || {} : {};
    const ls = loopStart || meta.loopStart || 0;
    const le = loopEnd || meta.loopEnd || 0;
    const targetWeight = Math.max(
      0,
      Math.min(1, Number(weights[name] ?? (name === 'base' ? 1 : 0)))
    );

    const source = audio.context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    if (loop && ls > 0) source.loopStart = ls;
    if (loop && le > ls) source.loopEnd = le;

    const gainNode = audio.context.createGain();
    gainNode.gain.value = fadeIn > 0 ? 0 : targetWeight;
    source.connect(gainNode);
    gainNode.connect(channel.gainNode);
    source.start(startAt);

    if (fadeIn > 0 && targetWeight > 0) {
      gainNode.gain.setValueAtTime?.(0, startAt);
      gainNode.gain.linearRampToValueAtTime(targetWeight, startAt + fadeIn);
    }
    groupMap.set(name, { source, gain: gainNode, weight: targetWeight });
  }

  audio.stemGroups.set(groupId, groupMap);
  return true;
}

/**
 * Smoothly adjusts a single interactive music stem's volume weight (0..1).
 */
export function setStemWeight(audio, groupId, stemName, weight, fadeSec = 0.5) {
  const group = audio.stemGroups.get(groupId);
  const stem = group?.get(stemName);
  if (!stem) return false;
  const w = Math.max(0, Math.min(1, Number(weight) || 0));
  stem.weight = w;
  if (fadeSec > 0 && audio.context) {
    const now = audio.context.currentTime;
    stem.gain.gain.cancelScheduledValues?.(now);
    stem.gain.gain.setValueAtTime?.(stem.gain.gain.value, now);
    stem.gain.gain.linearRampToValueAtTime(w, now + fadeSec);
  } else {
    stem.gain.gain.value = w;
  }
  return true;
}

/**
 * Smoothly crossfades multiple music stems simultaneously toward target weights.
 */
export function crossfadeStems(audio, groupId, targetWeights = {}, durationSec = 1.0) {
  const group = audio.stemGroups.get(groupId);
  if (!group || !targetWeights || typeof targetWeights !== 'object') return false;
  let updated = false;
  for (const [stemName, weight] of Object.entries(targetWeights)) {
    if (audio.setStemWeight(groupId, stemName, weight, durationSec)) {
      updated = true;
    }
  }
  return updated;
}

/**
 * Stops all stems in a group with optional fade-out.
 */
export function stopStems(audio, groupId, fadeOut = 1.0) {
  const group = audio.stemGroups.get(groupId);
  if (!group) return;
  for (const stem of group.values()) {
    if (fadeOut > 0 && audio.context) {
      const now = audio.context.currentTime;
      stem.gain.gain.cancelScheduledValues?.(now);
      stem.gain.gain.setValueAtTime?.(stem.gain.gain.value, now);
      stem.gain.gain.linearRampToValueAtTime(0, now + fadeOut);
      const timer = setTimeout(() => {
        audio._fadeTimeouts.delete(timer);
        try {
          stem.source.stop();
        } catch {
          // already stopped
        }
      }, fadeOut * 1000);
      audio._fadeTimeouts.add(timer);
    } else {
      try {
        stem.source.stop();
      } catch {
        // already stopped
      }
    }
  }
  audio.stemGroups.delete(groupId);
}

/**
 * Ducks a target mixer channel by `amount` (0..1 multiplier) with reference counting.
 */
export function duckChannel(audio, targetChannel = 'music', opts = {}) {
  const channel = audio.channels.get(targetChannel);
  if (!channel) return false;
  const amount = Math.max(0.05, Math.min(1, Number(opts.amount ?? 0.3)));
  const attackSec = Math.max(0, Number(opts.attackSec ?? 0.15));
  let state = audio._duckState.get(targetChannel);
  if (!state) {
    state = { baseVolume: channel.volume, duckFactor: amount, activeCount: 0 };
    audio._duckState.set(targetChannel, state);
  }
  state.activeCount += 1;
  state.duckFactor = Math.min(state.duckFactor, amount);
  const targetVol = channel.muted ? 0 : state.baseVolume * state.duckFactor;
  if (attackSec > 0 && audio.context) {
    const now = audio.context.currentTime;
    channel.gainNode.gain.cancelScheduledValues?.(now);
    channel.gainNode.gain.setValueAtTime?.(channel.gainNode.gain.value, now);
    channel.gainNode.gain.linearRampToValueAtTime(targetVol, now + attackSec);
  } else {
    channel.gainNode.gain.value = targetVol;
  }
  return true;
}

/**
 * Releases a duck request on `targetChannel` and restores base volume when count reaches 0.
 */
export function unduckChannel(audio, targetChannel = 'music', releaseSec = 0.4) {
  const channel = audio.channels.get(targetChannel);
  const state = audio._duckState.get(targetChannel);
  if (!channel || !state) return false;
  state.activeCount = Math.max(0, state.activeCount - 1);
  if (state.activeCount > 0) return true;
  const restoreVol = channel.muted ? 0 : state.baseVolume;
  audio._duckState.delete(targetChannel);
  if (releaseSec > 0 && audio.context) {
    const now = audio.context.currentTime;
    channel.gainNode.gain.cancelScheduledValues?.(now);
    channel.gainNode.gain.setValueAtTime?.(channel.gainNode.gain.value, now);
    channel.gainNode.gain.linearRampToValueAtTime(restoreVol, now + releaseSec);
  } else {
    channel.gainNode.gain.value = restoreVol;
  }
  return true;
}

/**
 * Registers surface-aware footstep SFX variants.
 */
export function registerFootstepMap(audio, surfaceMap = {}) {
  if (!surfaceMap || typeof surfaceMap !== 'object') return;
  for (const [surface, sounds] of Object.entries(surfaceMap)) {
    const list = Array.isArray(sounds) ? sounds.filter(Boolean) : sounds ? [sounds] : [];
    if (list.length > 0) {
      audio.footstepMap.set(String(surface).toLowerCase(), list);
    }
  }
}

/**
 * Plays a randomized surface-aware footstep sound with subtle pitch variation.
 */
export async function playFootstep(audio, surface = 'default', opts = {}) {
  const key = String(surface || 'default').toLowerCase();
  const list = audio.footstepMap.get(key) || audio.footstepMap.get('default');
  if (!list || list.length === 0) return null;
  const src = list[Math.floor(Math.random() * list.length)];
  const jitter = Math.max(0, Math.min(0.3, Number(opts.pitchJitter ?? 0.08)));
  const pitch = 1.0 + (Math.random() * 2 - 1) * jitter;
  return audio.play(src, {
    channel: 'sfx',
    volume: opts.volume ?? 0.55,
    pitch,
    position: opts.position || null,
  });
}
