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

/**
 * SpritzCut 2.0 (.pxc) Native C Runtime Player (Roadmap §4.3)
 *
 * Parity with core-js PxcPlayer: supports @mode live/backdrop, @backdrop,
 * @label, @goto, @if (against GameFlags), ? choice branching, @do setFlag,
 * SPEAKER: text dialogue lines, wait <ms>, and waitInput.
 */

#ifndef PXC_PLAYER_H
#define PXC_PLAYER_H

#include <stdbool.h>
#include <stddef.h>
#include "game_flags.h"

#define PXC_MAX_NODES 256
#define PXC_MAX_LABELS 64
#define PXC_MAX_CHOICES 8
#define PXC_MAX_TEXT 512
#define PXC_MAX_NAME 64

typedef enum {
    PXC_NODE_NONE = 0,
    PXC_NODE_MODE,
    PXC_NODE_BACKDROP,
    PXC_NODE_DIALOGUE,
    PXC_NODE_WAIT,
    PXC_NODE_WAIT_INPUT,
    PXC_NODE_LABEL,
    PXC_NODE_GOTO,
    PXC_NODE_IF_GOTO,
    PXC_NODE_CHOICE,
    PXC_NODE_SET_FLAG,
    PXC_NODE_END
} PxcNodeType;

typedef enum {
    PXC_STATE_IDLE = 0,
    PXC_STATE_RUNNING,
    PXC_STATE_WAITING_TIME,
    PXC_STATE_WAITING_INPUT,
    PXC_STATE_WAITING_CHOICE,
    PXC_STATE_FINISHED
} PxcPlayerState;

typedef struct {
    char text[PXC_MAX_TEXT];
    char target_label[PXC_MAX_NAME];
} PxcChoiceOption;

typedef struct {
    PxcNodeType type;
    char arg1[PXC_MAX_NAME];
    char arg2[PXC_MAX_NAME];
    char text[PXC_MAX_TEXT];
    int duration_ms;
    bool negate;
    PxcChoiceOption choices[PXC_MAX_CHOICES];
    int choice_count;
} PxcNode;

typedef struct {
    char name[PXC_MAX_NAME];
    int node_index;
} PxcLabel;

typedef struct {
    PxcNode nodes[PXC_MAX_NODES];
    int node_count;

    PxcLabel labels[PXC_MAX_LABELS];
    int label_count;

    int pc;
    PxcPlayerState state;
    bool live_mode;
    char current_backdrop[PXC_MAX_TEXT];
    char current_speaker[PXC_MAX_NAME];
    char current_dialogue[PXC_MAX_TEXT];
    int wait_remaining_ms;

    int active_choice_count;
    PxcChoiceOption active_choices[PXC_MAX_CHOICES];

    GameFlags* flags;
} PxcPlayer;

/**
 * Init for PXC player.
 * @param player Player.
 * @param flags Flags.
 */
void pxc_player_init(PxcPlayer* player, GameFlags* flags);
/**
 * Load script for PXC player.
 * @param player Player.
 * @param script_text Script text.
 * @return bool result.
 */
bool pxc_player_load_script(PxcPlayer* player, const char* script_text);
/**
 * Start for PXC player.
 * @param player Player.
 */
void pxc_player_start(PxcPlayer* player);
/**
 * Step for PXC player.
 * @param player Player.
 * @param delta_ms Delta ms.
 */
void pxc_player_step(PxcPlayer* player, int delta_ms);
/**
 * PXC player advance input.
 * @param player Player.
 * @return bool result.
 */
bool pxc_player_advance_input(PxcPlayer* player);
/**
 * PXC player choose.
 * @param player Player.
 * @param choice_index Choice index.
 * @return bool result.
 */
bool pxc_player_choose(PxcPlayer* player, int choice_index);
/**
 * Is finished for PXC player.
 * @param player Player.
 * @return bool result.
 */
bool pxc_player_is_finished(const PxcPlayer* player);

#endif /* PXC_PLAYER_H */
