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

#include "game_flags.h"
#include <stdlib.h>
#include <string.h>

/**
 * Dup str.
 * @param s S.
 * @return char* result.
 */
static char* dup_str(const char* s) {
    if (!s) return NULL;
    size_t len = strlen(s);
    char* copy = (char*)malloc(len + 1);
    if (!copy) return NULL;
    memcpy(copy, s, len + 1);
    return copy;
}

/**
 * Fnv1a hash.
 * @param key Key.
 * @return size_t result.
 */
static size_t fnv1a_hash(const char* key) {
    size_t h = 2166136261u;
    for (const unsigned char* p = (const unsigned char*)key; *p; p++) {
        h ^= (size_t)(*p);
        h *= 16777619u;
    }
    return h;
}

/**
 * Frees entry.
 * @param e E.
 */
static void free_entry(GameFlagEntry* e) {
    free(e->key);
    free(e->str_val);
    e->key = NULL;
    e->str_val = NULL;
    e->type = FLAG_TYPE_NONE;
    e->bool_val = false;
    e->num_val = 0.0;
    e->occupied = false;
    e->tombstone = false;
}

/**
 * Game flags grow.
 * @param flags Flags.
 * @param new_cap New cap.
 * @return bool result.
 */
static bool game_flags_grow(GameFlags* flags, size_t new_cap) {
    GameFlagEntry* next = (GameFlagEntry*)calloc(new_cap, sizeof(GameFlagEntry));
    if (!next) return false;

    for (size_t i = 0; i < flags->capacity; i++) {
        GameFlagEntry* src = &flags->entries[i];
        if (!src->occupied || !src->key) continue;
        size_t idx = fnv1a_hash(src->key) & (new_cap - 1);
        while (next[idx].occupied) {
            idx = (idx + 1) & (new_cap - 1);
        }
        next[idx] = *src;
        next[idx].tombstone = false;
    }
    free(flags->entries);
    flags->entries = next;
    flags->capacity = new_cap;
    return true;
}

/**
 * Finds slot.
 * @param flags Flags.
 * @param key Key.
 * @param for_insert For insert.
 * @return GameFlagEntry* result.
 */
static GameFlagEntry* find_slot(const GameFlags* flags, const char* key, bool for_insert) {
    if (!flags || !flags->entries || !key || flags->capacity == 0) return NULL;
    size_t mask = flags->capacity - 1;
    size_t idx = fnv1a_hash(key) & mask;
    GameFlagEntry* first_tombstone = NULL;

    for (size_t i = 0; i < flags->capacity; i++) {
        GameFlagEntry* e = &flags->entries[idx];
        if (!e->occupied) {
            if (e->tombstone) {
                if (for_insert && !first_tombstone) first_tombstone = e;
            } else {
                return for_insert ? (first_tombstone ? first_tombstone : e) : NULL;
            }
        } else if (e->key && strcmp(e->key, key) == 0) {
            return e;
        }
        idx = (idx + 1) & mask;
    }
    return for_insert ? first_tombstone : NULL;
}

/**
 * Ensure slot.
 * @param flags Flags.
 * @param key Key.
 * @return GameFlagEntry* result.
 */
static GameFlagEntry* ensure_slot(GameFlags* flags, const char* key) {
    if (!flags || !key) return NULL;
    if ((flags->count + 1) * 10 >= flags->capacity * 7) {
        if (!game_flags_grow(flags, flags->capacity * 2)) return NULL;
    }
    GameFlagEntry* slot = find_slot(flags, key, true);
    if (!slot) return NULL;
    if (!slot->occupied) {
        slot->key = dup_str(key);
        if (!slot->key) return NULL;
        slot->occupied = true;
        slot->tombstone = false;
        flags->count++;
    } else {
        free(slot->str_val);
        slot->str_val = NULL;
    }
    return slot;
}

/**
 * Create for game flags.
 * @param initial_capacity Initial capacity.
 * @return GameFlags* result.
 */
GameFlags* game_flags_create(size_t initial_capacity) {
    size_t cap = 32;
    while (cap < initial_capacity) cap *= 2;
    GameFlags* flags = (GameFlags*)calloc(1, sizeof(GameFlags));
    if (!flags) return NULL;
    flags->entries = (GameFlagEntry*)calloc(cap, sizeof(GameFlagEntry));
    if (!flags->entries) {
        free(flags);
        return NULL;
    }
    flags->capacity = cap;
    flags->count = 0;
    return flags;
}

/**
 * Clear for game flags.
 * @param flags Flags.
 */
void game_flags_clear(GameFlags* flags) {
    if (!flags || !flags->entries) return;
    for (size_t i = 0; i < flags->capacity; i++) {
        free_entry(&flags->entries[i]);
    }
    flags->count = 0;
}

/**
 * Destroy for game flags.
 * @param flags Flags.
 */
void game_flags_destroy(GameFlags* flags) {
    if (!flags) return;
    game_flags_clear(flags);
    free(flags->entries);
    free(flags);
}

/**
 * Set bool for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param value Value.
 * @return bool result.
 */
