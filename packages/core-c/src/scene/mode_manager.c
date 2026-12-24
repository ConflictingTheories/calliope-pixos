/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

#include "mode_manager.h"
#include "world.h"
#include "../engine.h"
#ifdef ENABLE_LUA
#include "../scripting/lua_manager.h"
#endif
#include <string.h>

/**
 * Init for mode manager.
 * @param mm Mm.
 */
void mode_manager_init(ModeManager* mm) {
    memset(mm, 0, sizeof(ModeManager));
}

/**
 * Register for mode manager.
 * @param mm Mm.
 * @param name Name.
 * @param handlers Handlers.
 * @return bool result.
 */
bool mode_manager_register(ModeManager* mm, const char* name,
                           ModeHandlers* handlers) {
    if (mm->count >= MAX_MODES) return false;

    // Check duplicate
    for (int i = 0; i < mm->count; i++) {
        if (strcmp(mm->modes[i].name, name) == 0) return false;
    }

    Mode* m = &mm->modes[mm->count++];
    strncpy(m->name, name, MAX_MODE_NAME - 1);
    m->handlers = *handlers;
    m->handlers.isLua = false;
    return true;
}

/**
 * Register LUA for mode manager.
 * @param mm Mm.
 * @param name Name.
 * @param setupScript SetupScript.
 * @param updateScript UpdateScript.
 * @return bool result.
 */
bool mode_manager_register_lua(ModeManager* mm, const char* name,
                               const char* setupScript,
                               const char* updateScript) {
    if (mm->count >= MAX_MODES) return false;

    for (int i = 0; i < mm->count; i++) {
        if (strcmp(mm->modes[i].name, name) == 0) return false;
    }

    Mode* m = &mm->modes[mm->count++];
    strncpy(m->name, name, MAX_MODE_NAME - 1);
    memset(&m->handlers, 0, sizeof(ModeHandlers));
    if (setupScript) strncpy(m->handlers.setupScript, setupScript, 255);
    if (updateScript) strncpy(m->handlers.updateScript, updateScript, 255);
    m->handlers.isLua = true;
    return true;
}

/**
 * Set for mode manager.
 * @param mm Mm.
 * @param world World.
 * @param name Name.
 * @param params Params.
 * @return bool result.
 */
bool mode_manager_set(ModeManager* mm, struct World* world,
                      const char* name, void* params) {
    // Find mode
    Mode* next = NULL;
    for (int i = 0; i < mm->count; i++) {
        if (strcmp(mm->modes[i].name, name) == 0) {
            next = &mm->modes[i];
            break;
        }
    }
    if (!next) return false;

    // Teardown current
    if (mm->current && mm->current->handlers.teardown) {
        mm->current->handlers.teardown(world);
    }

    // Switch
    mm->current = next;
    mm->currentParams = params;

    // Setup new
    if (next->handlers.setup) {
        next->handlers.setup(world, params);
    }
#ifdef ENABLE_LUA
    if (next->handlers.isLua && next->handlers.setupScript[0] != '\0' &&
        world && world->engine && world->engine->lua) {
        ScriptContext ctx = {0};
        ctx.engine = world->engine;
        ctx.zone = world->active_zone;
        if (strchr(next->handlers.setupScript, '/') != NULL ||
            strstr(next->handlers.setupScript, ".lua") != NULL ||
            strstr(next->handlers.setupScript, ".pxs") != NULL) {
            lua_manager_run_file(world->engine->lua, next->handlers.setupScript, &ctx);
        } else {
            lua_manager_call_function(world->engine->lua, next->handlers.setupScript, &ctx);
        }
    }
#endif

    return true;
}

/**
 * Update for mode manager.
 * @param mm Mm.
 * @param world World.
 * @param dt Dt.
 */
void mode_manager_update(ModeManager* mm, struct World* world, float dt) {
    if (!mm->current) return;

    if (mm->current->handlers.update) {
        mm->current->handlers.update(world, dt, mm->currentParams);
    }
#ifdef ENABLE_LUA
    if (mm->current->handlers.isLua && mm->current->handlers.updateScript[0] != '\0' &&
        world && world->engine && world->engine->lua) {
        ScriptContext ctx = {0};
        ctx.engine = world->engine;
        ctx.zone = world->active_zone;
        lua_manager_set_global_number(world->engine->lua, "dt", (double)dt);
        if (strchr(mm->current->handlers.updateScript, '/') != NULL ||
            strstr(mm->current->handlers.updateScript, ".lua") != NULL ||
            strstr(mm->current->handlers.updateScript, ".pxs") != NULL) {
            lua_manager_run_file(world->engine->lua, mm->current->handlers.updateScript, &ctx);
        } else {
            lua_manager_call_function(world->engine->lua, mm->current->handlers.updateScript, &ctx);
        }
    }
#endif
}

/**
 * Handle input for mode manager.
 * @param mm Mm.
 * @param world World.
 * @return bool result.
 */
bool mode_manager_handle_input(ModeManager* mm, struct World* world) {
    if (!mm->current) return false;

    if (mm->current->handlers.handleInput) {
        return mm->current->handlers.handleInput(world, mm->currentParams);
    }
    return false;
}

/**
 * Mode manager current.
 * @param mm Mm.
 * @return char* result.
 */
const char* mode_manager_current(const ModeManager* mm) {
    return mm->current ? mm->current->name : NULL;
}
