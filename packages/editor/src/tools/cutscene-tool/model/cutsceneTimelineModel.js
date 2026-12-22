/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Multi-track timeline model for SpritzCut 2.0 (`.pxc`) cutscenes.
 * Maps canonical `PxcParser` AST events onto synchronized time-ordered lanes
 * (`camera`, `actors`, `dialogue`, `audio`, `vfx`, `logic`) with exact ms timing
 * so the Cutscene Director can scrub by timestamp or lane clip.
 */

export const TIMELINE_LANES = Object.freeze([
  { id: 'camera', label: 'Camera', color: '#38bdf8' },
  { id: 'actors', label: 'Actors', color: '#a78bfa' },
  { id: 'dialogue', label: 'Dialogue', color: '#fbbf24' },
  { id: 'audio', label: 'Audio', color: '#34d399' },
  { id: 'vfx', label: 'VFX & Light', color: '#f472b6' },
  { id: 'logic', label: 'Flow & FX', color: '#94a3b8' },
]);

/**
 * Classifies a parsed `.pxc` event into its canonical timeline lane.
 * @param {object} ev
 * @returns {'camera'|'actors'|'dialogue'|'audio'|'vfx'|'logic'}
 */
export function getLaneForEvent(ev) {
  switch (ev?.type) {
    case 'camera':
    case 'mode':
    case 'live3d':
    case 'stagemode':
      return 'camera';
    case 'sprite':
    case 'bubble':
    case 'portrait':
    case 'cutin':
    case 'emotion':
      return 'actors';
    case 'dialogue':
    case 'say':
    case 'subtitle':
    case 'choice':
      return 'dialogue';
    case 'bgm':
    case 'sfx':
    case 'audio':
    case 'voice':
      return 'audio';
    case 'vfx':
    case 'light':
    case 'atmosphere':
    case 'fog':
    case 'bloom':
    case 'focal':
    case 'skybox':
    case 'backdrop':
    case 'hitstop':
    case 'damage':
      return 'vfx';
    default:
      return 'logic';
  }
}

/**
 * Estimates event duration in milliseconds for deterministic timeline scrubbing.
 * @param {object} ev
 * @param {number} [charsPerSec=60]
 * @returns {number}
 */
export function estimateEventDurationMs(ev, charsPerSec = 60) {
  if (!ev) return 0;
  if (Number.isFinite(Number(ev.duration)) && Number(ev.duration) > 0) {
    return Number(ev.duration);
  }
  if (Number.isFinite(Number(ev.args?.duration)) && Number(ev.args?.duration) > 0) {
    return Number(ev.args.duration);
  }
  if (ev.type === 'wait') return Math.max(100, Number(ev.ms ?? ev.duration ?? 500));
  if (ev.type === 'dialogue' || ev.type === 'say') {
    const textLen = String(ev.text || '').length;
    return Math.max(600, Math.round((textLen / Math.max(10, charsPerSec)) * 1000) + 450);
  }
  if (ev.type === 'transition' || ev.type === 'zone') {
    return Math.max(250, Number(ev.options?.duration ?? 500));
  }
  if (ev.type === 'vfx') return 750;
  if (ev.type === 'hitstop') return 120;
  return 250;
}

/**
 * Builds a multi-track timeline from parsed `.pxc` AST events.
 * @param {Array<object>} events
 * @param {{ charsPerSec?: number }} [opts]
 * @returns {{ totalMs: number, clips: Array<object>, lanes: Record<string, Array<object>> }}
 */
export function buildCutsceneTimeline(events = [], opts = {}) {
  const charsPerSec = Math.max(10, Number(opts.charsPerSec) || 60);
  const lanes = Object.fromEntries(TIMELINE_LANES.map(l => [l.id, []]));
  const clips = [];
  let cursorMs = 0;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev) continue;
    const lane = getLaneForEvent(ev);
    const durationMs = estimateEventDurationMs(ev, charsPerSec);
    const label =
      ev.type === 'dialogue' || ev.type === 'say'
        ? `${ev.actor || 'Narrator'}: ${String(ev.text || '').slice(0, 28)}`
        : ev.type === 'camera'
          ? `@camera ${ev.subcmd || ''}`.trim()
          : ev.type === 'vfx'
            ? `@vfx ${ev.preset || 'spark'}`
            : `@${ev.type}${ev.targetId ? ` ${ev.targetId}` : ''}`;

    const clip = {
      index: i,
      lane,
      type: ev.type,
      label,
      startMs: cursorMs,
      durationMs,
      endMs: cursorMs + durationMs,
    };
    clips.push(clip);
    lanes[lane].push(clip);

    // Blocking directives advance the playhead; non-blocking cues overlap with a short beat
    const isBlocking =
      ev.type === 'dialogue' ||
      ev.type === 'say' ||
      ev.type === 'wait' ||
      ev.type === 'choice' ||
      ev.type === 'transition' ||
      ev.type === 'zone' ||
      ev.type === 'hitstop';
    cursorMs += isBlocking ? durationMs : Math.min(150, durationMs);
  }

  const totalMs = clips.reduce((max, c) => Math.max(max, c.endMs), 0);
  return { totalMs, clips, lanes };
}

/**
 * Maps a timeline timestamp (in ms) back to the active `.pxc` event index for scrubbing.
 * @param {{ clips: Array<object> }} timeline
 * @param {number} timeMs
 * @returns {number}
 */
export function findEventIndexAtTime(timeline, timeMs) {
  const clips = timeline?.clips || [];
  if (clips.length === 0) return -1;
  const t = Math.max(0, Number(timeMs) || 0);
  let matched = 0;
  for (let i = 0; i < clips.length; i++) {
    if (clips[i].startMs <= t) matched = clips[i].index;
    else break;
  }
  return matched;
}

export default {
  TIMELINE_LANES,
  getLaneForEvent,
  estimateEventDurationMs,
  buildCutsceneTimeline,
  findEventIndexAtTime,
};
