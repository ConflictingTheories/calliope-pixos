/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

#ifndef GAME_FLAGS_H
#define GAME_FLAGS_H

#include <stdbool.h>
#include <stddef.h>
#include "vendor/cJSON.h"

typedef enum {
    FLAG_TYPE_NONE = 0,
    FLAG_TYPE_BOOL,
    FLAG_TYPE_NUMBER,
    FLAG_TYPE_STRING
} GameFlagType;

typedef struct {
    char* key;
    GameFlagType type;
    bool bool_val;
    double num_val;
    char* str_val;
    bool occupied;
    bool tombstone;
} GameFlagEntry;

typedef struct GameFlags {
    GameFlagEntry* entries;
    size_t capacity;
    size_t count;
} GameFlags;

/**
 * Create for game flags.
 * @param initial_capacity Initial capacity.
 * @return GameFlags* result.
 */
GameFlags* game_flags_create(size_t initial_capacity);
/**
 * Destroy for game flags.
 * @param flags Flags.
 */
void game_flags_destroy(GameFlags* flags);
/**
 * Clear for game flags.
 * @param flags Flags.
 */
void game_flags_clear(GameFlags* flags);

/**
 * Set bool for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param value Value.
 * @return bool result.
 */
bool game_flags_set_bool(GameFlags* flags, const char* key, bool value);
/**
 * Set number for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param value Value.
 * @return bool result.
 */
bool game_flags_set_number(GameFlags* flags, const char* key, double value);
/**
 * Set string for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param value Value.
 * @return bool result.
 */
bool game_flags_set_string(GameFlags* flags, const char* key, const char* value);
/**
 * Delete for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return bool result.
 */
bool game_flags_delete(GameFlags* flags, const char* key);

/**
 * Has for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return bool result.
 */
bool game_flags_has(const GameFlags* flags, const char* key);
/**
 * Get type for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return GameFlagType result.
 */
GameFlagType game_flags_get_type(const GameFlags* flags, const char* key);
/**
 * Get bool for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param default_val Default val.
 * @return bool result.
 */
bool game_flags_get_bool(const GameFlags* flags, const char* key, bool default_val);
/**
 * Get number for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param default_val Default val.
 * @return double result.
 */
double game_flags_get_number(const GameFlags* flags, const char* key, double default_val);
/**
 * Get string for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return char* result.
 */
const char* game_flags_get_string(const GameFlags* flags, const char* key);
/**
 * Game flags size.
 * @param flags Flags.
 * @return size_t result.
 */
size_t game_flags_size(const GameFlags* flags);

/* cJSON serialization for portable save-slot parity with core-js SaveManager */
/**
 * Game flags to JSON.
 * @param flags Flags.
 * @return cJSON* result.
 */
cJSON* game_flags_to_json(const GameFlags* flags);
/**
 * Game flags from JSON.
 * @param flags Flags.
 * @param obj Obj.
 * @return bool result.
 */
bool game_flags_from_json(GameFlags* flags, const cJSON* obj);

#endif /* GAME_FLAGS_H */
