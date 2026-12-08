/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import PixoScriptLibrary from '@Engine/scripting/PixoScriptLibrary.js';
import * as pixoscript from 'pixoscript';

export default class PixoScriptInterpreter {
  constructor(engine) {
    this.engine = engine;
    this.pixoscript = pixoscript;
    this.pixosLib = new PixoScriptLibrary(this.pixoscript);
    this.scope = {};
    this.env = null;
    this.library = null;
    // Cache for loaded scripts (simulated filesystem)
    this._scriptCache = new Map();
  }

  setScope = scope => {
    this.scope = scope;
  };

  getScope = () => {
    return this.scope;
  };

  /**
   * Register (or hot-update) a script in the virtual filesystem for require() support.
   * Automatically invalidates `package.loaded` so Studio playtests pick up edits immediately.
   * @param {string} path - Virtual path like "mymodule" or "lib/utils"
   * @param {string} content - The script content
   */
  registerScript = (path, content) => {
    const normalized = String(path || '')
      .replace(/^\.\//, '')
      .replace(/\.pxs$/, '');
    this._scriptCache.set(normalized, content);
    this._scriptCache.set(`${normalized}.pxs`, content);
    if (this.env?.invalidateModule) {
      this.env.invalidateModule(normalized);
    }
  };

  /**
   * Invalidate a cached module in `package.loaded` so the next `require()` reloads it.
   * @param {string} path
   * @returns {boolean}
   */
  invalidateModule = path => {
    if (!this.env?.invalidateModule) return false;
    return this.env.invalidateModule(path);
  };

  /**
   * Clear all user-loaded modules from `package.loaded` (preserving built-in stdlibs and `pixos`).
   */
  clearModuleCache = () => {
    this.env?.clearModuleCache?.();
  };

  createEnv = () => {
    // Create config with virtual filesystem handlers
    const config = {
      PIXOSCRIPT_PATH: './?.pxs;./?/init.pxs',
      LUA_PATH: './?.pxs;./?/init.pxs',
      fileExists: path => {
        const normalizedPath = path.replace(/^\.\//, '');
        return this._scriptCache.has(normalizedPath);
      },
      loadFile: path => {
        const normalizedPath = path.replace(/^\.\//, '');
        const content = this._scriptCache.get(normalizedPath);
        if (!content) {
          throw new Error(`Script not found: ${path}`);
        }
        return content;
      },
    };

    this.env = this.pixoscript.createEnv(config);
    return this.env;
  };

  initLibrary = () => {
    if (!this.env) this.createEnv();
    this.library = this.pixosLib.getLibrary(this.engine, this.scope);
    this.env.loadLib('pixos', this.library);
  };

  /**
   * Executes a PixoScript chunk. Automatically uses async coroutine-yielding mode
   * for scripts that call yielding APIs (`wait`, `move_to`, `play_cutscene`,
   * `show_choice`, `transition_zone`, etc.) so creators can write linear scripts
   * without `pixos.sync`, while keeping 60Hz `register_mode` hooks zero-overhead
   * and synchronous. Pass `{ async: true }` or `{ sync: true }` to override.
   * @param {string} script
   * @param {{ sync?: boolean, async?: boolean }} [opts]
   */
  run = async (script, opts = {}) => {
    if (!this.env) this.createEnv();
    if (!this.library) this.initLibrary();
    const hasYieldingCall =
      /\bpixos\.(wait|delay|move_to|play_cutscene|play_pxc_cutscene|play_pxc_script|show_choice|show_message|show_dialogue|transition_zone|run_cutscene|run_transition|focus_camera|pan_camera|sprite_dialogue|ui\.menu)\b/.test(
        script
      );
    const isModeRegistrar = /\bpixos\.register_mode\b/.test(script);
    const useAsync =
      opts.async === true || (opts.sync !== true && hasYieldingCall && !isModeRegistrar);
    try {
      if (useAsync && typeof this.env.parseAsync === 'function') {
        return await this.env.parseAsync(script).exec();
      }
      return await this.env.parse(script).exec();
    } catch (e) {
      console.error('[PixoScript] Runtime Error:', e.message);

      // Attempt to extract line number from typical Lua error format: [string "..."]:line: message
      const match = e.message && typeof e.message === 'string' ? e.message.match(/:(\d+):/) : null;
      if (match) {
        const lineNum = parseInt(match[1]);
        const lines = script.split('\n');
        console.error(`Error at line ${lineNum}:`);

        // Print context (previous line, error line, next line)
        const start = Math.max(0, lineNum - 2);
        const end = Math.min(lines.length, lineNum + 1);

        for (let i = start; i < end; i++) {
          const marker = i === lineNum - 1 ? '> ' : '  ';
          console.error(`${marker}${i + 1}: ${lines[i]}`);
        }
      }
      throw e;
    }
  };
}
