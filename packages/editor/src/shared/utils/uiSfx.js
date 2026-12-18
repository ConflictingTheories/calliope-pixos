/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Opt-In Tactile UI Micro-SFX
 * ---------------------------------------------------------------
 * Subtle, synthesized WebAudio feedback cues (save chime, undo tick,
 * export fanfare) for creators who want tactile console-like audio.
 * Off by default; persisted under localStorage.pixospritz_ui_sfx.
 */

const STORAGE_KEY = 'pixospritz_ui_sfx';
let sharedCtx = null;

/** @returns {boolean} */
export function isUiSfxEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** @param {boolean} enabled */
export function setUiSfxEnabled(enabled) {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  if (sharedCtx.state === 'suspended') sharedCtx.resume?.().catch(() => {});
  return sharedCtx;
}

function playTone(freq, durationSec, gainPeak = 0.04, type = 'sine', delaySec = 0) {
  if (!isUiSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  } catch {
    /* WebAudio unavailable */
  }
}

export function playSaveChime() {
  playTone(587.33, 0.09, 0.035, 'triangle', 0);
  playTone(880.0, 0.14, 0.035, 'triangle', 0.055);
}

export function playUndoTick() {
  playTone(392.0, 0.05, 0.028, 'sine', 0);
}

export function playExportFanfare() {
  playTone(523.25, 0.09, 0.04, 'triangle', 0);
  playTone(659.25, 0.09, 0.04, 'triangle', 0.06);
  playTone(783.99, 0.16, 0.045, 'triangle', 0.12);
}
