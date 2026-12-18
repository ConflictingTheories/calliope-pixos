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

#include "save_manager.h"
#include "vendor/cJSON.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

#ifdef _WIN32
#include <direct.h>
#define MKDIR(p) _mkdir(p)
#else
#define MKDIR(p) mkdir((p), 0755)
#endif

/**
 * Ensure dirs.
 * @param dir_path Dir path.
 */
static void ensure_dirs(const char* dir_path) {
    char tmp[512];
    snprintf(tmp, sizeof(tmp), "%s", dir_path);
    size_t len = strlen(tmp);
    for (size_t i = 1; i < len; i++) {
        if (tmp[i] == '/' || tmp[i] == '\\') {
            char saved = tmp[i];
            tmp[i] = '\0';
            MKDIR(tmp);
            tmp[i] = saved;
        }
    }
    MKDIR(tmp);
}

/**
 * Sanitize game ID.
 * @param raw Raw.
 * @param out Out.
 * @param out_size Out size.
 */
static void sanitize_game_id(const char* raw, char* out, size_t out_size) {
    if (!out || out_size == 0) return;
    if (!raw || !raw[0]) {
        snprintf(out, out_size, "default");
        return;
    }
    size_t j = 0;
    for (size_t i = 0; raw[i] != '\0' && j + 1 < out_size; i++) {
        unsigned char c = (unsigned char)raw[i];
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
            (c >= '0' && c <= '9') || c == '-' || c == '_') {
            out[j++] = (char)c;
        } else if (c == '.' && i > 0 && raw[i - 1] != '.' && raw[i + 1] != '.') {
            out[j++] = '.';
        } else {
            out[j++] = '_';
        }
    }
    out[j] = '\0';
    if (j == 0 || strcmp(out, ".") == 0 || strcmp(out, "..") == 0) {
        snprintf(out, out_size, "default");
    }
}

/**
 * Saves manager slot path.
 * @param base_dir Base dir.
 * @param game_id Game id.
 * @param slot_id Slot id.
 * @param out_path Out path.
 * @param out_size Out size.
 * @return bool result.
 */
bool save_manager_slot_path(
    const char* base_dir,
    const char* game_id,
    int slot_id,
    char* out_path,
    size_t out_size
) {
    if (!out_path || out_size < 32) return false;
    char gid[128];
    sanitize_game_id(game_id, gid, sizeof(gid));
    if (base_dir && base_dir[0]) {
        snprintf(out_path, out_size, "%s/%s/slot_%d.json", base_dir, gid, slot_id);
        return true;
    }
    const char* home = getenv("HOME");
    if (!home || !home[0]) home = ".";
    snprintf(
        out_path,
        out_size,
        "%s/.local/share/pixospritz/saves/%s/slot_%d.json",
        home,
        gid,
        slot_id
    );
    return true;
}

/**
 * Saves manager write slot.
 * @param base_dir Base dir.
 * @param payload Payload.
 * @param flags Flags.
 * @return bool result.
 */
bool save_manager_write_slot(
    const char* base_dir,
    const SaveSlotPayload* payload,
    const GameFlags* flags
) {
    if (!payload) return false;
    char path[512];
    if (!save_manager_slot_path(base_dir, payload->game_id, payload->slot_id, path, sizeof(path))) {
        return false;
    }

    char dir[512];
    snprintf(dir, sizeof(dir), "%s", path);
    char* last_slash = strrchr(dir, '/');
    if (last_slash) {
        *last_slash = '\0';
        ensure_dirs(dir);
    }

    cJSON* root = cJSON_CreateObject();
    if (!root) return false;

    cJSON_AddStringToObject(root, "version", "2.0.0");
    cJSON_AddStringToObject(root, "format", "pxa-save");
    cJSON_AddStringToObject(root, "gameId", payload->game_id[0] ? payload->game_id : "default");

    char slot_str[32];
    snprintf(slot_str, sizeof(slot_str), "%d", payload->slot_id);
    cJSON_AddStringToObject(root, "slotId", slot_str);
    cJSON_AddStringToObject(
        root,
        "slotName",
        payload->slot_name[0] ? payload->slot_name : "Save Slot"
    );

    cJSON* player = cJSON_CreateObject();
    cJSON_AddStringToObject(player, "zone", payload->zone_id[0] ? payload->zone_id : "unknown");
    double pos_arr[3] = { payload->player_x, payload->player_y, payload->player_z };
    cJSON_AddItemToObject(player, "position", cJSON_CreateDoubleArray(pos_arr, 3));
    cJSON_AddNumberToObject(player, "facing", payload->player_facing);
    cJSON_AddItemToObject(root, "player", player);

    cJSON_AddItemToObject(root, "flags", game_flags_to_json(flags));

    char* text = cJSON_Print(root);
    cJSON_Delete(root);
    if (!text) return false;

    FILE* fp = fopen(path, "wb");
    if (!fp) {
        free(text);
        return false;
    }
    size_t written = fwrite(text, 1, strlen(text), fp);
    fclose(fp);
    bool ok = (written == strlen(text));
    free(text);
    return ok;
}

