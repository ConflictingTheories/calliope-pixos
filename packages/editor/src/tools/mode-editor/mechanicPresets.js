/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

export const MECHANICS_BEGIN_MARKER = '-- [PIXOS:MECHANICS:BEGIN]';
export const MECHANICS_END_MARKER = '-- [PIXOS:MECHANICS:END]';
const CONFIG_HEADER_PREFIX = '-- [PIXOS:MECHANICS:CONFIG ';

/**
 * Five zero-boilerplate visual genre mechanic presets that compile cleanly
 * into readable, marker-fenced PixoScript blocks inside a game mode.
 */
export const MECHANIC_PRESETS = [
  {
    id: 'stamina_dodge',
    label: 'Stamina & Dodge / Parry',
    category: 'Action / Souls-like',
    summary: 'Stamina meter, regeneration, dodge-roll i-frames, and timed parry window.',
    controls: [
      {
        key: 'maxStamina',
        label: 'Max Stamina',
        type: 'range',
        min: 60,
        max: 200,
        step: 10,
        default: 100,
      },
      {
        key: 'regenPerSec',
        label: 'Regen / sec',
        type: 'range',
        min: 10,
        max: 50,
        step: 2,
        default: 24,
      },
      {
        key: 'dodgeCost',
        label: 'Dodge Cost',
        type: 'range',
        min: 10,
        max: 50,
        step: 5,
        default: 25,
      },
      {
        key: 'dodgeIFramesMs',
        label: 'Dodge i-Frames (ms)',
        type: 'range',
        min: 120,
        max: 450,
        step: 20,
        default: 260,
      },
      {
        key: 'parryWindowMs',
        label: 'Parry Window (ms)',
        type: 'range',
        min: 80,
        max: 300,
        step: 20,
        default: 160,
      },
    ],
  },
  {
    id: 'atb_battle',
    label: 'ATB / Turn-Based Battle Zone',
    category: 'RPG / Battle',
    summary:
      'Active Time Battle gauge speed, step-encounter cadence, crit multiplier & victory heal.',
    controls: [
      {
        key: 'atbSpeed',
        label: 'ATB Fill Speed',
        type: 'range',
        min: 15,
        max: 80,
        step: 5,
        default: 38,
      },
      {
        key: 'encounterSteps',
        label: 'Encounter Steps',
        type: 'range',
        min: 6,
        max: 30,
        step: 2,
        default: 14,
      },
      {
        key: 'critMultiplier',
        label: 'Crit Multiplier',
        type: 'range',
        min: 1.2,
        max: 2.5,
        step: 0.1,
        default: 1.5,
      },
      { key: 'healOnVictory', label: 'Heal Party on Victory', type: 'boolean', default: true },
    ],
  },
  {
    id: 'tactical_grid',
    label: 'Tactical Grid + Geo Tiles',
    category: 'Strategy / Tactics',
    summary: 'Movement/attack reach overlays, elevation bonus, and Geo Tile chain reactions.',
    controls: [
      {
        key: 'moveRange',
        label: 'Move Range (tiles)',
        type: 'range',
        min: 2,
        max: 8,
        step: 1,
        default: 4,
      },
      {
        key: 'attackRange',
        label: 'Attack Range (tiles)',
        type: 'range',
        min: 1,
        max: 5,
        step: 1,
        default: 2,
      },
      {
        key: 'highGroundBonusPct',
        label: 'High Ground Bonus (%)',
        type: 'range',
        min: 10,
        max: 50,
        step: 5,
        default: 25,
      },
      { key: 'geoChainsEnabled', label: 'Enable Geo Tile Chains', type: 'boolean', default: true },
    ],
  },
  {
    id: 'platformer_feel',
    label: 'Platformer Coyote-Time & Jump Buffer',
    category: 'Platformer',
    summary: 'Forgiving ledge grace time, buffered jump inputs, jump arc force & gravity.',
    controls: [
      {
        key: 'coyoteTimeMs',
        label: 'Coyote Time (ms)',
        type: 'range',
        min: 40,
        max: 220,
        step: 10,
        default: 110,
      },
      {
        key: 'jumpBufferMs',
        label: 'Jump Buffer (ms)',
        type: 'range',
        min: 40,
        max: 220,
        step: 10,
        default: 120,
      },
      {
        key: 'jumpForce',
        label: 'Jump Force',
        type: 'range',
        min: 0.18,
        max: 0.42,
        step: 0.02,
        default: 0.28,
      },
      {
        key: 'gravity',
        label: 'Gravity',
        type: 'range',
        min: 0.01,
        max: 0.032,
        step: 0.002,
        default: 0.018,
      },
    ],
  },
  {
    id: 'detective_noir',
    label: 'Detective Clue Board & Noir Post-FX',
    category: 'Mystery / Noir',
    summary: 'Noir vignette, desaturation & film grain post-FX plus clue-board tracking.',
    controls: [
      {
        key: 'vignette',
        label: 'Noir Vignette',
        type: 'range',
        min: 0.15,
        max: 0.85,
        step: 0.05,
        default: 0.52,
      },
      {
        key: 'saturation',
        label: 'Color Saturation',
        type: 'range',
        min: 0.0,
        max: 1.0,
        step: 0.05,
        default: 0.35,
      },
      {
        key: 'filmGrain',
        label: 'Film Grain',
        type: 'range',
        min: 0.0,
        max: 0.45,
        step: 0.02,
        default: 0.16,
      },
      {
        key: 'clueGoal',
        label: 'Clues to Solve Case',
        type: 'range',
        min: 2,
        max: 10,
        step: 1,
        default: 4,
      },
    ],
  },
];

