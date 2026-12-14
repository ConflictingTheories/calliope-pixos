/**
 * Visual Trigger & Event Sheet Compiler for PixoScript (.pxs)
 *
 * Bridges zero-code creators into readable PixoScript by compiling structured
 * Condition -> Action (+ optional Else) rules into clean Lua/PixoScript using
 * canonical snake_case `pixos.*` runtime bindings, with lossless round-tripping
 * via an embedded `-- @pixos-visual-events` metadata comment.
 */

export const VISUAL_EVENT_MARKER = '-- @pixos-visual-events ';

export const EVENT_CONDITIONS = [
  { id: 'always', label: 'Always (Run unconditionally)' },
  { id: 'flag_truthy', label: 'If flag is true / set' },
  { id: 'flag_falsy', label: 'If flag is false / unset' },
  { id: 'flag_eq', label: 'If flag equals value' },
  { id: 'flag_gte', label: 'If flag >= number' },
];

export const EVENT_ACTIONS = [
  { id: 'dialogue', label: 'Show Dialogue' },
  { id: 'set_flag', label: 'Set Flag' },
  { id: 'give_item', label: 'Give Item' },
  { id: 'play_vfx', label: 'Play Pixel VFX' },
  { id: 'transition_zone', label: 'Warp / Transition Zone' },
  { id: 'play_sfx', label: 'Play Sound Effect' },
  { id: 'show_banner', label: 'Show Banner' },
  { id: 'play_cutscene', label: 'Play Cutscene (.pxc)' },
];

export const VISUAL_EVENT_TEMPLATES = [
  {
    id: 'locked_door',
    label: 'Locked Door',
    rule: {
      id: 'locked-door',
      name: 'Locked Door',
      condition: { type: 'flag_truthy', flag: 'has_iron_key', value: true },
      actions: [
        { type: 'play_sfx', src: 'audio/sfx/door_unlock.ogg' },
        {
          type: 'transition_zone',
          zoneId: 'crypt',
          effect: 'fade',
          duration: 450,
          x: 4,
          y: 6,
          z: 0,
        },
      ],
      elseActions: [{ type: 'dialogue', speaker: 'Door', text: 'It is locked tightly.' }],
    },
  },
  {
    id: 'treasure_chest',
    label: 'Treasure Chest',
    rule: {
      id: 'treasure-chest',
      name: 'Treasure Chest',
      condition: { type: 'flag_falsy', flag: 'chest_opened', value: false },
      actions: [
        { type: 'set_flag', flag: 'chest_opened', value: true },
        { type: 'give_item', itemId: 'potion' },
        { type: 'play_vfx', preset: 'sparkle', count: 24 },
        { type: 'show_banner', text: 'Found Potion!', color: '#4ecdc4', durationMs: 1400 },
      ],
      elseActions: [{ type: 'dialogue', speaker: 'Chest', text: 'The chest is empty.' }],
    },
  },
  {
    id: 'quest_npc',
    label: 'Quest NPC',
    rule: {
      id: 'quest-npc',
      name: 'Quest NPC',
      condition: { type: 'flag_truthy', flag: 'quest_complete', value: true },
      actions: [
        { type: 'dialogue', speaker: 'Elder', text: 'You saved the sanctuary!' },
        { type: 'play_vfx', preset: 'sparkle', count: 32 },
      ],
      elseActions: [
        { type: 'set_flag', flag: 'quest_started', value: true },
        { type: 'dialogue', speaker: 'Elder', text: 'Please light the four braziers.' },
      ],
    },
  },
];

export function createDefaultAction(type = 'dialogue') {
  switch (type) {
    case 'set_flag':
      return { type: 'set_flag', flag: 'quest_started', value: true };
    case 'give_item':
      return { type: 'give_item', itemId: 'potion' };
    case 'play_vfx':
      return { type: 'play_vfx', preset: 'sparkle', count: 24 };
    case 'transition_zone':
      return {
        type: 'transition_zone',
        zoneId: 'main',
        effect: 'fade',
        duration: 450,
        x: 6,
        y: 6,
        z: 0,
      };
    case 'play_sfx':
      return { type: 'play_sfx', src: 'audio/sfx/chime.ogg' };
    case 'show_banner':
      return { type: 'show_banner', text: 'Quest Updated!', color: '#4ecdc4', durationMs: 1400 };
    case 'play_cutscene':
      return { type: 'play_cutscene', path: 'cutscenes/intro.pxc' };
    case 'dialogue':
    default:
      return { type: 'dialogue', speaker: 'Keeper', text: 'Welcome to the courtyard!' };
  }
}

export function createDefaultRule(id = 'rule-1') {
  return {
    id,
    name: 'Event Rule',
    condition: {
      type: 'flag_truthy',
      flag: 'lantern_lit',
      value: true,
    },
    actions: [createDefaultAction('dialogue')],
    elseActions: [],
  };
}

function luaQuote(val) {
  const s = String(val ?? '');
  return `"${s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')}"`;
}

