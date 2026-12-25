import { debugWarn } from '../../utils/debugLogger.js';
/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure SpritzCut 2.0 (.pxc) parser and VFX timeline compiler.
 * Zero DOM/WebGL dependencies so both `core-js` runtime (`PxcPlayer`)
 * and `packages/editor` (`CutscenePlayer`) share one canonical parser.
 */

/**
 * Parse bracket metadata `[key=value,key2=value2,flag]`.
 * @param {string} bracketContent
 * @returns {Record<string, any>}
 */
export function parsePxcBracket(bracketContent) {
  const result = {};
  const raw = String(bracketContent || '');
  const rawTokens = [];
  let current = '';
  let quote = null;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote && raw[i - 1] !== '\\') {
        quote = null;
      }
      current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === ',') {
      rawTokens.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) rawTokens.push(current);

  // Re-join numeric tuple continuations (e.g. target=9.5,9.5,0.5)
  const pairs = [];
  for (const tok of rawTokens) {
    const trimmed = tok.trim();
    if (!trimmed) continue;
    if (
      pairs.length > 0 &&
      pairs[pairs.length - 1].includes('=') &&
      !trimmed.includes('=') &&
      /^-?\d+(?:\.\d+)?$/.test(trimmed)
    ) {
      pairs[pairs.length - 1] = `${pairs[pairs.length - 1]},${trimmed}`;
    } else {
      pairs.push(trimmed);
    }
  }

  for (const trimmed of pairs) {
    if (trimmed.includes('=')) {
      const eqIdx = trimmed.indexOf('=');
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed
        .slice(eqIdx + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
      if (/^-?\d+$/.test(value)) value = parseInt(value, 10);
      else if (/^-?\d+\.\d+$/.test(value)) value = parseFloat(value);
      else if (value === 'true') value = true;
      else if (value === 'false') value = false;
      result[key] = value;
    } else {
      result[trimmed] = true;
    }
  }

  return result;
}

/**
 * Parse a single `@command` line into an event object.
 * @param {string} line
 * @returns {object|null}
 */
