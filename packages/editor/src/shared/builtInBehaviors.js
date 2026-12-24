/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Canonical declarative entity behaviors & hook registries shared across
 * Studio Map Editor (`MapEntityInspector`, `mapWebGLRenderer`) and
 * `BehaviorEditor`, aligned with `core-js`'s `SpriteMotion` / entity runtime.
 */

export const BUILT_IN_BEHAVIORS = Object.freeze([
  {
    id: 'wander',
    label: 'Wander',
    iconKey: 'wander',
    description: 'NPC moves randomly within a radius',
    defaults: { radius: 3, speed: 1 },
    params: [
      { key: 'radius', label: 'Radius', type: 'number', default: 3, min: 1, max: 10 },
      { key: 'speed', label: 'Speed', type: 'number', default: 1, min: 0.1, max: 5, step: 0.1 },
    ],
  },
  {
    id: 'patrol',
    label: 'Patrol',
    iconKey: 'patrol',
    description: 'NPC walks back and forth along a patrol span',
    defaults: { radius: 4, speed: 1.2 },
    params: [
      { key: 'radius', label: 'Patrol Span', type: 'number', default: 4, min: 1, max: 16 },
      { key: 'speed', label: 'Speed', type: 'number', default: 1.2, min: 0.1, max: 5, step: 0.1 },
    ],
  },
  {
    id: 'dialog',
    label: 'Dialog',
    iconKey: 'dialog',
    description: 'Talk with greeting and options',
    defaults: { greeting: 'Hello!' },
    params: [{ key: 'greeting', label: 'Greeting', type: 'text', default: 'Hello!' }],
  },
  {
    id: 'chest',
    label: 'Chest',
    iconKey: 'chest',
    description: 'Openable container with items',
    defaults: { items: [], locked: false },
    params: [
      { key: 'items', label: 'Items (comma-separated)', type: 'text', default: '' },
      { key: 'locked', label: 'Locked', type: 'checkbox', default: false },
    ],
  },
  {
    id: 'trigger',
    label: 'Trigger',
    iconKey: 'trigger',
    description: 'Fires when player enters area',
    defaults: { once: true, radius: 1 },
    params: [
      { key: 'once', label: 'Fire once', type: 'checkbox', default: true },
      { key: 'radius', label: 'Radius', type: 'number', default: 1, min: 1, max: 5 },
    ],
  },
  {
    id: 'door',
    label: 'Door',
    iconKey: 'door',
    description: 'Open/close, optionally linked to portal',
    defaults: { portalId: '' },
    params: [{ key: 'portalId', label: 'Linked Portal ID', type: 'text', default: '' }],
  },
]);

export const SCRIPT_HOOKS = Object.freeze(['onInteract', 'onEnter', 'onExit', 'onUpdate']);
export const VFX_HOOKS = Object.freeze(['onInteract', 'onEnter', 'onExit', 'ambient']);
