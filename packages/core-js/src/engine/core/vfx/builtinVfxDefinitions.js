/**
 * Built-in `.vfx.json`-style pixel VFX definitions shipped with PixoSpritz.
 *
 * Each definition delegates to a base procedural effect, supplying a re-skinned
 * palette and tuned timing so games get "designed" variants out of the box while
 * the classic effect names keep working unchanged. Definitions are plain data so
 * they can be cloned, edited, and exported from the VFX & Skill Editor exactly
 * like user-authored `vfx/*.vfx.json` files.
 */

/**
 * @typedef {object} BuiltinVfxDefinition
 * @property {string} id  Unique effect id used by `@vfx <id>` and `pixos.play_pixel_vfx`.
 * @property {string} base  Base effect id to delegate to.
 * @property {string} label  Human readable name for the editor library.
 * @property {string} category  Editor category ('combat', 'elements', 'magic', 'feedback', 'environment', 'custom').
 * @property {string} description  Short editor description.
 * @property {object} overrides  Options forwarded to the base effect on create.
 */

/** @type {BuiltinVfxDefinition[]} */
export const BUILTIN_VFX_DEFINITIONS = [
  {
    id: 'crimson_flame',
    base: 'fire',
    label: 'Crimson Flame',
    category: 'elements',
    description: 'Blood-red pyre with golden motes for dark knights and ember bosses.',
    overrides: {
      palette: ['#fef2f2', '#fca5a5', '#dc2626', '#7f1d1d'],
      count: 34,
      duration: 0.85,
      seed: 311,
    },
  },
  {
    id: 'frost_bloom',
    base: 'ice_nova',
    label: 'Frost Bloom',
    category: 'elements',
    description: 'Pale periwinkle cryo bloom with slow shard growth for healing-type casts.',
    overrides: {
      palette: ['#ffffff', '#c7d2fe', '#6366f1'],
      duration: 0.9,
      seed: 313,
    },
  },
  {
    id: 'verdant_spark',
    base: 'sparkle',
    label: 'Verdant Spark',
    category: 'feedback',
    description: 'Emerald pick-up sparkle for nature pickups, herbs, and loot.',
    overrides: {
      palette: ['#f0fdf4', '#4ade80', '#bbf7d0'],
      duration: 0.5,
    },
  },
  {
    id: 'aether_slash',
    base: 'dimension_slash',
    label: 'Aether Slash',
    category: 'combat',
    description: 'Aether-blue multi-angle sever with teal chromatic tear.',
    overrides: {
      palette: ['#ffffff', '#38bdf8', '#22d3ee', '#1e3a8a'],
      count: 6,
      seed: 417,
    },
  },
  {
    id: 'shadow_bolt',
    base: 'energy_arc',
    label: 'Shadow Bolt',
    category: 'magic',
    description: 'Violet-black plasma arc for hexes and dark magic.',
    overrides: {
      palette: ['#f5f3ff', '#a855f7'],
      span: 64,
      seed: 419,
    },
  },
  {
    id: 'golden_holy',
    base: 'holy_beam',
    label: 'Golden Holy',
    category: 'magic',
    description: 'Warm white-gold pillar tuned for restorative gods and paladin limits.',
    overrides: {
      palette: ['#fffef5', '#fde047', '#f59e0b', '#92400e'],
      width: 24,
      duration: 1.1,
    },
  },
  {
    id: 'toxic_miasma',
    base: 'smoke_plume',
    label: 'Toxic Miasma',
    category: 'environment',
    description: 'Sickly green poison cloud with a slow rise for status zones.',
    overrides: {
      palette: ['#365314', '#65a30d', '#bef264'],
      duration: 1.2,
      seed: 421,
    },
  },
  {
    id: 'sakura_drift',
    base: 'snow',
    label: 'Sakura Drift',
    category: 'environment',
    description: 'Ambient pink petal drift for peaceful towns and spring zones.',
    overrides: {
      palette: ['#fdf2f8', '#f9a8d4'],
      duration: 1.8,
      seed: 423,
    },
  },
  {
    id: 'arcane_sigil',
    base: 'summon_circle',
    label: 'Arcane Sigil',
    category: 'magic',
    description: 'Deep-indigo summon sigil for arcane and time-magic casts.',
    overrides: {
      palette: ['#f5f3ff', '#818cf8', '#c084fc', '#312e81'],
      radius: 30,
      duration: 1.2,
    },
  },
  {
    id: 'storm_fury',
    base: 'lightning',
    label: 'Storm Fury',
    category: 'elements',
    description: 'Wide purple-white storm strike for ultimate thunder skills.',
    overrides: {
      palette: ['#ffffff', '#c4b5fd', '#7c3aed'],
      height: 80,
      duration: 0.55,
      seed: 425,
    },
  },
  {
    id: 'stardust',
    base: 'star_shower',
    label: 'Stardust',
    category: 'environment',
    description: 'Soft cosmic stardust shower for menu backgrounds and victories.',
    overrides: {
      palette: ['#fef9c3', '#c084fc'],
      duration: 1.4,
      seed: 427,
    },
  },
  {
    id: 'jade_barrier',
    base: 'shield_aura',
    label: 'Jade Barrier',
    category: 'feedback',
    description: 'Jade-green hex barrier for defensive buffs and guards.',
    overrides: {
      palette: ['#ecfdf5', '#10b981', '#065f46'],
      duration: 1.0,
    },
  },
];