export function parsePxcCommand(line) {
  const parts = line.substring(1).trim().split(/\s+/);
  const cmd = parts[0];
  const rest = parts.slice(1).join(' ');

  const args = {};
  for (const match of rest.matchAll(/\[([^\]]+)\]/g)) {
    Object.assign(args, parsePxcBracket(match[1]));
  }
  const remaining = rest
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  switch (cmd) {
    case 'backdrop':
      return {
        type: 'backdrop',
        url: remaining || args.url || args.file,
        options: args,
      };

    case 'char': {
      const charParts = remaining.split(/\s+/);
      const charName = charParts[0];
      const charArgs = { ...args };
      charParts.slice(1).forEach(p => {
        if (p.includes('=')) {
          const [k, v] = p.split(/=(.+)/);
          charArgs[k] = v.replace(/^"|"$/g, '');
        }
      });
      return {
        type: 'char',
        name: charName,
        sprite: charArgs.sprite,
        portrait: charArgs.portrait,
        options: charArgs,
      };
    }

    case 'action': {
      const actionParts = remaining.match(/(?:[^\s[]+|\[[^\]]*\])/g) || [];
      return {
        type: 'action',
        actor: actionParts[0],
        verb: actionParts[1],
        args,
      };
    }

    case 'do': {
      const hookAction = remaining.split(/\s+/)[0];
      return {
        type: 'hook',
        action: hookAction,
        args,
      };
    }

    case 'script': {
      const scriptPath = remaining.split(/\s+/)[0] || args.name || args.path || '';
      return {
        type: 'hook',
        action: 'runScript',
        args: { ...args, name: scriptPath, path: scriptPath },
      };
    }

    case 'transition':
      return {
        type: 'transition',
        effect: remaining || args.effect || 'fade',
        direction: args.direction || 'out',
        options: args,
      };

    case 'end':
      return { type: 'end' };

    case 'camera': {
      const camParts = remaining.split(/\s+/).filter(Boolean);
      const camArgs = { ...args };
      const positional = [];
      for (const tok of camParts) {
        if (tok.includes('=')) {
          Object.assign(camArgs, parsePxcBracket(tok));
        } else {
          positional.push(tok);
        }
      }
      const subcmd = positional[0] || (camArgs.target !== undefined ? 'target' : '');
      return { type: 'camera', subcmd, params: positional.slice(1), args: camArgs };
    }

    case 'effect': {
      const fxParts = remaining.split(/\s+/);
      return { type: 'effect', subcmd: fxParts[0], params: fxParts.slice(1), args };
    }

    case 'text':
      return { type: 'text', raw: remaining, args };

    case 'speaker':
      return { type: 'speaker', actor: remaining.trim(), meta: args };

    case 'mode': {
      const m = remaining.trim().toLowerCase();
      return { type: 'mode', mode: m === 'live' || m === 'in-scene' ? 'live' : 'backdrop', args };
    }

    case 'label':
      return { type: 'label', name: remaining.trim() };

    case 'goto':
    case 'jump':
      return { type: 'goto', target: remaining.trim() };

    case 'choice': {
      const opts = remaining
        .split('|')
        .map(seg => seg.trim())
        .filter(Boolean)
        .map(seg => {
          const m = seg.match(/^["']?(.+?)["']?\s*->\s*(\S+)$/);
          return m ? { text: m[1].trim(), label: m[2].trim() } : { text: seg, label: null };
        });
      return { type: 'choice', options: opts, args };
    }

    case 'zone': {
      const zParts = remaining.split(/\s+/).filter(Boolean);
      return { type: 'zone', zoneId: zParts[0] || args.zone || '', options: args };
    }

    case 'sprite': {
      const spParts = remaining.split(/\s+/);
      return {
        type: 'sprite',
        targetId: spParts[0],
        subcmd: spParts[1],
        params: spParts.slice(2),
        args,
      };
    }

    case 'audio': {
      const auParts = remaining.split(/\s+/).filter(Boolean);
      return {
        type: 'audio',
        subcmd: auParts[0],
        target: auParts[1],
        params: auParts.slice(2),
        args,
      };
    }

    case 'bgm':
    case 'music': {
      const mParts = remaining.split(/\s+/).filter(Boolean);
      const first = (mParts[0] || '').toLowerCase();
      if (first === 'stop' || first === 'play' || first === 'crossfade') {
        return {
          type: 'audio',
          subcmd: first,
          target: mParts[1] || args.track || args.file || args.name,
          params: mParts.slice(2),
          args,
        };
      }
      return {
        type: 'audio',
        subcmd: 'play',
        target: mParts[0] || args.track || args.file || args.name,
        params: mParts.slice(1),
        args,
      };
    }

    case 'flash': {
      const flParts = remaining.split(/\s+/).filter(Boolean);
      const flArgs = { ...args };
      const positional = [];
      for (const tok of flParts) {
        if (tok.includes('=')) Object.assign(flArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      return {
        type: 'effect',
        subcmd: 'flash',
        params: positional,
        args: flArgs,
      };
    }

    case 'portrait': {
      const pParts = remaining.split(/\s+/).filter(Boolean);
      const pArgs = { ...args };
      const positional = [];
      for (const tok of pParts) {
        if (tok.includes('=')) Object.assign(pArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      const first = (positional[0] || '').toLowerCase();
      const clear = !first || first === 'clear' || first === 'none' || first === 'off';
      return {
        type: 'portrait',
        actor: clear ? null : positional[0],
        portrait: clear ? null : positional[1] || pArgs.portrait || pArgs.src || pArgs.file || null,
        expression: pArgs.expression || pArgs.emotion || null,
        position: pArgs.position || null,
        clear,
        args: pArgs,
      };
    }

    case 'cutin': {
      const cMatch = remaining.match(/^(\S+)(?:\s+(.+))?$/);
      const actor = cMatch ? cMatch[1] : args.actor || args.speaker || '';
      const rawText = cMatch && cMatch[2] ? cMatch[2].trim().replace(/^["']|["']$/g, '') : '';
      return {
        type: 'dialogue',
        actor,
        text: rawText,
        isCutin: true,
        meta: args,
      };
    }

    case 'sfx': {
      const sfxParts = remaining.split(/\s+/).filter(Boolean);
      return {
        type: 'audio',
        subcmd: 'sfx',
        target: sfxParts[0] || args.name || args.file,
        params: sfxParts.slice(1),
        args,
      };
    }

    case 'set': {
      const setParts = remaining.split(/\s+/);
      return { type: 'set', key: setParts[0], value: setParts.slice(1).join(' '), args };
    }

    case 'hitstop':
      return {
        type: 'hitstop',
        duration: Number(remaining.split(/\s+/)[0] || args.duration || 150),
        args,
      };

    case 'timescale': {
      const tsParts = remaining.split(/\s+/).filter(Boolean);
      return {
        type: 'timescale',
        scale: Number(tsParts[0] ?? args.scale ?? 1.0),
        durationMs: Number(tsParts[1] ?? args.duration ?? 0),
        args,
      };
    }

    case 'stagemode': {
      const smParts = remaining.split(/\s+/).filter(Boolean);
      return {
        type: 'stagemode',
        unitId: smParts[0] || args.unit || null,
        options: { ...args, enabled: smParts[0] !== 'off' },
      };
    }

    case 'live3d': {
      const flag = remaining.trim().toLowerCase();
      return {
        type: 'live3d',
        enabled: flag !== 'off' && flag !== 'false' && flag !== '0',
        args,
      };
    }

    case 'wait': {
      const ms = Number(remaining.split(/\s+/)[0] ?? args.duration ?? args.ms ?? 0);
      return {
        type: 'wait',
        duration: Number.isFinite(ms) ? ms : 0,
        args,
      };
    }

    case 'vfx': {
      const vfxParts = remaining.split(/\s+/).filter(Boolean);
      const preset = vfxParts[0] || args.preset || 'spark';
      let targetId = args.targetId || args.target || null;
      let coordStart = 1;
      if (vfxParts[1] !== undefined && Number.isNaN(Number(vfxParts[1]))) {
        targetId = vfxParts[1];
        coordStart = 2;
      }
      const rawX =
        vfxParts[coordStart] !== undefined
          ? Number(vfxParts[coordStart])
          : args.x !== undefined
            ? Number(args.x)
            : undefined;
      const rawY =
        vfxParts[coordStart + 1] !== undefined
          ? Number(vfxParts[coordStart + 1])
          : args.y !== undefined
            ? Number(args.y)
            : undefined;
      const rawZ =
        vfxParts[coordStart + 2] !== undefined
          ? Number(vfxParts[coordStart + 2])
          : args.z !== undefined
            ? Number(args.z)
            : undefined;
      return {
        type: 'vfx',
        preset,
        ...(targetId ? { targetId } : {}),
        ...(Number.isFinite(rawX) ? { x: rawX } : {}),
        ...(Number.isFinite(rawY) ? { y: rawY } : {}),
        ...(Number.isFinite(rawZ) ? { z: rawZ } : {}),
        args,
      };
    }

    case 'damage': {
      const dmgParts = remaining.split(/\s+/).filter(Boolean);
      const isTargetForm = dmgParts.length >= 2 && Number.isNaN(Number(dmgParts[0]));
      if (isTargetForm) {
        return {
          type: 'damage',
          targetId: dmgParts[0],
          x: args.x !== undefined ? Number(args.x) : undefined,
          y: args.y !== undefined ? Number(args.y) : undefined,
          amount: dmgParts[1] ?? args.amount ?? 0,
          kind: args.crit ? 'crit' : args.kind || args.type || dmgParts[2] || 'damage',
          args,
        };
      }
      const isSingleAmountForm =
        dmgParts.length === 1 ||
        (dmgParts.length <= 2 &&
          (args.x !== undefined || args.y !== undefined || args.kind !== undefined));
      return {
        type: 'damage',
        x: isSingleAmountForm ? Number(args.x ?? 0) : Number(dmgParts[0] ?? args.x ?? 0),
        y: isSingleAmountForm ? Number(args.y ?? 0) : Number(dmgParts[1] ?? args.y ?? 0),
        amount: isSingleAmountForm
          ? (dmgParts[0] ?? args.amount ?? 0)
          : dmgParts[2] !== undefined
            ? dmgParts[2]
            : (args.amount ?? 0),
        kind: args.crit
          ? 'crit'
          : args.kind || args.type || (isSingleAmountForm ? dmgParts[1] : dmgParts[3]) || 'damage',
        args,
      };
    }

    case 'atmosphere': {
      const atmArgs = { ...args };
      const atmParts = remaining.split(/\s+/).filter(Boolean);
      const positional = [];
      for (const tok of atmParts) {
        if (tok.includes('=')) Object.assign(atmArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      return {
        type: 'atmosphere',
        preset: positional[0] || atmArgs.preset || null,
        args: atmArgs,
      };
    }

    case 'fog': {
      const fogArgs = { ...args };
      const fogParts = remaining.split(/\s+/).filter(Boolean);
      const positional = [];
      for (const tok of fogParts) {
        if (tok.includes('=')) Object.assign(fogArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      const mode = (positional[0] || '').toLowerCase();
      return {
        type: 'fog',
        enabled: mode === 'off' ? false : fogArgs.enabled !== false,
        args: fogArgs,
      };
    }

    case 'bloom': {
      const bArgs = { ...args };
      const bParts = remaining.split(/\s+/).filter(Boolean);
      const positional = [];
      for (const tok of bParts) {
        if (tok.includes('=')) Object.assign(bArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      const mode = (positional[0] || '').toLowerCase();
      return {
        type: 'bloom',
        enabled: mode !== 'off' && bArgs.enabled !== false,
        args: bArgs,
      };
    }

    case 'focal': {
      const fArgs = { ...args };
      const fParts = remaining.split(/\s+/).filter(Boolean);
      const positional = [];
      for (const tok of fParts) {
        if (tok.includes('=')) Object.assign(fArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      const mode = (positional[0] || '').toLowerCase();
      return {
        type: 'focal',
        enabled: mode !== 'off' && fArgs.enabled !== false,
        args: fArgs,
      };
    }

    case 'skybox': {
      const sParts = remaining.split(/\s+/).filter(Boolean);
      return {
        type: 'skybox',
        shader: sParts[0] || args.shader || args.name || 'cosmic',
        args,
      };
    }

    case 'light': {
      const lParts = remaining.split(/\s+/).filter(Boolean);
      const lArgs = { ...args };
      const positional = [];
      for (const tok of lParts) {
        if (tok.includes('=')) Object.assign(lArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      return {
        type: 'light',
        subcmd: (positional[0] || 'add').toLowerCase(),
        id: positional[1] || lArgs.id || 'cutscene_light',
        args: lArgs,
      };
    }

    case 'shader': {
      const shParts = remaining.split(/\s+/).filter(Boolean);
      const shArgs = { ...args };
      const positional = [];
      for (const tok of shParts) {
        if (tok.includes('=')) Object.assign(shArgs, parsePxcBracket(tok));
        else positional.push(tok);
      }
      return {
        type: 'effect',
        subcmd: positional[0] || shArgs.effect || 'clear',
        params: positional.slice(1),
        args: shArgs,
      };
    }

    case 'bubble': {
      const m = remaining.match(/^(\S+)\s+(.+)$/);
      const spriteId = m ? m[1] : remaining.trim();
      const rawText = m ? m[2].trim().replace(/^["']|["']$/g, '') : '';
      return {
        type: 'bubble',
        spriteId,
        text: rawText,
        duration: Number(args.duration ?? 2200),
        args,
      };
    }

    case 'voice': {
      const vParts = remaining.split(/\s+/).filter(Boolean);
      const target = vParts[0] || args.file || args.src || args.url || '';
      return {
        type: 'voice',
        target,
        blocking: args.blocking !== false,
        volume: args.volume !== undefined ? Number(args.volume) : 1.0,
        actor: args.actor || args.speaker || null,
        args,
      };
    }

    case 'emotion': {
      const eParts = remaining.split(/\s+/).filter(Boolean);
      const actor = eParts.length >= 2 ? eParts[0] : args.actor || null;
      const expression = eParts.length >= 2 ? eParts[1] : eParts[0] || args.expression || 'neutral';
      return {
        type: 'emotion',
        actor,
        expression: String(expression || 'neutral').toLowerCase(),
        args,
      };
    }

    case 'subtitle': {
      const rawText = remaining.replace(/^["']|["']$/g, '');
      const clear =
        !rawText || rawText.toLowerCase() === 'clear' || rawText.toLowerCase() === 'off';
      return {
        type: 'subtitle',
        text: clear ? '' : rawText,
        duration: args.duration !== undefined ? Number(args.duration) : 0,
        speaker: args.speaker || args.actor || null,
        args,
      };
    }

    case 'branch': {
      const bParts = remaining.split(/\s+/).filter(Boolean);
      const label = bParts[0] || args.label || args.target || '';
      return {
        type: 'branch',
        target: label,
        condition: args.when || args.if || null,
        args,
      };
    }

    case 'if':
    case 'else':
    case 'endif':
    case 'sync':
    case 'parallel':
    case 'endparallel':
      return { type: 'control', cmd, subcmd: cmd, raw: remaining, args };

    default:
      debugWarn('PxcParser', '[PxcParser] Unknown command:', cmd);
      return null;
  }
}

/**
 * Parse a complete `.pxc` SpritzCut 2.0 script into an ordered event array.
 * @param {string} scriptText
 * @returns {Array<object>}
 */
export function parsePxcScript(scriptText) {
  const lines = String(scriptText || '').split('\n');
  const events = [];
  let currentDialogue = null;
  let multilineMode = false;
  let multilineText = [];
  let parallelBlock = null;
  let pendingSpeaker = null;
  let pendingChoices = null;
  let pendingChoicePrompt = null;

  const pushEvent = evt => {
    if (!evt) return;
    if (parallelBlock) parallelBlock.push(evt);
    else events.push(evt);
  };

  const flushChoices = () => {
    if (pendingChoices && pendingChoices.length > 0) {
      pushEvent({
        type: 'choice',
        ...(pendingChoicePrompt ? { prompt: pendingChoicePrompt } : {}),
        options: pendingChoices,
      });
      pendingChoices = null;
      pendingChoicePrompt = null;
    } else if (pendingChoicePrompt) {
      pushEvent({
        type: 'choice',
        options: [{ text: pendingChoicePrompt, label: null }],
      });
      pendingChoicePrompt = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();

    if (!multilineMode && (!line || line.startsWith('#') || line.startsWith('//'))) {
      flushChoices();
      if (!line) pendingSpeaker = null;
      continue;
    }

    if (multilineMode && line.includes('"""')) {
      line = line.replace('"""', '').trim();
      if (line) multilineText.push(line);

      currentDialogue.text = multilineText.join('\n');
      pushEvent(currentDialogue);
      currentDialogue = null;
      multilineMode = false;
      multilineText = [];
      continue;
    }

    if (multilineMode) {
      multilineText.push(line);
      continue;
    }

    if (line.startsWith('"""') && currentDialogue) {
      const inlineText = line.slice(3).split('"""')[0].trim();
      if (line.slice(3).includes('"""')) {
        currentDialogue.text = inlineText;
        pushEvent(currentDialogue);
        currentDialogue = null;
      } else {
        multilineMode = true;
        multilineText = inlineText ? [inlineText] : [];
      }
      continue;
    }

    if (line.startsWith('?')) {
      pendingSpeaker = null;
      const m = line.match(/^\?\s*(.+?)\s*->\s*(\S+)\s*$/);
      if (m) {
        pendingChoices = pendingChoices || [];
        pendingChoices.push({ text: m[1].trim(), label: m[2].trim() });
      }
      continue;
    }

    if (line.startsWith('-')) {
      const dashChoice = line.match(/^-\s+["']?(.+?)["']?\s*->\s*(\S+)\s*$/);
      if (dashChoice) {
        pendingSpeaker = null;
        pendingChoices = pendingChoices || [];
        pendingChoices.push({ text: dashChoice[1].trim(), label: dashChoice[2].trim() });
        continue;
      }
    }
    flushChoices();

    if (line.startsWith('@')) {
      const event = parsePxcCommand(line);
      if (event) {
        if (event.type === 'speaker') {
          pendingSpeaker = { actor: event.actor, meta: event.meta };
        } else if (
          event.type === 'choice' &&
          event.options?.length === 1 &&
          !event.options[0].label
        ) {
          pendingSpeaker = null;
          pendingChoicePrompt = event.options[0].text.replace(/^["']|["']$/g, '');
          pendingChoices = [];
        } else if (event.type === 'control' && event.cmd === 'parallel') {
          pendingSpeaker = null;
          parallelBlock = [];
        } else if (event.type === 'control' && event.cmd === 'endparallel') {
          if (parallelBlock) {
            events.push({ type: 'parallel', events: parallelBlock });
            parallelBlock = null;
          }
        } else {
          pendingSpeaker = null;
          pushEvent(event);
        }
      }
      continue;
    }

    if (line.startsWith('wait ')) {
      pendingSpeaker = null;
      pushEvent({
        type: 'wait',
        duration: parseInt(line.replace('wait', '').trim(), 10),
      });
      continue;
    }

    if (line === 'waitInput' || line === 'wait_input') {
      pendingSpeaker = null;
      pushEvent({ type: 'waitInput' });
      continue;
    }

    if (pendingSpeaker && !line.includes(':')) {
      pushEvent({
        type: 'dialogue',
        actor: pendingSpeaker.actor,
        text: line.replace(/^["']|["']$/g, ''),
        isCutin: false,
        meta: pendingSpeaker.meta,
      });
      continue;
    }

    if (line.includes(':')) {
      pendingSpeaker = null;
      const isCutin = line.startsWith('*');
      if (isCutin) line = line.substring(1).trim();

      const [speaker, ...rest] = line.split(':');
      const remaining = rest.join(':').trim();

      const bracketMatch = remaining.match(/^\[([^\]]+)\]/);
      const meta = bracketMatch ? parsePxcBracket(bracketMatch[1]) : {};
      let text = bracketMatch ? remaining.substring(bracketMatch[0].length).trim() : remaining;

      if (text.startsWith('"""')) {
        text = text.replace('"""', '').trim();
        multilineMode = true;
        multilineText = text ? [text] : [];
        currentDialogue = {
          type: 'dialogue',
          actor: speaker.trim(),
          text: '',
          isCutin,
          meta,
        };
        continue;
      }

      if (!text && lines[i + 1]?.trim().startsWith('"""')) {
        currentDialogue = {
          type: 'dialogue',
          actor: speaker.trim(),
          text: '',
          isCutin,
          meta,
        };
        continue;
      }

      pushEvent({
        type: 'dialogue',
        actor: speaker.trim(),
        text: text.replace(/^["']|["']$/g, ''),
        isCutin,
        meta,
      });
    }
  }

  flushChoices();

  if (parallelBlock && parallelBlock.length > 0) {
    events.push({ type: 'parallel', events: parallelBlock });
  }

  return events;
}

/**
 * Compile a `.vfx.json` timeline definition into SpritzCut DSL text.
 * @param {object} vfxDef - VFX timeline definition with `tracks[]`.
 * @returns {string}
 */
export function compileVfxToPxc(vfxDef) {
  if (!vfxDef || typeof vfxDef !== 'object') return '@end';
  const name = vfxDef.name || vfxDef.id || 'VFX';
  const tracks = Array.isArray(vfxDef.tracks) ? vfxDef.tracks : [];
  if (tracks.length > 0) {
    const sorted = [...tracks].sort((a, b) => (Number(a.timeMs) || 0) - (Number(b.timeMs) || 0));
    const lines = [`# Skill Cutaway: ${name}`, '@live3d on'];
    let lastTime = 0;
    for (const step of sorted) {
      const t = Number(step.timeMs) || 0;
      const delta = Math.max(0, t - lastTime);
      if (delta > 0) lines.push(`@wait ${delta}`);
      lines.push(`${step.command} ${step.args || ''}`.trim());
      lastTime = t;
    }
    lines.push('@live3d off', '@end');
    return lines.join('\n');
  }
  const preset = vfxDef.preset || vfxDef.element || vfxDef.id || 'fire';
  const count = Number(vfxDef.particles) || 48;
  const dur = Math.max(200, Number(vfxDef.durationMs) || 900);
  return [
    `# Skill Cutaway: ${name}`,
    '@live3d on',
    `@camera zoom [distance=11] [pitch=24] [duration=${Math.round(dur * 0.3)}]`,
    `@wait ${Math.round(dur * 0.25)}`,
    `@vfx ${preset} [x=5] [y=5] [z=1] [count=${count}]`,
    '@hitstop 120',
    `@wait ${Math.round(dur * 0.45)}`,
    '@live3d off',
    '@end',
  ].join('\n');
}

export default {
  parsePxcScript,
  parsePxcCommand,
  parsePxcBracket,
  compileVfxToPxc,
};
