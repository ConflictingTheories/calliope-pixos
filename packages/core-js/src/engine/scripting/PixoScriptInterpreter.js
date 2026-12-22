/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import PixoScriptLibrary from '@Engine/scripting/PixoScriptLibrary.js';
import ScriptBoundary, {
  resolvePolicy,
  SANDBOX_BUDGETS,
} from '@Engine/scripting/ScriptBoundary.js';
import { createApiAdapter, FORBIDDEN_PATTERNS } from '@Engine/scripting/scriptApi.js';
import * as pixoscript from 'pixoscript';
import { debugError } from '../utils/debugLogger.js';

// Host-escape patterns that must never execute even in in-process virtual-FS mode
// (excludes PixoScript's own virtual-FS `require('module')` when virtual scripts are registered).
const IN_PROCESS_FORBIDDEN_PATTERNS = FORBIDDEN_PATTERNS.filter(
  re => String(re) !== String(/\brequire\s*\(/)
);

/**
 * @param {string} source - Source.
 * @returns {{ ok: boolean, hits: Array<any> }}
 */
function scanHostEscapePatterns(source) {
  const hits = [];
  for (const re of IN_PROCESS_FORBIDDEN_PATTERNS) {
    if (re.test(source)) hits.push(String(re));
  }
  return { ok: hits.length === 0, hits };
}

/**
 * PixoScriptInterpreter class.
 */
export default class PixoScriptInterpreter {
  /**
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine) {
    this.engine = engine;
    this.pixoscript = pixoscript;
    this.pixosLib = new PixoScriptLibrary(this.pixoscript, PixoScriptInterpreter);
    this.scope = {};
    this.env = null;
    this.library = null;
    // Cache for loaded scripts (simulated filesystem)
    this._scriptCache = new Map();
    // Sandbox & capability policy state (CORE-01, §5)
    this.policy =
      engine?.scriptPolicy ||
      resolvePolicy(engine?.spritz?.manifest?.capabilities || [], engine?.hostGrants || {});
    this.hostHandlers = engine?.scriptHostHandlers || {};
    this.timeoutMs = SANDBOX_BUDGETS.timeoutMs;
    this.maxCallDepth = 256;
    this.maxIterations = 500_000;
    this.scriptBoundary = engine?.scriptBoundary || null;
  }

  /**
   * Configure capability policy and optional ScriptBoundary for this interpreter.
   * @param {string[]} declaredCapabilities
   * @param {object} [hostGrants]
   * @param {object} [options]
   */
  configurePolicy = (declaredCapabilities = [], hostGrants = {}, options = {}) => {
    this.policy = resolvePolicy(declaredCapabilities, hostGrants);
    if (options.hostHandlers) this.hostHandlers = options.hostHandlers;
    if (typeof options.timeoutMs === 'number' && options.timeoutMs > 0) {
      this.timeoutMs = options.timeoutMs;
    }
    if (typeof options.maxCallDepth === 'number' && options.maxCallDepth > 0) {
      this.maxCallDepth = Math.floor(options.maxCallDepth);
    }
    if (typeof options.maxIterations === 'number' && options.maxIterations > 0) {
      this.maxIterations = Math.floor(options.maxIterations);
    }
    if (options.scriptBoundary) {
      this.scriptBoundary = options.scriptBoundary;
    }
    if (this.env) {
      this._applyCapabilityPolicy(this.env);
    }
    return this.policy;
  };

  _applyCapabilityPolicy = env => {
    if (!env) return;
    const declared = this.policy?.granted || [];
    const TableCtor = this.pixoscript?.Table;
    if (typeof TableCtor === 'function') {
      // Apply default-deny to non-granted Lua stdlibs while keeping virtual-FS package/require intact.
      const savedPackage = env._G?.get?.('package');
      createApiAdapter(env, TableCtor, declared, this.hostHandlers);
      if (savedPackage !== undefined && typeof env.loadLib === 'function') {
        try {
          env.loadLib('package', savedPackage);
        } catch {
          /* best effort */
        }
      }
    }
  };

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
    // Refresh policy from engine if manifest was loaded after construction
    if (this.engine?.scriptPolicy) {
      this.policy = this.engine.scriptPolicy;
    } else if (this.engine?.spritz?.manifest?.capabilities) {
      this.policy = resolvePolicy(
        this.engine.spritz.manifest.capabilities,
        this.engine.hostGrants || {}
      );
    }

    // Create config with virtual filesystem handlers & main-thread execution guards
    const config = {
      sandbox: true,
      maxIterations: this.maxIterations,
      maxCallDepth: this.maxCallDepth,
      maxExecutionMs: this.timeoutMs,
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
    this._applyCapabilityPolicy(this.env);
    return this.env;
  };

  initLibrary = () => {
    if (!this.env) this.createEnv();
    this.library = this.pixosLib.getLibrary(this.engine, this.scope);
    this.env.loadLib('pixos', this.library);
  };

  /**
   * Execute a standalone script inside the Web Worker ScriptBoundary (§5).
   * Used when a script does not require live synchronous `pixos.*` host bindings
   * or when explicitly invoked with `{ sandbox: true }`.
   * @param {string} script
   * @param {{ capabilities?: string[], timeoutMs?: number }} [opts]
   */
  runSandboxed = async (script, opts = {}) => {
    let boundary = this.scriptBoundary || this.engine?.scriptBoundary || null;
    let ephemeral = false;
    if (!boundary && typeof Worker !== 'undefined') {
      boundary = new ScriptBoundary({
        createWorker: () =>
          new Worker(new URL('./scriptWorker.js', import.meta.url), { type: 'module' }),
        timeoutMs: opts.timeoutMs ?? this.timeoutMs,
        hostHandlers: this.hostHandlers,
      });
      ephemeral = true;
    }
    if (!boundary) {
      throw new Error('[PixoScript] ScriptBoundary worker is unavailable in this environment');
    }
    try {
      const capabilities = Array.isArray(opts.capabilities)
        ? opts.capabilities
        : this.policy?.granted || [];
      const res = await boundary.execute({ script, capabilities });
      if (!res.ok) {
        const err = new Error(res.message || `Sandboxed script failed (${res.code || 'error'})`);
        err.code = res.code || 'sandbox-error';
        throw err;
      }
      return res.value;
    } finally {
      if (ephemeral) {
        await boundary.dispose();
      }
    }
  };

  /**
   * Executes a PixoScript chunk. Automatically enforces the §5 capability policy,
   * forbidden-pattern screening, and delegates pure/explicitly sandboxed scripts
   * to `ScriptBoundary` when available. Uses async coroutine-yielding mode for
   * scripts that call yielding APIs (`wait`, `move_to`, `play_cutscene`, etc.).
   * @param {string} script
   * @param {{ sync?: boolean, async?: boolean, sandbox?: boolean, capabilities?: string[], timeoutMs?: number }} [opts]
   */
  run = async (script, opts = {}) => {
    const source = String(script ?? '');

    // Defense-in-depth forbidden-pattern scan (§5)
    const scan = scanHostEscapePatterns(source);
    if (!scan.ok) {
      const err = new Error(
        `[PixoScript] Script blocked by sandbox policy (forbidden patterns: ${scan.hits.join(', ')})`
      );
      err.code = 'forbidden';
      throw err;
    }

    // Route through Web Worker ScriptBoundary when requested or when a worker
    // boundary is attached and the script does not depend on synchronous host `pixos.*` APIs.
    const usesHostPixos = /\bpixos\b/.test(source);
    const activeBoundary = this.scriptBoundary || this.engine?.scriptBoundary || null;
    if (opts.sandbox === true || (activeBoundary && !usesHostPixos && opts.sandbox !== false)) {
      return this.runSandboxed(source, opts);
    }

    if (!this.env) this.createEnv();
    if (!this.library) this.initLibrary();
    const hasYieldingCall =
      /\bpixos\.(wait|move_to|play_cutscene|show_choice|show_dialogue|prompt_input|ask_input|show_bubble|say|transition_zone|push_zone|pop_zone|sprite_dialogue|ui\.menu|save|load|delete_save|has_save|quick_save|fork_save|play_transition|play_vfx|load_locale|set_skybox)\b/.test(
        source
      );
    const isModeRegistrar = /\bpixos\.register_mode\b/.test(source);
    const useAsync =
      opts.async === true || (opts.sync !== true && hasYieldingCall && !isModeRegistrar);
    try {
      if (useAsync && typeof this.env.parseAsync === 'function') {
        return await this.env.parseAsync(source).exec();
      }
      return await this.env.parse(source).exec();
    } catch (e) {
      if (e && typeof e.message === 'string' && !e.code) {
        if (e.message.includes('wall-clock timeout')) e.code = 'timeout';
        else if (e.message.includes('maximum call depth')) e.code = 'stack-overflow';
        else if (e.message.includes('execution budget')) e.code = 'iteration-limit';
      }
      debugError('PixoScriptInterpreter', '[PixoScript] Runtime Error:', e.message);

      // Attempt to extract line number from typical Lua error format: [string "..."]:line: message
      const match = e.message && typeof e.message === 'string' ? e.message.match(/:(\d+):/) : null;
      if (match) {
        const lineNum = parseInt(match[1]);
        const lines = source.split('\n');
        debugError('PixoScriptInterpreter', `Error at line ${lineNum}:`);

        // Print context (previous line, error line, next line)
        const start = Math.max(0, lineNum - 2);
        const end = Math.min(lines.length, lineNum + 1);

        for (let i = start; i < end; i++) {
          const marker = i === lineNum - 1 ? '> ' : '  ';
          debugError('PixoScriptInterpreter', `${marker}${i + 1}: ${lines[i]}`);
        }
      }
      throw e;
    }
  };
}
