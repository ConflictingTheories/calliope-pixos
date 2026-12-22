/**
 * Extensible Pixel-Art VFX & Screen Transition Library for PixoSpritz.
 *
 * Every effect exposes a uniform, deterministic, composable contract:
 *   const fx = createPixelVfx('slash', { x: 140, y: 60, palette: [...] });
 *   fx.update(1 / 60);        // or fx.seek(elapsedSec) for timeline scrubbing
 *   fx.draw(frame, 'back');   // behind actor
 *   fx.draw(frame, 'front');  // in front of actor
 *   fx.done();                // true when complete
 *
 * Transitions share the exact same dual-buffer pixel architecture:
 *   const tr = createTransition('bayer_fade', { duration: 0.6, color: '#090d1a', direction: 'out' });
 *   tr.draw(frame, 'front');
 */

import { BUILTIN_VFX_DEFINITIONS } from './builtinVfxDefinitions.js';
import { registerVfxTransitions } from './vfxTransitions.js';
import { PXFX_OPCODES, compilePxfx, parsePxfx } from './PxfxCompiler.js';
import {
  BUILTIN_PXFX_EFFECTS,
  BUILTIN_PXFX_TEMPLATES,
  buildPxfxFromDefinition,
} from './pxfxBuiltinLibrary.js';
import { debugWarn } from '../../utils/debugLogger.js';

export {
  BUILTIN_PXFX_EFFECTS,
  BUILTIN_PXFX_TEMPLATES,
  PXFX_OPCODES,
  buildPxfxFromDefinition,
  compilePxfx,
  parsePxfx,
};

const VFX_REGISTRY = new Map();
const TRANSITION_REGISTRY = new Map();
/** Registers pixel VFX. @param {string} id - ID. @param {{ category?: any, label?: string, description?: any, defaultDuration?: number, source?: string, palette?: string[], create?: any }} entry - Entry. */
export function registerPixelVfx(id, entry) {
  if (!id || typeof entry?.create !== 'function') {
    throw new Error('registerPixelVfx requires an id and a create(options) function');
  }
  VFX_REGISTRY.set(String(id).toLowerCase(), {
    id: String(id).toLowerCase(),
    category: entry.category || 'custom',
    label: entry.label || id,
    description: entry.description || '',
    defaultDuration: entry.defaultDuration ?? 0.65,
    source: typeof entry.source === 'string' ? entry.source : null,
    palette: Array.isArray(entry.palette) ? entry.palette : null,
    create: entry.create,
  });
}
/** Registers transition. @param {string} id - ID. @param {{ label?: string, description?: any, defaultDuration?: number, create?: any }} entry - Entry. */
export function registerTransition(id, entry) {
  if (!id || typeof entry?.create !== 'function') {
    throw new Error('registerTransition requires an id and a create(options) function');
  }
  TRANSITION_REGISTRY.set(String(id).toLowerCase(), {
    id: String(id).toLowerCase(),
    label: entry.label || id,
    description: entry.description || '',
    defaultDuration: entry.defaultDuration ?? 0.6,
    create: entry.create,
  });
}

/** Lists pixel VFX. @returns {Array} */
export function listPixelVfx() {
  return Array.from(VFX_REGISTRY.values()).map(
    ({ id, category, label, description, defaultDuration, source, palette }) => ({
      id,
      category,
      label,
      description,
      defaultDuration,
      palette,
      hasPxfxSource: Boolean(source),
    })
  );
}

/** Returns the editable PixoFX (.pxfx) assembly source for a registered pixel VFX effect. @param {string} kind @returns {string|null} */
export function getPixelVfxSource(kind) {
  const resolved = resolvePixelVfxId(kind);
  return VFX_REGISTRY.get(resolved)?.source || null;
}

/** Lists transitions. @returns {Array} */
export function listTransitions() {
  return Array.from(TRANSITION_REGISTRY.values()).map(
    ({ id, label, description, defaultDuration }) => ({
      id,
      label,
      description,
      defaultDuration,
    })
  );
}

// Register every built-in pixel VFX effect directly via PixoFX (.pxfx) assembly
for (const item of BUILTIN_PXFX_EFFECTS) {
  const compiled = compilePxfx(item.source, {
    resolvePreset: (presetId, opts) => createPixelVfx(presetId, opts),
  });
  const parsedPalette = parsePxfx(item.source).ast.palette;
  registerPixelVfx(item.id, {
    ...compiled,
    id: item.id,
    label: item.label || compiled.label,
    category: item.category || compiled.category,
    description: item.description || compiled.description,
    palette: parsedPalette,
    source: item.source,
  });
}

