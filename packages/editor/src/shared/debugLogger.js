/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Debug Logger
 * Re-exports the canonical centralized debug logger from
 * `pixospritz-core` so editor and engine share a single
 * toggleable logging utility and listener bus.
 */

export {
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
  default,
} from 'pixospritz-core/engine/utils/debugLogger.js';
