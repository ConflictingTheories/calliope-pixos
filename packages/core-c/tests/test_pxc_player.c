#include "cutscene/pxc_player.h"
#include "game_flags.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static void test_live_mode_choices_and_flags(void) {
    GameFlags* flags = game_flags_create(16);
    assert(flags != NULL);
    game_flags_set_bool(flags, "has_lantern", true);

    const char* script =
        "@mode live\n"
        "@backdrop none\n"
        "@if has_lantern -> lit_intro\n"
        "GUIDE: It is too dark here.\n"
        "@goto done\n"
        "@label lit_intro\n"
        "GUIDE: [expression=smile] Your lantern lights the spire!\n"
        "? Enter the spire -> enter_branch\n"
        "? Stay outside -> stay_branch\n"
        "@label enter_branch\n"
        "@do setFlag [name=entered_spire,value=true]\n"
        "HERO: Let us go.\n"
        "wait 500\n"
        "@goto done\n"
        "@label stay_branch\n"
        "HERO: Maybe later.\n"
        "@label done\n"
        "@end\n";

    PxcPlayer player;
    pxc_player_init(&player, flags);
    assert(pxc_player_load_script(&player, script));

    pxc_player_start(&player);
    assert(player.live_mode == true);
    assert(strcmp(player.current_backdrop, "none") == 0);
    assert(player.state == PXC_STATE_WAITING_INPUT);
    assert(strcmp(player.current_speaker, "GUIDE") == 0);
    assert(strcmp(player.current_dialogue, "Your lantern lights the spire!") == 0);

    assert(pxc_player_advance_input(&player));
    assert(player.state == PXC_STATE_WAITING_CHOICE);
    assert(player.active_choice_count == 2);
    assert(strcmp(player.active_choices[0].text, "Enter the spire") == 0);

    assert(pxc_player_choose(&player, 0));
    assert(game_flags_get_bool(flags, "entered_spire", false) == true);
    assert(player.state == PXC_STATE_WAITING_INPUT);
    assert(strcmp(player.current_speaker, "HERO") == 0);
    assert(strcmp(player.current_dialogue, "Let us go.") == 0);

    assert(pxc_player_advance_input(&player));
    assert(player.state == PXC_STATE_WAITING_TIME);
    pxc_player_step(&player, 250);
    assert(player.state == PXC_STATE_WAITING_TIME);
    pxc_player_step(&player, 250);
    assert(pxc_player_is_finished(&player));

    game_flags_destroy(flags);
}

int main(void) {
    test_live_mode_choices_and_flags();
    printf("[test_pxc_player] PASS\n");
    return 0;
}