export function getDefaultPresetConfig(presetId) {
  const preset = MECHANIC_PRESETS.find(p => p.id === presetId);
  if (!preset) return {};
  const cfg = {};
  for (const ctrl of preset.controls) {
    cfg[ctrl.key] = ctrl.default;
  }
  return cfg;
}

export function getAllDefaultPresetParams() {
  const out = {};
  for (const preset of MECHANIC_PRESETS) {
    out[preset.id] = getDefaultPresetConfig(preset.id);
  }
  return out;
}

function formatLuaBool(v) {
  return v ? 'true' : 'false';
}

function formatLuaNum(v, decimals = 3) {
  const num = Number(v);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(decimals)));
}

function buildConfigForHeader(enabledIds, paramsById) {
  const params = {};
  for (const id of enabledIds) {
    params[id] = { ...getDefaultPresetConfig(id), ...(paramsById?.[id] || {}) };
  }
  return { enabledIds: [...enabledIds], params };
}

/**
 * Parses previously compiled mechanic preset configuration from the setup.pxs marker header.
 * @param {string} setupScript
 * @returns {{ enabledIds: string[], paramsById: Record<string, Record<string, any>> }}
 */
export function parseMechanicPresetsFromPxs(setupScript) {
  const defaults = getAllDefaultPresetParams();
  if (typeof setupScript !== 'string' || !setupScript) {
    return { enabledIds: [], paramsById: defaults };
  }
  const line = setupScript
    .split('\n')
    .find(l => l.trim().startsWith(CONFIG_HEADER_PREFIX) && l.trim().endsWith(']'));
  if (!line) {
    return { enabledIds: [], paramsById: defaults };
  }
  try {
    const trimmed = line.trim();
    const jsonText = trimmed.slice(CONFIG_HEADER_PREFIX.length, -1).trim();
    const parsed = JSON.parse(jsonText);
    const validIds = new Set(MECHANIC_PRESETS.map(p => p.id));
    const enabledIds = Array.isArray(parsed?.enabledIds)
      ? parsed.enabledIds.filter(id => validIds.has(id))
      : [];
    const paramsById = { ...defaults };
    if (parsed?.params && typeof parsed.params === 'object') {
      for (const id of validIds) {
        if (parsed.params[id] && typeof parsed.params[id] === 'object') {
          paramsById[id] = { ...defaults[id], ...parsed.params[id] };
        }
      }
    }
    return { enabledIds, paramsById };
  } catch {
    return { enabledIds: [], paramsById: defaults };
  }
}

/**
 * Replaces or inserts a marker-fenced block while preserving all user code outside markers.
 */
export function mergePresetBlock(existingScript, generatedBlock, fallbackTemplate = null) {
  const src = typeof existingScript === 'string' ? existingScript : '';
  const beginIdx = src.indexOf(MECHANICS_BEGIN_MARKER);
  const endIdx = src.indexOf(MECHANICS_END_MARKER);

  if (beginIdx !== -1 && endIdx !== -1 && endIdx >= beginIdx) {
    const afterEnd = endIdx + MECHANICS_END_MARKER.length;
    const before = src.slice(0, beginIdx).trimEnd();
    const after = src.slice(afterEnd).trimStart();
    if (!generatedBlock) {
      return [before, after].filter(Boolean).join('\n\n') + (before || after ? '\n' : '');
    }
    return [before, generatedBlock, after].filter(Boolean).join('\n\n') + '\n';
  }

  if (!generatedBlock) {
    return src;
  }

  if (!src.trim() && fallbackTemplate) {
    return fallbackTemplate(generatedBlock);
  }

  return `${generatedBlock}\n\n${src.trimStart()}`;
}

