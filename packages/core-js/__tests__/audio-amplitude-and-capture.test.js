import { describe, it, expect, vi } from 'vitest';
import AudioSystem from '../src/engine/core/audio/AudioSystem.js';
import {
  FrameCaptureController,
  pickSupportedMimeType,
} from '../src/engine/core/render/FrameCapture.js';

function createMockGainNode() {
  return {
    gain: { value: 1 },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
}

describe('AudioSystem amplitude & capture stream primitives', () => {
  it('returns 0 when uninitialized and computes normalized RMS from a pooled AnalyserNode', () => {
    const audio = new AudioSystem({});
    expect(audio.getChannelAmplitude('dialogue')).toBe(0);

    const analyser = {
      fftSize: 256,
      connect: vi.fn(),
      disconnect: vi.fn(),
      getFloatTimeDomainData: vi.fn(buf => {
        buf.fill(0.5);
      }),
    };
    const gainNode = createMockGainNode();
    audio.context = {
      createAnalyser: vi.fn(() => analyser),
      close: vi.fn(() => Promise.resolve()),
    };
    audio.channels.set('dialogue', { name: 'dialogue', gainNode, volume: 1, muted: false });

    const amp1 = audio.getChannelAmplitude('dialogue');
    const amp2 = audio.getChannelAmplitude('dialogue');

    expect(amp1).toBeCloseTo(0.5, 4);
    expect(amp2).toBeCloseTo(0.5, 4);
    // Pooled: analyser created and connected exactly once
    expect(audio.context.createAnalyser).toHaveBeenCalledTimes(1);
    expect(gainNode.connect).toHaveBeenCalledTimes(1);
    expect(audio.getChannelAmplitude('master')).toBe(0);

    audio.dispose();
    expect(analyser.disconnect).toHaveBeenCalledTimes(1);
  });

  it('lazily creates and caches a MediaStreamDestination for audio muxing', () => {
    const audio = new AudioSystem({});
    expect(audio.getAudioStream()).toBeNull();

    const fakeStream = { getAudioTracks: () => [{ kind: 'audio' }] };
    const dest = { stream: fakeStream };
    const compressor = { connect: vi.fn(), disconnect: vi.fn() };
    audio.context = {
      createMediaStreamDestination: vi.fn(() => dest),
      close: vi.fn(() => Promise.resolve()),
    };
    audio.compressor = compressor;

    expect(audio.getAudioStream()).toBe(fakeStream);
    expect(audio.getAudioStream()).toBe(fakeStream);
    expect(audio.context.createMediaStreamDestination).toHaveBeenCalledTimes(1);
    expect(compressor.connect).toHaveBeenCalledWith(dest);

    audio.dispose();
    expect(compressor.disconnect).toHaveBeenCalledWith(dest);
  });
});

describe('FrameCaptureController', () => {
  it('picks the highest-priority supported WebM MIME type', () => {
    const mockCtor = {
      isTypeSupported: mime => mime === 'video/webm;codecs=vp8,opus',
    };
    expect(pickSupportedMimeType(mockCtor)).toBe('video/webm;codecs=vp8,opus');
    expect(pickSupportedMimeType(undefined)).toBe('');
  });

  it('supports deterministic frame stepping (fps: 0), audio muxing, and Blob output', async () => {
    const videoTrack = {
      kind: 'video',
      requestFrame: vi.fn(),
      stop: vi.fn(),
    };
    const audioTrack = { kind: 'audio' };
    const canvas = {
      captureStream: vi.fn(() => ({
        getTracks: () => [videoTrack],
        getVideoTracks: () => [videoTrack],
      })),
    };
    const audioStream = {
      getAudioTracks: () => [audioTrack],
    };

    class FakeMediaRecorder {
      static isTypeSupported(mime) {
        return mime === 'video/webm;codecs=vp9,opus';
      }
      constructor(stream, opts) {
        this.stream = stream;
        this.opts = opts;
        this.ondataavailable = null;
        this.onstop = null;
      }
      start() {}
      stop() {
        this.ondataavailable?.({ data: new Blob(['frame'], { type: this.opts.mimeType }) });
        this.onstop?.();
      }
    }

    const controller = new FrameCaptureController(canvas, {
      fps: 0,
      audioStream,
      MediaRecorderCtor: FakeMediaRecorder,
    });

    expect(controller.start()).toBe(true);
    expect(controller.isRecording).toBe(true);
    expect(canvas.captureStream).toHaveBeenCalledWith(0);
    expect(controller.step()).toBe(true);
    expect(videoTrack.requestFrame).toHaveBeenCalledTimes(1);

    const blob = await controller.stop();
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(0);
    expect(controller.isRecording).toBe(false);
    expect(videoTrack.stop).toHaveBeenCalledTimes(1);
  });
});
