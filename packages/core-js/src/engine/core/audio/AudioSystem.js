/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * AudioSystem - Advanced audio management with mixing, effects, and spatial audio.
 * Provides professional-quality audio experience for games.
 */

import { createMachine } from '../stateMachine.js';
import { emitEngineTelemetry } from '../../utils/telemetry.js';

/**
 * Built-in procedural reverb presets for 2.5D HD environments.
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
 * @typedef {object} AudioChannel
 * @property {string} name - Channel name
 * @property {GainNode} gainNode - Volume control node
 * @property {number} volume - Current volume (0-1)
 * @property {boolean} muted - Whether channel is muted
 */

/**
 * @typedef {object} SpatialAudioConfig
 * @property {number} maxDistance - Maximum audible distance
 * @property {number} refDistance - Reference distance for attenuation
 * @property {number} rolloffFactor - How quickly sound attenuates
 * @property {string} distanceModel - 'linear', 'inverse', or 'exponential'
 */

export default class AudioSystem {
  /**
   * Creates an instance of AudioSystem.
   * @param {import('../index.js').default} engine - The game engine instance.
   */
  constructor(engine) {
    /** @type {import('../index.js').default} */
    this.engine = engine;

    /** @type {AudioContext|null} */
    this.context = null;

    /** @type {GainNode|null} */
    this.masterGain = null;

    /** @type {Map<string, AudioChannel>} */
    this.channels = new Map();

    /** @type {Map<string, AudioBuffer>} */
    this.bufferCache = new Map();

    /** @type {Map<string, AudioBufferSourceNode>} */
    this.activeSources = new Map();

    /** @type {Map<string, string>} */
    this.sourceChannels = new Map();

    /** @type {Set<ReturnType<typeof setTimeout>>} */
    this._fadeTimeouts = new Set();

    /** @type {Function|null} */
    this._unlockFn = null;

    /** @type {boolean} */
    this._unlockBound = false;

    /** @type {DynamicsCompressorNode|null} */
    this.compressor = null;

    /** @type {ConvolverNode|null} */
    this.reverb = null;

    /** @type {GainNode|null} */
    this.reverbGain = null;

    /** @type {boolean} */
    this.initialized = false;

    // Explicit audio context lifecycle state machine.
    // uninitialized -> initializing -> suspended <-> running -> disposed
    /** @type {import('../stateMachine.js').ReturnType<typeof createMachine>} */
    this.lifecycle = createMachine({
      initial: 'uninitialized',
      states: {
        uninitialized: {
          on: {
            INIT_START: { target: 'initializing' },
          },
        },
        initializing: {
          on: {
            INIT_OK: { target: 'suspended' },
            INIT_FAIL: { target: 'disposed' },
          },
        },
        suspended: {
          entry: ctx => {
            ctx.contextState = this.context?.state || null;
          },
          on: {
            RESUME: { target: 'running' },
            DISPOSE: { target: 'disposed' },
          },
        },
        running: {
          entry: ctx => {
            ctx.contextState = this.context?.state || null;
          },
          on: {
            SUSPEND: { target: 'suspended' },
            DISPOSE: { target: 'disposed' },
          },
        },
        disposed: {
          on: {
            INIT_START: { target: 'initializing' },
          },
        },
      },
    });

    /** @type {SpatialAudioConfig} */
    this.spatialConfig = {
      maxDistance: 100,
      refDistance: 1,
      rolloffFactor: 1,
      distanceModel: 'inverse',
    };

    /** @type {{ x: number, y: number, z: number }} */
    this.listenerPosition = { x: 0, y: 0, z: 0 };

    // Crossfade state
    /** @type {Map<string, { source: AudioBufferSourceNode, gain: GainNode }>} */
    this.musicTracks = new Map();
    /** @type {Map<string, { loopStart?: number, loopEnd?: number, bpm?: number }>} */
    this.trackMetadata = new Map();
    /** @type {Map<string, Map<string, { source: AudioBufferSourceNode, gain: GainNode, weight: number }>>} */
    this.stemGroups = new Map();
    /** @type {number} Monotonic sequence counter to cancel stale async playMusic loads */
    this._musicSeq = 0;
    /** @type {number} Monotonic track ID counter to prevent same-ms collisions */
    this._trackIdSeq = 0;
    /** @type {string|null} Currently playing music track key for deduplication */
    this._currentMusicKey = null;
    /** @type {Map<string, AudioBuffer>} Cached impulse responses by preset name */
    this._impulseCache = new Map();
    /** @type {string} Currently active reverb preset */
    this.activeReverbPreset = 'none';
    /** @type {Map<string, { id: string, x: number, y: number, z: number, radius: number, preset: string, wet?: number, priority: number }>} */
    this.reverbZones = new Map();
    /** @type {Map<string, string[]>} Surface name -> list of footstep audio URLs */
    this.footstepMap = new Map();
    /** @type {Map<string, { analyser: AnalyserNode, buffer: Float32Array, freqBuffer: Uint8Array }>} Per-channel RMS & FFT analysers */
    this._channelAnalysers = new Map();
    /** @type {MediaStreamAudioDestinationNode|null} Lazy capture stream destination */
    this._streamDestination = null;
    /** @type {Map<string, { baseVolume: number, duckFactor: number, activeCount: number }>} */
    this._duckState = new Map();
    /** @type {boolean} Automatically duck music/ambient channels while dialogue plays */
    this.autoDuckDialogue = true;
  }

