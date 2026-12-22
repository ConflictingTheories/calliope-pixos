import { Scope } from './Scope.js';
import { createG } from './lib/globals.js';
import { operators } from './operators.js';
import { Table } from './Table.js';
import { LuaError } from './LuaError.js';
import { createLibMath } from './lib/math.js';
import { libTable } from './lib/table.js';
import { libString, metatable as stringMetatable } from './lib/string.js';
import { getLibOS } from './lib/os.js';
import { getLibPackage } from './lib/package.js';
import { libCoroutine } from './lib/coroutine.js';
import { createLibDebug } from './lib/debug.js';
import { libSourceMap } from './lib/sourcemap.js';
import { getLibIO } from './lib/io.js';
import { LuaType, ensureArray, Config } from './utils.js';
import { parse as parseScript } from './parser.js';

/**
 * Represents a parsed PixoScript chunk that can be executed later.
 */
interface Script {
  exec: () => LuaType;
}

interface AsyncScript {
  exec: () => Promise<LuaType>;
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

/**
 * Invoke a callable object, normal function, or table with a metamethod.
 * @param {Function|Table} f - Callable target.
 * @param {...LuaType} args - Arguments to forward.
 * @returns {LuaType[]}
 */
const call = (f: Function | Table, ...args: LuaType[]): LuaType[] => {
  if (f instanceof Function) return ensureArray(f(...args));

  const mm = f instanceof Table && f.getMetaMethod('__call');
  if (mm) return ensureArray(mm(f, ...args));

  throw new LuaError(`attempt to call an uncallable type`);
};

/**
 * Async-aware invocation that transparently yields/awaits Promise-returning bindings
 * (e.g. pixos.wait, pixos.move_to, pixos.play_cutscene, pixos.show_choice, pixos.transition_zone).
 * @param {Function | Table} f - F.
 * @param {...*} args - Args.
 * @returns {Promise<LuaType[]>}
 */
const callAsync = async (f: Function | Table, ...args: LuaType[]): Promise<LuaType[]> => {
  let raw: LuaType;
  if (f instanceof Function) {
    raw = f(...args);
  } else {
    const mm = f instanceof Table && f.getMetaMethod('__call');
    if (!mm) throw new LuaError(`attempt to call an uncallable type`);
    raw = mm(f, ...args);
  }
  const maybePromise = raw as unknown as PromiseLike<LuaType> | null;
  if (maybePromise && typeof maybePromise.then === 'function') {
    raw = await maybePromise;
  }
  return ensureArray(raw);
};

/**
 * Builds table async.
 * @param {Function} fn - Fn.
 * @returns {Promise<Table>}
 */
const buildTableAsync = async (fn: (t: Table) => Promise<void>): Promise<Table> => {
  const t = new Table();
  await fn(t);
  return t;
};

const stringTable = new Table();
stringTable.metatable = stringMetatable;

/**
 * Resolve keys against tables or string metatables by delegating.
 * @param {Table|string} t - Table or string value.
 * @param {LuaType} v - Key to look up.
 * @returns {LuaType}
 */
const get = (t: Table | string, v: LuaType): LuaType => {
  if (t instanceof Table) return t.get(v);
  if (typeof t === 'string') return stringTable.get(v);

  throw new LuaError(`no table or metatable found for given type`);
};

const DEFAULT_MAX_ITERATIONS = 500_000;
const DEFAULT_MAX_CALL_DEPTH = 256;
const DEFAULT_MAX_EXECUTION_MS = 2000;
const CHUNK_CACHE_MAX = 256;

const SYNC_PARSE_CACHE = new Map<string, string>();
const ASYNC_PARSE_CACHE = new Map<string, string>();
const SYNC_EXEC_CACHE = new Map<string, Function>();
const ASYNC_EXEC_CACHE = new Map<string, Function>();

function lruGet<V>(cache: Map<string, V>, key: string): V | undefined {
  if (!cache.has(key)) return undefined;
  const val = cache.get(key) as V;
  cache.delete(key);
  cache.set(key, val);
  return val;
}

function lruSet<V>(cache: Map<string, V>, key: string, val: V): V {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, val);
  if (cache.size > CHUNK_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return val;
}

function getCachedParse(code: string, isAsync: boolean): string {
  const cache = isAsync ? ASYNC_PARSE_CACHE : SYNC_PARSE_CACHE;
  const hit = lruGet(cache, code);
  if (hit !== undefined) return hit;
  const compiled = isAsync ? parseScript(code, { async: true }) : parseScript(code);
  return lruSet(cache, code, compiled);
}

function getCachedExec(chunk: string, isAsync: boolean): Function {
  const cache = isAsync ? ASYNC_EXEC_CACHE : SYNC_EXEC_CACHE;
  const hit = lruGet(cache, chunk);
  if (hit !== undefined) return hit;
  const fn = isAsync ? new AsyncFunction('__lua', chunk) : new Function('__lua', chunk);
  return lruSet(cache, chunk, fn);
}

interface ExecBudgets {
  maxIterations: number;
  maxCallDepth: number;
  maxExecutionMs: number;
}

interface TickController {
  tick: () => void;
  resetBurstTimer: () => void;
}

const makeTickController = (maxIterations: number, maxExecutionMs: number): TickController => {
  const checkIter = Number.isFinite(maxIterations) && maxIterations > 0;
  const checkTime = Number.isFinite(maxExecutionMs) && maxExecutionMs > 0;
  if (!checkIter && !checkTime) {
    return { tick: () => {}, resetBurstTimer: () => {} };
  }
  let count = 0;
  let burstStartMs = checkTime ? Date.now() : 0;
  return {
    tick: () => {
      count += 1;
      if (checkIter && count > maxIterations) {
        throw new LuaError(`Script exceeded execution budget (${maxIterations} loop iterations)`);
      }
      if (checkTime && (count & 1023) === 0 && Date.now() - burstStartMs > maxExecutionMs) {
        throw new LuaError(`Script exceeded wall-clock timeout (${maxExecutionMs}ms)`);
      }
    },
    resetBurstTimer: () => {
      if (checkTime) burstStartMs = Date.now();
    },
  };
};

const makeGuardedCall = (maxCallDepth: number) => {
  let depth = 0;
  return (f: Function | Table, ...args: LuaType[]): LuaType[] => {
    if (maxCallDepth > 0 && depth >= maxCallDepth) {
      throw new LuaError(`Script exceeded maximum call depth (${maxCallDepth})`);
    }
    depth += 1;
    try {
      return call(f, ...args);
    } finally {
      depth -= 1;
    }
  };
};

const makeGuardedCallAsync = (maxCallDepth: number, onAfterAwait?: () => void) => {
  let depth = 0;
  return async (f: Function | Table, ...args: LuaType[]): Promise<LuaType[]> => {
    if (maxCallDepth > 0 && depth >= maxCallDepth) {
      throw new LuaError(`Script exceeded maximum call depth (${maxCallDepth})`);
    }
    depth += 1;
    try {
      const res = await callAsync(f, ...args);
      if (onAfterAwait) onAfterAwait();
      return res;
    } finally {
      depth -= 1;
    }
  };
};

/**
 * Execute a compiled script chunk inside the provided global table.
 * @param {Table} _G - Global execution table.
 * @param {string} chunk - JavaScript-compiled Lua chunk.
 * @param {string} [chunkName] - Optional chunk name for varargs.
 * @param {number|ExecBudgets} [budgets] - Execution budgets (iterations, call depth, wall-clock ms).
 * @returns {LuaType[]}
 */
const execChunk = (
  _G: Table,
  chunk: string,
  chunkName?: string,
  budgets: number | ExecBudgets = DEFAULT_MAX_ITERATIONS
): LuaType[] => {
  const b: ExecBudgets =
    typeof budgets === 'number'
      ? {
          maxIterations: budgets,
          maxCallDepth: DEFAULT_MAX_CALL_DEPTH,
          maxExecutionMs: DEFAULT_MAX_EXECUTION_MS,
        }
      : budgets;
  const exec = getCachedExec(chunk, false);
  const tickCtrl = makeTickController(b.maxIterations, b.maxExecutionMs);
  const globalScope = new Scope(_G.strValues).extend();
  if (chunkName) globalScope.setVarargs([chunkName]);
  const res = exec({
    globalScope,
    ...operators,
    Table,
    call: makeGuardedCall(b.maxCallDepth),
    get,
    tick: tickCtrl.tick,
  });
  return res === undefined ? [undefined] : res;
};

/**
 * @param {Table} _G - G.
 * @param {string} chunk - Chunk.
 * @param {string} chunkName - Chunk name.
 * @param {number|ExecBudgets} [budgets] - Execution budgets.
 * @returns {Promise<LuaType[]>}
 */
const execChunkAsync = async (
  _G: Table,
  chunk: string,
  chunkName?: string,
  budgets: number | ExecBudgets = DEFAULT_MAX_ITERATIONS
): Promise<LuaType[]> => {
  const b: ExecBudgets =
    typeof budgets === 'number'
      ? {
          maxIterations: budgets,
          maxCallDepth: DEFAULT_MAX_CALL_DEPTH,
          maxExecutionMs: DEFAULT_MAX_EXECUTION_MS,
        }
      : budgets;
  const exec = getCachedExec(chunk, true);
  const tickCtrl = makeTickController(b.maxIterations, b.maxExecutionMs);
  const globalScope = new Scope(_G.strValues).extend();
  if (chunkName) globalScope.setVarargs([chunkName]);
  const res = await exec({
    globalScope,
    ...operators,
    Table,
    call: makeGuardedCallAsync(b.maxCallDepth, tickCtrl.resetBurstTimer),
    buildTable: buildTableAsync,
    get,
    tick: tickCtrl.tick,
  });
  return res === undefined ? [undefined] : res;
};

/**
 * Create a Pixoscript runtime environment with injected libraries.
 * @param {Config} [config={}] - Runtime overrides (paths, IO, filesystem helpers).
 * @returns {Record<string, any>}
 */
function createEnv(config: Config = {}): {
  _G: Table;
  parse: (script: string) => Script;
  parseAsync: (script: string) => AsyncScript;
  parseFile: (path: string) => Script;
  loadLib: (name: string, value: Table) => void;
  invalidateModule: (modname: string) => boolean;
  clearModuleCache: () => void;
} {
  const cfg: Config = {
    PIXOSCRIPT_PATH: './?.pxs',
    stdin: '',
    stdout: console.log,
    maxIterations: DEFAULT_MAX_ITERATIONS,
    maxCallDepth: DEFAULT_MAX_CALL_DEPTH,
    maxExecutionMs: DEFAULT_MAX_EXECUTION_MS,
    ...config,
  };
  const budgets: ExecBudgets = {
    maxIterations:
      typeof cfg.maxIterations === 'number' ? cfg.maxIterations : DEFAULT_MAX_ITERATIONS,
    maxCallDepth: typeof cfg.maxCallDepth === 'number' ? cfg.maxCallDepth : DEFAULT_MAX_CALL_DEPTH,
    maxExecutionMs:
      typeof cfg.maxExecutionMs === 'number' ? cfg.maxExecutionMs : DEFAULT_MAX_EXECUTION_MS,
  };
  const boundExec = (g: Table, chunk: string, chunkName?: string) =>
    execChunk(g, chunk, chunkName, budgets);

  const _G = createG(cfg, boundExec);
  const builtinLibs = new Set<string>();

  const { libPackage, _require, invalidateModule, clearLoaded } = getLibPackage(
    (content, moduleName) => boundExec(_G, getCachedParse(content, false), moduleName)[0],
    cfg
  );
  const loaded = libPackage.get('loaded') as Table;

  const loadLib = (name: string, value: Table): void => {
    builtinLibs.add(name);
    _G.rawset(name, value);
    loaded.rawset(name, value);
  };

  loadLib('_G', _G);
  loadLib('package', libPackage);
  loadLib('math', createLibMath());
  loadLib('table', libTable);
  loadLib('string', libString);
  loadLib('os', getLibOS(cfg));
  loadLib('coroutine', libCoroutine);
  loadLib('debug', createLibDebug());
  loadLib('sourcemap', libSourceMap);
  loadLib('io', getLibIO(cfg));

  _G.rawset('require', _require);

  /**
   * Parse in-memory script text (synchronous).
   * @param {string} code - PixoScript source text.
   * @returns {Script}
   */
  const parse = (code: string): Script => {
    const script = getCachedParse(code, false);
    return {
      exec: () => boundExec(_G, script)[0],
    };
  };

  /**
   * Parse in-memory script text with async coroutine yielding.
   * @param {string} code - PixoScript source text.
   * @returns {AsyncScript}
   */
  const parseAsync = (code: string): AsyncScript => {
    const script = getCachedParse(code, true);
    return {
      exec: async () => (await execChunkAsync(_G, script, undefined, budgets))[0],
    };
  };

  /**
   * Load and parse a script from the configured filesystem.
   * @param {string} filename - Path to the .pxs file.
   * @returns {Script}
   */
  const parseFile = (filename: string): Script => {
    if (!cfg.fileExists) throw new LuaError('parseFile requires the config.fileExists function');
    if (!cfg.loadFile) throw new LuaError('parseFile requires the config.loadFile function');

    if (!cfg.fileExists(filename)) throw new LuaError('file not found');

    return parse(cfg.loadFile(filename));
  };

  const clearModuleCache = (): void => {
    clearLoaded(builtinLibs);
  };

  return {
    _G,
    parse,
    parseAsync,
    parseFile,
    loadLib,
    invalidateModule,
    clearModuleCache,
  };
}

import * as utils from './utils.js';
export { createEnv, Table, LuaError, utils };
