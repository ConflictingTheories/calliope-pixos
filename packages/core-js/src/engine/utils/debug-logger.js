/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * Debug Logger - Centralized logging utility for the core engine & Studio editor
 *
 * Usage:
 *   import { debug, debugWarn, debugError } from '../utils/debug-logger.js';
 *   debug('ZoneLoader', 'Loading zone:', zoneName);
 *   debugWarn('Sprite', 'Missing texture:', texturePath);
 *   debugError('Engine', 'Critical failure:', error);
 */

/* eslint-disable no-console */

/**
 * Check for debug mode via global variable, localStorage, URL query, or environment.
 * @returns {boolean}
 */
const isDebugMode = () => {
  if (typeof window !== 'undefined') {
    const storageEnabled =
      typeof localStorage !== 'undefined' &&
      (localStorage.getItem('pixos_debug') === 'true' ||
        localStorage.getItem('pixospritz_debug') === 'true');
    const queryEnabled =
      typeof window.location?.search === 'string' &&
      new URLSearchParams(window.location.search).has('debug');
    return window.PIXOS_DEBUG === true || storageEnabled || queryEnabled;
  }
  return typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'development';
};

// Cache the debug state
let _debugEnabled = isDebugMode();

/**
 * Enable/disable debug logging at runtime
 * @param {boolean} enabled
 */
export function setDebugEnabled(enabled) {
  _debugEnabled = enabled;
  if (typeof window !== 'undefined') {
    window.PIXOS_DEBUG = enabled;
    if (typeof localStorage !== 'undefined') {
      if (enabled) {
        localStorage.setItem('pixos_debug', 'true');
        localStorage.setItem('pixospritz_debug', 'true');
      } else {
        localStorage.removeItem('pixos_debug');
        localStorage.removeItem('pixospritz_debug');
      }
    }
  }
}

/**
 * Check if debug mode is enabled
 * @returns {boolean}
 */
export function isDebugEnabled() {
  return _debugEnabled;
}

// Listeners for log events (e.g. for Editor Console)
const listeners = [];

/**
 * Add a log listener
 * @param {function} callback
 */
export function addLogListener(callback) {
  if (!listeners.includes(callback)) {
    listeners.push(callback);
  }
}

/**
 * Remove a log listener
 * @param {function} callback
 */
export function removeLogListener(callback) {
  const idx = listeners.indexOf(callback);
  if (idx >= 0) {
    listeners.splice(idx, 1);
  }
}

/**
 * Handles safe format arg.
 * @param {Node} value - Value.
 * @returns {string}
 */
function safeFormatArg(value) {
  if (value === null || value === undefined || typeof value !== 'object') {
    return String(value);
  }
  if (value instanceof Error) {
    return value.stack || value.message || String(value);
  }
  if (typeof Node !== 'undefined' && value instanceof Node) {
    return `[${value.nodeName || 'Node'}]`;
  }
  const seen = new WeakSet();
  try {
    return JSON.stringify(value, (_key, val) => {
      if (typeof val === 'bigint') return String(val);
      if (typeof val === 'function') return `[Function ${val.name || 'anonymous'}]`;
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        if (typeof Node !== 'undefined' && val instanceof Node) {
          return `[${val.nodeName || 'Node'}]`;
        }
        seen.add(val);
      }
      return val;
    });
  } catch (_err) {
    return Object.prototype.toString.call(value);
  }
}

/**
 * Handles notify listeners.
 * @param {number} level - Level.
 * @param {*} component - Component.
 * @param {{ map?: any }} args - Args.
 */
function notifyListeners(level, component, args) {
  if (listeners.length > 0) {
    const message = {
      level,
      component,
      args,
      timestamp: Date.now(),
      text: args.map(safeFormatArg).join(' '),
    };
    listeners.forEach(fn => {
      try {
        fn(message);
      } catch (_err) {
        // Keep engine logging non-fatal when UI listeners fail
      }
    });
  }
}

/**
 * Log a debug message with component prefix
 * @param {string} component - Component name (e.g., 'Zone', 'Sprite')
 * @param  {...any} args - Log arguments
 */
export function debug(component, ...args) {
  if (_debugEnabled) {
    console.log(`[${component}]`, ...args);
  }
  notifyListeners('debug', component, args);
}

/**
 * Log a warning with component prefix
 * @param {string} component - Component name (e.g., 'Zone', 'Sprite')
 * @param  {...any} args - Log arguments
 */
export function debugWarn(component, ...args) {
  if (_debugEnabled) {
    console.warn(`[${component}]`, ...args);
  }
  notifyListeners('warn', component, args);
}

/**
 * Log an error (always shown, regardless of debug mode)
 * @param {string} component - Component name (e.g., 'Zone', 'Sprite')
 * @param  {...any} args - Log arguments
 */
export function debugError(component, ...args) {
  console.error(`[${component}]`, ...args);
  notifyListeners('error', component, args);
}

/**
 * Start a collapsed console group
 * @param {string} component - Component name
 * @param {string} label - Group label
 */
export function debugGroup(component, label) {
  if (_debugEnabled) {
    console.groupCollapsed(`[${component}] ${label}`);
  }
}

/**
 * End a console group
 */
export function debugGroupEnd() {
  if (_debugEnabled) {
    console.groupEnd();
  }
}

/**
 * Start a labeled performance timer
 * @param {string} component - Component name
 * @param {string} label - Timer label
 */
export function debugTime(component, label) {
  if (_debugEnabled) {
    console.time(`[${component}] ${label}`);
  }
}

/**
 * End a labeled performance timer and log duration
 * @param {string} component - Component name
 * @param {string} label - Timer label
 */
export function debugTimeEnd(component, label) {
  if (_debugEnabled) {
    console.timeEnd(`[${component}] ${label}`);
  }
}

/**
 * Log structured tabular data
 * @param {string} component - Component name
 * @param {any} data - Tabular data
 */
export function debugTable(component, data) {
  if (_debugEnabled) {
    console.log(`[${component}] Data:`);
    console.table(data);
  }
}

// Expose to window for runtime debugging
if (typeof window !== 'undefined') {
  const api = {
    enable: () => setDebugEnabled(true),
    disable: () => setDebugEnabled(false),
    isEnabled: isDebugEnabled,
  };
  window.pixosDebug = api;
  window.pixospritzDebug = api;
}

export default {
  debug,
  debugWarn,
  debugError,
  debugGroup,
  debugGroupEnd,
  debugTime,
  debugTimeEnd,
  debugTable,
  setDebugEnabled,
  isDebugEnabled,
  addLogListener,
  removeLogListener,
};