/**
 * Saves manager read slot.
 * @param base_dir Base dir.
 * @param game_id Game id.
 * @param slot_id Slot id.
 * @param out_payload Out payload.
 * @param out_flags Out flags.
 * @return bool result.
 */
bool save_manager_read_slot(
    const char* base_dir,
    const char* game_id,
    int slot_id,
    SaveSlotPayload* out_payload,
    GameFlags* out_flags
) {
    char path[512];
    if (!save_manager_slot_path(base_dir, game_id, slot_id, path, sizeof(path))) return false;

    FILE* fp = fopen(path, "rb");
    if (!fp) return false;

    fseek(fp, 0, SEEK_END);
    long fsize = ftell(fp);
    fseek(fp, 0, SEEK_SET);
    if (fsize <= 0 || fsize > 4 * 1024 * 1024) {
        fclose(fp);
        return false;
    }

    char* buf = (char*)malloc((size_t)fsize + 1);
    if (!buf) {
        fclose(fp);
        return false;
    }
    size_t read_n = fread(buf, 1, (size_t)fsize, fp);
    fclose(fp);
    buf[read_n] = '\0';

    cJSON* root = cJSON_Parse(buf);
    free(buf);
    if (!root || !cJSON_IsObject(root)) {
        if (root) cJSON_Delete(root);
        return false;
    }

    if (out_payload) {
        memset(out_payload, 0, sizeof(SaveSlotPayload));
        out_payload->slot_id = slot_id;
        const cJSON* gid = cJSON_GetObjectItemCaseSensitive(root, "gameId");
        if (cJSON_IsString(gid)) snprintf(out_payload->game_id, sizeof(out_payload->game_id), "%s", gid->valuestring);
        const cJSON* sname = cJSON_GetObjectItemCaseSensitive(root, "slotName");
        if (cJSON_IsString(sname)) snprintf(out_payload->slot_name, sizeof(out_payload->slot_name), "%s", sname->valuestring);

        const cJSON* player = cJSON_GetObjectItemCaseSensitive(root, "player");
        if (cJSON_IsObject(player)) {
            const cJSON* z = cJSON_GetObjectItemCaseSensitive(player, "zone");
            if (cJSON_IsString(z)) snprintf(out_payload->zone_id, sizeof(out_payload->zone_id), "%s", z->valuestring);
            const cJSON* pos = cJSON_GetObjectItemCaseSensitive(player, "position");
            if (cJSON_IsArray(pos) && cJSON_GetArraySize(pos) >= 3) {
                out_payload->player_x = (float)cJSON_GetArrayItem(pos, 0)->valuedouble;
                out_payload->player_y = (float)cJSON_GetArrayItem(pos, 1)->valuedouble;
                out_payload->player_z = (float)cJSON_GetArrayItem(pos, 2)->valuedouble;
            }
            const cJSON* fac = cJSON_GetObjectItemCaseSensitive(player, "facing");
            if (cJSON_IsNumber(fac)) out_payload->player_facing = fac->valueint;
        }
    }

    if (out_flags) {
        const cJSON* flags_obj = cJSON_GetObjectItemCaseSensitive(root, "flags");
        if (cJSON_IsObject(flags_obj)) {
            game_flags_from_json(out_flags, flags_obj);
        }
    }

    cJSON_Delete(root);
    return true;
}

/**
 * Saves manager has slot.
 * @param base_dir Base dir.
 * @param game_id Game id.
 * @param slot_id Slot id.
 * @return bool result.
 */
bool save_manager_has_slot(const char* base_dir, const char* game_id, int slot_id) {
    char path[512];
    if (!save_manager_slot_path(base_dir, game_id, slot_id, path, sizeof(path))) return false;
    struct stat st;
    return stat(path, &st) == 0;
}