function luaLiteral(val) {
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  const str = String(val ?? '').trim();
  if (str === 'true') return 'true';
  if (str === 'false') return 'false';
  if (str !== '' && /^-?\d+(?:\.\d+)?$/.test(str)) return str;
  return luaQuote(str);
}

function compileAction(action, indent = '') {
  if (!action || typeof action !== 'object') return `${indent}-- (empty action)`;
  switch (action.type) {
    case 'dialogue':
      return `${indent}pixos.show_dialogue(${luaQuote(action.speaker || 'Narrator')}, ${luaQuote(action.text || '')})`;
    case 'set_flag':
      return `${indent}pixos.set_flag(${luaQuote(action.flag || 'flag')}, ${luaLiteral(action.value)})`;
    case 'give_item':
      return `${indent}pixos.add_item(${luaQuote(action.itemId || 'potion')})`;
    case 'play_vfx':
      return `${indent}pixos.play_pixel_vfx(${luaQuote(action.preset || 'sparkle')}, { count = ${Math.max(1, Number(action.count) || 24)} })`;
    case 'transition_zone':
      return `${indent}pixos.transition_zone(${luaQuote(action.zoneId || 'main')}, ${luaQuote(action.effect || 'fade')}, ${Math.max(0, Number(action.duration) || 450)}, { x = ${Number(action.x) || 0}, y = ${Number(action.y) || 0}, z = ${Number(action.z) || 0} })`;
    case 'play_sfx':
      return `${indent}pixos.play_sfx(${luaQuote(action.src || 'audio/sfx/chime.ogg')})`;
    case 'show_banner':
      return `${indent}pixos.show_banner(${luaQuote(action.text || 'Event Triggered')}, ${luaQuote(action.color || '#4ecdc4')}, ${Math.max(100, Number(action.durationMs) || 1400)})`;
    case 'play_cutscene':
      return `${indent}pixos.play_cutscene(${luaQuote(action.path || 'cutscenes/intro.pxc')})`;
    default:
      return `${indent}-- unsupported action: ${String(action.type)}`;
  }
}

function compileConditionExpr(cond) {
  const flag = luaQuote(cond?.flag || 'flag');
  switch (cond?.type) {
    case 'flag_truthy':
      return `pixos.get_flag(${flag})`;
    case 'flag_falsy':
      return `not pixos.get_flag(${flag})`;
    case 'flag_eq':
      return `pixos.get_flag(${flag}) == ${luaLiteral(cond?.value)}`;
    case 'flag_gte':
      return `(tonumber(pixos.get_flag(${flag})) or 0) >= ${Number(cond?.value) || 0}`;
    case 'always':
    default:
      return null;
  }
}

/**
 * Compiles an array of visual trigger/event rules into clean PixoScript (.pxs)
 * with embedded lossless metadata for round-trip visual editing.
 */
export function compileEventSheetToPxs(rules = []) {
  const safeRules = Array.isArray(rules) ? rules : [];
  const lines = ['-- Generated by PixoSpritz Visual Event Builder'];

  if (safeRules.length === 0) {
    lines.push('-- Add a rule in Visual mode to emit PixoScript events');
  }

  safeRules.forEach((rule, idx) => {
    lines.push('');
    lines.push(
      `-- Rule ${idx + 1}: ${String(rule?.name || 'Event Rule').replace(/[\r\n]+/g, ' ')}`
    );
    const expr = compileConditionExpr(rule?.condition);
    const thenActions = Array.isArray(rule?.actions) ? rule.actions : [];
    const elseActions = Array.isArray(rule?.elseActions) ? rule.elseActions : [];

    if (!expr) {
      for (const act of thenActions) {
        lines.push(compileAction(act, ''));
      }
      if (thenActions.length === 0) lines.push('-- (no actions)');
    } else {
      lines.push(`if ${expr} then`);
      if (thenActions.length === 0) {
        lines.push('  -- (no actions)');
      } else {
        for (const act of thenActions) {
          lines.push(compileAction(act, '  '));
        }
      }
      if (elseActions.length > 0) {
        lines.push('else');
        for (const act of elseActions) {
          lines.push(compileAction(act, '  '));
        }
      }
      lines.push('end');
    }
  });

  lines.push('');
  lines.push(`${VISUAL_EVENT_MARKER}${JSON.stringify(safeRules)}`);
  lines.push('');
  return lines.join('\n');
}

/**
 * Extracts embedded visual event rules from a `.pxs` script, or returns null
 * if the script was authored manually without visual event metadata.
 */
export function parseEventSheetFromPxs(source) {
  const text = String(source || '');
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (line.startsWith(VISUAL_EVENT_MARKER.trim())) {
      const jsonPart = line.slice(VISUAL_EVENT_MARKER.trim().length).trim();
      try {
        const parsed = JSON.parse(jsonPart);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export default {
  EVENT_CONDITIONS,
  EVENT_ACTIONS,
  VISUAL_EVENT_TEMPLATES,
  createDefaultAction,
  createDefaultRule,
  compileEventSheetToPxs,
  parseEventSheetFromPxs,
};
