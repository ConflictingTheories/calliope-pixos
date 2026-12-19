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
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export const ASPECT_PRESETS = {
  '16:9': { width: 1280, height: 720, label: 'Landscape (16:9)' },
  '9:16': { width: 720, height: 1280, label: 'Vertical Short (9:16)' },
  '1:1': { width: 1080, height: 1080, label: 'Square (1:1)' },
  '4:5': { width: 1080, height: 1350, label: 'Portrait Feed (4:5)' },
};

/**
 * Returns the highest-quality supported MediaRecorder MIME type, or '' if none reported.
 * @param {typeof MediaRecorder|undefined} [mediaRecorderCtor]
 * @param {'webm'|'mp4'|'auto'} [format='auto']
 * @returns {string}
 */
export function pickSupportedMimeType(
  mediaRecorderCtor = globalThis.MediaRecorder,
  format = 'auto'
) {
  if (!mediaRecorderCtor || typeof mediaRecorderCtor.isTypeSupported !== 'function') {
    return '';
  }
  const candidates =
    format === 'mp4'
      ? PREFERRED_MIME_TYPES.filter(m => m.startsWith('video/mp4'))
      : format === 'webm'
        ? PREFERRED_MIME_TYPES.filter(m => m.startsWith('video/webm'))
        : PREFERRED_MIME_TYPES;
  for (const candidate of candidates) {
    if (mediaRecorderCtor.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

/**
 * Draws `sourceCanvas` onto an aspect-ratio target canvas (`16:9`, `9:16`, `1:1`, `4:5`)
 * using either `'cover'` (center-crop fill) or `'contain'` (letterbox/pillarbox).
 * @param {HTMLCanvasElement} sourceCanvas
 * @param {'16:9'|'9:16'|'1:1'|'4:5'} [preset='16:9']
 * @param {{ fit?: 'cover'|'contain', background?: string, targetCanvas?: HTMLCanvasElement|null }} [options]
 * @returns {HTMLCanvasElement}
 */
export function drawAspectFrame(sourceCanvas, preset = '16:9', options = {}) {
  const spec = ASPECT_PRESETS[preset] || ASPECT_PRESETS['16:9'];
  const fit = options.fit === 'contain' ? 'contain' : 'cover';
  const target =
    options.targetCanvas ||
    (typeof document !== 'undefined' ? document.createElement('canvas') : null);
  if (!target) return sourceCanvas;
  if (target.width !== spec.width) target.width = spec.width;
  if (target.height !== spec.height) target.height = spec.height;
  const ctx = target.getContext('2d');
  if (!ctx) return target;

  ctx.fillStyle = options.background || '#0a0a12';
  ctx.fillRect(0, 0, target.width, target.height);

  const sw = Math.max(1, sourceCanvas.width || 1);
  const sh = Math.max(1, sourceCanvas.height || 1);
  const scale =
    fit === 'contain'
      ? Math.min(target.width / sw, target.height / sh)
      : Math.max(target.width / sw, target.height / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (target.width - dw) / 2;
  const dy = (target.height - dh) / 2;
  ctx.drawImage(sourceCanvas, 0, 0, sw, sh, dx, dy, dw, dh);
  return target;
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