// Aliases so existing @vfx names (thunder, ice, heal, sparks, etc.) map to presets
const VFX_ALIASES = {
  thunder: 'lightning',
  volt: 'lightning',
  zap: 'lightning',
  ice: 'ice_nova',
  frost: 'ice_nova',
  freeze: 'ice_nova',
  heal: 'heal_aura',
  cure: 'heal_aura',
  sparks: 'impact',
  hit: 'impact',
  dash: 'dash_blink',
  blink: 'dash_blink',
  dark: 'void',
  shadow: 'void',
  meteor: 'meteor_rain',
  meteors: 'meteor_rain',
  holy: 'holy_beam',
  beam: 'holy_beam',
  summon: 'summon_circle',
  sigil: 'summon_circle',
  nova: 'supernova',
  omni_slash: 'dimension_slash',
  cross_slash: 'dimension_slash',
  storm: 'spirit_storm',
  water: 'splash',
  wave: 'shockwave',
  quake: 'ground_crack',
  rock: 'earth_spike',
  barrier: 'shield_aura',
  shield: 'shield_aura',
  portal: 'portal_ring',
  laser: 'laser_sweep',
  plasma: 'energy_arc',
  sparks_burst: 'sparkle',
  dust: 'smoke_plume',
  snowflake: 'snow',
};

/** Option keys an effect understands. Shared so editors and tooling can present the same palette / intensity / scale controls for every built-in effect. */
export const PIXEL_VFX_COMMON_OPTIONS = [
  { key: 'x', type: 'number', label: 'X' },
  { key: 'y', type: 'number', label: 'Y' },
  { key: 'z', type: 'number', label: 'Z' },
  { key: 'count', type: 'number', label: 'Particles', min: 4, max: 96 },
  { key: 'scale', type: 'number', label: 'Scale', min: 0.25, max: 4, step: 0.05 },
  { key: 'duration', type: 'number', label: 'Duration (s)', min: 0.1, max: 5, step: 0.05 },
  { key: 'intensity', type: 'number', label: 'Intensity', min: 0, max: 2, step: 0.05 },
  { key: 'loop', type: 'boolean', label: 'Loop' },
  { key: 'palette', type: 'palette', label: 'Palette' },
  { key: 'seed', type: 'number', label: 'Seed' },
];

/** Register a VFX definition object or instance-factory as a first-class effect. Accepts either: - an effect factory entry: `{ label, category, create(options) }` - a `.vfx.json`-style descriptor: `{ id, label, preset, overrides, ... }` which is compiled into a wrapped effect that forwards overrides to the underlying preset, enabling clone/customize workflows from data files. @param {string|object} idOrDef @param {object} [entry] @returns {string} The normalized effect id */
/**
 * Compiles and registers a PixoFX (`.pxfx`) assembly source string directly into the library.
 * @param {string} source
 * @param {string} [overrideId]
 * @returns {string}
 */
export function registerPxfxSource(source, overrideId = null, meta = null) {
  const compiled = compilePxfx(source, {
    resolvePreset: (presetId, opts) => createPixelVfx(presetId, opts),
  });
  const parsedPalette = parsePxfx(source).ast.palette;
  const id = String(overrideId || compiled.id || 'custom_pxfx').toLowerCase();
  registerPixelVfx(id, {
    ...compiled,
    ...(meta || {}),
    id,
    palette: meta?.palette || parsedPalette,
    source: String(source || ''),
  });
  return id;
}

export function registerVfxDefinition(idOrDef, entry = null) {
  let id = typeof idOrDef === 'string' ? idOrDef : idOrDef?.id;
  let def = typeof idOrDef === 'string' ? entry : idOrDef;
  if (!id || !def) throw new Error('registerVfxDefinition requires an id and a definition');
  if (!def.create && typeof def.pxfx === 'string') {
    return registerPxfxSource(def.pxfx, id, {
      label: def.label || def.name || id,
      description: def.description || '',
      category: def.category || 'custom',
    });
  }
  if (!def.create && (def.preset || def.base || def.extends)) {
    const baseId = String(def.preset || def.base || def.extends).toLowerCase();
    const overrides = def.overrides || def.options || {};
    const pxfxSource = buildPxfxFromDefinition({ ...def, id, base: baseId, overrides });
    const compiled = compilePxfx(pxfxSource, {
      resolvePreset: (presetId, opts) => createPixelVfx(presetId, opts),
    });
    const parsedPalette = parsePxfx(pxfxSource).ast.palette;
    const baseDuration =
      VFX_REGISTRY.get(VFX_ALIASES[baseId] || baseId)?.defaultDuration ??
      compiled.defaultDuration ??
      def.defaultDuration;
    def = {
      label: def.label || def.name || id,
      description: def.description || '',
      category: def.category || 'custom',
      defaultDuration: overrides.duration ?? baseDuration ?? 0.7,
      palette: overrides.palette || parsedPalette,
      source: pxfxSource,
      create(opts = {}) {
        const merged = { ...overrides, ...(opts || {}) };
        if (opts?.palette && overrides.palette && Array.isArray(overrides.palette)) {
          merged.palette = overrides.palette;
        }
        const fx = compiled.create(merged);
        fx.definitionId = String(id).toLowerCase();
        fx.baseKind = baseId;
        return fx;
      },
    };
  }
  registerPixelVfx(id, def);
  return String(id).toLowerCase();
}

