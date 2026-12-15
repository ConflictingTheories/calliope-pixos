/**
 * ---------------------------------------------------------------
 *                 PixoSpritz – Debug Logger
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 *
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
} from '../../../core-js/src/engine/utils/debug-logger.js';