function buildSetupBlock(enabledIds, paramsById) {
  if (enabledIds.length === 0) return '';
  const headerJson = JSON.stringify(buildConfigForHeader(enabledIds, paramsById));
  const lines = [
    MECHANICS_BEGIN_MARKER,
    `${CONFIG_HEADER_PREFIX}${headerJson}]`,
    '_G.mechanics = _G.mechanics or {}',
  ];

  for (const id of enabledIds) {
    const p = { ...getDefaultPresetConfig(id), ...(paramsById?.[id] || {}) };
    if (id === 'stamina_dodge') {
      lines.push(
        `-- Stamina & Dodge / Parry`,
        `_G.mechanics.stamina = { current = ${formatLuaNum(p.maxStamina)}, max = ${formatLuaNum(p.maxStamina)}, regenPerSec = ${formatLuaNum(p.regenPerSec)}, dodgeCost = ${formatLuaNum(p.dodgeCost)}, dodgeIFramesMs = ${formatLuaNum(p.dodgeIFramesMs)}, parryWindowMs = ${formatLuaNum(p.parryWindowMs)}, invulnTimer = 0, parryTimer = 0 }`,
        `pixos.set_flag('stamina', ${formatLuaNum(p.maxStamina)})`,
        `pixos.set_flag('max_stamina', ${formatLuaNum(p.maxStamina)})`
      );
    } else if (id === 'atb_battle') {
      lines.push(
        `-- ATB / Turn-Based Battle Zone`,
        `_G.mechanics.atb = { gauge = 0, speed = ${formatLuaNum(p.atbSpeed)}, encounterSteps = ${formatLuaNum(p.encounterSteps)}, stepCount = 0, critMultiplier = ${formatLuaNum(p.critMultiplier, 2)}, healOnVictory = ${formatLuaBool(p.healOnVictory)} }`,
        `pixos.set_flag('atb_gauge', 0)`
      );
    } else if (id === 'tactical_grid') {
      lines.push(
        `-- Tactical Grid + Geo Tiles`,
        `_G.mechanics.tactics = { moveRange = ${formatLuaNum(p.moveRange)}, attackRange = ${formatLuaNum(p.attackRange)}, highGroundBonusPct = ${formatLuaNum(p.highGroundBonusPct)}, geoChainsEnabled = ${formatLuaBool(p.geoChainsEnabled)} }`,
        `pixos.highlight_tiles({}, 'move')`
      );
    } else if (id === 'platformer_feel') {
      lines.push(
        `-- Platformer Coyote-Time & Jump Buffer`,
        `_G.mechanics.platformer = { coyoteTimeMs = ${formatLuaNum(p.coyoteTimeMs)}, jumpBufferMs = ${formatLuaNum(p.jumpBufferMs)}, jumpForce = ${formatLuaNum(p.jumpForce, 3)}, gravity = ${formatLuaNum(p.gravity, 3)}, grounded = true, coyoteTimer = 0, bufferTimer = 0, z = 0, vz = 0 }`
      );
    } else if (id === 'detective_noir') {
      lines.push(
        `-- Detective Clue Board & Noir Post-FX`,
        `_G.mechanics.detective = { clueGoal = ${formatLuaNum(p.clueGoal)}, cluesFound = 0 }`,
        `pixos.set_flag('clues_found', 0)`,
        `pixos.set_flag('clue_goal', ${formatLuaNum(p.clueGoal)})`,
        `pixos.set_post_processing({ vignette = { enabled = true, intensity = ${formatLuaNum(p.vignette, 2)} }, colorGrade = { enabled = true, saturation = ${formatLuaNum(p.saturation, 2)}, contrast = 1.12 }, filmGrain = { enabled = true, intensity = ${formatLuaNum(p.filmGrain, 2)} } })`
      );
    }
  }

  lines.push(MECHANICS_END_MARKER);
  return lines.join('\n');
}

