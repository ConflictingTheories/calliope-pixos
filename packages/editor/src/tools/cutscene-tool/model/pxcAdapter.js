/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Canonical SpritzCut Adapter
 * ---------------------------------------------------------------
 * Single-parser adapter built on `pixospritz-core`'s
 * canonical `parsePxcScript`. Converts `.pxc` scripts into visual
 * storyboard/flow events with lossless round-trip serialization
 * and preserves canonical AST metadata (`ev.ast`) for every node.
 */

import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';

/**
 * Formats bracket value.
 * @param {*} val - Val.
 * @returns {string|null}
 */
function formatBracketValue(val) {
  if (val === true) return null; // bare flag
  if (Array.isArray(val)) return val.join(',');
  const str = String(val);
  if (/[\s,\]]/.test(str) && !(str.startsWith('"') && str.endsWith('"'))) {
    return `"${str.replace(/"/g, '\\"')}"`;
  }
  return str;
}

/**
 * Serializes the bracket meta.
 * @param {Object} meta - Meta.
 * @returns {string}
 */
export function serializeBracketMeta(meta) {
  if (!meta || typeof meta !== 'object') return '';
  const parts = [];
  for (const [key, val] of Object.entries(meta)) {
    if (val === '' || val === null || val === undefined || val === false) continue;
    if (val === true) {
      parts.push(key);
    } else {
      parts.push(`${key}=${formatBracketValue(val)}`);
    }
  }
  return parts.length > 0 ? `[${parts.join(',')}]` : '';
}

/**
 * @param {*} ast - AST.
 * @returns {string}
 */
