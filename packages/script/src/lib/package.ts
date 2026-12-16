/**
 * @fileoverview Lua `package` standard library and `require` module loader for PixoScript.
 */
import { Table } from '../Table.js';
import { LuaType, Config, coerceArgToString } from '../utils.js';
import { LuaError } from '../LuaError.js';

const LUA_DIRSEP = '/';
const LUA_PATH_SEP = ';';
const LUA_PATH_MARK = '?';
const LUA_EXEC_DIR = '!';
const LUA_IGMARK = '-';
const DEFAULT_LUA_PATH = './?.pxs';
const LUA_CONFIG = [LUA_DIRSEP, LUA_PATH_SEP, LUA_PATH_MARK, LUA_EXEC_DIR, LUA_IGMARK].join('\n');

/**
 * Create the `package` library table and `require` loader bound to a VM instance.
 *
 * @param execModule Callback that compiles and runs a loaded module source string.
 * @param cfg PixoScript VM configuration (path overrides and virtual filesystem hooks).
 * @returns The `package` table, `_require` function, and cache invalidation helpers.
 */
const getLibPackage = (
  execModule: (content: string, moduleName: string) => LuaType,
  cfg: Config
): {
  libPackage: Table;
  _require: (modname: LuaType) => LuaType;
  invalidateModule: (modname: string) => boolean;
  clearLoaded: (preserve?: Set<string>) => void;
} => {
  const luaPath = cfg.LUA_PATH || cfg.PIXOSCRIPT_PATH || DEFAULT_LUA_PATH;

  const loaded = new Table();
  const preload = new Table();

  const searchpath = (
    name: LuaType,
    path: LuaType,
    sep?: LuaType,
    rep?: LuaType
  ): string | [undefined, string] => {
    if (!cfg.fileExists) {
      throw new LuaError('package.searchpath requires the config.fileExists function');
    }

    let NAME = coerceArgToString(name, 'searchpath', 1);
    const PATH = coerceArgToString(path, 'searchpath', 2);
    const SEP = sep === undefined ? '.' : coerceArgToString(sep, 'searchpath', 3);
    const REP = rep === undefined ? '/' : coerceArgToString(rep, 'searchpath', 4);

    NAME = NAME.split(SEP).join(REP);

    const paths = PATH.split(';').map(template => template.replace('?', NAME));

    for (const path of paths) {
      if (cfg.fileExists(path)) return path;
    }

    return [undefined, `The following files don't exist: ${paths.join(' ')}`];
  };

  const searchers = new Table([
    (moduleName: string): [undefined] | [() => LuaType] => {
      const res = preload.rawget(moduleName);
      if (res === undefined) {
        return [undefined];
      }
      return [res as () => LuaType];
    },
    (
      moduleName: string
    ): [undefined] | [string] | [(modname: string, path: string) => LuaType, string] => {
      const res = searchpath(moduleName, libPackage.rawget('path'));
      if (Array.isArray(res) && res[0] === undefined) {
        return [res[1]];
      }

      if (!cfg.loadFile) {
        throw new LuaError('package.searchers requires the config.loadFile function');
      }

      return [
        (moduleName: string, path: string) => execModule(cfg.loadFile(path), moduleName),
        res as string,
      ];
    },
  ]);

  /**
   * Handles require.
   * @param {string} modname - Modname.
   * @returns {LuaType}
   */
  function _require(modname: LuaType): LuaType {
    const MODNAME = coerceArgToString(modname, 'require', 1);

    const module = loaded.rawget(MODNAME);
    if (module) return module;

    const searcherFns = searchers.numValues.filter(fn => !!fn) as Function[];

    for (const searcher of searcherFns) {
      const res = searcher(MODNAME);
      if (res[0] !== undefined && typeof res[0] !== 'string') {
        const loader = res[0];
        const result = loader(MODNAME, res[1]);
        const module = result === undefined ? true : result;
        loaded.rawset(MODNAME, module);
        return module;
      }
    }

    throw new LuaError(`Module '${MODNAME}' not found!`);
  }

  const invalidateModule = (modname: string): boolean => {
    const normalized = String(modname || '')
      .replace(/^\.\//, '')
      .replace(/\.pxs$/, '');
    let removed = false;
    for (const candidate of [modname, normalized, `${normalized}.pxs`]) {
      if (loaded.rawget(candidate) !== undefined) {
        loaded.rawset(candidate, undefined);
        removed = true;
      }
    }
    return removed;
  };

  const clearLoaded = (preserve: Set<string> = new Set()): void => {
    for (const key of Object.keys(loaded.strValues || {})) {
      if (!preserve.has(key)) {
        loaded.rawset(key, undefined);
      }
    }
  };

  const libPackage = new Table({
    path: luaPath,
    config: LUA_CONFIG,
    loaded,
    preload,
    searchers,
    searchpath,
  });

  return { libPackage, _require, invalidateModule, clearLoaded };
};

export { getLibPackage };
