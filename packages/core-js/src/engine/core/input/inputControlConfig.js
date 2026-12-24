/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Control binding, manifest config application, and localStorage override
 * persistence helpers for InputManager.
 */

/**
 * Binds a key, mouse button, or gamepad input to an action in the active mode.
 * @param {import('./InputManager.js').default} manager - InputManager instance.
 * @param {string} action - Action name.
 * @param {string} inputType - Device key ('keyboard', 'mouse', 'gamepad').
 * @param {string|string[]} inputValue - Key or button value.
 */
export function bindAction(manager, action, inputType, inputValue) {
  if (!manager.mappings[manager.currentMode]) {
    manager.mappings[manager.currentMode] = { actions: {} };
  }
  if (!manager.mappings[manager.currentMode].actions[action]) {
    manager.mappings[manager.currentMode].actions[action] = {};
  }
  manager.mappings[manager.currentMode].actions[action][inputType] = inputValue;
  manager._mergedActionsCache.clear();
}

/**
 * Unbinds a device input from an action in the active mode.
 * @param {import('./InputManager.js').default} manager - InputManager instance.
 * @param {string} action - Action name.
 * @param {string} inputType - Device key to remove.
 */
export function unbindAction(manager, action, inputType) {
  if (manager.mappings[manager.currentMode]?.actions?.[action]) {
    delete manager.mappings[manager.currentMode].actions[action][inputType];
    manager._mergedActionsCache.clear();
  }
}

/**
 * Applies a structured controls configuration (`manifest.controls` or player overrides).
 * @param {import('./InputManager.js').default} manager - InputManager instance.
 * @param {object} config - Controls configuration object.
 * @param {{ asManifestDefaults?: boolean }} [opts] - Options object.
 */
export function loadControlConfig(manager, config, opts = {}) {
  if (!config || typeof config !== 'object') return;
  if (opts.asManifestDefaults) {
    manager._manifestControls = config;
  }
  manager.gamepad?.configure?.({
    movementMode: config.movementMode ?? config.gamepad?.movementMode,
    deadzone: config.deadzone ?? config.gamepad?.deadzone,
    rightStickCamera: config.rightStickCamera ?? config.gamepad?.rightStickCamera,
  });
  const targetMode = manager.mappings['default'] || (manager.mappings['default'] = { actions: {} });
  const applyDevice = (device, map) => {
    if (!map || typeof map !== 'object') return;
    for (const [action, val] of Object.entries(map)) {
      if (action === 'movementMode' || action === 'deadzone' || action === 'rightStickCamera') {
        continue;
      }
      if (val === undefined || val === null || val === '') continue;
      if (!targetMode.actions[action]) targetMode.actions[action] = {};
      targetMode.actions[action][device] = val;
    }
  };
  applyDevice('keyboard', config.keyboard);
  applyDevice('gamepad', config.gamepad);
  manager._mergedActionsCache.clear();
}

/**
 * Returns the effective control configuration for Console & Studio UIs.
 * @param {import('./InputManager.js').default} manager - InputManager instance.
 * @returns {{ keyboard: object, gamepad: object, movementMode: string, deadzone: number, rightStickCamera: boolean, connectedGamepads: Array }}
 */
export function getControlConfig(manager) {
  const actions = manager._getMergedActions(manager.currentMode);
  const keyboard = {};
  const gamepad = {};
  for (const [action, mapping] of Object.entries(actions)) {
    if (!mapping) continue;
    if (mapping.keyboard !== undefined) keyboard[action] = mapping.keyboard;
    if (mapping.gamepad !== undefined) gamepad[action] = mapping.gamepad;
  }
  return {
    keyboard,
    gamepad,
    movementMode: manager.gamepad?.movementMode || 'both',
    deadzone: manager.gamepad?.deadzone ?? 0.22,
    rightStickCamera: manager.gamepad?.rightStickCamera !== false,
    connectedGamepads: manager.gamepad?.getConnectedGamepads?.() || [],
  };
}

/**
 * Persists player control overrides to localStorage.
 * @param {import('./InputManager.js').default} manager - InputManager instance.
 * @param {string} [gameKey='global'] - Storage scope key.
 * @param {object|null} [overrideConfig=null] - Explicit override config, or current effective config.
 */
export function savePlayerControlOverrides(manager, gameKey = 'global', overrideConfig = null) {
  const payload = overrideConfig || getControlConfig(manager);
  loadControlConfig(manager, payload);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        `pixospritz_controls:${gameKey}`,
        JSON.stringify({
          keyboard: payload.keyboard || {},
          gamepad: payload.gamepad || {},
          movementMode: payload.movementMode || 'both',
          deadzone: payload.deadzone ?? 0.22,
          rightStickCamera: payload.rightStickCamera !== false,
        })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Loads persisted player control overrides from localStorage if present.
 * @param {import('./InputManager.js').default} manager - InputManager instance.
 * @param {string} [gameKey='global'] - Storage scope key.
 * @returns {object|null} Parsed overrides or null.
 */
export function loadPlayerControlOverrides(manager, gameKey = 'global') {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`pixospritz_controls:${gameKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      loadControlConfig(manager, parsed);
      return parsed;
    }
  } catch {
    // Ignore malformed storage
  }
  return null;
}

/**
 * Resets player control overrides back to engine + manifest defaults.
 * @param {import('./InputManager.js').default} manager - InputManager instance.
 * @param {string} [gameKey='global'] - Storage scope key.
 */
export function resetControlOverrides(manager, gameKey = 'global') {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`pixospritz_controls:${gameKey}`);
    }
  } catch {
    // Ignore storage errors
  }
  manager.gamepad?.configure?.({ movementMode: 'both', deadzone: 0.22, rightStickCamera: true });
  const savedManifest = manager._manifestControls;
  const activeMode = manager.currentMode;
  manager.init();
  if (savedManifest) {
    loadControlConfig(manager, savedManifest, { asManifestDefaults: true });
  }
  manager.currentMode = activeMode;
  manager._mergedActionsCache.clear();
}
