/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Returns normalized RMS amplitude [0..1] for any mixer channel.
 * Lazily attaches a pooled AnalyserNode + Float32Array per channel.
 * @param {import('./AudioSystem.js').default} audio
 * @param {string} [channelName='master']
 * @returns {number}
 */
export function getChannelAmplitude(audio, channelName = 'master') {
  if (!audio.context || typeof audio.context.createAnalyser !== 'function') return 0;
  const channel = audio.channels.get(channelName);
  if (!channel?.gainNode) return 0;

  let entry = audio._channelAnalysers.get(channelName);
  if (!entry) {
    try {
      const analyser = audio.context.createAnalyser();
      analyser.fftSize = 256;
      channel.gainNode.connect(analyser);
      entry = {
        analyser,
        buffer: new Float32Array(analyser.fftSize),
        freqBuffer: new Uint8Array(analyser.frequencyBinCount || 128),
      };
      audio._channelAnalysers.set(channelName, entry);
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
 * Computes a real-time lip-sync envelope and 3-band spectral viseme classification
 * (`sil`, `AA`, `EE`, `OH`, `FF`, `MM`) for Visual Novel & Podcast portrait rigs.
 * @param {import('./AudioSystem.js').default} audio
 * @param {string} [channelName='dialogue']
 * @param {number} [threshold=0.02]
 * @returns {{ amplitude: number, speaking: boolean, mouthOpen: number, viseme: 'sil'|'AA'|'EE'|'OH'|'FF'|'MM' }}
 */
export function getLipSyncEnvelope(audio, channelName = 'dialogue', threshold = 0.02) {
  const amplitude = getChannelAmplitude(audio, channelName);
  if (amplitude < threshold) {
    return { amplitude, speaking: false, mouthOpen: 0, viseme: 'sil' };
  }
  const mouthOpen = Math.max(0, Math.min(1, (amplitude - threshold) * 4.0));
  const entry = audio._channelAnalysers.get(channelName);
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
 * Lazily creates and returns a MediaStream tapping the post-compressor master mix.
 * @param {import('./AudioSystem.js').default} audio
 * @returns {MediaStream|null}
 */
export function getAudioStream(audio) {
  if (!audio.context || !audio.compressor) return null;
  if (typeof audio.context.createMediaStreamDestination !== 'function') return null;
  if (!audio._streamDestination) {
    try {
      audio._streamDestination = audio.context.createMediaStreamDestination();
      audio.compressor.connect(audio._streamDestination);
    } catch {
      audio._streamDestination = null;
      return null;
    }
  }
  return audio._streamDestination.stream || null;
}

/**
 * Gets stereo volume levels for visualization.
 * @param {import('./AudioSystem.js').default} audio
 * @returns {{ left: number, right: number }}
 */
export function getVolumeLevels(audio) {
  const level = getChannelAmplitude(audio, 'master');
  return { left: level, right: level };
}