function serializeAstCommand(ast) {
  if (!ast || typeof ast !== 'object') return '';
  if (
    ast.type !== 'text' &&
    ast.type !== 'control' &&
    typeof ast.raw === 'string' &&
    ast.raw.trim()
  ) {
    return ast.raw.trim();
  }

  switch (ast.type) {
    case 'char': {
      const parts = [`@char ${ast.name}`];
      if (ast.sprite) parts.push(`sprite=${ast.sprite}`);
      if (ast.portrait) parts.push(`portrait=${ast.portrait}`);
      const extra = serializeBracketMeta(ast.options);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'backdrop': {
      const extra = serializeBracketMeta(ast.options);
      return `@backdrop ${ast.url || 'none'}${extra ? ' ' + extra : ''}`;
    }
    case 'transition': {
      const extra = serializeBracketMeta(ast.options);
      return `@transition ${ast.effect || 'fade'}${extra ? ' ' + extra : ''}`;
    }
    case 'hook': {
      const extra = serializeBracketMeta(ast.args);
      return `@do ${ast.action}${extra ? ' ' + extra : ''}`;
    }
    case 'action': {
      const extra = serializeBracketMeta(ast.args);
      return `@action ${ast.actor} ${ast.verb}${extra ? ' ' + extra : ''}`;
    }
    case 'label':
      return `@label ${ast.name}`;
    case 'goto':
      return `@goto ${ast.target}`;
    case 'choice':
      return (ast.options || [])
        .map(o => `? ${o.text || ''}${o.label ? ` -> ${o.label}` : ''}`)
        .join('\n');
    case 'wait':
      return `wait ${Math.round(Number(ast.duration) || 0)}`;
    case 'waitInput':
      return 'waitInput';
    case 'end':
      return '@end';
    case 'live3d':
      return `@live3d ${ast.enabled ? 'on' : 'off'}`;
    case 'mode':
      return `@mode ${ast.mode || 'live'}`;
    case 'zone': {
      const extra = serializeBracketMeta(ast.options);
      return `@zone ${ast.zoneId || ''}${extra ? ' ' + extra : ''}`;
    }
    case 'camera': {
      const parts = ['@camera'];
      if (ast.subcmd) parts.push(ast.subcmd);
      if (Array.isArray(ast.params) && ast.params.length) parts.push(...ast.params);
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'vfx': {
      const parts = ['@vfx', ast.preset || ast.name || ''].filter(Boolean);
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'audio': {
      const parts = ['@audio', ast.subcmd || '', ast.target || ''].filter(Boolean);
      if (Array.isArray(ast.params) && ast.params.length) parts.push(...ast.params);
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'sprite': {
      const parts = ['@sprite', ast.targetId || '', ast.subcmd || ''].filter(Boolean);
      if (Array.isArray(ast.params) && ast.params.length) parts.push(...ast.params);
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'bubble': {
      const extra = serializeBracketMeta(ast.duration ? { duration: ast.duration } : undefined);
      return `@bubble ${ast.spriteId || ''} ${JSON.stringify(ast.text || '')}${extra ? ' ' + extra : ''}`;
    }
    case 'speaker': {
      const extra = serializeBracketMeta(ast.meta || ast.options);
      return `@speaker ${ast.actor || ast.name || ''}${extra ? ' ' + extra : ''}`;
    }
    case 'stagemode': {
      const target = ast.options?.enabled === false ? 'off' : ast.unitId || ast.mode || 'overlay';
      const extra = serializeBracketMeta(
        ast.options
          ? Object.fromEntries(Object.entries(ast.options).filter(([k]) => k !== 'enabled'))
          : undefined
      );
      return `@stagemode ${target}${extra ? ' ' + extra : ''}`;
    }
    case 'hitstop':
      return `@hitstop ${ast.duration || 100}`;
    case 'timescale': {
      const dur = ast.durationMs ?? ast.duration;
      const extra = serializeBracketMeta(dur ? { duration: dur } : undefined);
      return `@timescale ${ast.scale ?? 1}${extra ? ' ' + extra : ''}`;
    }
    case 'damage': {
      const extra = serializeBracketMeta(ast.args || ast.options);
      if (ast.target) {
        return `@damage ${ast.target} ${ast.amount ?? 0}${extra ? ' ' + extra : ''}`;
      }
      const parts = ['@damage', ast.x ?? 0, ast.y ?? 0, ast.amount ?? 0];
      if (ast.kind && ast.kind !== 'damage') parts.push(ast.kind);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'effect': {
      const parts = ['@effect', ast.subcmd || ast.name || ''].filter(Boolean);
      if (Array.isArray(ast.params) && ast.params.length) parts.push(...ast.params);
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'atmosphere': {
      const parts = ['@atmosphere'];
      if (ast.preset) parts.push(ast.preset);
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'fog': {
      const parts = ['@fog'];
      if (ast.enabled === false) parts.push('off');
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'bloom': {
      const parts = ['@bloom'];
      if (ast.enabled === false) parts.push('off');
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'focal': {
      const parts = ['@focal'];
      if (ast.enabled === false) parts.push('off');
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'skybox': {
      const parts = ['@skybox', ast.shader || 'cosmic'];
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'light': {
      const parts = ['@light', ast.subcmd || 'add', ast.id || 'cutscene_light'];
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'text': {
      const extra = serializeBracketMeta(ast.args);
      return `@text ${ast.raw || ''}${extra ? ' ' + extra : ''}`.trim();
    }
    case 'control': {
      const cmd = ast.cmd || ast.subcmd || 'sync';
      const extra = serializeBracketMeta(ast.args);
      const parts = [`@${cmd}`];
      if (ast.raw) parts.push(ast.raw);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'set':
      return `@set ${ast.key}=${ast.value}`;
    case 'voice': {
      const meta = {
        ...(ast.args || {}),
        ...(ast.actor ? { actor: ast.actor } : {}),
        ...(ast.blocking === false ? { blocking: false } : {}),
        ...(ast.volume !== undefined && ast.volume !== 1 ? { volume: ast.volume } : {}),
      };
      const extra = serializeBracketMeta(meta);
      return `@voice ${ast.target || ''}${extra ? ' ' + extra : ''}`.trim();
    }
    case 'emotion': {
      const parts = ['@emotion'];
      if (ast.actor) parts.push(ast.actor);
      parts.push(ast.expression || 'neutral');
      const extra = serializeBracketMeta(ast.args);
      if (extra) parts.push(extra);
      return parts.join(' ');
    }
    case 'subtitle': {
      const meta = {
        ...(ast.args || {}),
        ...(ast.duration ? { duration: ast.duration } : {}),
        ...(ast.speaker ? { speaker: ast.speaker } : {}),
      };
      const extra = serializeBracketMeta(meta);
      const body = ast.text ? `"${String(ast.text).replace(/"/g, '\\"')}"` : 'clear';
      return `@subtitle ${body}${extra ? ' ' + extra : ''}`;
    }
    case 'branch': {
      const meta = {
        ...(ast.args || {}),
        ...(ast.condition ? { when: ast.condition } : {}),
      };
      const extra = serializeBracketMeta(meta);
      return `@branch ${ast.target || ''}${extra ? ' ' + extra : ''}`.trim();
    }
    case 'parallel': {
      const inner = (ast.events || []).map(serializeAstCommand).filter(Boolean).join('\n');
      return `@parallel\n${inner}\n@endparallel`;
    }
    default:
      return `@${ast.type}`;
  }
}

/**
 * Extract raw source slices aligned with top-level statements and comments so
 * comment lines and original directive syntax survive lossless round-trips.
 * @param {string} text - Text.
 * @returns {Array<any>}
 */
function tokenizeSourceLines(text) {
  const lines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('#')) {
      blocks.push({ kind: 'comment', raw: trimmed });
      i += 1;
      continue;
    }

    // Choice block (? lines grouped together, matching PxcParser)
    if (trimmed.startsWith('?')) {
      const choiceLines = [];
      while (i < lines.length && lines[i].trim().startsWith('?')) {
        choiceLines.push(lines[i].trim());
        i += 1;
      }
      blocks.push({ kind: 'statement', raw: choiceLines.join('\n') });
      continue;
    }

    // @parallel ... @endparallel block
    if (/^@parallel\b/i.test(trimmed)) {
      const parLines = [trimmed];
      i += 1;
      while (i < lines.length) {
        const cur = lines[i].trim();
        parLines.push(cur);
        i += 1;
        if (/^@endparallel\b/i.test(cur)) break;
      }
      blocks.push({ kind: 'statement', raw: parLines.join('\n') });
      continue;
    }

    // Multiline dialogue block (SPEAKER: ... """ ... """)
    if (/^(\*?)([A-Za-z0-9_]+)\s*:/.test(trimmed)) {
      const stmtLines = [lines[i]];
      const afterColon = trimmed.slice(trimmed.indexOf(':') + 1).trim();
      const afterBracket =
        afterColon.startsWith('[') && afterColon.includes(']')
          ? afterColon.slice(afterColon.indexOf(']') + 1).trim()
          : afterColon;
      const opensHere = afterBracket.startsWith('"""');
      const opensNext = !opensHere && lines[i + 1] != null && lines[i + 1].trim().startsWith('"""');

      if (opensHere || opensNext) {
        if (opensNext) {
          i += 1;
          stmtLines.push(lines[i]);
        }
        const openerBody = (opensHere ? afterBracket : lines[i].trim()).slice(3);
        const closedInline = openerBody.includes('"""');
        i += 1;
        if (!closedInline) {
          while (i < lines.length) {
            stmtLines.push(lines[i]);
            if (lines[i].includes('"""')) {
              i += 1;
              break;
            }
            i += 1;
          }
        }
        blocks.push({ kind: 'statement', raw: stmtLines.join('\n') });
        continue;
      }
    }

    blocks.push({ kind: 'statement', raw: trimmed });
    i += 1;
  }

  return blocks;
}

/**
 * Convert a single canonical `PxcParser` AST event + optional raw source slice
 * into the visual storyboard / flow event representation.
 * @param {*} ast - AST.
 * @param {string} [rawSource] - Raw source.
 * @returns {Object|null}
 */
function astToVisualEvent(ast, rawSource = '') {
  if (!ast) return null;

  if (ast.type === 'dialogue') {
    return {
      type: ast.isCutin ? 'cutin' : 'dialogue',
      speaker: ast.actor || '',
      content: ast.text || '',
      portrait: ast.meta?.sprite || '',
      meta: { ...(ast.meta || {}) },
      ast,
    };
  }

  if (ast.type === 'wait') {
    const ms = Number(ast.duration) || 0;
    return {
      type: 'wait',
      duration: ms / 1000,
      command: rawSource || `wait ${Math.round(ms)}`,
      ast,
    };
  }

  if (ast.type === 'waitInput') {
    return {
      type: 'wait',
      duration: 0,
      command: 'waitInput',
      ast,
    };
  }

  return {
    type: 'action',
    command: rawSource || serializeAstCommand(ast),
    speaker: '',
    content: '',
    ast,
  };
}

/**
 * Parse SpritzCut `.pxc` text into visual events using the canonical `PxcParser`.
 * @param {string} text - Text.
 * @returns {Array<any>}
 */
export function parsePxcToVisualEvents(text) {
  const source = String(text || '');
  const blocks = tokenizeSourceLines(source);
  const events = [];

  for (const block of blocks) {
    if (block.kind === 'comment') {
      events.push({ type: 'comment', content: block.raw });
      continue;
    }

    const parsed = parsePxcScript(block.raw);
    if (parsed.length === 0) {
      // Preserve unrecognized / flow-control lines (@if/@else/@endif, etc.) verbatim
      events.push({
        type: 'action',
        command: block.raw,
        speaker: '',
        content: '',
        ast: null,
      });
    } else if (parsed.length === 1) {
      const visual = astToVisualEvent(parsed[0], block.raw);
      if (visual) events.push(visual);
    } else {
      for (const node of parsed) {
        const visual = astToVisualEvent(node, '');
        if (visual) events.push(visual);
      }
    }
  }

  return events.length > 0
    ? events
    : [{ type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} }];
}

/**
 * Serialize visual events back into canonical SpritzCut `.pxc` script text.
 * @param {Array} [events] - Events.
 * @returns {string}
 */
export function serializeVisualEventsToPxc(events = []) {
  const lines = [];

  for (const ev of events) {
    if (!ev) continue;
    if (ev.type === 'dialogue' || ev.type === 'cutin') {
      const bracket = serializeBracketMeta(ev.meta || {});
      const prefix = ev.type === 'cutin' ? '*' : '';
      const speaker = ev.speaker || ev.actor || 'UNKNOWN';
      const content = ev.content || '';
      if (content.includes('\n')) {
        lines.push(`${prefix}${speaker}: ${bracket}\n"""\n${content}\n"""`);
      } else {
        lines.push(`${prefix}${speaker}: ${bracket}${bracket && content ? ' ' : ''}${content}`);
      }
    } else if (ev.type === 'wait') {
      if (ev.command && ev.command.includes('waitInput')) {
        lines.push('waitInput');
      } else {
        const dur = ev.duration ?? 1;
        lines.push(`wait ${Math.round(dur * 1000)}`);
      }
    } else if (ev.type === 'comment') {
      lines.push(ev.content || '');
    } else if (ev.type === 'action') {
      const cmd = ev.command || (ev.ast ? serializeAstCommand(ev.ast) : '');
      if (cmd) lines.push(cmd);
    } else if (ev.raw) {
      lines.push(ev.raw);
    } else if (ev.command) {
      lines.push(ev.command);
    }
  }

  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}
