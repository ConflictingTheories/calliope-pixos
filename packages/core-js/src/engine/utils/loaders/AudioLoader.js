/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { debug } from '../debug-logger.js';
import Resources from '../resources.js';
import { RealTimeBPMAnalyzer } from 'realtime-bpm-analyzer';

// Loads Audio
export class AudioLoader {
  /**
   * Creates a new AudioLoader instance.
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.definitions = [];
    this.instances = {};
  }

  /**
   * Load Audio Track.
   * @param {string} src - Src.
   * @param {boolean} [loop] - Loop.
   * @returns {AudioTrack}
   */
  load(src, loop = false) {
    const audioUrl = Resources.audioRequestUrl(src);
    if (this.instances[audioUrl]) {
      return this.instances[audioUrl];
    }
    let instance = new AudioTrack(audioUrl, loop);
    this.instances[audioUrl] = instance;
    // Stop other loops
    let loader = this;
    if (loop) {
      Object.keys(loader.instances)
        .filter(instance => audioUrl !== instance)
        .forEach(function (instance) {
          if (loader.instances[instance]) {
            loader.instances[instance].pauseAudio();
          }
        });
    }
    // once loaded
    instance.loaded = true;
    return instance;
  }

  /**
   * Load Audio Track.
   * @param {JSZip} zip - ZIP.
   * @param {string} src - Src.
   * @param {boolean} [loop] - Loop.
   * @returns {Promise<AudioTrack>}
   */
  async loadFromZip(zip, src, loop = false) {
    if (this.instances[src]) {
      return this.instances[src];
    }
    debug('Loader', { msg: 'let the beat roll in!' });
    let blob = await zip
      .file(`audio/${src}`)
      .async('arrayBuffer')
      .then(audioData => {
        let buffer = new Uint8Array(audioData);
        return new Blob([buffer.buffer]);
      });
    let url = URL.createObjectURL(blob);
    debug('Loader', { msg: 'loading audio track...', url });

    let instance = new AudioTrack(url, loop);
    this.instances[src] = instance;
    // Stop other loops
    let loader = this;
    if (loop) {
      Object.keys(loader.instances)
        .filter(instance => src !== instance)
        .forEach(function (instance) {
          if (loader.instances[instance]) {
            loader.instances[instance].pauseAudio();
          }
        });
    }
    // once loaded
    instance.loaded = true;
    return instance;
  }

  /**
   * Releases resources and cleans up state.
   */
  dispose() {
    for (const track of Object.values(this.instances)) {
      track?.dispose?.();
    }
    this.instances = {};
  }
}

export class AudioTrack {
  /**
   * Creates a new AudioTrack instance.
   * @param {string} src - Src.
   * @param {boolean} [loop] - Loop.
   */
  constructor(src, loop = false) {
    this.src = src;
    this.playing = false;
    this.audio = new Audio(src);
    this.audioContext = new AudioContext();
    this.bpm = 0;
    this.analyser = this.audioContext.createAnalyser();
    this.audioSource = this.audioContext.createMediaElementSource(this.audio);
    this.audioSource.connect(this.analyser);
    // this.audioSource.connect(this.audioContext.destination);
    this.audioNode = this.audioContext.createScriptProcessor(4096, 1, 1);
    this.audioNode.connect(this.audioContext.destination);
    // Connect everythings together
    this.audioSource.connect(this.audioNode);
    this.audioSource.connect(this.audioContext.destination);
    // bpm analyzer
    const onAudioProcess = new RealTimeBPMAnalyzer({
      scriptNode: {
        bufferSize: 4096,
      },
      pushTime: 2000,
      pushCallback: (err, bpm) => {
        this.bpm = bpm;
      },
    });
    this.audioNode.onaudioprocess = e => {
      onAudioProcess.analyze(e);
    };

    // loop if set
    this._onEnded = null;
    if (loop) {
      this._onEnded = () => {
        this.audio.currentTime = 0;
        this.audio.play();
      };
      this.audio.addEventListener('ended', this._onEnded, false);
    }
    this.audio.load();
  }
  /**
   * Releases resources and cleans up state.
   */
  dispose() {
    if (this._onEnded && this.audio) {
      this.audio.removeEventListener('ended', this._onEnded, false);
      this._onEnded = null;
    }
    try {
      this.audio?.pause();
    } catch {
      /* ignore pause error during teardown */
    }
    if (this.audioNode) {
      this.audioNode.onaudioprocess = null;
      try {
        this.audioNode.disconnect();
      } catch {
        /* ignore already-disconnected node */
      }
    }
    try {
      this.audioSource?.disconnect();
      this.analyser?.disconnect();
    } catch {
      /* ignore already-disconnected source */
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.audioContext.close();
      } catch {
        /* ignore audioContext close error */
      }
    }
    if (typeof this.src === 'string' && this.src.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(this.src);
      } catch {
        /* ignore revokeObjectURL error */
      }
    }
    this.playing = false;
  }
  /**
   * Checks whether playing.
   * @returns {*}
   */
  isPlaying() {
    return this.playing;
  }
  /**
   * Plays audio.
   */
  playAudio() {
    const audioPromise = this.audio.play();
    this.playing = true;
    if (audioPromise !== undefined) {
      audioPromise
        .then(_ => {
          // autoplay started
        })
        .catch(err => {
          // catch dom exception
          debug('Loader', { msg: 'Audio play rejected', err: err?.message || err });
        });
    }
  }
  /**
   * Pauses audio.
   */
  pauseAudio() {
    const audioPromise = this.audio.pause();
    this.playing = false;
    if (audioPromise !== undefined) {
      audioPromise
        .then(_ => {
          // autoplay started
        })
        .catch(err => {
          // catch dom exception
          debug('Loader', { msg: 'Audio pause rejected', err: err?.message || err });
        });
    }
  }
}
