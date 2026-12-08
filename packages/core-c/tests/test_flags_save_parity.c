/*
 * Native C Parity Test: GameFlags hash table + portable SaveManager JSON slots
 */

#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "game_flags.h"
#include "save_manager.h"

int main(void) {
    /* 1. GameFlags CRUD + resize + delete */
    GameFlags* flags = game_flags_create(4);
    assert(flags != NULL);
    assert(game_flags_size(flags) == 0);

    assert(game_flags_set_bool(flags, "quest_started", true));
    assert(game_flags_set_number(flags, "gold", 1250.5));
    assert(game_flags_set_string(flags, "hero_name", "Aurelia"));
    assert(game_flags_size(flags) == 3);

    assert(game_flags_has(flags, "quest_started"));
    assert(game_flags_get_bool(flags, "quest_started", false) == true);
    assert(fabs(game_flags_get_number(flags, "gold", 0.0) - 1250.5) < 1e-6);
    assert(strcmp(game_flags_get_string(flags, "hero_name"), "Aurelia") == 0);

    /* Force growth past initial capacity */
    for (int i = 0; i < 40; i++) {
        char k[32];
        snprintf(k, sizeof(k), "flag_%d", i);
        assert(game_flags_set_number(flags, k, (double)i));
    }
    assert(game_flags_size(flags) == 43);
    assert(game_flags_get_number(flags, "flag_39", -1.0) == 39.0);

    /* Delete & verify */
    assert(game_flags_delete(flags, "flag_10") == true);
    assert(game_flags_has(flags, "flag_10") == false);
    assert(game_flags_size(flags) == 42);

    /* 2. Portable SaveManager v1 roundtrip */
    const char* tmp_base = "/tmp/pixos_c_save_test";
    SaveSlotPayload out_save;
    memset(&out_save, 0, sizeof(out_save));
    snprintf(out_save.game_id, sizeof(out_save.game_id), "test_game");
    out_save.slot_id = 1;
    snprintf(out_save.slot_name, sizeof(out_save.slot_name), "Slot 1");
    snprintf(out_save.zone_id, sizeof(out_save.zone_id), "sunlit_terrace");
    out_save.player_x = 12.5f;
    out_save.player_y = 8.25f;
    out_save.player_z = 2.0f;
    out_save.player_facing = 2;

    assert(save_manager_write_slot(tmp_base, &out_save, flags) == true);
    assert(save_manager_has_slot(tmp_base, "test_game", 1) == true);

    SaveSlotPayload loaded_save;
    GameFlags* loaded_flags = game_flags_create(8);
    assert(save_manager_read_slot(tmp_base, "test_game", 1, &loaded_save, loaded_flags) == true);

    assert(strcmp(loaded_save.game_id, "test_game") == 0);
    assert(strcmp(loaded_save.zone_id, "sunlit_terrace") == 0);
    assert(fabs(loaded_save.player_x - 12.5f) < 1e-4f);
    assert(fabs(loaded_save.player_y - 8.25f) < 1e-4f);
    assert(loaded_save.player_facing == 2);
    assert(game_flags_get_bool(loaded_flags, "quest_started", false) == true);
    assert(fabs(game_flags_get_number(loaded_flags, "gold", 0.0) - 1250.5) < 1e-6);
    assert(strcmp(game_flags_get_string(loaded_flags, "hero_name"), "Aurelia") == 0);

    game_flags_destroy(flags);
    game_flags_destroy(loaded_flags);
    printf("PASS: flags_save_parity\n");
    return 0;
}
