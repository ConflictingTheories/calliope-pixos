/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Debug Logger - Centralized logging utility for the core engine & Studio editor
 *
 * Usage:
 *   import { debug, debugWarn, debugError } from './debugLogger.js';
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
    return /** @type {any} */ (window).PIXOS_DEBUG === true || storageEnabled || queryEnabled;
  }
  return typeof process !== 'undefined' && process.env && process.env.NODE_ENV === 'development';
};

export const LOG_LEVELS = Object.freeze({
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
});

const resolveCompileTimeLevel = () => {
  if (typeof process !== 'undefined' && process.env) {
    const envLevel = String(process.env.PIXOS_LOG_LEVEL || '').toLowerCase();
    if (envLevel in LOG_LEVELS) return LOG_LEVELS[envLevel];
    if (process.env.NODE_ENV === 'production') return LOG_LEVELS.error;
  }
  return isDebugMode() ? LOG_LEVELS.debug : LOG_LEVELS.warn;
};

// Cache the debug state & log level so production frames skip formatting/allocations
let _debugEnabled = isDebugMode();
let _logLevel = resolveCompileTimeLevel();

/**
 * Set runtime log level ('silent' | 'error' | 'warn' | 'info' | 'debug' or numeric 0..4).
 * @param {string|number} level
 */
export function setLogLevel(level) {
  if (typeof level === 'number' && level >= 0 && level <= 4) {
    _logLevel = level;
  } else if (typeof level === 'string' && level.toLowerCase() in LOG_LEVELS) {
    _logLevel = LOG_LEVELS[level.toLowerCase()];
  }
  _debugEnabled = _logLevel >= LOG_LEVELS.debug;
}

/**
 * Get current numeric log level (0=silent .. 4=debug).
 * @returns {number}
 */
export function getLogLevel() {
  return _logLevel;
}

/**
 * Fast-path gate check so hot loops can skip string allocation entirely.
 * @param {'silent'|'error'|'warn'|'info'|'debug'|number} level
 * @returns {boolean}
 */
export function isLevelEnabled(level) {
  const numeric = typeof level === 'number' ? level : (LOG_LEVELS[level] ?? LOG_LEVELS.debug);
  return _logLevel >= numeric || listeners.length > 0;
}

/**
 * Enable/disable debug logging at runtime
 * @param {boolean} enabled
 */
export function setDebugEnabled(enabled) {
  _debugEnabled = enabled;
  _logLevel = enabled ? LOG_LEVELS.debug : LOG_LEVELS.warn;
  if (typeof window !== 'undefined') {
    /** @type {any} */ (window).PIXOS_DEBUG = enabled;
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
  return _debugEnabled || _logLevel >= LOG_LEVELS.debug;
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
 * Notifies listeners of log events.
 * @param {string|number} level - Level.
 * @param {*} component - Component.
 * @param {any[]} args - Args.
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
function emitConsole(fn, component, args) {
  if (typeof args[0] === 'string' && args[0].startsWith('[')) {
    fn(...args);
  } else {
    fn(`[${component}]`, ...args);
  }
}

export function debug(component, ...args) {
  if (_logLevel >= LOG_LEVELS.debug) {
    emitConsole(console.log, component, args);
  }
  if (listeners.length > 0) notifyListeners('debug', component, args);
}

/**
 * Log a warning with component prefix
 * @param {string} component - Component name (e.g., 'Zone', 'Sprite')
 * @param  {...any} args - Log arguments
 */
export function debugWarn(component, ...args) {
  if (_logLevel >= LOG_LEVELS.warn) {
    emitConsole(console.warn, component, args);
  }
  if (listeners.length > 0) notifyListeners('warn', component, args);
}

/**
 * Log an error (gated by log level >= error)
 * @param {string} component - Component name (e.g., 'Zone', 'Sprite')
 * @param  {...any} args - Log arguments
 */
export function debugError(component, ...args) {
  if (_logLevel >= LOG_LEVELS.error) {
    emitConsole(console.error, component, args);
  }
  if (listeners.length > 0) notifyListeners('error', component, args);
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
    emitConsole(console.info, component, ['Data:']);
    console.table(data);
  }
}

// Expose to window for runtime debugging
if (typeof window !== 'undefined') {
  const api = {
    enable: () => setDebugEnabled(true),
    disable: () => setDebugEnabled(false),
    isEnabled: isDebugEnabled,
    setLogLevel,
    getLogLevel,
    LOG_LEVELS,
  };
  /** @type {any} */ (window).pixosDebug = api;
  /** @type {any} */ (window).pixospritzDebug = api;
}

export default {
  LOG_LEVELS,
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
  setLogLevel,
  getLogLevel,
  isLevelEnabled,
  addLogListener,
  removeLogListener,
};
