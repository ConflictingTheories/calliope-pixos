/**
 * ---------------------------------------------------------------
 *                AI Generator - Audio Generator
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Handles generation of audio content including sound effects,
 * music, and voice/speech synthesis.
 */

import aiService from './aiService.js';

/**
 * Available voice options for TTS
 */
export const VOICES = {
  ALLOY: 'alloy', // Neutral, balanced
  ECHO: 'echo', // Warm, smooth
  FABLE: 'fable', // British, expressive
  ONYX: 'onyx', // Deep, authoritative
  NOVA: 'nova', // Friendly, upbeat
  SHIMMER: 'shimmer', // Clear, youthful
};

/**
 * Audio format options
 */
export const AUDIO_FORMATS = {
  MP3: 'mp3',
  WAV: 'wav',
  OGG: 'ogg',
  OPUS: 'opus',
  AAC: 'aac',
  FLAC: 'flac',
};

/**
 * Generate speech from text using TTS
 * @param {string} text - Text to convert to speech
 * @param {object} options - Generation options
 * @returns {Promise<ArrayBuffer>} Audio data
 */
export async function generateSpeech(text, options = {}) {
  const voice = options.voice || VOICES.ALLOY;
  const format = options.format || AUDIO_FORMATS.MP3;
  const speed = options.speed || 1.0;

  const audioData = await aiService.generateAudio(text, {
    voice,
    format,
    speed,
  });

  return audioData;
}

/**
 * Generate dialogue audio for a character
 * @param {string} dialogue - The dialogue text
 * @param {object} characterConfig - Character voice settings
 * @returns {Promise<ArrayBuffer>} Audio data
 */
export async function generateDialogueAudio(dialogue, characterConfig = {}) {
  // Map character traits to voices
  const voiceMapping = {
    male: VOICES.ONYX,
    female: VOICES.NOVA,
    child: VOICES.SHIMMER,
    elder: VOICES.FABLE,
    neutral: VOICES.ALLOY,
    villain: VOICES.ECHO,
  };

  const voice = characterConfig.voice || voiceMapping[characterConfig.type] || VOICES.ALLOY;
  const speed = characterConfig.speed || 1.0;

  return generateSpeech(dialogue, { voice, speed });
}

/**
 * Generate multiple dialogue lines and return as a collection
 * @param {Array<{text: string, character: object}>} dialogues - Array of dialogue entries
 * @param {function} onProgress - Progress callback
 * @returns {Promise<Array<{text: string, audio: ArrayBuffer}>>}
 */
export async function generateDialogueCollection(dialogues, onProgress = null) {
  const results = [];

  for (let i = 0; i < dialogues.length; i++) {
    const { text, character } = dialogues[i];

    if (onProgress) {
      onProgress({
        current: i + 1,
        total: dialogues.length,
        text,
      });
    }

    try {
      const audio = await generateDialogueAudio(text, character);
      results.push({ text, audio, success: true });
    } catch (error) {
      results.push({ text, audio: null, success: false, error: error.message });
    }
  }

  return results;
}

/**
 * Tier 1: Optional local MusicGen / Stable Audio HTTP endpoint.
 * Falls back cleanly to Tier 2 offline WAV synthesis when unavailable.
 * @param {string} prompt
 * @param {object} [options]
 * @returns {Promise<{wav: Uint8Array, sampleRate: number, loopStart: number, loopEnd: number, tier: number}>}
 */
export async function generateMusic(prompt, options = {}) {
  if (options.localAudioEndpoint) {
    try {
      const res = await fetch(options.localAudioEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          duration: options.durationSec ?? 8,
          format: 'wav',
        }),
      });
      if (res.ok) {
        const buf = new Uint8Array(await res.arrayBuffer());
        const durationSec = options.durationSec ?? 8;
        return {
          wav: buf,
          sampleRate: options.sampleRate ?? 22050,
          loopStart: 0,
          loopEnd: durationSec,
          tier: 1,
        };
      }
    } catch {
      // Fall through to Tier 2 offline synthesis
    }
  }
  return synthesizeScoreToWav({
    bpm: options.bpm ?? 128,
    bars: options.bars ?? 4,
    mood: options.mood || prompt || 'battle',
    sampleRate: options.sampleRate ?? 22050,
  });
}

/**
 * Encodes pcm16 wav.
 * @param {*} samples - Samples.
 * @param {number} sampleRate - Sample rate.
 * @returns {Uint8Array}
 */
function encodePcm16Wav(samples, sampleRate) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

