import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DeterministicFrameExporter,
  createAudioCaptureBus,
} from '../src/engine/core/render/FrameCapture.js';
import { evaluateCutsceneStateAt } from '../src/engine/core/cutscene/PxcEvaluator.js';

function installFakeMediaRecorder({ mimeSupported = 'video/webm;codecs=vp9,opus' } = {}) {
  const created = [];
  class FakeMediaRecorder {
    static isTypeSupported(t) {
      return t === mimeSupported;
    }
    constructor(stream, opts) {
      this.stream = stream;
      this.opts = opts;
      this.ondataavailable = null;
      this.onstop = null;
      created.push(this);
    }
    start() {
      if (this.ondataavailable) {
        this.ondataavailable({ data: new Blob(['chunk'], { type: mimeSupported }) });
      }
    }
    stop() {
      this.onstop?.();
    }
  }
  const prevMR = globalThis.MediaRecorder;
  const prevMS = globalThis.MediaStream;
  globalThis.MediaRecorder = FakeMediaRecorder;
  globalThis.MediaStream = class FakeMediaStream {
    constructor(tracks = []) {
      this.tracks = tracks;
    }
    getTracks() {
      return this.tracks;
    }
  };
  return {
    created,
    restore() {
      globalThis.MediaRecorder = prevMR;
      globalThis.MediaStream = prevMS;
    },
  };
}

function makeFakeCanvas() {
  const videoTrack = { requestFrame: vi.fn(), stop: vi.fn() };
  return {
    width: 640,
    height: 360,
    videoTrack,
    captureStream: vi.fn(() => ({
      getTracks: () => [videoTrack],
      getVideoTracks: () => [videoTrack],
    })),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Wave 4 — FrameCapture & PxcEvaluator', () => {
  it('defaults DeterministicFrameExporter to container-muxed mediarecorder and forwards audioStream', async () => {
    const fake = installFakeMediaRecorder();
    const prevVE = globalThis.VideoEncoder;
    const prevVF = globalThis.VideoFrame;
    globalThis.VideoEncoder = class FakeVE {
      configure() {}
      encode() {}
      flush() {
        return Promise.resolve();
      }
      close() {}
    };
    globalThis.VideoFrame = class FakeVF {
      close() {}
    };

    try {
      const canvas = makeFakeCanvas();
      const fakeAudioTrack = { kind: 'audio', stop: vi.fn() };
      const audioStream = { getAudioTracks: () => [fakeAudioTrack] };

      const exporter = new DeterministicFrameExporter(canvas, {
        width: 640,
        height: 360,
        fps: 30,
        audioStream,
      });
      expect(exporter.mode).toBe('mediarecorder');
      expect(exporter.realtime).toBe(true);
      expect(exporter.start()).toBe(true);
      expect(canvas.captureStream).toHaveBeenCalledWith(30);
      expect(fake.created[0].stream.tracks).toContain(fakeAudioTrack);

      exporter.captureFrame();
      const result = await exporter.finish();
      expect(result.mode).toBe('mediarecorder');
      expect(result.format).toBe('webm');
      expect(result.hasAudio).toBe(true);
      expect(result.blob).toBeInstanceOf(Blob);

      // Opt-in raw WebCodecs reports format 'h264' instead of mislabeling as mp4
      const rawExporter = new DeterministicFrameExporter(canvas, {
        width: 640,
        height: 360,
        fps: 30,
        allowRawWebCodecs: true,
      });
      expect(rawExporter.mode).toBe('webcodecs');
      rawExporter.start();
      rawExporter.captureFrame();
      const rawRes = await rawExporter.finish();
      expect(rawRes.format).toBe('h264');
      expect(rawRes.blob.type).toBe('video/h264');
    } finally {
      globalThis.VideoEncoder = prevVE;
      globalThis.VideoFrame = prevVF;
      fake.restore();
    }
  });

  it('createAudioCaptureBus returns null safely when AudioContext is unavailable', () => {
    const prev = globalThis.AudioContext;
    const prevWebkit = globalThis.webkitAudioContext;
    globalThis.AudioContext = undefined;
    globalThis.webkitAudioContext = undefined;
    try {
      expect(createAudioCaptureBus()).toBeNull();
    } finally {
      globalThis.AudioContext = prev;
      globalThis.webkitAudioContext = prevWebkit;
    }
  });

  it('evaluateCutsceneStateAt tracks multi-slot cast portraits, @emotion, @subtitle, and @voice', () => {
    const events = [
      {
        type: 'char',
        name: 'Alice',
        portrait: 'portraits/alice.png',
        options: { slot: 'left' },
      },
      {
        type: 'char',
        name: 'Bob',
        portrait: 'portraits/bob.png',
      },
      { type: 'dialogue', actor: 'Alice', text: 'Welcome back to the show!' },
      { type: 'dialogue', actor: 'Bob', text: 'Happy to be here!' },
      { type: 'emotion', actor: 'Alice', expression: 'smile' },
      { type: 'voice', target: 'audio/voice/bob_01.wav', actor: 'Bob' },
      { type: 'subtitle', text: 'Live from Emberfall', speaker: 'Bob' },
      { type: 'subtitle', text: '', speaker: null },
    ];

    const sAtBob = evaluateCutsceneStateAt(events, 6);
    expect(sAtBob.castSlots.left.actor).toBe('Alice');
    expect(sAtBob.castSlots.left.active).toBe(false);
    expect(sAtBob.castSlots.left.expression).toBe('smile');
    expect(sAtBob.castSlots.right.actor).toBe('Bob');
    expect(sAtBob.castSlots.right.active).toBe(true);
    expect(sAtBob.voice).toEqual({ target: 'audio/voice/bob_01.wav', actor: 'Bob' });
    expect(sAtBob.subtitle).toEqual({ text: 'Live from Emberfall', speaker: 'Bob' });

    const sCleared = evaluateCutsceneStateAt(events, 7);
    expect(sCleared.subtitle).toBeNull();
  });
});
