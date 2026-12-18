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

#ifndef SAVE_MANAGER_H
#define SAVE_MANAGER_H

#include <stdbool.h>
#include "game_flags.h"

typedef struct {
    char game_id[64];
    int slot_id;
    char slot_name[128];
    char zone_id[64];
    float player_x;
    float player_y;
    float player_z;
    int player_facing;
} SaveSlotPayload;

/**
 * Resolves the portable save directory (uses base_dir if provided, else
 * `$HOME/.local/share/pixospritz/saves/<game_id>`).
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
);

/**
 * Writes a Memory Card save slot JSON file (`format: "pxa-save"`, version `2.0.0`) containing player state + flags.
 * @param base_dir Base dir.
 * @param payload Payload.
 * @param flags Flags.
 * @return bool result.
 */
bool save_manager_write_slot(
    const char* base_dir,
    const SaveSlotPayload* payload,
    const GameFlags* flags
);

/**
 * Reads a SaveManager v1 JSON file into `out_payload` and populates `out_flags`.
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
);

/**
 * Returns true if the specified save slot file exists on disk.
 * @param base_dir Base dir.
 * @param game_id Game id.
 * @param slot_id Slot id.
 * @return bool result.
 */
bool save_manager_has_slot(const char* base_dir, const char* game_id, int slot_id);

#endif /* SAVE_MANAGER_H */