function buildUpdateBlock(enabledIds, paramsById) {
  if (enabledIds.length === 0) return '';
  const lines = [
    MECHANICS_BEGIN_MARKER,
    'local function step_mechanics(dt)',
    '  if not _G.mechanics then return end',
    '  local dtMs = dt * 1000',
  ];

  for (const id of enabledIds) {
    const p = { ...getDefaultPresetConfig(id), ...(paramsById?.[id] || {}) };
    if (id === 'stamina_dodge') {
      lines.push(
        '  local st = _G.mechanics.stamina',
        '  if st then',
        '    st.invulnTimer = math.max(0, st.invulnTimer - dtMs)',
        '    st.parryTimer = math.max(0, st.parryTimer - dtMs)',
        '    if pixos.input_pressed("Shift") and st.current >= st.dodgeCost then',
        '      st.current = st.current - st.dodgeCost',
        '      st.invulnTimer = st.dodgeIFramesMs',
        '      pixos.toast("Dodge!")',
        '    elseif pixos.input_pressed("f") and st.current >= 10 then',
        '      st.current = st.current - 10',
        '      st.parryTimer = st.parryWindowMs',
        '      pixos.toast("Parry stance!")',
        '    else',
        '      st.current = math.min(st.max, st.current + st.regenPerSec * dt)',
        '    end',
        '    pixos.set_flag("stamina", math.floor(st.current))',
        '  end'
      );
    } else if (id === 'atb_battle') {
      lines.push(
        '  local atb = _G.mechanics.atb',
        '  if atb then',
        '    atb.gauge = math.min(100, atb.gauge + atb.speed * dt)',
        '    pixos.set_flag("atb_gauge", math.floor(atb.gauge))',
        '  end'
      );
    } else if (id === 'tactical_grid') {
      lines.push(
        '  local tac = _G.mechanics.tactics',
        '  if tac and pixos.input_pressed("g") and tac.geoChainsEnabled then',
        '    pixos.toast("Geo chain check (bonus " .. tostring(tac.highGroundBonusPct) .. "%)")',
        '  end'
      );
    } else if (id === 'platformer_feel') {
      lines.push(
        '  local pf = _G.mechanics.platformer',
        '  if pf then',
        '    if pf.grounded then pf.coyoteTimer = pf.coyoteTimeMs else pf.coyoteTimer = math.max(0, pf.coyoteTimer - dtMs) end',
        '    if pixos.input_pressed("Space") then pf.bufferTimer = pf.jumpBufferMs else pf.bufferTimer = math.max(0, pf.bufferTimer - dtMs) end',
        '    if pf.bufferTimer > 0 and pf.coyoteTimer > 0 then',
        '      pf.vz = pf.jumpForce',
        '      pf.grounded = false',
        '      pf.coyoteTimer = 0',
        '      pf.bufferTimer = 0',
        '    end',
        '    if not pf.grounded then',
        '      pf.vz = pf.vz - pf.gravity',
        '      pf.z = math.max(0, pf.z + pf.vz)',
        '      if pf.z <= 0 then pf.vz = 0 pf.grounded = true end',
        '    end',
        '  end'
      );
    } else if (id === 'detective_noir') {
      lines.push(
        '  local det = _G.mechanics.detective',
        '  if det and pixos.input_pressed("Tab") then',
        `    pixos.toast("Clues: " .. tostring(det.cluesFound) .. " / ${formatLuaNum(p.clueGoal)}")`,
        '  end'
      );
    }
  }

  lines.push('end', MECHANICS_END_MARKER);
  return lines.join('\n');
}

function buildTeardownBlock(enabledIds) {
  if (enabledIds.length === 0) return '';
  const lines = [MECHANICS_BEGIN_MARKER];
  if (enabledIds.includes('tactical_grid')) {
    lines.push('pixos.clear_highlight()');
  }
  if (enabledIds.includes('detective_noir')) {
    lines.push('pixos.clear_post_effects()');
  }
  lines.push('_G.mechanics = nil', MECHANICS_END_MARKER);
  return lines.join('\n');
}

/**
 * Compiles selected visual mechanic presets into readable, marker-fenced PixoScript.
 */
export function compileMechanicPresetsToPxs({
  modeName = 'explore',
  enabledIds = [],
  paramsById = {},
  existingSetup = '',
  existingUpdate = '',
  existingTeardown = '',
}) {
  const safeMode = String(modeName || 'explore').trim() || 'explore';
  const validSet = new Set(MECHANIC_PRESETS.map(p => p.id));
  const cleanIds = enabledIds.filter(id => validSet.has(id));

  const setupBlock = buildSetupBlock(cleanIds, paramsById);
  const updateBlock = buildUpdateBlock(cleanIds, paramsById);
  const teardownBlock = buildTeardownBlock(cleanIds);

  const setup = mergePresetBlock(
    existingSetup,
    setupBlock,
    block =>
      `-- Game mode "${safeMode}" setup (generated by Visual Mechanic Presets)\npixos.register_mode('${safeMode}', {\n  setup = function()\n${block}\n  end,\n  teardown = function()\n  end,\n})\n`
  );

  const update = mergePresetBlock(
    existingUpdate,
    updateBlock,
    block =>
      `-- Game mode "${safeMode}" update (generated by Visual Mechanic Presets)\n${block}\n\nreturn function(time, params)\n  step_mechanics(0.016)\nend\n`
  );

  const teardown = mergePresetBlock(
    existingTeardown,
    teardownBlock,
    block => `-- Game mode "${safeMode}" teardown\n${block}\n`
  );

  return { setup, update, teardown };
}
