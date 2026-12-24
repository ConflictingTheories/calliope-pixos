/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { debugWarn } from '../../utils/debugLogger.js';
import { emitEngineTelemetry } from '../../utils/telemetry.js';

export async function loadBufferForAudioSystem(sys, url) {
  if (!url || typeof url !== 'string') return null;
  if (sys.bufferCache.has(url)) {
    const cached = sys.bufferCache.get(url);
    sys.bufferCache.delete(url);
    sys.bufferCache.set(url, cached);
    return cached;
  }

  if (sys._inFlightDecodes.has(url)) {
    return sys._inFlightDecodes.get(url);
  }

  if (!sys.context) await sys.init();
  if (!sys.context) return null;

  const decodePromise = (async () => {
    try {
      let arrayBuffer = null;
      const clean = url.replace(/^\/+/, '');
      const zip = sys.engine?.spritz?.zip;

      if (zip && typeof zip.file === 'function') {
        const candidates = [url, clean];
        if (!clean.startsWith('audio/')) {
          candidates.push(`audio/${clean}`);
        } else {
          candidates.push(clean.replace(/^audio\//, ''));
        }
        const uniqueCandidates = [...new Set(candidates)];
        for (const candidate of uniqueCandidates) {
          const entry = zip.file(candidate);
          if (entry && typeof entry.async === 'function') {
            arrayBuffer = await entry.async('arrayBuffer');
            break;
          }
        }
      }

      if (!arrayBuffer) {
        const fetchUrl = sys.engine?.spritz?.resources?.audioRequestUrl?.(url) || url;
        const response = await fetch(fetchUrl);
        if (!response || response.ok === false) {
          return null;
        }
        arrayBuffer = await response.arrayBuffer();
      }

      if (!arrayBuffer || arrayBuffer.byteLength === 0) return null;
      const audioBuffer = await sys.context.decodeAudioData(arrayBuffer);

      const maxCap = Math.max(1, Number(sys.maxCachedBuffers) || 64);
      if (sys.bufferCache.has(url)) {
        sys.bufferCache.delete(url);
      } else {
        while (sys.bufferCache.size >= maxCap) {
          const oldestKey = sys.bufferCache.keys().next().value;
          if (oldestKey === undefined) break;
          sys.bufferCache.delete(oldestKey);
        }
      }
      sys.bufferCache.set(url, audioBuffer);
      return audioBuffer;
    } catch (e) {
      emitEngineTelemetry('AudioSystem', 'audio-load-failed', {
        url,
        message: e?.message || String(e),
      });
      if (sys.engine?.debug) debugWarn('AudioSystem', 'AudioSystem.loadBuffer failed:', url, e);
      return null;
    } finally {
      sys._inFlightDecodes.delete(url);
    }
  })();

  sys._inFlightDecodes.set(url, decodePromise);
  return decodePromise;
}

export async function playMusicForAudioSystem(sys, music, options = {}) {
  try {
    const musicKey = typeof music === 'string' ? music : null;
    if (
      musicKey &&
      !options.forceRestart &&
      sys._currentMusicKey === musicKey &&
      sys.musicTracks.size > 0
    ) {
      return;
    }

    const seq = ++sys._musicSeq;

    if (!sys.context) await sys.init();
    if (!sys.context || seq !== sys._musicSeq) return;
    if (sys.context.state === 'suspended') {
      await sys.resume().catch(() => {});
    }
    if (seq !== sys._musicSeq) return;

    const meta = musicKey ? sys.trackMetadata.get(musicKey) || {} : {};
    const {
      fadeIn = 2,
      fadeOut = 2,
      loop = true,
      loopStart = meta.loopStart ?? 0,
      loopEnd = meta.loopEnd ?? 0,
    } = options;

    const buffer = typeof music === 'string' ? await sys.loadBuffer(music) : music;
    if (!buffer || seq !== sys._musicSeq) return;
    const channel = sys.channels.get('music');
    if (!channel) return;

    // Cross-stop any active interactive stem groups so stems and BGM never clash
    for (const groupId of Array.from(sys.stemGroups.keys())) {
      sys.stopStems(groupId, Math.min(fadeOut, 0.4));
    }

    // Fade out current music
    if (sys.musicTracks.size > 0) {
      for (const [id, track] of sys.musicTracks) {
        if (fadeOut <= 0) {
          try {
            track.source.stop();
          } catch {
            // Source already stopped
          }
          sys.musicTracks.delete(id);
          continue;
        }
        const now = sys.context.currentTime;
        track.gain.gain.cancelScheduledValues?.(now);
        track.gain.gain.setValueAtTime?.(track.gain.gain.value, now);
        track.gain.gain.linearRampToValueAtTime(0, now + fadeOut);
        const timer = setTimeout(() => {
          sys._fadeTimeouts.delete(timer);
          try {
            track.source.stop();
          } catch {
            // Source already stopped
          }
          sys.musicTracks.delete(id);
        }, fadeOut * 1000);
        sys._fadeTimeouts.add(timer);
      }
    }

    // Create new music source
    const source = sys.context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    if (loop && loopStart > 0) source.loopStart = loopStart;
    if (loop && loopEnd > loopStart) source.loopEnd = loopEnd;

    const gainNode = sys.context.createGain();
    gainNode.gain.value = fadeIn > 0 ? 0 : 1;

    source.connect(gainNode);
    gainNode.connect(channel.gainNode);

    const id = `music_${seq}_${++sys._trackIdSeq}`;
    sys.musicTracks.set(id, { source, gain: gainNode });
    sys._currentMusicKey = musicKey;

    source.start();

    // Fade in
    if (fadeIn > 0) {
      const now = sys.context.currentTime;
      gainNode.gain.setValueAtTime?.(0, now);
      gainNode.gain.linearRampToValueAtTime(1, now + fadeIn);
    }
  } catch (e) {
    if (sys.engine?.debug) debugWarn('AudioSystem', 'AudioSystem.playMusic failed:', e);
  }
}

export async function decodeFromArrayBufferForAudioSystem(sys, key, arrayBuffer) {
  if (!sys.context) await sys.init();
  if (!sys.context || typeof sys.context.decodeAudioData !== 'function' || !arrayBuffer) {
    return null;
  }
  if (sys.bufferCache.has(key)) return sys.bufferCache.get(key);
  const inFlight = sys._inFlightDecodes.get(key);
  if (inFlight) return inFlight;

  const promise = (async () => {
    const decoded = await sys.context.decodeAudioData(arrayBuffer.slice(0));
    sys.bufferCache.set(key, decoded);
    return decoded;
  })();
  sys._inFlightDecodes.set(key, promise);
  try {
    return await promise;
  } finally {
    sys._inFlightDecodes.delete(key);
  }
}

export function stopMusicForAudioSystem(sys, fadeOut = 2) {
  sys._musicSeq++;
  sys._currentMusicKey = null;
  if (!sys.context) return;

  for (const [id, track] of sys.musicTracks) {
    if (fadeOut <= 0) {
      try {
        track.source.stop();
      } catch {
        // Source already stopped
      }
      sys.musicTracks.delete(id);
      continue;
    }
    const now = sys.context.currentTime;
    if (typeof track.gain.gain.cancelScheduledValues === 'function') {
      track.gain.gain.cancelScheduledValues(now);
    }
    if (typeof track.gain.gain.setValueAtTime === 'function') {
      track.gain.gain.setValueAtTime(track.gain.gain.value, now);
    }
    track.gain.gain.linearRampToValueAtTime(0, now + fadeOut);
    const timer = setTimeout(() => {
      sys._fadeTimeouts.delete(timer);
      try {
        track.source.stop();
      } catch {
        // Source already stopped
      }
      sys.musicTracks.delete(id);
    }, fadeOut * 1000);
    sys._fadeTimeouts.add(timer);
  }
}