/**
 * Converts a built-in definition into the exact `.vfx.json` document shape that
 * the VFX & Skill Editor / engine timeline loader understands, so users can open
 * a built-in, clone it, and save a customized copy.
 * @param {BuiltinVfxDefinition} def
 * @returns {object}
 */
export function builtinVfxToDocument(def) {
  const overrides = def?.overrides || {};
  return {
    id: def?.id || 'custom_effect',
    name: def?.label || def?.id || 'Custom Effect',
    kind: 'pixel-vfx',
    description: def?.description || '',
    category: def?.category || 'custom',
    base: def?.base || def?.id,
    overrides: { ...overrides },
    durationMs: Math.max(200, Math.round((Number(overrides.duration) || 0.7) * 1000)),
    // A timeline is emitted so the effect previews and plays identically through
    // the standard @vfx command on the live engine.
    tracks: [
      {
        timeMs: 0,
        command: '@vfx',
        args: buildVfxArgs(def?.id, overrides),
      },
    ],
  };
}

/**
 * Formats a pixel VFX invocation into the `@vfx` bracket argument string used by
 * SpritzCut timelines, including palette, scale, and intensity overrides.
 * @param {string} kind
 * @param {object} [options]
 * @returns {string}
 */
export function buildVfxArgs(kind, options = {}) {
  const parts = [String(kind || 'spark')];
  const numeric = { x: 5, y: 5, z: 1, count: 48 };
  for (const [key, fallback] of Object.entries(numeric)) {
    if (options[key] !== undefined) parts.push(`[${key}=${options[key]}]`);
    else if (key === 'count' && options.count === undefined) {
      // count is optional; only emitted when explicitly provided.
    } else if (fallback !== undefined && ['x', 'y', 'z'].includes(key)) {
      parts.push(`[${key}=${fallback}]`);
    }
  }
  if (options.scale !== undefined) parts.push(`[scale=${options.scale}]`);
  if (options.intensity !== undefined) parts.push(`[intensity=${options.intensity}]`);
  if (options.duration !== undefined) parts.push(`[duration=${options.duration}]`);
  if (options.loop !== undefined) parts.push(`[loop=${options.loop ? 'true' : 'false'}]`);
  if (options.seed !== undefined) parts.push(`[seed=${options.seed}]`);
  if (Array.isArray(options.palette) && options.palette.length > 0) {
    parts.push(`[palette=${options.palette.join(',')}]`);
  }
  return parts.join(' ');
}

export default BUILTIN_VFX_DEFINITIONS;
