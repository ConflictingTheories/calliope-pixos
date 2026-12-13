/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
\*                                                 */

/**
 * Pure deterministic evaluator for SpritzCut 2.0 (`.pxc`) event streams.
 * Shared between `core-js` runtime (`PxcPlayer`) and Studio `CutscenePlayer`
 * so timeline scrubbing reproduces exact cumulative stage state.
 */

/**
 * Project map grid coordinates `(x, y)` onto percentage stage coordinates `[10..90]`, `[18..76]`
 * without modulo wraparound.
 *
 * @param {number} x - Map grid X coordinate
 * @param {number} y - Map grid Y coordinate
 * @param {number} [mapWidth=20] - Map width in tiles
 * @param {number} [mapHeight=16] - Map height in tiles
 * @returns {{ x: number, y: number }} Stage percentage coordinates
 */
export function projectMapCoordsToStage(x, y, mapWidth = 20, mapHeight = 16) {
  const numX = Number(x);
  const numY = Number(y);
  const w = Math.max(1, Number(mapWidth) || 20);
  const h = Math.max(1, Number(mapHeight) || 16);
  const normX = Number.isFinite(numX) ? Math.max(0, Math.min(1, numX / w)) : 0.5;
  const normY = Number.isFinite(numY) ? Math.max(0, Math.min(1, numY / h)) : 0.5;
  return {
    x: Math.round((10 + normX * 80) * 100) / 100,
    y: Math.round((18 + normY * 58) * 100) / 100,
  };
}

/**
 * Compute camera transform delta for a single `@camera` event.
 *
 * @param {{ x: number, y: number, scale: number, rotate: number }} current
 * @param {string} subcmd
 * @param {Array<any>} [params=[]]
 * @param {Record<string, any>} [args={}]
 * @returns {{ x: number, y: number, scale: number, rotate: number }}
 */
export function reduceCameraCommand(current, subcmd, params = [], args = {}) {
  const base = current || { x: 0, y: 0, scale: 1, rotate: 0 };
  const cmd = String(subcmd || '').toLowerCase();

  if (cmd === 'pop' || cmd === 'reset') {
    return { x: 0, y: 0, scale: 1, rotate: 0 };
  }
  if (cmd === 'zoom') {
    const dist = Number(params[0] ?? args.distance ?? 10);
    const scale = Math.max(0.5, Math.min(2, 10 / Math.max(1, Number.isFinite(dist) ? dist : 10)));
    return { ...base, scale };
  }
  if (cmd === 'pan') {
    const deg = Number(params[0] ?? args.yaw ?? 0);
    const offset = Number.isFinite(deg) ? Math.max(-240, Math.min(240, deg * 1.5)) : 0;
    return { ...base, x: offset };
  }
  if (cmd === 'tilt' || cmd === 'rotate') {
    const deg = Number(params[0] ?? args.angle ?? args.pitch ?? 0);
    const rotate = Number.isFinite(deg) ? Math.max(-25, Math.min(25, deg * 0.25)) : 0;
    return { ...base, rotate };
  }
  if (cmd === 'target') {
    const raw = args.target ?? params[0] ?? '';
    const coords = String(raw)
      .replace(/[()[\]]/g, '')
      .split(',')
      .map(Number);
    if (coords.length >= 2 && coords.every(n => Number.isFinite(n))) {
      return {
        ...base,
        x: Math.max(-180, Math.min(180, (coords[0] - 8) * 6)),
        y: Math.max(-120, Math.min(120, -(coords[1] - 6) * 6)),
      };
    }
  }
  return base;
}

/**
 * Deterministically evaluate cumulative cutscene stage state up to `targetIndex`.
 *
 * @param {Array<object>} events - Parsed `.pxc` event list from `parsePxcScript`
 * @param {number} targetIndex - Inclusive 0-based event index to evaluate to
 * @param {{ mapWidth?: number, mapHeight?: number }} [options={}]
 * @returns {{
 *   index: number,
 *   mode: 'backdrop' | 'live',
 *   backdropUrl: string | null,
 *   characters: Record<string, { name: string, sprite?: string, portrait?: string }>,
 *   portraitUrl: string | null,
 *   portraitVisible: boolean,
 *   cutinUrl: string | null,
 *   cutinVisible: boolean,
 *   expression: string | null,
 *   actors: Record<string, { id: string, x: number, y: number, facing: string, anim: string }>,
 *   bubbles: Record<string, string>,
 *   camera: { x: number, y: number, scale: number, rotate: number },
 *   vfx: Array<{ preset: string, x: number, y: number, z: number }>,
 *   transition: { effect: string, direction: string, durationMs: number } | null,
 *   audio: { bgm: string | null, lastSfx: string | null },
 *   flags: Record<string, any>,
 *   choice: { options: Array<{ text: string, label: string | null }> } | null,
 *   speaker: string,
 *   dialogueText: string,
 *   banner: string | null,
 * }}
 */