  /**
   * Initializes the audio system. Must be called after user interaction.
   * @returns {Promise<void>}
   */
  async init() {
    if (this.initialized) return;

    this.lifecycle.send({ type: 'INIT_START' });

    try {
      const AudioCtx =
        typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
      if (typeof AudioCtx !== 'function') {
        this.lifecycle.send({ type: 'INIT_FAIL' });
        return;
      }
      const ctx = new AudioCtx();
      if (
        !ctx ||
        typeof ctx.createGain !== 'function' ||
        typeof ctx.createDynamicsCompressor !== 'function'
      ) {
        this.context = null;
        this.lifecycle.send({ type: 'INIT_FAIL' });
        return;
      }
      this.context = ctx;

      // Create master gain
      this.masterGain = this.context.createGain();
      this.masterGain.gain.value = 1.0;

      // Create compressor to prevent clipping
      this.compressor = this.context.createDynamicsCompressor();
      if (this.compressor?.threshold) this.compressor.threshold.value = -24;
      if (this.compressor?.knee) this.compressor.knee.value = 30;
      if (this.compressor?.ratio) this.compressor.ratio.value = 12;
      if (this.compressor?.attack) this.compressor.attack.value = 0.003;
      if (this.compressor?.release) this.compressor.release.value = 0.25;

      // Create reverb (dry by default)
      this.reverbGain = this.context.createGain();
      this.reverbGain.gain.value = 0; // Reverb off by default

      // Connect: master -> compressor -> destination
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.context.destination);

      // Register 'master' channel backed directly by this.masterGain so muting
      // or fading 'master' affects every downstream channel.
      this.channels.set('master', {
        name: 'master',
        gainNode: this.masterGain,
        volume: 1.0,
        muted: false,
      });
      this.createChannel('music', 0.7);
      this.createChannel('sfx', 1.0);
      this.createChannel('dialogue', 1.0);
      this.createChannel('ambient', 0.5);

      this._bindUnlockGesture();

      this.initialized = true;
      this.lifecycle.send({ type: 'INIT_OK' });
      if (this.context?.state === 'running') {
        this.lifecycle.send({ type: 'RESUME' });
      }
    } catch (e) {
      console.error('Failed to initialize AudioSystem:', e);
      this.context = null;
      this.lifecycle.send({ type: 'INIT_FAIL' });
    }
  }

  /**
   * Creates an audio channel for mixing.
   * @param {string} name - Channel name
   * @param {number} [volume=1.0] - Initial volume
   * @returns {AudioChannel}
   */
  createChannel(name, volume = 1.0) {
    if (!this.context) return null;

    const gainNode = this.context.createGain();
    gainNode.gain.value = volume;
    gainNode.connect(this.masterGain);

    const channel = {
      name,
      gainNode,
      volume,
      muted: false,
    };

    this.channels.set(name, channel);
    return channel;
  }

  /**
   * Sets volume for a channel.
   * @param {string} channelName - Channel name
   * @param {number} volume - Volume (0-1)
   * @param {number} [fadeTime=0] - Fade time in seconds
   */
  setChannelVolume(channelName, volume, fadeTime = 0) {
    const channel = this.channels.get(channelName);
    if (!channel) return;

    const clampedVolume = Math.max(0, Math.min(1, volume));
    channel.volume = clampedVolume;

    if (fadeTime > 0 && this.context) {
      const now = this.context.currentTime;
      channel.gainNode.gain.cancelScheduledValues?.(now);
      channel.gainNode.gain.setValueAtTime?.(channel.gainNode.gain.value, now);
      channel.gainNode.gain.linearRampToValueAtTime(
        channel.muted ? 0 : clampedVolume,
        now + fadeTime
      );
    } else {
      channel.gainNode.gain.value = channel.muted ? 0 : clampedVolume;
    }
  }

  /**
   * Mutes or unmutes a channel.
   * @param {string} channelName - Channel name
   * @param {boolean} muted - Whether to mute
   */
  setChannelMuted(channelName, muted) {
    const channel = this.channels.get(channelName);
    if (!channel) return;

    channel.muted = muted;
    channel.gainNode.gain.value = muted ? 0 : channel.volume;
  }

  /**
   * Sets master volume.
   * @param {number} volume - Volume (0-1)
   */
  setMasterVolume(volume) {
    if (!this.masterGain) return;
    this.masterGain.gain.value = Math.max(0, Math.min(1, volume));
  }

  /**
   * Binds a one-time user gesture listener to unlock suspended AudioContext.
   */
  _bindUnlockGesture() {
    if (typeof window === 'undefined' || this._unlockBound) return;
    this._unlockBound = true;
    const unlock = () => {
      if (this.context && this.context.state === 'suspended') {
        this.resume().catch(() => {});
      }
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      this._unlockFn = null;
      this._unlockBound = false;
    };
    this._unlockFn = unlock;
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /**
   * @param {string} url - Audio file path or URL
   * @returns {Promise<AudioBuffer|null>}
   */
  async loadBuffer(url) {
    if (!url || typeof url !== 'string') return null;
    if (this.bufferCache.has(url)) {
      return this.bufferCache.get(url);
    }

    if (!this.context) await this.init();
    if (!this.context) return null;

    try {
      let arrayBuffer = null;
      const clean = url.replace(/^\/+/, '');
      const zip = this.engine?.spritz?.zip;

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
        const fetchUrl = this.engine?.spritz?.resources?.audioRequestUrl?.(url) || url;
        const response = await fetch(fetchUrl);
        if (!response || response.ok === false) {
          return null;
        }
        arrayBuffer = await response.arrayBuffer();
      }

      if (!arrayBuffer || arrayBuffer.byteLength === 0) return null;
      const audioBuffer = await this.context.decodeAudioData(arrayBuffer);

      this.bufferCache.set(url, audioBuffer);
      return audioBuffer;
    } catch (e) {
      emitEngineTelemetry('AudioSystem', 'audio-load-failed', {
        url,
        message: e?.message || String(e),
      });
      if (this.engine?.debug) console.warn('AudioSystem.loadBuffer failed:', url, e);
      return null;
    }
  }

  /**
   * Plays a sound effect.
   * @param {string|AudioBuffer} sound - URL or AudioBuffer
   * @param {object} [options] - Playback options
   * @param {string} [options.channel='sfx'] - Channel to play on
   * @param {number} [options.volume=1] - Volume multiplier
   * @param {number} [options.pitch=1] - Playback rate
   * @param {boolean} [options.loop=false] - Whether to loop
   * @param {number[]} [options.position] - 3D position [x, y, z] for spatial audio
   * @returns {Promise<string|null>} Source ID for stopping
   */
  async play(sound, options = {}) {
    if (!this.context) await this.init();
    if (!this.context) return null;
    if (this.context.state === 'suspended') {
      await this.resume().catch(() => {});
    }

    const { channel = 'sfx', volume = 1, pitch = 1, loop = false, position = null } = options;

    const buffer = typeof sound === 'string' ? await this.loadBuffer(sound) : sound;
    if (!buffer) return null;
    const channelObj = this.channels.get(channel);
    if (!channelObj) return null;

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = pitch;

    // Create gain for this sound
    const gainNode = this.context.createGain();
    gainNode.gain.value = volume;

    // Connect with optional spatial audio
    if (position) {
      const panner = this.context.createPanner();
      this.configurePanner(panner, position);
      source.connect(gainNode);
      gainNode.connect(panner);
      panner.connect(channelObj.gainNode);
    } else {
      source.connect(gainNode);
      gainNode.connect(channelObj.gainNode);
    }

    // Generate unique ID
    const id = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.activeSources.set(id, source);
    this.sourceChannels.set(id, channel);

    const shouldDuck = Boolean(this.autoDuckDialogue && channel === 'dialogue');
    if (shouldDuck) {
      this.duckChannel('music', { amount: 0.3, attackSec: 0.12 });
    }

    source.onended = () => {
      this.activeSources.delete(id);
      this.sourceChannels.delete(id);
      if (shouldDuck) {
        this.unduckChannel('music', 0.35);
      }
    };

    source.start();
    return id;
  }

  /**
   * Stops a playing sound.
   * @param {string} id - Source ID from play()
   */
  stop(id) {
    const source = this.activeSources.get(id);
    if (source) {
      try {
        source.stop();
      } catch {
        // Already stopped
      }
      this.activeSources.delete(id);
      this.sourceChannels.delete(id);
    }
  }

  /**
   * Stops all sounds on a channel.
   * @param {string} channelName - Channel name
   */
  stopChannel(channelName) {
    const stopAllChannels = !channelName || channelName === 'all';
    for (const [id, source] of Array.from(this.activeSources.entries())) {
      const ch = this.sourceChannels.get(id) ?? source._channel;
      if (stopAllChannels || !ch || ch === channelName) {
        try {
          source.stop();
        } catch {
          // Already stopped
        }
        this.activeSources.delete(id);
        this.sourceChannels.delete(id);
      }
    }
    if (stopAllChannels || channelName === 'music') {
      this._musicSeq++;
      this._currentMusicKey = null;
      for (const [id, track] of this.musicTracks) {
        try {
          track.source?.stop();
        } catch {
          // Already stopped
        }
        this.musicTracks.delete(id);
      }
      for (const groupId of Array.from(this.stemGroups.keys())) {
        this.stopStems(groupId, 0);
      }
    }
  }

  /**
   * Plays music with optional crossfade from current track.
   * Deduplicates identical active tracks and cancels stale async loads so
   * rapid mode/zone transitions never stack overlapping BGM tracks.
   * @param {string|AudioBuffer} music - URL or AudioBuffer
   * @param {object} [options] - Playback options
   * @param {number} [options.fadeIn=2] - Fade in duration in seconds
   * @param {number} [options.fadeOut=2] - Fade out duration for current track
   * @param {boolean} [options.loop=true] - Whether to loop
   * @param {boolean} [options.forceRestart=false] - Restart even if same track is already playing
   * @returns {Promise<void>}
   */
  async playMusic(music, options = {}) {
    try {
      const musicKey = typeof music === 'string' ? music : null;
      if (
        musicKey &&
        !options.forceRestart &&
        this._currentMusicKey === musicKey &&
        this.musicTracks.size > 0
      ) {
        return;
      }

      const seq = ++this._musicSeq;

      if (!this.context) await this.init();
      if (!this.context || seq !== this._musicSeq) return;
      if (this.context.state === 'suspended') {
        await this.resume().catch(() => {});
      }
      if (seq !== this._musicSeq) return;

      const meta = musicKey ? this.trackMetadata.get(musicKey) || {} : {};
      const {
        fadeIn = 2,
        fadeOut = 2,
        loop = true,
        loopStart = meta.loopStart ?? 0,
        loopEnd = meta.loopEnd ?? 0,
      } = options;

      const buffer = typeof music === 'string' ? await this.loadBuffer(music) : music;
      if (!buffer || seq !== this._musicSeq) return;
      const channel = this.channels.get('music');
      if (!channel) return;

      // Cross-stop any active interactive stem groups so stems and BGM never clash
      for (const groupId of Array.from(this.stemGroups.keys())) {
        this.stopStems(groupId, Math.min(fadeOut, 0.4));
      }

      // Fade out current music
      if (this.musicTracks.size > 0) {
        for (const [id, track] of this.musicTracks) {
          if (fadeOut <= 0) {
            try {
              track.source.stop();
            } catch {
              // Source already stopped
            }
            this.musicTracks.delete(id);
            continue;
          }
          const now = this.context.currentTime;
          track.gain.gain.cancelScheduledValues?.(now);
          track.gain.gain.setValueAtTime?.(track.gain.gain.value, now);
          track.gain.gain.linearRampToValueAtTime(0, now + fadeOut);
          const timer = setTimeout(() => {
            this._fadeTimeouts.delete(timer);
            try {
              track.source.stop();
            } catch {
              // Source already stopped
            }
            this.musicTracks.delete(id);
          }, fadeOut * 1000);
          this._fadeTimeouts.add(timer);
        }
      }

      // Create new music source
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      if (loop && loopStart > 0) source.loopStart = loopStart;
      if (loop && loopEnd > loopStart) source.loopEnd = loopEnd;

      const gainNode = this.context.createGain();
      gainNode.gain.value = fadeIn > 0 ? 0 : 1;

      source.connect(gainNode);
      gainNode.connect(channel.gainNode);

      const id = `music_${seq}_${++this._trackIdSeq}`;
      this.musicTracks.set(id, { source, gain: gainNode });
      this._currentMusicKey = musicKey;

      source.start();

      // Fade in
      if (fadeIn > 0) {
        const now = this.context.currentTime;
        gainNode.gain.setValueAtTime?.(0, now);
        gainNode.gain.linearRampToValueAtTime(1, now + fadeIn);
      }
    } catch (e) {
      if (this.engine?.debug) console.warn('AudioSystem.playMusic failed:', e);
    }
  }

  /**
   * Decodes an ArrayBuffer (e.g., from a .pxz zip) into the AudioSystem bufferCache.
   * @param {string} key
   * @param {ArrayBuffer} arrayBuffer
   * @returns {Promise<AudioBuffer|null>}
   */
  async decodeFromArrayBuffer(key, arrayBuffer) {
    if (!this.context) await this.init();
    if (!this.context || typeof this.context.decodeAudioData !== 'function' || !arrayBuffer) {
      return null;
    }
    if (this.bufferCache.has(key)) return this.bufferCache.get(key);
    const decoded = await this.context.decodeAudioData(arrayBuffer.slice(0));
    this.bufferCache.set(key, decoded);
    return decoded;
  }

  /**
   * Registers loop-point / BPM metadata for a music track URL (e.g. from `data/audio.json`).
   * @param {string} url
   * @param {{ loopStart?: number, loopEnd?: number, bpm?: number }} meta
   */
  registerTrackMetadata(url, meta = {}) {
    if (!url || !meta || typeof meta !== 'object') return;
    this.trackMetadata.set(url, { ...meta });
  }

  /**
   * Starts a synchronized group of interactive music stems (e.g. `{ base, combat, melody }`).
   * All stems start at the exact same WebAudio timestamp with shared loop points so they stay
   * phase-locked when mixed dynamically via `setStemWeight()`.
   * @param {string} groupId - Group ID.
   * @param {Object} [stems] - Stems.
   * @param {{ fadeOut?: any }} [options] - Options.
   * @returns {Promise<boolean>}
   */
  async playStems(groupId, stems = {}, options = {}) {
    if (!groupId || !stems || typeof stems !== 'object') return false;
    if (!this.context) await this.init();
    if (!this.context) return false;
    if (this.context.state === 'suspended') {
      await this.resume().catch(() => {});
    }

    const channel = this.channels.get('music');
    if (!channel) return false;

    // Stop standard BGM tracks so stems and BGM never overlap
    this.stopMusic(options.fadeOut ?? 0.3);
    this.stopStems(groupId, 0);

    const entries = Object.entries(stems);
    if (entries.length === 0) return false;

    const decoded = await Promise.all(
      entries.map(async ([name, src]) => {
        const buffer = typeof src === 'string' ? await this.loadBuffer(src) : src;
        return { name, src, buffer };
      })
    );

    const valid = decoded.filter(d => d.buffer);
    if (valid.length === 0) return false;

    const { loop = true, loopStart = 0, loopEnd = 0, fadeIn = 0.25, weights = {} } = options;
    const startAt = this.context.currentTime + 0.05;
    const groupMap = new Map();

    for (const { name, src, buffer } of valid) {
      const meta = typeof src === 'string' ? this.trackMetadata.get(src) || {} : {};
      const ls = loopStart || meta.loopStart || 0;
      const le = loopEnd || meta.loopEnd || 0;
      const targetWeight = Math.max(
        0,
        Math.min(1, Number(weights[name] ?? (name === 'base' ? 1 : 0)))
      );

      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      if (loop && ls > 0) source.loopStart = ls;
      if (loop && le > ls) source.loopEnd = le;

      const gainNode = this.context.createGain();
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

    this.stemGroups.set(groupId, groupMap);
    return true;
  }

  /**
   * Smoothly adjusts a single interactive music stem's volume weight (0..1).
   * @param {string} groupId - Group ID.
   * @param {string} stemName - Stem name.
   * @param {*} weight - Weight.
   * @param {number} [fadeSec] - Fade sec.
   * @returns {boolean}
   */
  setStemWeight(groupId, stemName, weight, fadeSec = 0.5) {
    const group = this.stemGroups.get(groupId);
    const stem = group?.get(stemName);
    if (!stem) return false;
    const w = Math.max(0, Math.min(1, Number(weight) || 0));
    stem.weight = w;
    if (fadeSec > 0 && this.context) {
      const now = this.context.currentTime;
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
   * @param {string} groupId
   * @param {Record<string, number>} targetWeights
   * @param {number} [durationSec=1.0]
   * @returns {boolean}
   */
  crossfadeStems(groupId, targetWeights = {}, durationSec = 1.0) {
    const group = this.stemGroups.get(groupId);
    if (!group || !targetWeights || typeof targetWeights !== 'object') return false;
    let updated = false;
    for (const [stemName, weight] of Object.entries(targetWeights)) {
      if (this.setStemWeight(groupId, stemName, weight, durationSec)) {
        updated = true;
      }
    }
    return updated;
  }

  /**
   * Ducks a target mixer channel (e.g. 'music' or 'ambient') by `amount` (0..1 multiplier).
   * Supports nested/overlapping duck requests via reference counting.
   * @param {string} [targetChannel='music']
   * @param {{ amount?: number, attackSec?: number }} [opts]
   * @returns {boolean}
   */
  duckChannel(targetChannel = 'music', opts = {}) {
    const channel = this.channels.get(targetChannel);
    if (!channel) return false;
    const amount = Math.max(0.05, Math.min(1, Number(opts.amount ?? 0.3)));
    const attackSec = Math.max(0, Number(opts.attackSec ?? 0.15));
    let state = this._duckState.get(targetChannel);
    if (!state) {
      state = { baseVolume: channel.volume, duckFactor: amount, activeCount: 0 };
      this._duckState.set(targetChannel, state);
    }
    state.activeCount += 1;
    state.duckFactor = Math.min(state.duckFactor, amount);
    const targetVol = channel.muted ? 0 : state.baseVolume * state.duckFactor;
    if (attackSec > 0 && this.context) {
      const now = this.context.currentTime;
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
   * @param {string} [targetChannel='music']
   * @param {number} [releaseSec=0.4]
   * @returns {boolean}
   */
  unduckChannel(targetChannel = 'music', releaseSec = 0.4) {
    const channel = this.channels.get(targetChannel);
    const state = this._duckState.get(targetChannel);
    if (!channel || !state) return false;
    state.activeCount = Math.max(0, state.activeCount - 1);
    if (state.activeCount > 0) return true;
    const restoreVol = channel.muted ? 0 : state.baseVolume;
    this._duckState.delete(targetChannel);
    if (releaseSec > 0 && this.context) {
      const now = this.context.currentTime;
      channel.gainNode.gain.cancelScheduledValues?.(now);
      channel.gainNode.gain.setValueAtTime?.(channel.gainNode.gain.value, now);
      channel.gainNode.gain.linearRampToValueAtTime(restoreVol, now + releaseSec);
    } else {
      channel.gainNode.gain.value = restoreVol;
    }
    return true;
  }

  /**
   * Stops all stems in a group with optional fade-out.
   * @param {string} groupId - Group ID.
   * @param {number} [fadeOut] - Fade out.
   */
  stopStems(groupId, fadeOut = 1.0) {
    const group = this.stemGroups.get(groupId);
    if (!group) return;
    for (const stem of group.values()) {
      if (fadeOut > 0 && this.context) {
        const now = this.context.currentTime;
        stem.gain.gain.cancelScheduledValues?.(now);
        stem.gain.gain.setValueAtTime?.(stem.gain.gain.value, now);
        stem.gain.gain.linearRampToValueAtTime(0, now + fadeOut);
        const timer = setTimeout(() => {
          this._fadeTimeouts.delete(timer);
          try {
            stem.source.stop();
          } catch {
            // already stopped
          }
        }, fadeOut * 1000);
        this._fadeTimeouts.add(timer);
      } else {
        try {
          stem.source.stop();
        } catch {
          // already stopped
        }
      }
    }
    this.stemGroups.delete(groupId);
  }

  /**
   * Immediately stops all active sound effects, music tracks, and interactive stems.
   */
  stopAll() {
    this._musicSeq++;
    this._currentMusicKey = null;
    for (const timer of this._fadeTimeouts) {
      clearTimeout(timer);
    }
    this._fadeTimeouts.clear();

    this.activeSources.forEach(source => {
      try {
        source.stop();
      } catch {
        // Source already stopped
      }
    });
    this.activeSources.clear();
    this.sourceChannels.clear();

    for (const [id, track] of this.musicTracks) {
      try {
        track.source?.stop();
      } catch {
        // Source already stopped
      }
      this.musicTracks.delete(id);
    }

    for (const groupId of Array.from(this.stemGroups.keys())) {
      this.stopStems(groupId, 0);
    }
  }

  /**
   * Stops all music with fade out.
   * @param {number} [fadeOut=2] - Fade out duration
   */
  stopMusic(fadeOut = 2) {
    this._musicSeq++;
    this._currentMusicKey = null;
    if (!this.context) return;

    for (const [id, track] of this.musicTracks) {
      if (fadeOut <= 0) {
        try {
          track.source.stop();
        } catch {
          // Source already stopped
        }
        this.musicTracks.delete(id);
        continue;
      }
      const now = this.context.currentTime;
      if (typeof track.gain.gain.cancelScheduledValues === 'function') {
        track.gain.gain.cancelScheduledValues(now);
      }
      if (typeof track.gain.gain.setValueAtTime === 'function') {
        track.gain.gain.setValueAtTime(track.gain.gain.value, now);
      }
      track.gain.gain.linearRampToValueAtTime(0, now + fadeOut);
      const timer = setTimeout(() => {
        this._fadeTimeouts.delete(timer);
        try {
          track.source.stop();
        } catch {
          // Source already stopped
        }
        this.musicTracks.delete(id);
      }, fadeOut * 1000);
      this._fadeTimeouts.add(timer);
    }
  }

  /**
   * Configures a panner node for spatial audio.
   * @param {PannerNode} panner - The panner node
   * @param {number[]} position - [x, y, z] position
   */
  configurePanner(panner, position) {
    panner.panningModel = 'HRTF';
    panner.distanceModel = this.spatialConfig.distanceModel;
    panner.maxDistance = this.spatialConfig.maxDistance;
    panner.refDistance = this.spatialConfig.refDistance;
    panner.rolloffFactor = this.spatialConfig.rolloffFactor;
    panner.positionX.value = position[0];
    panner.positionY.value = position[1];
    panner.positionZ.value = position[2];
  }

  /**
   * Updates the listener position for spatial audio.
   * @param {number} x - X position
   * @param {number} y - Y position
   * @param {number} z - Z position
   */
  setListenerPosition(x, y, z) {
    if (!this.context) return;

    this.listenerPosition = { x, y, z };
    const listener = this.context.listener;

    listener.positionX.value = x;
    listener.positionY.value = y;
    listener.positionZ.value = z;
  }

  /**
   * Sets the listener orientation.
   * @param {number} fx - Forward X
   * @param {number} fy - Forward Y
   * @param {number} fz - Forward Z
   * @param {number} ux - Up X
   * @param {number} uy - Up Y
   * @param {number} uz - Up Z
   */
  setListenerOrientation(fx, fy, fz, ux = 0, uy = 1, uz = 0) {
    if (!this.context) return;

    const listener = this.context.listener;

    listener.forwardX.value = fx;
    listener.forwardY.value = fy;
    listener.forwardZ.value = fz;
    listener.upX.value = ux;
    listener.upY.value = uy;
    listener.upZ.value = uz;
  }

  /**
   * Sets reverb amount (wet/dry mix).
   * @param {number} amount - Reverb amount (0-1)
   */
  setReverbAmount(amount) {
    if (this.reverbGain) {
      this.reverbGain.gain.value = Math.max(0, Math.min(1, amount));
    }
  }

  /**
   * Creates a simple impulse response for reverb.
   * @param {number} [duration=2] - Reverb duration in seconds
   * @param {number} [decay=2] - Decay rate
   * @returns {AudioBuffer}
   */
  createImpulseResponse(duration = 2, decay = 2) {
    if (!this.context || typeof this.context.createBuffer !== 'function') return null;

    const sampleRate = this.context.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const impulse = this.context.createBuffer(2, length, sampleRate);

    for (let channel = 0; channel < 2; channel++) {
      const channelData = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }

    return impulse;
  }

  /**
   * Enables reverb with custom impulse response.
   * @param {AudioBuffer} [impulse] - Custom impulse response
   */
  enableReverb(impulse = null) {
    if (!this.context || typeof this.context.createConvolver !== 'function') return;

    if (this.reverb) {
      try {
        this.masterGain?.disconnect(this.reverbGain);
      } catch {
        /* ignore */
      }
      try {
        this.reverbGain?.disconnect(this.reverb);
      } catch {
        /* ignore */
      }
      try {
        this.reverb.disconnect();
      } catch {
        /* ignore */
      }
    }

    this.reverb = this.context.createConvolver();
    this.reverb.buffer = impulse || this.createImpulseResponse();

    // Insert reverb into chain
    this.reverbGain.gain.value = 0.3;
    this.masterGain.connect(this.reverbGain);
    this.reverbGain.connect(this.reverb);
    this.reverb.connect(this.compressor);
  }

  /**
   * Disables reverb.
   */
  disableReverb() {
    this.activeReverbPreset = 'none';
    if (this.reverbGain) {
      this.reverbGain.gain.value = 0;
    }
  }

  /**
   * Applies a named environmental reverb preset (`none`, `outdoor`, `room`, `hall`, `cavern`, `cathedral`).
   * Lazily caches the procedural impulse response per preset.
   * @param {string} presetName
   * @param {number} [wetOverride]
   * @returns {boolean}
   */
  setReverbPreset(presetName, wetOverride) {
    const key = String(presetName || 'none').toLowerCase();
    const spec = REVERB_PRESETS[key];
    if (!spec) return false;
    this.activeReverbPreset = key;
    if (key === 'none' || (wetOverride !== undefined && Number(wetOverride) <= 0)) {
      this.disableReverb();
      return true;
    }
    const wet = Math.max(
      0,
      Math.min(1, wetOverride !== undefined ? Number(wetOverride) : spec.wet)
    );
    if (this.context) {
      let ir = this._impulseCache.get(key);
      if (!ir) {
        ir = this.createImpulseResponse(spec.duration, spec.decay);
        if (ir) this._impulseCache.set(key, ir);
      }
      if (ir) {
        this.enableReverb(ir);
        this.setReverbAmount(wet);
      }
    }
    return true;
  }

  /**
   * Registers a spatial 3D reverb zone (sphere) that automatically blends reverb when the listener enters.
   * @param {string} id
   * @param {{ pos?: number[], x?: number, y?: number, z?: number, radius?: number, preset?: string, wet?: number, priority?: number }} cfg
   * @returns {object|null}
   */
  addReverbZone(id, cfg = {}) {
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
    this.reverbZones.set(zone.id, zone);
    return zone;
  }

  /**
   * Removes a registered reverb zone by ID.
   * @param {string} id
   * @returns {boolean}
   */
  removeReverbZone(id) {
    return this.reverbZones.delete(String(id));
  }

  /**
   * Clears all registered spatial reverb zones.
   */
  clearReverbZones() {
    this.reverbZones.clear();
  }

  /**
   * Evaluates registered reverb zones against a listener position and applies the highest-priority match.
   * @param {number} x
   * @param {number} y
   * @param {number} [z=0]
   * @returns {string} Active reverb preset name.
   */
  updateReverbZones(x, y, z = 0) {
    let best = null;
    let bestDistSq = Infinity;
    for (const zone of this.reverbZones.values()) {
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
    if (targetPreset !== this.activeReverbPreset) {
      this.setReverbPreset(targetPreset, best?.wet);
    }
    return this.activeReverbPreset;
  }

  /**
   * Registers surface-aware footstep SFX variants (e.g. `{ stone: [...], grass: [...], water: [...] }`).
   * @param {Record<string, string|string[]>} surfaceMap
   */
  registerFootstepMap(surfaceMap = {}) {
    if (!surfaceMap || typeof surfaceMap !== 'object') return;
    for (const [surface, sounds] of Object.entries(surfaceMap)) {
      const list = Array.isArray(sounds) ? sounds.filter(Boolean) : sounds ? [sounds] : [];
      if (list.length > 0) {
        this.footstepMap.set(String(surface).toLowerCase(), list);
      }
    }
  }

  /**
   * Plays a randomized surface-aware footstep sound with subtle pitch variation.
   * @param {string} [surface='default']
   * @param {{ volume?: number, position?: number[], pitchJitter?: number }} [opts={}]
   * @returns {Promise<string|null>}
   */
  async playFootstep(surface = 'default', opts = {}) {
    const key = String(surface || 'default').toLowerCase();
    const list = this.footstepMap.get(key) || this.footstepMap.get('default');
    if (!list || list.length === 0) return null;
    const src = list[Math.floor(Math.random() * list.length)];
    const jitter = Math.max(0, Math.min(0.3, Number(opts.pitchJitter ?? 0.08)));
    const pitch = 1.0 + (Math.random() * 2 - 1) * jitter;
    return this.play(src, {
      channel: 'sfx',
      volume: opts.volume ?? 0.55,
      pitch,
      position: opts.position || null,
    });
  }

  /**
   * Returns normalized RMS amplitude [0..1] for any mixer channel ('master', 'dialogue', 'music', 'sfx', 'ambient').
   * Lazily attaches a pooled AnalyserNode + Float32Array per channel so per-frame reads allocate nothing.
   * @param {string} [channelName='master']
   * @returns {number}
   */
  getChannelAmplitude(channelName = 'master') {
    if (!this.context || typeof this.context.createAnalyser !== 'function') return 0;
    const channel = this.channels.get(channelName);
    if (!channel?.gainNode) return 0;

    let entry = this._channelAnalysers.get(channelName);
    if (!entry) {
      try {
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 256;
        channel.gainNode.connect(analyser);
        entry = {
          analyser,
          buffer: new Float32Array(analyser.fftSize),
          freqBuffer: new Uint8Array(analyser.frequencyBinCount || 128),
        };
        this._channelAnalysers.set(channelName, entry);
      } catch {
        return 0;
      }
    }

    const { analyser, buffer } = entry;
    if (typeof analyser.getFloatTimeDomainData !== 'function') return 0;
    analyser.getFloatTimeDomainData(buffer);
    let sumSq = 0;
    for (let i = 0; i < buffer.length; i++) {
      const s = buffer[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / buffer.length);
    return Math.max(0, Math.min(1, rms));
  }

  /**
   * Computes a real-time lip-sync envelope and approximate viseme classification
   * (`sil`, `AA`, `EE`, `OH`, `FF`, `MM`) from a channel's time-domain RMS and
   * 3-band spectral energy (low/mid/high) for Visual Novel & Podcast portrait rigs.
   * @param {string} [channelName='dialogue']
   * @param {number} [threshold=0.02]
   * @returns {{ amplitude: number, speaking: boolean, mouthOpen: number, viseme: 'sil'|'AA'|'EE'|'OH'|'FF'|'MM' }}
   */
  getLipSyncEnvelope(channelName = 'dialogue', threshold = 0.02) {
    const amplitude = this.getChannelAmplitude(channelName);
    if (amplitude < threshold) {
      return { amplitude, speaking: false, mouthOpen: 0, viseme: 'sil' };
    }
    const mouthOpen = Math.max(0, Math.min(1, (amplitude - threshold) * 4.0));
    const entry = this._channelAnalysers.get(channelName);
    let viseme = mouthOpen > 0.65 ? 'AA' : mouthOpen > 0.35 ? 'OH' : 'MM';
    if (
      entry?.analyser &&
      typeof entry.analyser.getByteFrequencyData === 'function' &&
      entry.freqBuffer
    ) {
      const freq = entry.freqBuffer;
      entry.analyser.getByteFrequencyData(freq);
      const n = freq.length;
      const lowEnd = Math.max(1, Math.floor(n * 0.15));
      const midEnd = Math.max(lowEnd + 1, Math.floor(n * 0.5));
      let low = 0;
      let mid = 0;
      let high = 0;
      for (let i = 0; i < lowEnd; i++) low += freq[i];
      for (let i = lowEnd; i < midEnd; i++) mid += freq[i];
      for (let i = midEnd; i < n; i++) high += freq[i];
      low /= lowEnd;
      mid /= midEnd - lowEnd;
      high /= Math.max(1, n - midEnd);
      if (high > mid * 1.15 && high > low) viseme = 'FF';
      else if (mid > low * 1.2 && mouthOpen > 0.25) viseme = 'EE';
      else if (low > mid * 1.25 && mouthOpen > 0.35) viseme = 'OH';
      else if (mouthOpen > 0.55) viseme = 'AA';
      else viseme = 'MM';
    }
    return { amplitude, speaking: true, mouthOpen, viseme };
  }

  /**
   * Lazily creates and returns a MediaStream tapping the post-compressor master mix
   * (for muxing live voice-over/music/SFX into canvas video exports).
   * Returns null in environments without MediaStreamDestination support.
   * @returns {MediaStream|null}
   */
  getAudioStream() {
    if (!this.context || !this.compressor) return null;
    if (typeof this.context.createMediaStreamDestination !== 'function') return null;
    if (!this._streamDestination) {
      try {
        this._streamDestination = this.context.createMediaStreamDestination();
        this.compressor.connect(this._streamDestination);
      } catch {
        this._streamDestination = null;
        return null;
      }
    }
    return this._streamDestination.stream || null;
  }

  /**
   * Gets volume levels for visualization.
   * @returns {{ left: number, right: number }}
   */
  getVolumeLevels() {
    const level = this.getChannelAmplitude('master');
    return { left: level, right: level };
  }

  /**
   * Resumes audio context if suspended.
   * @returns {Promise<void>}
   */
  async resume() {
    if (!this.lifecycle.canSend('RESUME')) return;
    if (this.context && this.context.state === 'suspended') {
      await this.context.resume();
    }
    this.lifecycle.send({ type: 'RESUME' });
  }

  /**
   * Suspends audio context.
   * @returns {Promise<void>}
   */
  async suspend() {
    if (!this.lifecycle.canSend('SUSPEND')) return;
    if (this.context && this.context.state === 'running') {
      await this.context.suspend();
    }
    this.lifecycle.send({ type: 'SUSPEND' });
  }

  /**
   * Cleans up all audio resources.
   */
  dispose() {
    if (typeof window !== 'undefined' && this._unlockFn) {
      window.removeEventListener('pointerdown', this._unlockFn, true);
      window.removeEventListener('keydown', this._unlockFn, true);
      this._unlockFn = null;
      this._unlockBound = false;
    }

    this.stopAll();
    this.bufferCache.clear();
    this.channels.clear();
    this.trackMetadata.clear();

    for (const entry of this._channelAnalysers.values()) {
      try {
        entry.analyser?.disconnect();
      } catch {
        /* ignore */
      }
    }
    this._channelAnalysers.clear();

    try {
      if (this._streamDestination) {
        this.compressor?.disconnect(this._streamDestination);
        this._streamDestination = null;
      }
      this.masterGain?.disconnect();
      this.reverbGain?.disconnect();
      this.reverb?.disconnect();
      this.compressor?.disconnect();
    } catch {
      /* ignore */
    }
    this.reverb = null;

    if (this.context) {
      this.context.close().catch(() => {});
      this.context = null;
    }

    this.initialized = false;
    this.lifecycle.send({ type: 'DISPOSE' });
  }
}
