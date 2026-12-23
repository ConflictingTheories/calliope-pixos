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
import {
  REVERB_PRESETS,
  setReverbAmount as _setReverbAmount,
  createImpulseResponse as _createImpulseResponse,
  enableReverb as _enableReverb,
  disableReverb as _disableReverb,
  setReverbPreset as _setReverbPreset,
  addReverbZone as _addReverbZone,
  updateReverbZones as _updateReverbZones,
} from './AudioReverb.js';
import {
  getChannelAmplitude as _getChannelAmplitude,
  getLipSyncEnvelope as _getLipSyncEnvelope,
  getAudioStream as _getAudioStream,
  getVolumeLevels as _getVolumeLevels,
} from './AudioAnalysis.js';
import {
  playStems as _playStems,
  setStemWeight as _setStemWeight,
  crossfadeStems as _crossfadeStems,
  stopStems as _stopStems,
  duckChannel as _duckChannel,
  unduckChannel as _unduckChannel,
  registerFootstepMap as _registerFootstepMap,
  playFootstep as _playFootstep,
} from './AudioStemsAndDucking.js';
import { debugError, debugWarn } from '../../utils/debugLogger.js';

export { REVERB_PRESETS };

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

    /** @type {Map<string, { gainNode: GainNode|null, panner: PannerNode|null }>} */
    this._sourceNodes = new Map();

    /** @type {Map<string, Promise<AudioBuffer|null>>} */
    this._inFlightDecodes = new Map();

    /** @type {number} LRU cache cap to bound uncompressed PCM memory on mobile/handhelds */
    this.maxCachedBuffers = 64;

    /** @type {Function|null} */
    this._visibilityFn = null;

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
      debugError('AudioSystem', 'Failed to initialize AudioSystem:', e);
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
   * Binds persistent user gesture listeners to unlock a suspended/interrupted AudioContext,
   * removing them only after the context actually transitions to `'running'`.
   */
  _bindUnlockGesture() {
    if (typeof window === 'undefined' || this._unlockBound) return;
    this._unlockBound = true;
    const events = ['pointerdown', 'touchend', 'click', 'keydown'];
    const detach = () => {
      for (const evt of events) {
        window.removeEventListener(evt, unlock, true);
      }
      this._unlockFn = null;
      this._unlockBound = false;
    };
    const unlock = async () => {
      if (!this.context) return;
      if (this.context.state === 'suspended' || this.context.state === 'interrupted') {
        try {
          if (this.lifecycle.canSend('RESUME')) {
            await this.resume();
          } else if (typeof this.context.resume === 'function') {
            await this.context.resume();
          }
        } catch {
          /* keep listeners bound for next gesture */
        }
      }
      if (this.context?.state === 'running') {
        detach();
      }
    };
    this._unlockFn = unlock;
    for (const evt of events) {
      window.addEventListener(evt, unlock, true);
    }
    if (typeof document !== 'undefined' && !this._visibilityFn) {
      this._visibilityFn = () => {
        if (
          document.visibilityState === 'visible' &&
          this.context &&
          (this.context.state === 'suspended' || this.context.state === 'interrupted')
        ) {
          this.resume().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', this._visibilityFn);
    }
  }

  /**
   * @param {string} url - Audio file path or URL
   * @returns {Promise<AudioBuffer|null>}
   */
  async loadBuffer(url) {
    if (!url || typeof url !== 'string') return null;
    if (this.bufferCache.has(url)) {
      const cached = this.bufferCache.get(url);
      this.bufferCache.delete(url);
      this.bufferCache.set(url, cached);
      return cached;
    }

    if (this._inFlightDecodes.has(url)) {
      return this._inFlightDecodes.get(url);
    }

    if (!this.context) await this.init();
    if (!this.context) return null;

    const decodePromise = (async () => {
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

        const maxCap = Math.max(1, Number(this.maxCachedBuffers) || 64);
        if (this.bufferCache.has(url)) {
          this.bufferCache.delete(url);
        } else {
          while (this.bufferCache.size >= maxCap) {
            const oldestKey = this.bufferCache.keys().next().value;
            if (oldestKey === undefined) break;
            this.bufferCache.delete(oldestKey);
          }
        }
        this.bufferCache.set(url, audioBuffer);
        return audioBuffer;
      } catch (e) {
        emitEngineTelemetry('AudioSystem', 'audio-load-failed', {
          url,
          message: e?.message || String(e),
        });
        if (this.engine?.debug) debugWarn('AudioSystem', 'AudioSystem.loadBuffer failed:', url, e);
        return null;
      } finally {
        this._inFlightDecodes.delete(url);
      }
    })();

    this._inFlightDecodes.set(url, decodePromise);
    return decodePromise;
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
    let panner = null;
    if (position) {
      panner = this.context.createPanner();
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
    this._sourceNodes.set(id, { gainNode, panner });

    const shouldDuck = Boolean(this.autoDuckDialogue && channel === 'dialogue');
    if (shouldDuck) {
      this.duckChannel('music', { amount: 0.3, attackSec: 0.12 });
    }

    source.onended = () => {
      this._disconnectSourceNodes(id, source);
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
   * Disconnects per-sound WebAudio nodes to avoid leaking graph connections.
   * @private
   * @param {string} id
   * @param {AudioBufferSourceNode|null|undefined} source
   */
  _disconnectSourceNodes(id, source) {
    try {
      source?.disconnect?.();
    } catch {
      /* ignore */
    }
    const nodes = this._sourceNodes.get(id);
    if (nodes) {
      try {
        nodes.gainNode?.disconnect?.();
      } catch {
        /* ignore */
      }
      try {
        nodes.panner?.disconnect?.();
      } catch {
        /* ignore */
      }
      this._sourceNodes.delete(id);
    }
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
      this._disconnectSourceNodes(id, source);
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
        this._disconnectSourceNodes(id, source);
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
      if (this.engine?.debug) debugWarn('AudioSystem', 'AudioSystem.playMusic failed:', e);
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
    const inFlight = this._inFlightDecodes.get(key);
    if (inFlight) return inFlight;

    const promise = (async () => {
      const decoded = await this.context.decodeAudioData(arrayBuffer.slice(0));
      this.bufferCache.set(key, decoded);
      return decoded;
    })();
    this._inFlightDecodes.set(key, promise);
    try {
      return await promise;
    } finally {
      this._inFlightDecodes.delete(key);
    }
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

  async playStems(groupId, stems = {}, options = {}) {
    return _playStems(this, groupId, stems, options);
  }

  setStemWeight(groupId, stemName, weight, fadeSec = 0.5) {
    return _setStemWeight(this, groupId, stemName, weight, fadeSec);
  }

  crossfadeStems(groupId, targetWeights = {}, durationSec = 1.0) {
    return _crossfadeStems(this, groupId, targetWeights, durationSec);
  }

  duckChannel(targetChannel = 'music', opts = {}) {
    return _duckChannel(this, targetChannel, opts);
  }

  unduckChannel(targetChannel = 'music', releaseSec = 0.4) {
    return _unduckChannel(this, targetChannel, releaseSec);
  }

  stopStems(groupId, fadeOut = 1.0) {
    return _stopStems(this, groupId, fadeOut);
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

    this.activeSources.forEach((source, id) => {
      try {
        source.stop();
      } catch {
        // Source already stopped
      }
      this._disconnectSourceNodes(id, source);
    });
    this.activeSources.clear();
    this.sourceChannels.clear();
    this._sourceNodes.clear();

    for (const [id, track] of this.musicTracks) {
      try {
        track.source?.stop();
      } catch {
        // Source already stopped
      }
      try {
        track.source?.disconnect?.();
        track.gain?.disconnect?.();
      } catch {
        /* ignore */
      }
      this.musicTracks.delete(id);
    }

    for (const groupId of Array.from(this.stemGroups.keys())) {
      this.stopStems(groupId, 0);
    }

    for (const [channelName, state] of this._duckState.entries()) {
      const channel = this.channels.get(channelName);
      if (channel?.gainNode?.gain) {
        const restoreVol = channel.muted ? 0 : state.baseVolume;
        const now = this.context?.currentTime;
        if (
          now !== undefined &&
          typeof channel.gainNode.gain.cancelScheduledValues === 'function'
        ) {
          channel.gainNode.gain.cancelScheduledValues(now);
        }
        channel.gainNode.gain.value = restoreVol;
      }
    }
    this._duckState.clear();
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
  setListenerOrientation(fx, fy, fz, ux = 0, uy = 0, uz = 1) {
    if (!this.context) return;

    const listener = this.context.listener;

    listener.forwardX.value = fx;
    listener.forwardY.value = fy;
    listener.forwardZ.value = fz;
    listener.upX.value = ux;
    listener.upY.value = uy;
    listener.upZ.value = uz;
  }

  setReverbAmount(amount) {
    return _setReverbAmount(this, amount);
  }

  createImpulseResponse(duration = 2, decay = 2) {
    return _createImpulseResponse(this, duration, decay);
  }

  enableReverb(impulse = null) {
    return _enableReverb(this, impulse);
  }

  disableReverb() {
    return _disableReverb(this);
  }

  setReverbPreset(presetName, wetOverride) {
    return _setReverbPreset(this, presetName, wetOverride);
  }

  addReverbZone(id, cfg = {}) {
    return _addReverbZone(this, id, cfg);
  }

  removeReverbZone(id) {
    return this.reverbZones.delete(String(id));
  }

  clearReverbZones() {
    this.reverbZones.clear();
  }

  updateReverbZones(x, y, z = 0) {
    return _updateReverbZones(this, x, y, z);
  }

  registerFootstepMap(surfaceMap = {}) {
    return _registerFootstepMap(this, surfaceMap);
  }

  async playFootstep(surface = 'default', opts = {}) {
    return _playFootstep(this, surface, opts);
  }

  getChannelAmplitude(channelName = 'master') {
    return _getChannelAmplitude(this, channelName);
  }

  getLipSyncEnvelope(channelName = 'dialogue', threshold = 0.02) {
    return _getLipSyncEnvelope(this, channelName, threshold);
  }

  getAudioStream() {
    return _getAudioStream(this);
  }

  getVolumeLevels() {
    return _getVolumeLevels(this);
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
      for (const evt of ['pointerdown', 'touchend', 'click', 'keydown']) {
        window.removeEventListener(evt, this._unlockFn, true);
      }
      this._unlockFn = null;
      this._unlockBound = false;
    }
    if (typeof document !== 'undefined' && this._visibilityFn) {
      document.removeEventListener('visibilitychange', this._visibilityFn);
      this._visibilityFn = null;
    }

    this.stopAll();
    this.bufferCache.clear();
    this._inFlightDecodes.clear();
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
