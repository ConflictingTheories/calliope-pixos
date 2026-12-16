/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

#include "lua_sandbox.h"
#include "../vendor/lua-5.4/lauxlib.h"
#include "../vendor/lua-5.4/lualib.h"
#include <string.h>

// Dangerous functions to remove
static const char* BLOCKED_GLOBALS[] = {
    "dofile",
    "loadfile",
    "load",
    NULL
};

// Dangerous os.* functions
static const char* BLOCKED_OS[] = {
    "execute",
    "remove",
    "rename",
    "exit",
    "getenv",
    "tmpname",
    "setlocale",
    NULL
};

// Dangerous io.* functions (allow io.write for print, block file access)
static const char* BLOCKED_IO[] = {
    "open",
    "popen",
    "input",
    "output",
    "lines",
    "tmpfile",
    "read",
    NULL
};

/**
 * Removes globals.
 * @param L L.
 * @param names Names.
 */
static void remove_globals(lua_State* L, const char** names) {
    for (int i = 0; names[i]; i++) {
        lua_pushnil(L);
        lua_setglobal(L, names[i]);
    }
}

/**
 * Removes table funcs.
 * @param L L.
 * @param table Table.
 * @param funcs Funcs.
 */
static void remove_table_funcs(lua_State* L, const char* table,
                               const char** funcs) {
    lua_getglobal(L, table);
    if (!lua_istable(L, -1)) {
        lua_pop(L, 1);
        return;
    }
    for (int i = 0; funcs[i]; i++) {
        lua_pushnil(L);
        lua_setfield(L, -2, funcs[i]);
    }
    lua_pop(L, 1);
}

/**
 * Apply for LUA sandbox.
 * @param L L.
 */
void lua_sandbox_apply(lua_State* L) {
    // Remove dangerous globals
    remove_globals(L, BLOCKED_GLOBALS);

    // Restrict os.*
    remove_table_funcs(L, "os", BLOCKED_OS);

    // Restrict io.* (keep io.write for output)
    remove_table_funcs(L, "io", BLOCKED_IO);

    // Remove package loading (Lua 5.4 uses package.searchers; also block loadlib)
    lua_getglobal(L, "package");
    if (lua_istable(L, -1)) {
        lua_pushnil(L);
        lua_setfield(L, -2, "searchers");
        lua_pushnil(L);
        lua_setfield(L, -2, "loaders");
        lua_pushnil(L);
        lua_setfield(L, -2, "loadlib");
    }
    lua_pop(L, 1);

    lua_pushnil(L);
    lua_setglobal(L, "require");

    // Remove debug library (can inspect/modify internals)
    lua_pushnil(L);
    lua_setglobal(L, "debug");
}

/**
 * Is allowed for LUA sandbox.
 * @param func_name Func name.
 * @return bool result.
 */
bool lua_sandbox_is_allowed(const char* func_name) {
    if (!func_name) return false;
    for (int i = 0; BLOCKED_GLOBALS[i]; i++) {
        if (strcmp(func_name, BLOCKED_GLOBALS[i]) == 0) return false;
    }
    if (strcmp(func_name, "require") == 0 || strcmp(func_name, "debug") == 0 ||
        strcmp(func_name, "package.loadlib") == 0) {
        return false;
    }
    if (strncmp(func_name, "os.", 3) == 0) {
        for (int i = 0; BLOCKED_OS[i]; i++) {
            if (strcmp(func_name + 3, BLOCKED_OS[i]) == 0) return false;
        }
    }
    if (strncmp(func_name, "io.", 3) == 0) {
        for (int i = 0; BLOCKED_IO[i]; i++) {
            if (strcmp(func_name + 3, BLOCKED_IO[i]) == 0) return false;
        }
    }
    return true;
}

/**
 * New for LUA sandbox.
 * @return lua_State* result.
 */
lua_State* lua_sandbox_new(void) {
    lua_State* L = luaL_newstate();
    if (!L) return NULL;

    // Open only safe libraries
    luaL_openlibs(L);

    // Apply sandbox restrictions
    lua_sandbox_apply(L);

    return L;
}