export function evaluateCutsceneStateAt(events, targetIndex, options = {}) {
  const list = Array.isArray(events) ? events : [];
  const clamped =
    list.length > 0 ? Math.max(0, Math.min(list.length - 1, Number(targetIndex) || 0)) : -1;

  // Infer map dimensions from options or max sprite coordinates in script
  let maxCoordX = Number(options.mapWidth) || 0;
  let maxCoordY = Number(options.mapHeight) || 0;
  if (!maxCoordX || !maxCoordY) {
    for (const ev of list) {
      if (ev?.type === 'sprite' && Array.isArray(ev.params) && ev.params.length >= 2) {
        const px = Number(ev.params[0]);
        const py = Number(ev.params[1]);
        if (Number.isFinite(px)) maxCoordX = Math.max(maxCoordX, px + 2);
        if (Number.isFinite(py)) maxCoordY = Math.max(maxCoordY, py + 2);
      }
    }
  }
  const mapWidth = Math.max(20, maxCoordX || 20);
  const mapHeight = Math.max(16, maxCoordY || 16);

  const state = {
    index: clamped,
    mode: 'backdrop',
    backdropUrl: null,
    characters: {},
    portraitUrl: null,
    portraitVisible: false,
    cutinUrl: null,
    cutinVisible: false,
    expression: null,
    actors: {},
    bubbles: {},
    camera: { x: 0, y: 0, scale: 1, rotate: 0 },
    vfx: [],
    transition: null,
    audio: { bgm: null, lastSfx: null },
    flags: {},
    choice: null,
    speaker: '—',
    dialogueText: '',
    banner: null,
  };

  for (let i = 0; i <= clamped; i++) {
    const ev = list[i];
    if (!ev) continue;
    const isTarget = i === clamped;

    // Reset transient single-step indicators before evaluating target step
    if (isTarget) {
      state.choice = null;
      state.transition = null;
      state.banner = null;
      state.vfx = [];
    }

    switch (ev.type) {
      case 'mode':
        state.mode = ev.mode === 'live' ? 'live' : 'backdrop';
        if (state.mode === 'live') state.backdropUrl = null;
        break;

      case 'live3d':
        state.mode = ev.enabled ? 'live' : 'backdrop';
        if (ev.enabled) state.backdropUrl = null;
        break;

      case 'stagemode':
        state.mode = ev.options?.enabled === false ? 'backdrop' : 'live';
        break;

      case 'backdrop': {
        const url = ev.url && String(ev.url).toLowerCase() !== 'none' ? ev.url : null;
        state.backdropUrl = url;
        state.mode = url ? 'backdrop' : 'live';
        break;
      }

      case 'char':
        if (ev.name) {
          state.characters[ev.name.toUpperCase()] = {
            name: ev.name,
            sprite: ev.sprite || ev.options?.sprite || null,
            portrait: ev.portrait || ev.options?.portrait || ev.sprite || null,
          };
        }
        break;

      case 'sprite': {
        state.mode = 'live';
        const id = ev.targetId || 'actor';
        const cur = state.actors[id] || { id, x: 50, y: 55, facing: 'S', anim: 'idle' };
        const { subcmd, params = [] } = ev;
        const next = { ...cur };
        if (
          (subcmd === 'walk' || subcmd === 'move' || subcmd === 'teleport') &&
          params.length >= 2
        ) {
          const projected = projectMapCoordsToStage(params[0], params[1], mapWidth, mapHeight);
          next.x = projected.x;
          next.y = projected.y;
          next.anim = subcmd === 'walk' ? 'walk' : 'idle';
        } else if (subcmd === 'face' && params[0]) {
          next.facing = params[0];
        } else if ((subcmd === 'animate' || subcmd === 'anim') && params[0]) {
          next.anim = params[0];
        }
        state.actors[id] = next;
        break;
      }

      case 'bubble':
        state.mode = 'live';
        if (ev.spriteId) {
          state.bubbles[ev.spriteId] = ev.text || '';
        }
        break;

      case 'camera':
        state.camera = reduceCameraCommand(state.camera, ev.subcmd, ev.params, ev.args);
        if (ev.subcmd === 'bind' || ev.subcmd === 'follow') {
          state.mode = 'live';
        } else if (isTarget && ev.subcmd === 'focus') {
          state.banner = '🎯 Camera focus';
        }
        break;

      case 'transition': {
        const effect = String(ev.effect || ev.options?.effect || 'fade').toLowerCase();
        const durationMs = Number(ev.options?.duration) || 300;
        if (
          effect === 'fadeoutbackdrop' ||
          effect === 'fade' ||
          effect === 'fade-out' ||
          effect === 'fade_out'
        ) {
          state.backdropUrl = null;
        } else if (effect === 'wipe') {
          state.portraitVisible = false;
          state.cutinVisible = false;
        }
        if (isTarget) {
          state.transition = { effect, direction: ev.direction || 'out', durationMs };
          state.banner = `✨ Transition: ${effect}`;
        }
        break;
      }

      case 'vfx':
        if (isTarget || clamped - i <= 1) {
          const projected = projectMapCoordsToStage(ev.x ?? 10, ev.y ?? 8, mapWidth, mapHeight);
          state.vfx.push({
            preset: ev.preset || 'spark',
            x: projected.x,
            y: projected.y,
            z: Number(ev.z ?? 1),
          });
        }
        break;

      case 'audio': {
        const sub = String(ev.subcmd || '').toLowerCase();
        if (sub === 'stop') {
          state.audio.bgm = null;
        } else if (sub === 'sfx') {
          state.audio.lastSfx = ev.target || null;
        } else if (sub === 'play' || sub === 'crossfade') {
          state.audio.bgm = ev.target || null;
        }
        break;
      }

      case 'set':
        if (ev.key) {
          state.flags[ev.key] = ev.value;
          if (isTarget) state.banner = `🏷️ ${ev.key} = ${ev.value}`;
        }
        break;

      case 'hook': {
        const action = String(ev.action || '');
        if (action === 'setFlag' && ev.args?.name) {
          state.flags[ev.args.name] = ev.args.value ?? true;
          if (isTarget) state.banner = `🚩 ${ev.args.name} = ${ev.args.value ?? true}`;
        } else if (action === 'playBgm' && ev.args?.name) {
          state.audio.bgm = ev.args.name;
        } else if (action === 'stopBgm') {
          state.audio.bgm = null;
        } else if (action === 'playSfx' && ev.args?.name) {
          state.audio.lastSfx = ev.args.name;
        }
        break;
      }

      case 'choice':
        if (isTarget) {
          state.choice = { options: Array.isArray(ev.options) ? ev.options : [] };
        }
        break;

      case 'dialogue': {
        const actor = ev.actor || '—';
        const charInfo = state.characters[actor.toUpperCase()];
        const rawPortrait =
          ev.meta?.portrait || ev.meta?.sprite || charInfo?.portrait || charInfo?.sprite || null;
        const expr =
          ev.meta?.expression && ev.meta.expression !== 'neutral' ? ev.meta.expression : null;
        state.speaker = actor;
        state.dialogueText = ev.text || '';
        state.expression = expr;
        if (ev.isCutin) {
          state.cutinUrl = rawPortrait;
          state.cutinVisible = Boolean(rawPortrait);
          state.portraitVisible = false;
        } else {
          state.portraitUrl = rawPortrait;
          state.portraitVisible = Boolean(rawPortrait);
          state.cutinVisible = false;
        }
        break;
      }

      case 'text':
        state.speaker = ev.args?.speaker || ev.args?.actor || '—';
        state.dialogueText = ev.raw || '';
        break;

      case 'zone':
        if (isTarget) {
          state.banner = `Transition → ${ev.zoneId || 'zone'} (${ev.options?.effect || 'fade'})`;
        }
        break;

      default:
        break;
    }
  }

  return state;
}

export default {
  evaluateCutsceneStateAt,
  projectMapCoordsToStage,
  reduceCameraCommand,
};