/** Registers every `.vfx.json`-style descriptor in an array/object map. Invalid entries are skipped so a single bad file never breaks the whole library. @param {Array<object>|Record<string,object>} definitions @returns {string[]} ids that were registered */
export function registerVfxDefinitions(definitions) {
  const list = Array.isArray(definitions)
    ? definitions
    : Object.entries(definitions || {}).map(([key, value]) => ({ id: value?.id || key, ...value }));
  const ids = [];
  for (const def of list) {
    if (!def || typeof def !== 'object') continue;
    try {
      ids.push(registerVfxDefinition(def));
    } catch (err) {
      debugWarn(
        'PixelVfxLibrary',
        '[PixelVfxLibrary] Skipped invalid VFX definition:',
        def?.id,
        err?.message
      );
    }
  }
  return ids;
}

/** Returns the full descriptor (without the internal factory) for a given effect. @param {string} kind @returns {object|null} */
export function getPixelVfxInfo(kind) {
  const key = String(kind || '').toLowerCase();
  const resolved = VFX_ALIASES[key] || key;
  const entry = VFX_REGISTRY.get(resolved);
  if (!entry) return null;
  const info = { ...entry };
  delete info.create;
  return { ...info, resolvedId: resolved };
}

/** Lists effects filtered by category (or all when omitted) with full metadata, used by the editor's effect library browser and palette pickers. @param {*} [category] - Category. @returns {Array} */
export function listPixelVfxByCategory(category = null) {
  const all = listPixelVfx();
  if (!category || category === 'all') return all;
  return all.filter(fx => fx.category === category);
}

/** Lists pixel VFX categories. @returns {unknown} */
export function listPixelVfxCategories() {
  return Array.from(new Set(listPixelVfx().map(fx => fx.category))).sort();
}

/** Resolves pixel VFX ID. @param {string} kind - Kind. @returns {string} */
export function resolvePixelVfxId(kind) {
  const key = String(kind || 'fire').toLowerCase();
  return VFX_ALIASES[key] || key;
}

/** Checks whether pixel VFX. @param {string} kind - Kind. @returns {boolean} */
export function hasPixelVfx(kind) {
  return VFX_REGISTRY.has(resolvePixelVfxId(kind));
}

/** Creates pixel VFX. @param {string} kind - Kind. @param {Object} [options] - Options. @returns {unknown} */
export function createPixelVfx(kind, options = {}) {
  if (
    typeof kind === 'string' &&
    kind.includes('\n') &&
    /^\s*(?:;|\/\/|FX\s|NAME\s|PHASE\s|PALETTE\s)/im.test(kind)
  ) {
    const compiled = compilePxfx(kind, {
      resolvePreset: (presetId, opts) => createPixelVfx(presetId, opts),
    });
    return compiled.create(options);
  }
  const resolved = resolvePixelVfxId(kind);
  const entry =
    VFX_REGISTRY.get(resolved) ||
    VFX_REGISTRY.get(VFX_ALIASES[resolved]) ||
    VFX_REGISTRY.get('fire');
  return entry.create(options);
}

registerVfxTransitions(registerTransition);

export function listTransitionCategories() {
  return ['fade', 'wipe', 'dither', 'flash', 'shatter', 'glitch'];
}

/** Checks whether transition. @param {string} kind - Kind. @returns {boolean} */
export function hasTransition(kind) {
  const key = String(kind || '').toLowerCase();
  return TRANSITION_REGISTRY.has(key);
}

/** Creates transition. @param {string} kind - Kind. @param {Object} [options] - Options. @returns {unknown} */
export function createTransition(kind, options = {}) {
  const key = String(kind || 'bayer_fade').toLowerCase();
  const entry = TRANSITION_REGISTRY.get(key) || TRANSITION_REGISTRY.get('bayer_fade');
  return entry.create(options);
}

// Register the shipped "designed variant" definitions as native editable PixoFX (.pxfx) effects
registerVfxDefinitions(BUILTIN_VFX_DEFINITIONS);