/**
 * Executes midi to hz.
 * @param {number} midi - Midi.
 * @returns {number}
 */
function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Tier 2 (Always Available Offline): Synthesize a seamless looping multi-track BGM WAV
 * (square lead + triangle bass + noise hi-hat/kick) with exact loop metadata.
 * @param {{ sampleRate?: any, bpm?: any, bars?: any, mood?: any, [key: string]: any }} [spec] - Spec.
 * @returns {Record<string, any>}
 */
export function synthesizeScoreToWav(spec = {}) {
  const sampleRate = spec.sampleRate ?? 22050;
  const bpm = Math.max(60, Math.min(220, spec.bpm ?? 132));
  const bars = Math.max(1, Math.min(16, spec.bars ?? 4));
  const beatsPerBar = 4;
  const totalBeats = bars * beatsPerBar;
  const beatSec = 60 / bpm;
  const durationSec = totalBeats * beatSec;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);

  const mood = String(spec.mood || 'battle').toLowerCase();
  const scale =
    mood.includes('town') || mood.includes('hub') || mood.includes('village')
      ? [60, 62, 64, 67, 69, 72, 74, 76] // C major pentatonic
      : [57, 60, 62, 63, 64, 67, 69, 72]; // A minor blues
  const melody = spec.melody || [0, 2, 4, 5, 4, 2, 3, 1, 0, 4, 6, 5, 4, 3, 2, 0];
  const bass = spec.bass || [0, 0, 3, 3, 4, 4, 2, 0];

  const stepSec = beatSec / 2; // eighth notes
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const step = Math.floor(t / stepSec);
    const stepLocalT = t - step * stepSec;
    const env = Math.exp(-stepLocalT * 6.5);

    // Lead (pulse wave)
    const leadNote = scale[melody[step % melody.length] % scale.length];
    const leadFreq = midiToHz(leadNote);
    const leadPhase = (t * leadFreq) % 1;
    const lead = (leadPhase < 0.25 ? 1 : -1) * 0.22 * env;

    // Bass (triangle wave)
    const bassStep = Math.floor(step / 2);
    const bassNote = scale[bass[bassStep % bass.length] % scale.length] - 12;
    const bassFreq = midiToHz(bassNote);
    const bassPhase = (t * bassFreq) % 1;
    const tri = 4 * Math.abs(bassPhase - 0.5) - 1;
    const bassVal = tri * 0.28 * Math.exp(-(t % beatSec) * 3.5);

    // Kick on beats 0, 2
    const beatLocal = t % beatSec;
    const beatIdx = Math.floor(t / beatSec) % 4;
    let perc = 0;
    if ((beatIdx === 0 || beatIdx === 2) && beatLocal < 0.08) {
      const kickFreq = 140 * Math.exp(-beatLocal * 28) + 42;
      perc += Math.sin(2 * Math.PI * kickFreq * beatLocal) * Math.exp(-beatLocal * 22) * 0.3;
    }

    samples[i] = Math.max(-0.95, Math.min(0.95, lead + bassVal + perc));
  }

  return {
    wav: encodePcm16Wav(samples, sampleRate),
    sampleRate,
    loopStart: 0,
    loopEnd: durationSec,
    tier: 2,
  };
}

/**
 * Tier 2 (Always Available Offline): Synthesize crisp SFX WAV (< 5ms leading silence).
 * Presets: 'hit', 'slash', 'magic', 'heal', 'select', 'cancel', 'explosion', 'levelup'.
 * @param {string} [preset] - Preset.
 * @param {{ sampleRate?: any, durationSec?: any }} [options] - Options.
 * @returns {Record<string, any>}
 */
