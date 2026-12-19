/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * FrameCaptureController — Composable canvas + audio export primitive.
 * Works with any 2.5HD diorama, scripted cutscene, voiced visual novel, or
 * audio-driven show rendered to a `<canvas>`.
 *
 * - Pass `fps > 0` for real-time `captureStream(fps)` recording.
 * - Pass `fps: 0` and call `step()` after each rendered frame for
 *   deterministic offline/stepped capture (`track.requestFrame()`).
 */

const PREFERRED_MIME_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

/**
 * Returns the highest-quality supported MediaRecorder MIME type, or '' if none reported.
 * @param {typeof MediaRecorder|undefined} [mediaRecorderCtor]
 * @returns {string}
 */
export function pickSupportedMimeType(mediaRecorderCtor = globalThis.MediaRecorder) {
  if (!mediaRecorderCtor || typeof mediaRecorderCtor.isTypeSupported !== 'function') {
    return '';
  }
  for (const candidate of PREFERRED_MIME_TYPES) {
    if (mediaRecorderCtor.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

export class FrameCaptureController {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ fps?: number, audioStream?: MediaStream|null, mimeType?: string, videoBitsPerSecond?: number, MediaRecorderCtor?: typeof MediaRecorder }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.fps = options.fps ?? 60;
    this.audioStream = options.audioStream || null;
    this.videoBitsPerSecond = options.videoBitsPerSecond ?? 8_000_000;
    this._MediaRecorder = options.MediaRecorderCtor || globalThis.MediaRecorder;
    this.mimeType = options.mimeType || pickSupportedMimeType(this._MediaRecorder);

    this._stream = null;
    this._videoTrack = null;
    this._recorder = null;
    this._chunks = [];
    this._isRecording = false;
  }

  get isRecording() {
    return this._isRecording;
  }

  /**
   * Begins capturing frames (and optional audio tracks) into a WebM Blob.
   * @returns {boolean}
   */
  start() {
    if (this._isRecording) return false;
    if (!this.canvas || typeof this.canvas.captureStream !== 'function') {
      throw new Error('FrameCaptureController: canvas.captureStream() is unavailable.');
    }
    if (typeof this._MediaRecorder !== 'function') {
      throw new Error('FrameCaptureController: MediaRecorder is unavailable.');
    }

    const canvasStream = this.canvas.captureStream(this.fps);
    this._videoTrack = canvasStream.getVideoTracks?.()[0] || null;

    const combinedTracks = [...(canvasStream.getTracks?.() || [])];
    if (this.audioStream && typeof this.audioStream.getAudioTracks === 'function') {
      combinedTracks.push(...this.audioStream.getAudioTracks());
    }

    this._stream =
      typeof globalThis.MediaStream === 'function'
        ? new globalThis.MediaStream(combinedTracks)
        : canvasStream;

    const recorderOpts = { videoBitsPerSecond: this.videoBitsPerSecond };
    if (this.mimeType) recorderOpts.mimeType = this.mimeType;

    this._chunks = [];
    this._recorder = new this._MediaRecorder(this._stream, recorderOpts);
    this._recorder.ondataavailable = event => {
      if (event?.data && event.data.size > 0) {
        this._chunks.push(event.data);
      }
    };
    this._recorder.start();
    this._isRecording = true;
    return true;
  }

  /**
   * Requests a single frame capture when running in deterministic `fps: 0` mode.
   * @returns {boolean}
   */
  step() {
    if (!this._isRecording || !this._videoTrack) return false;
    if (typeof this._videoTrack.requestFrame !== 'function') return false;
    this._videoTrack.requestFrame();
    return true;
  }

  /**
   * Stops recording and resolves with the encoded Blob.
   * @returns {Promise<Blob|null>}
   */
  stop() {
    if (!this._isRecording || !this._recorder) return Promise.resolve(null);
    return new Promise(resolve => {
      const recorder = this._recorder;
      const mimeType = this.mimeType || 'video/webm';
      recorder.onstop = () => {
        const blob = new Blob(this._chunks, { type: mimeType });
        this._chunks = [];
        this._isRecording = false;
        this._cleanupStream();
        resolve(blob);
      };
      recorder.stop();
    });
  }

  _cleanupStream() {
    if (this._videoTrack && typeof this._videoTrack.stop === 'function') {
      this._videoTrack.stop();
    }
    this._videoTrack = null;
    this._stream = null;
    this._recorder = null;
  }

  dispose() {
    if (this._isRecording && this._recorder) {
      try {
        this._recorder.onstop = null;
        this._recorder.stop();
      } catch {
        // ignore stop errors during teardown
      }
    }
    this._isRecording = false;
    this._chunks = [];
    this._cleanupStream();
  }
}

export default FrameCaptureController;