bool game_flags_set_bool(GameFlags* flags, const char* key, bool value) {
    GameFlagEntry* slot = ensure_slot(flags, key);
    if (!slot) return false;
    slot->type = FLAG_TYPE_BOOL;
    slot->bool_val = value;
    slot->num_val = value ? 1.0 : 0.0;
    return true;
}

/**
 * Set number for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param value Value.
 * @return bool result.
 */
bool game_flags_set_number(GameFlags* flags, const char* key, double value) {
    GameFlagEntry* slot = ensure_slot(flags, key);
    if (!slot) return false;
    slot->type = FLAG_TYPE_NUMBER;
    slot->num_val = value;
    slot->bool_val = (value != 0.0);
    return true;
}

/**
 * Set string for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param value Value.
 * @return bool result.
 */
bool game_flags_set_string(GameFlags* flags, const char* key, const char* value) {
    GameFlagEntry* slot = ensure_slot(flags, key);
    if (!slot) return false;
    slot->type = FLAG_TYPE_STRING;
    slot->str_val = dup_str(value ? value : "");
    slot->bool_val = (slot->str_val && slot->str_val[0] != '\0');
    slot->num_val = 0.0;
    return slot->str_val != NULL;
}

/**
 * Delete for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return bool result.
 */
bool game_flags_delete(GameFlags* flags, const char* key) {
    GameFlagEntry* slot = find_slot(flags, key, false);
    if (!slot || !slot->occupied) return false;
    free_entry(slot);
    slot->tombstone = true;
    if (flags->count > 0) flags->count--;
    return true;
}

/**
 * Has for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return bool result.
 */
bool game_flags_has(const GameFlags* flags, const char* key) {
    GameFlagEntry* slot = find_slot(flags, key, false);
    return slot != NULL && slot->occupied;
}

/**
 * Get type for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return GameFlagType result.
 */
GameFlagType game_flags_get_type(const GameFlags* flags, const char* key) {
    GameFlagEntry* slot = find_slot(flags, key, false);
    return (slot && slot->occupied) ? slot->type : FLAG_TYPE_NONE;
}

/**
 * Get bool for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param default_val Default val.
 * @return bool result.
 */
bool game_flags_get_bool(const GameFlags* flags, const char* key, bool default_val) {
    GameFlagEntry* slot = find_slot(flags, key, false);
    if (!slot || !slot->occupied) return default_val;
    return slot->bool_val;
}

/**
 * Get number for game flags.
 * @param flags Flags.
 * @param key Key.
 * @param default_val Default val.
 * @return double result.
 */
double game_flags_get_number(const GameFlags* flags, const char* key, double default_val) {
    GameFlagEntry* slot = find_slot(flags, key, false);
    if (!slot || !slot->occupied) return default_val;
    return slot->num_val;
}

/**
 * Get string for game flags.
 * @param flags Flags.
 * @param key Key.
 * @return char* result.
 */
const char* game_flags_get_string(const GameFlags* flags, const char* key) {
    GameFlagEntry* slot = find_slot(flags, key, false);
    if (!slot || !slot->occupied || slot->type != FLAG_TYPE_STRING) return NULL;
    return slot->str_val;
}

/**
 * Game flags size.
 * @param flags Flags.
 * @return size_t result.
 */
size_t game_flags_size(const GameFlags* flags) {
    return flags ? flags->count : 0;
}

/**
 * Game flags to JSON.
 * @param flags Flags.
 * @return cJSON* result.
 */
cJSON* game_flags_to_json(const GameFlags* flags) {
    cJSON* obj = cJSON_CreateObject();
    if (!obj || !flags || !flags->entries) return obj;
    for (size_t i = 0; i < flags->capacity; i++) {
        const GameFlagEntry* e = &flags->entries[i];
        if (!e->occupied || !e->key) continue;
        switch (e->type) {
            case FLAG_TYPE_BOOL:
                cJSON_AddBoolToObject(obj, e->key, e->bool_val);
                break;
            case FLAG_TYPE_NUMBER:
                cJSON_AddNumberToObject(obj, e->key, e->num_val);
                break;
            case FLAG_TYPE_STRING:
                cJSON_AddStringToObject(obj, e->key, e->str_val ? e->str_val : "");
                break;
            default:
                break;
        }
    }
    return obj;
}

/**
 * Game flags from JSON.
 * @param flags Flags.
 * @param obj Obj.
 * @return bool result.
 */
bool game_flags_from_json(GameFlags* flags, const cJSON* obj) {
    if (!flags || !obj || !cJSON_IsObject(obj)) return false;
    game_flags_clear(flags);
    const cJSON* item = NULL;
    cJSON_ArrayForEach(item, obj) {
        if (!item->string) continue;
        if (cJSON_IsBool(item)) {
            game_flags_set_bool(flags, item->string, cJSON_IsTrue(item));
        } else if (cJSON_IsNumber(item)) {
            game_flags_set_number(flags, item->string, item->valuedouble);
        } else if (cJSON_IsString(item)) {
            game_flags_set_string(flags, item->string, item->valuestring);
        }
    }
    return true;
}