export function synthesizeSfxToWav(preset = 'hit', options = {}) {
  const sampleRate = options.sampleRate ?? 22050;
  const kind = String(preset || 'hit').toLowerCase();
  const durationSec =
    options.durationSec ?? (kind === 'explosion' || kind === 'levelup' ? 0.55 : 0.25);
  const totalSamples = Math.max(64, Math.floor(durationSec * sampleRate));
  const samples = new Float32Array(totalSamples);

  // Deterministic PRNG for noise
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const u = t / durationSec;
    let val = 0;
    if (kind === 'hit' || kind === 'explosion') {
      const freq = kind === 'explosion' ? 110 * Math.exp(-u * 4) + 30 : 220 * Math.exp(-u * 6) + 55;
      val = (Math.sin(2 * Math.PI * freq * t) * 0.6 + rand() * 0.4) * Math.exp(-u * 5);
    } else if (kind === 'heal' || kind === 'levelup') {
      const notes =
        kind === 'levelup' ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25, 880];
      const f = notes[Math.min(notes.length - 1, Math.floor(u * notes.length))];
      val = Math.sin(2 * Math.PI * f * t) * (1 - u * 0.65) * 0.65;
    } else if (kind === 'magic') {
      const f = 320 + Math.sin(u * Math.PI * 6) * 180 + u * 520;
      val = (Math.sin(2 * Math.PI * f * t) * 0.7 + rand() * 0.15) * (1 - u);
    } else if (kind === 'select' || kind === 'cancel') {
      const f = kind === 'select' ? (u < 0.4 ? 660 : 880) : u < 0.4 ? 440 : 310;
      val = (Math.sin(2 * Math.PI * f * t) >= 0 ? 1 : -1) * 0.35 * (1 - u);
    } else {
      // slash / generic
      const f = 900 * Math.exp(-u * 5) + 120;
      val = (Math.sin(2 * Math.PI * f * t) * 0.45 + rand() * 0.45) * Math.exp(-u * 4.5);
    }
    samples[i] = Math.max(-0.95, Math.min(0.95, val));
  }

  return {
    wav: encodePcm16Wav(samples, sampleRate),
    sampleRate,
    durationSec,
    leadingSilenceMs: 0,
    tier: 2,
  };
}

/**
 * Convert ArrayBuffer to Base64
 * @param {ArrayBuffer} buffer - Audio buffer
 * @returns {string} Base64 encoded string
 */
export function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Convert Base64 to ArrayBuffer
 * @param {string} base64 - Base64 encoded string
 * @returns {ArrayBuffer}
 */
export function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Create a Blob from audio ArrayBuffer
 * @param {ArrayBuffer} buffer - Audio data
 * @param {string} format - Audio format
 * @returns {Blob}
 */
export function createAudioBlob(buffer, format = 'mp3') {
  const mimeTypes = {
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    opus: 'audio/opus',
    aac: 'audio/aac',
    flac: 'audio/flac',
  };

  return new Blob([buffer], { type: mimeTypes[format] || 'audio/mpeg' });
}

/**
 * Create a data URI from audio buffer
 * @param {ArrayBuffer} buffer - Audio data
 * @param {string} format - Audio format
 * @returns {string} Data URI
 */
export function createAudioDataUri(buffer, format = 'mp3') {
  const mimeTypes = {
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    opus: 'audio/opus',
    aac: 'audio/aac',
    flac: 'audio/flac',
  };

  const base64 = arrayBufferToBase64(buffer);
  return `data:${mimeTypes[format] || 'audio/mpeg'};base64,${base64}`;
}

/**
 * Estimate the duration of generated speech
 * @param {string} text - Text to be spoken
 * @param {number} speed - Speech speed multiplier
 * @returns {number} Estimated duration in seconds
 */
export function estimateSpeechDuration(text, speed = 1.0) {
  // Average speaking rate is about 150 words per minute
  // or about 2.5 words per second
  const words = text.split(/\s+/).length;
  const baseDuration = words / 2.5;
  return baseDuration / speed;
}

/**
 * Generate a placeholder/silent audio of specified duration
 * This is useful for creating silent pauses or placeholders
 * @param {number} duration - Duration in seconds
 * @param {number} sampleRate - Sample rate (default 44100)
 * @returns {ArrayBuffer} WAV audio data
 */
export function generateSilentAudio(duration, sampleRate = 44100) {
  const numChannels = 1;
  const numSamples = Math.floor(duration * sampleRate);
  const bytesPerSample = 2; // 16-bit
  const dataSize = numSamples * numChannels * bytesPerSample;
  const fileSize = 44 + dataSize;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  // WAV header
  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, fileSize - 8, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size
  view.setUint16(20, 1, true); // AudioFormat (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true); // ByteRate
  view.setUint16(32, numChannels * bytesPerSample, true); // BlockAlign
  view.setUint16(34, bytesPerSample * 8, true); // BitsPerSample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  // Data is already zeros (silent)

  return buffer;
}

export default {
  VOICES,
  AUDIO_FORMATS,
  generateSpeech,
  generateDialogueAudio,
  generateDialogueCollection,
  arrayBufferToBase64,
  base64ToArrayBuffer,
  createAudioBlob,
  createAudioDataUri,
  estimateSpeechDuration,
  generateSilentAudio,
};
