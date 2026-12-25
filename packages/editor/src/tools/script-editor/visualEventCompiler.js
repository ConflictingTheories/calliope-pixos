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
  { id: 'has_item', label: 'If inventory has item' },
  { id: 'state_eq', label: 'If state variable equals value' },
  { id: 'state_gte', label: 'If state variable >= number' },
  { id: 'has_status', label: 'If character has status effect' },
];

export const EVENT_ACTIONS = [
  { id: 'dialogue', label: 'Show Dialogue' },
  { id: 'set_flag', label: 'Set Flag' },
  { id: 'set_state', label: 'Set State Variable' },
  { id: 'give_item', label: 'Give Item' },
  { id: 'remove_item', label: 'Remove Item' },
  { id: 'play_vfx', label: 'Play Pixel VFX' },
  { id: 'transition_zone', label: 'Warp / Transition Zone' },
  { id: 'play_sfx', label: 'Play Sound Effect' },
  { id: 'play_bgm', label: 'Play Music (BGM)' },
  { id: 'stop_bgm', label: 'Stop Music (BGM)' },
  { id: 'show_banner', label: 'Show Banner' },
  { id: 'toast', label: 'Show Toast Notification' },
  { id: 'open_menu', label: 'Open Menu' },
  { id: 'play_cutscene', label: 'Play Cutscene (.pxc)' },
  { id: 'camera_focus', label: 'Camera Focus Target' },
  { id: 'screen_shake', label: 'Screen Shake' },
  { id: 'set_atmosphere_preset', label: 'Set Atmosphere Preset' },
  { id: 'flash_screen', label: 'Flash Screen' },
  { id: 'play_sprite_anim', label: 'Play Sprite Animation' },
  { id: 'apply_status', label: 'Apply Status Effect' },
  { id: 'unlock_trophy', label: 'Unlock Trophy / Achievement' },
  { id: 'hit_stop', label: 'Hit-Stop Freeze' },
  { id: 'set_time_scale', label: 'Time Scale (Slow-Mo)' },
  { id: 'call_pack_fn', label: 'Call Pack / Library Function' },
  { id: 'emit_hook', label: 'Emit Hook Event' },
  { id: 'wait', label: 'Wait (ms)' },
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

/**
 * Creates default action.
 * @param {string} [type] - Type.
 * @returns {{ type: string, flag: string, value: boolean }|{ type: string, key: string, value: number }|{ type: string, itemId: string }}
 */
export function createDefaultAction(type = 'dialogue') {
  switch (type) {
    case 'set_flag':
      return { type: 'set_flag', flag: 'quest_started', value: true };
    case 'set_state':
      return { type: 'set_state', key: 'gold', value: 100 };
    case 'give_item':
      return { type: 'give_item', itemId: 'potion' };
    case 'remove_item':
      return { type: 'remove_item', itemId: 'key', qty: 1 };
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
    case 'play_bgm':
      return { type: 'play_bgm', src: 'audio/music/theme.ogg' };
    case 'stop_bgm':
      return { type: 'stop_bgm' };
    case 'show_banner':
      return { type: 'show_banner', text: 'Quest Updated!', color: '#4ecdc4', durationMs: 1400 };
    case 'toast':
      return { type: 'toast', text: 'Saved progress!', durationMs: 1800 };
    case 'open_menu':
      return { type: 'open_menu', menuId: 'pause' };
    case 'play_cutscene':
      return { type: 'play_cutscene', path: 'cutscenes/intro.pxc' };
    case 'camera_focus':
      return { type: 'camera_focus', target: 'hero', duration: 450 };
    case 'screen_shake':
      return { type: 'screen_shake', intensity: 0.35, duration: 300 };
    case 'set_atmosphere_preset':
      return { type: 'set_atmosphere_preset', preset: 'sunset' };
    case 'flash_screen':
      return { type: 'flash_screen', color: '#ffffff', duration: 220 };
    case 'play_sprite_anim':
      return { type: 'play_sprite_anim', spriteId: 'hero', anim: 'cheer' };
    case 'apply_status':
      return { type: 'apply_status', targetId: 'hero', statusId: 'haste', duration: 3 };
    case 'unlock_trophy':
      return { type: 'unlock_trophy', trophyId: 'first_victory' };
    case 'hit_stop':
      return { type: 'hit_stop', duration: 120 };
    case 'set_time_scale':
      return { type: 'set_time_scale', scale: 0.35, duration: 600 };
    case 'call_pack_fn':
      return { type: 'call_pack_fn', namespace: 'quests', fn: 'start', args: '"main_quest"' };
    case 'emit_hook':
      return { type: 'emit_hook', hook: 'quest:started', payload: '{ id = "main_quest" }' };
    case 'wait':
      return { type: 'wait', duration: 500 };
    case 'dialogue':
    default:
      return { type: 'dialogue', speaker: 'Keeper', text: 'Welcome to the courtyard!' };
  }
}

/**
 * Creates default rule.
 * @param {string} [id] - ID.
 * @returns {{ id: any, name: string, actions: Array<any>, elseActions: Array<any> }}
 */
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

/**
 * @param {*} val - Val.
 * @returns {string}
 */
function luaQuote(val) {
  const s = String(val ?? '');
  return `"${s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')}"`;
}

/**
 * @param {number} val - Val.
 * @returns {string}
 */
function luaLiteral(val) {
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  const str = String(val ?? '').trim();
  if (str === 'true') return 'true';
  if (str === 'false') return 'false';
  if (str !== '' && /^-?\d+(?:\.\d+)?$/.test(str)) return str;
  return luaQuote(str);
}

/**
 * Compiles action.
 * @param {string} action - Action.
 * @param {string} [indent] - Indent.
 * @returns {string}
 */
function compileAction(action, indent = '') {
  if (!action || typeof action !== 'object') return `${indent}-- (empty action)`;
  switch (action.type) {
    case 'dialogue':
      return `${indent}pixos.show_dialogue(${luaQuote(action.speaker || 'Narrator')}, ${luaQuote(action.text || '')})`;
    case 'set_flag':
      return `${indent}pixos.set_flag(${luaQuote(action.flag || 'flag')}, ${luaLiteral(action.value)})`;
    case 'set_state':
      return `${indent}pixos.set_state(${luaQuote(action.key || 'state_key')}, ${luaLiteral(action.value)})`;
    case 'give_item':
      return `${indent}pixos.add_item(${luaQuote(action.itemId || 'potion')})`;
    case 'remove_item':
      return `${indent}pixos.remove_item(${luaQuote(action.itemId || 'key')}, ${Math.max(1, Number(action.qty) || 1)})`;
    case 'play_vfx': {
      const parts = [`count = ${Math.max(1, Number(action.count) || 24)}`];
      if (action.origin) parts.push(`origin = ${luaQuote(action.origin)}`);
      if (action.target) parts.push(`target = ${luaQuote(action.target)}`);
      if (action.element) parts.push(`element = ${luaQuote(action.element)}`);
      return `${indent}pixos.play_pixel_vfx(${luaQuote(action.preset || 'sparkle')}, { ${parts.join(', ')} })`;
    }
    case 'transition_zone':
      return `${indent}pixos.transition_zone(${luaQuote(action.zoneId || 'main')}, ${luaQuote(action.effect || 'fade')}, ${Math.max(0, Number(action.duration) || 450)}, { x = ${Number(action.x) || 0}, y = ${Number(action.y) || 0}, z = ${Number(action.z) || 0} })`;
    case 'play_sfx':
      return `${indent}pixos.play_sfx(${luaQuote(action.src || 'audio/sfx/chime.ogg')})`;
    case 'play_bgm':
      return `${indent}pixos.play_bgm(${luaQuote(action.src || 'audio/music/theme.ogg')})`;
    case 'stop_bgm':
      return `${indent}pixos.stop_bgm()`;
    case 'show_banner':
      return `${indent}pixos.show_banner(${luaQuote(action.text || 'Event Triggered')}, ${luaQuote(action.color || '#4ecdc4')}, ${Math.max(100, Number(action.durationMs) || 1400)})`;
    case 'toast':
      return `${indent}pixos.toast(${luaQuote(action.text || 'Notice')}, { duration = ${Math.max(200, Number(action.durationMs) || 1800)} })`;
    case 'open_menu':
      return `${indent}pixos.open_menu(${luaQuote(action.menuId || 'pause')})`;
    case 'play_cutscene':
      return `${indent}pixos.play_cutscene(${luaQuote(action.path || 'cutscenes/intro.pxc')})`;
    case 'camera_focus':
      return `${indent}pixos.camera_focus(${luaQuote(action.target || 'hero')}, ${Math.max(0, Number(action.duration) || 450)})`;
    case 'screen_shake':
      return `${indent}pixos.screen_shake(${Number(action.intensity) || 0.35}, ${Math.max(50, Number(action.duration) || 300)})`;
    case 'set_atmosphere_preset':
      return `${indent}pixos.set_atmosphere_preset(${luaQuote(action.preset || 'sunset')})`;
    case 'flash_screen':
      return `${indent}pixos.flash_screen(${luaQuote(action.color || '#ffffff')}, ${Math.max(50, Number(action.duration) || 220)})`;
    case 'play_sprite_anim':
      return `${indent}pixos.play_sprite_anim(${luaQuote(action.spriteId || 'hero')}, ${luaQuote(action.anim || 'idle')})`;
    case 'apply_status':
      return `${indent}pixos.apply_status(${luaQuote(action.targetId || 'hero')}, ${luaQuote(action.statusId || 'haste')}, ${Math.max(1, Number(action.duration) || 3)})`;
    case 'unlock_trophy':
      return `${indent}pixos.unlock_trophy(${luaQuote(action.trophyId || 'first_victory')})`;
    case 'hit_stop':
      return `${indent}pixos.hit_stop(${Math.max(16, Number(action.duration) || 120)})`;
    case 'set_time_scale':
      return `${indent}pixos.set_time_scale(${Number(action.scale) || 0.35}, ${Math.max(0, Number(action.duration) || 600)})`;
    case 'call_pack_fn': {
      const ns = String(action.namespace || 'quests').replace(/[^a-zA-Z0-9_]/g, '') || 'quests';
      const fn = String(action.fn || 'start').replace(/[^a-zA-Z0-9_]/g, '') || 'start';
      const rawArgs = String(action.args ?? '').trim();
      return `${indent}pixos.lib.${ns}.${fn}(${rawArgs})`;
    }
    case 'emit_hook': {
      const rawPayload = String(action.payload ?? '').trim();
      return rawPayload
        ? `${indent}pixos.hooks.emit(${luaQuote(action.hook || 'custom:event')}, ${rawPayload})`
        : `${indent}pixos.hooks.emit(${luaQuote(action.hook || 'custom:event')})`;
    }
    case 'wait':
      return `${indent}pixos.wait(${Math.max(0, Number(action.duration) || 500)})`;
    default:
      return `${indent}-- unsupported action: ${String(action.type)}`;
  }
}

/**
 * Compiles condition expr.
 * @param {*} cond - Cond.
 * @returns {string|null}
 */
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
    case 'has_item':
      return `pixos.has_item(${flag}, ${Math.max(1, Number(cond?.value) || 1)})`;
    case 'state_eq':
      return `pixos.get_state(${flag}) == ${luaLiteral(cond?.value)}`;
    case 'state_gte':
      return `(tonumber(pixos.get_state(${flag})) or 0) >= ${Number(cond?.value) || 0}`;
    case 'has_status':
      return `pixos.has_status(${flag}, ${luaQuote(cond?.value || 'poison')})`;
    case 'always':
    default:
      return null;
  }
}

/**
 * Compiles an array of visual trigger/event rules into clean PixoScript (.pxs)
 * with embedded lossless metadata for round-trip visual editing.
 * @param {Array} [rules] - Rules.
 * @returns {string}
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
 * @param {string} source - Source.
 * @returns {*|null}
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
