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

const makeTick = (maxIterations: number): (() => void) => {
  if (!Number.isFinite(maxIterations) || maxIterations <= 0) {
    return () => {};
  }
  let count = 0;
  return () => {
    count += 1;
    if (count > maxIterations) {
      throw new LuaError(`Script exceeded execution budget (${maxIterations} loop iterations)`);
    }
  };
};

/**
 * Execute a compiled script chunk inside the provided global table.
 * @param {Table} _G - Global execution table.
 * @param {string} chunk - JavaScript-compiled Lua chunk.
 * @param {string} [chunkName] - Optional chunk name for varargs.
 * @param {number} [maxIterations] - Loop iteration budget (0 disables).
 * @returns {LuaType[]}
 */
const execChunk = (
  _G: Table,
  chunk: string,
  chunkName?: string,
  maxIterations: number = DEFAULT_MAX_ITERATIONS
): LuaType[] => {
  const exec = new Function('__lua', chunk);
  const globalScope = new Scope(_G.strValues).extend();
  if (chunkName) globalScope.setVarargs([chunkName]);
  const res = exec({
    globalScope,
    ...operators,
    Table,
    call,
    get,
    tick: makeTick(maxIterations),
  });
  return res === undefined ? [undefined] : res;
};

/**
 * @param {Table} _G - G.
 * @param {string} chunk - Chunk.
 * @param {string} chunkName - Chunk name.
 * @param {number} [maxIterations] - Loop iteration budget (0 disables).
 * @returns {Promise<LuaType[]>}
 */
const execChunkAsync = async (
  _G: Table,
  chunk: string,
  chunkName?: string,
  maxIterations: number = DEFAULT_MAX_ITERATIONS
): Promise<LuaType[]> => {
  const exec = new AsyncFunction('__lua', chunk);
  const globalScope = new Scope(_G.strValues).extend();
  if (chunkName) globalScope.setVarargs([chunkName]);
  const res = await exec({
    globalScope,
    ...operators,
    Table,
    call: callAsync,
    buildTable: buildTableAsync,
    get,
    tick: makeTick(maxIterations),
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
    ...config,
  };
  const maxIter =
    typeof cfg.maxIterations === 'number' ? cfg.maxIterations : DEFAULT_MAX_ITERATIONS;
  const boundExec = (g: Table, chunk: string, chunkName?: string) =>
    execChunk(g, chunk, chunkName, maxIter);

  const _G = createG(cfg, boundExec);
  const builtinLibs = new Set<string>();

  const { libPackage, _require, invalidateModule, clearLoaded } = getLibPackage(
    (content, moduleName) => boundExec(_G, parseScript(content), moduleName)[0],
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
    const script = parseScript(code);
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
    const script = parseScript(code, { async: true });
    return {
      exec: async () => (await execChunkAsync(_G, script, undefined, maxIter))[0],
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
