/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Canonical SpritzCut 2.0 (.pxc) Directive Registry.
 * Single source of truth shared across `packages/core-js` (`PxcParser` / `PxcPlayer`),
 * `packages/editor` (`cutscene-tool`), `packages/specs` validators, and docs.
 */

export const SPRITZCUT_SPEC_VERSION = '2.0.0';

/**
 * Canonical directive metadata keyed by lowercase directive name (without leading `@`).
 * @type {Readonly<Record<string, { category: string, eventType: string, aliasOf?: string, pocketSupported?: boolean }>>}
 */
export const SPRITZCUT_DIRECTIVES = Object.freeze({
  // Staging & Scene
  mode: Object.freeze({ category: 'staging', eventType: 'mode', pocketSupported: true }),
  backdrop: Object.freeze({ category: 'staging', eventType: 'backdrop', pocketSupported: true }),
  zone: Object.freeze({ category: 'staging', eventType: 'zone', pocketSupported: true }),
  live3d: Object.freeze({ category: 'staging', eventType: 'live3d', pocketSupported: false }),
  stagemode: Object.freeze({ category: 'staging', eventType: 'stagemode', pocketSupported: false }),
  sprite: Object.freeze({ category: 'staging', eventType: 'sprite', pocketSupported: true }),
  action: Object.freeze({ category: 'staging', eventType: 'action', pocketSupported: true }),

  // Characters, Dialogue & Portraits
  char: Object.freeze({ category: 'dialogue', eventType: 'char', pocketSupported: true }),
  speaker: Object.freeze({ category: 'dialogue', eventType: 'speaker', pocketSupported: true }),
  portrait: Object.freeze({ category: 'dialogue', eventType: 'portrait', pocketSupported: true }),
  cutin: Object.freeze({ category: 'dialogue', eventType: 'dialogue', pocketSupported: true }),
  emotion: Object.freeze({ category: 'dialogue', eventType: 'emotion', pocketSupported: true }),
  text: Object.freeze({ category: 'dialogue', eventType: 'text', pocketSupported: true }),
  bubble: Object.freeze({ category: 'dialogue', eventType: 'bubble', pocketSupported: true }),
  subtitle: Object.freeze({ category: 'dialogue', eventType: 'subtitle', pocketSupported: true }),
  voice: Object.freeze({ category: 'dialogue', eventType: 'voice', pocketSupported: false }),

  // Camera & Transitions
  camera: Object.freeze({ category: 'camera', eventType: 'camera', pocketSupported: true }),
  transition: Object.freeze({ category: 'camera', eventType: 'transition', pocketSupported: true }),
  flash: Object.freeze({
    category: 'camera',
    eventType: 'effect',
    aliasOf: 'effect',
    pocketSupported: true,
  }),

  // Audio
  audio: Object.freeze({ category: 'audio', eventType: 'audio', pocketSupported: true }),
  music: Object.freeze({ category: 'audio', eventType: 'audio', pocketSupported: true }),
  bgm: Object.freeze({
    category: 'audio',
    eventType: 'audio',
    aliasOf: 'music',
    pocketSupported: true,
  }),
  sfx: Object.freeze({ category: 'audio', eventType: 'audio', pocketSupported: true }),

  // VFX, Combat & Post-FX
  vfx: Object.freeze({ category: 'vfx', eventType: 'vfx', pocketSupported: false }),
  damage: Object.freeze({ category: 'vfx', eventType: 'damage', pocketSupported: true }),
  hitstop: Object.freeze({ category: 'vfx', eventType: 'hitstop', pocketSupported: true }),
  timescale: Object.freeze({ category: 'vfx', eventType: 'timescale', pocketSupported: false }),
  effect: Object.freeze({ category: 'atmosphere', eventType: 'effect', pocketSupported: false }),
  shader: Object.freeze({
    category: 'atmosphere',
    eventType: 'effect',
    aliasOf: 'effect',
    pocketSupported: false,
  }),
  atmosphere: Object.freeze({
    category: 'atmosphere',
    eventType: 'atmosphere',
    pocketSupported: false,
  }),
  fog: Object.freeze({ category: 'atmosphere', eventType: 'fog', pocketSupported: false }),
  bloom: Object.freeze({ category: 'atmosphere', eventType: 'bloom', pocketSupported: false }),
  focal: Object.freeze({ category: 'atmosphere', eventType: 'focal', pocketSupported: false }),
  skybox: Object.freeze({ category: 'atmosphere', eventType: 'skybox', pocketSupported: false }),
  light: Object.freeze({ category: 'atmosphere', eventType: 'light', pocketSupported: false }),

  // Flow Control, State & Hooks
  label: Object.freeze({ category: 'flow', eventType: 'label', pocketSupported: true }),
  goto: Object.freeze({ category: 'flow', eventType: 'goto', pocketSupported: true }),
  jump: Object.freeze({
    category: 'flow',
    eventType: 'goto',
    aliasOf: 'goto',
    pocketSupported: true,
  }),
  branch: Object.freeze({ category: 'flow', eventType: 'branch', pocketSupported: true }),
  choice: Object.freeze({ category: 'flow', eventType: 'choice', pocketSupported: true }),
  if: Object.freeze({ category: 'flow', eventType: 'control', pocketSupported: true }),
  else: Object.freeze({ category: 'flow', eventType: 'control', pocketSupported: true }),
  endif: Object.freeze({ category: 'flow', eventType: 'control', pocketSupported: true }),
  sync: Object.freeze({ category: 'flow', eventType: 'control', pocketSupported: true }),
  parallel: Object.freeze({ category: 'flow', eventType: 'control', pocketSupported: true }),
  endparallel: Object.freeze({ category: 'flow', eventType: 'control', pocketSupported: true }),
  wait: Object.freeze({ category: 'flow', eventType: 'wait', pocketSupported: true }),
  set: Object.freeze({ category: 'flow', eventType: 'set', pocketSupported: true }),
  do: Object.freeze({ category: 'flow', eventType: 'hook', pocketSupported: true }),
  script: Object.freeze({ category: 'flow', eventType: 'hook', pocketSupported: true }),
  end: Object.freeze({ category: 'flow', eventType: 'end', pocketSupported: true }),
});

/**
 * Sorted list of all valid SpritzCut 2.0 directive names (without `@`).
 * @type {readonly string[]}
 */
export const SPRITZCUT_DIRECTIVE_NAMES = Object.freeze(Object.keys(SPRITZCUT_DIRECTIVES).sort());

/**
 * Returns true if `name` (with or without leading `@`) is a canonical SpritzCut 2.0 directive.
 * @param {string} name
 * @returns {boolean}
 */
export function isKnownSpritzCutDirective(name) {
  const key = String(name || '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
  return Object.prototype.hasOwnProperty.call(SPRITZCUT_DIRECTIVES, key);
}
