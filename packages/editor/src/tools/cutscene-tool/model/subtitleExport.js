/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { buildCutsceneTimeline } from './cutsceneTimelineModel.js';

function pad2(n) {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

function pad3(n) {
  return String(Math.floor(Math.max(0, n))).padStart(3, '0');
}

function splitTimestamp(ms) {
  const totalMs = Math.max(0, Math.round(Number(ms) || 0));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;
  return { hours, minutes, seconds, millis };
}

/**
 * Formats milliseconds as an SRT timestamp (`HH:MM:SS,mmm`).
 * @param {number} ms
 * @returns {string}
 */
export function formatSrtTimestamp(ms) {
  const { hours, minutes, seconds, millis } = splitTimestamp(ms);
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)},${pad3(millis)}`;
}

/**
 * Formats milliseconds as a WebVTT timestamp (`HH:MM:SS.mmm`).
 * @param {number} ms
 * @returns {string}
 */
export function formatVttTimestamp(ms) {
  const { hours, minutes, seconds, millis } = splitTimestamp(ms);
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}.${pad3(millis)}`;
}

/**
 * Extracts timed caption cues from parsed `.pxc` AST events (`@subtitle`, dialogue, `say`).
 * @param {Array<object>} events
 * @param {{ charsPerSec?: number }} [opts]
 * @returns {Array<{ index: number, startMs: number, endMs: number, speaker: string|null, text: string }>}
 */
export function extractCaptionCues(events = [], opts = {}) {
  const timeline = buildCutsceneTimeline(events, opts);
  const cues = [];
  for (const clip of timeline.clips) {
    const ev = events[clip.index];
    if (!ev) continue;
    if (ev.type !== 'subtitle' && ev.type !== 'dialogue' && ev.type !== 'say') continue;
    const text = String(ev.text || '').trim();
    if (!text) continue;
    const speaker = ev.speaker || ev.actor || null;
    cues.push({
      index: cues.length + 1,
      startMs: clip.startMs,
      endMs: Math.max(clip.startMs + 500, clip.endMs),
      speaker: speaker && speaker !== '—' ? String(speaker).trim() : null,
      text,
    });
  }
  return cues;
}

/**
 * Serializes parsed `.pxc` AST events into an `.srt` subtitle file string.
 * @param {Array<object>} events
 * @param {{ charsPerSec?: number, includeSpeakers?: boolean }} [opts]
 * @returns {string}
 */
export function exportSubtitlesSrt(events = [], opts = {}) {
  const includeSpeakers = opts.includeSpeakers !== false;
  const cues = extractCaptionCues(events, opts);
  return cues
    .map(cue => {
      const line = includeSpeakers && cue.speaker ? `${cue.speaker}: ${cue.text}` : cue.text;
      return `${cue.index}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${line}`;
    })
    .join('\n\n')
    .concat(cues.length ? '\n' : '');
}

/**
 * Serializes parsed `.pxc` AST events into a WebVTT (`.vtt`) subtitle file string.
 * @param {Array<object>} events
 * @param {{ charsPerSec?: number, includeSpeakers?: boolean }} [opts]
 * @returns {string}
 */
export function exportSubtitlesVtt(events = [], opts = {}) {
  const includeSpeakers = opts.includeSpeakers !== false;
  const cues = extractCaptionCues(events, opts);
  const body = cues
    .map(cue => {
      const line = includeSpeakers && cue.speaker ? `<v ${cue.speaker}>${cue.text}` : cue.text;
      return `${formatVttTimestamp(cue.startMs)} --> ${formatVttTimestamp(cue.endMs)}\n${line}`;
    })
    .join('\n\n');
  return body ? `WEBVTT\n\n${body}\n` : 'WEBVTT\n';
}
