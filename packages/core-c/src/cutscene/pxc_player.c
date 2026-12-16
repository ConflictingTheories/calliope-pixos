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

#include "pxc_player.h"
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/**
 * Copys str.
 * @param dst Dst.
 * @param dst_size Dst size.
 * @param src Src.
 */
static void copy_str(char* dst, size_t dst_size, const char* src) {
    if (!dst || dst_size == 0) return;
    if (!src) {
        dst[0] = '\0';
        return;
    }
    snprintf(dst, dst_size, "%s", src);
}

/**
 * Trim inplace.
 * @param s S.
 */
static void trim_inplace(char* s) {
    if (!s) return;
    size_t len = strlen(s);
    while (len > 0 && isspace((unsigned char)s[len - 1])) {
        s[--len] = '\0';
    }
    char* start = s;
    while (*start && isspace((unsigned char)*start)) {
        start++;
    }
    if (start != s) {
        memmove(s, start, strlen(start) + 1);
    }
}

/**
 * Finds label.
 * @param player Player.
 * @param label Label.
 * @return int result.
 */
static int find_label(const PxcPlayer* player, const char* label) {
    if (!player || !label) return -1;
    for (int i = 0; i < player->label_count; i++) {
        if (strcmp(player->labels[i].name, label) == 0) {
            return player->labels[i].node_index;
        }
    }
    return -1;
}

/**
 * Evaluates flag truthy.
 * @param flags Flags.
 * @param key Key.
 * @return bool result.
 */
static bool eval_flag_truthy(const GameFlags* flags, const char* key) {
    if (!flags || !key || !game_flags_has(flags, key)) return false;
    switch (game_flags_get_type(flags, key)) {
        case FLAG_TYPE_BOOL:
            return game_flags_get_bool(flags, key, false);
        case FLAG_TYPE_NUMBER:
            return game_flags_get_number(flags, key, 0.0) != 0.0;
        case FLAG_TYPE_STRING: {
            const char* s = game_flags_get_string(flags, key);
            return s != NULL && s[0] != '\0';
        }
        default:
            return false;
    }
}

/**
 * Init for PXC player.
 * @param player Player.
 * @param flags Flags.
 */
void pxc_player_init(PxcPlayer* player, GameFlags* flags) {
    if (!player) return;
    memset(player, 0, sizeof(PxcPlayer));
    player->flags = flags;
    player->state = PXC_STATE_IDLE;
}

/**
 * Load script for PXC player.
 * @param player Player.
 * @param script_text Script text.
 * @return bool result.
 */
bool pxc_player_load_script(PxcPlayer* player, const char* script_text) {
    if (!player || !script_text) return false;
    GameFlags* saved_flags = player->flags;
    pxc_player_init(player, saved_flags);

    const char* cursor = script_text;
    char line[1024];

    while (*cursor != '\0' && player->node_count < PXC_MAX_NODES) {
        size_t len = 0;
        while (cursor[len] != '\0' && cursor[len] != '\n' && len < sizeof(line) - 1) {
            line[len] = cursor[len];
            len++;
        }
        line[len] = '\0';
        cursor += len;
        if (*cursor == '\n') cursor++;

        trim_inplace(line);
        if (line[0] == '\0' || line[0] == '#') continue;

        /* Group consecutive "? Choice -> label" lines into one CHOICE node */
        if (line[0] == '?' && (line[1] == ' ' || line[1] == '\t')) {
            char* arrow = strstr(line + 1, "->");
            if (arrow) {
                char opt_text[PXC_MAX_TEXT];
                char opt_label[PXC_MAX_NAME];
                size_t text_len = (size_t)(arrow - (line + 1));
                if (text_len >= sizeof(opt_text)) text_len = sizeof(opt_text) - 1;
                memcpy(opt_text, line + 1, text_len);
                opt_text[text_len] = '\0';
                trim_inplace(opt_text);
                copy_str(opt_label, sizeof(opt_label), arrow + 2);
                trim_inplace(opt_label);

                PxcNode* target = NULL;
                if (player->node_count > 0 &&
                    player->nodes[player->node_count - 1].type == PXC_NODE_CHOICE) {
                    target = &player->nodes[player->node_count - 1];
                } else {
                    target = &player->nodes[player->node_count++];
                    memset(target, 0, sizeof(PxcNode));
                    target->type = PXC_NODE_CHOICE;
                }
                if (target->choice_count < PXC_MAX_CHOICES) {
                    PxcChoiceOption* opt = &target->choices[target->choice_count++];
                    copy_str(opt->text, sizeof(opt->text), opt_text);
                    copy_str(opt->target_label, sizeof(opt->target_label), opt_label);
                }
            }
            continue;
        }

        PxcNode* node = &player->nodes[player->node_count];
        memset(node, 0, sizeof(PxcNode));

        if (strncmp(line, "@mode ", 6) == 0) {
            node->type = PXC_NODE_MODE;
            copy_str(node->arg1, sizeof(node->arg1), line + 6);
            trim_inplace(node->arg1);
            player->node_count++;
        } else if (strncmp(line, "@backdrop ", 10) == 0) {
            node->type = PXC_NODE_BACKDROP;
            copy_str(node->text, sizeof(node->text), line + 10);
            trim_inplace(node->text);
            player->node_count++;
        } else if (strncmp(line, "@label ", 7) == 0) {
            node->type = PXC_NODE_LABEL;
            copy_str(node->arg1, sizeof(node->arg1), line + 7);
            trim_inplace(node->arg1);
            if (player->label_count < PXC_MAX_LABELS) {
                copy_str(player->labels[player->label_count].name, PXC_MAX_NAME, node->arg1);
                player->labels[player->label_count].node_index = player->node_count;
                player->label_count++;
            }
            player->node_count++;
        } else if (strncmp(line, "@goto ", 6) == 0) {
            node->type = PXC_NODE_GOTO;
            copy_str(node->arg1, sizeof(node->arg1), line + 6);
            trim_inplace(node->arg1);
            player->node_count++;
        } else if (strncmp(line, "@if ", 4) == 0) {
            char* arrow = strstr(line + 4, "->");
            if (arrow) {
                char cond[PXC_MAX_NAME];
                size_t cond_len = (size_t)(arrow - (line + 4));
                if (cond_len >= sizeof(cond)) cond_len = sizeof(cond) - 1;
                memcpy(cond, line + 4, cond_len);
                cond[cond_len] = '\0';
                trim_inplace(cond);

                node->type = PXC_NODE_IF_GOTO;
                if (cond[0] == '!') {
                    node->negate = true;
                    copy_str(node->arg1, sizeof(node->arg1), cond + 1);
                    trim_inplace(node->arg1);
                } else {
                    node->negate = false;
                    copy_str(node->arg1, sizeof(node->arg1), cond);
                }
                copy_str(node->arg2, sizeof(node->arg2), arrow + 2);
                trim_inplace(node->arg2);
                player->node_count++;
            }
        } else if (strncmp(line, "@do setFlag", 11) == 0) {
            const char* name_pos = strstr(line, "name=");
            const char* val_pos = strstr(line, "value=");
            if (name_pos) {
                node->type = PXC_NODE_SET_FLAG;
                name_pos += 5;
                size_t k = 0;
                while (name_pos[k] && name_pos[k] != ',' && name_pos[k] != ']' &&
                       k < sizeof(node->arg1) - 1) {
                    node->arg1[k] = name_pos[k];
                    k++;
                }
                node->arg1[k] = '\0';
                trim_inplace(node->arg1);

                if (val_pos) {
                    val_pos += 6;
                    size_t v = 0;
                    while (val_pos[v] && val_pos[v] != ',' && val_pos[v] != ']' &&
                           v < sizeof(node->arg2) - 1) {
                        node->arg2[v] = val_pos[v];
                        v++;
                    }
                    node->arg2[v] = '\0';
                    trim_inplace(node->arg2);
                } else {
                    copy_str(node->arg2, sizeof(node->arg2), "true");
                }
                player->node_count++;
            }
        } else if (strcmp(line, "@end") == 0) {
            node->type = PXC_NODE_END;
            player->node_count++;
        } else if (strcmp(line, "waitInput") == 0) {
            node->type = PXC_NODE_WAIT_INPUT;
            player->node_count++;
        } else if (strncmp(line, "wait ", 5) == 0) {
            node->type = PXC_NODE_WAIT;
            node->duration_ms = atoi(line + 5);
            if (node->duration_ms < 0) node->duration_ms = 0;
            player->node_count++;
        } else {
            char* colon = strchr(line, ':');
            if (colon && colon > line) {
                char speaker[PXC_MAX_NAME];
                size_t slen = (size_t)(colon - line);
                const char* sstart = (line[0] == '*') ? line + 1 : line;
                if (line[0] == '*') slen--;
                if (slen >= sizeof(speaker)) slen = sizeof(speaker) - 1;
                memcpy(speaker, sstart, slen);
                speaker[slen] = '\0';
                trim_inplace(speaker);

                char* text_start = colon + 1;
                while (*text_start && isspace((unsigned char)*text_start)) text_start++;
                if (*text_start == '[') {
                    char* close_bracket = strchr(text_start, ']');
                    if (close_bracket) {
                        text_start = close_bracket + 1;
                        while (*text_start && isspace((unsigned char)*text_start)) text_start++;
                    }
                }

                node->type = PXC_NODE_DIALOGUE;
                copy_str(node->arg1, sizeof(node->arg1), speaker);
                copy_str(node->text, sizeof(node->text), text_start);
                player->node_count++;
            }
        }
    }

    return player->node_count > 0;
}

/**
 * Pause for execute until.
 * @param player Player.
 */
static void execute_until_pause(PxcPlayer* player) {
    int guard = 0;
    while (player->state == PXC_STATE_RUNNING && player->pc < player->node_count && guard++ < 512) {
        const PxcNode* node = &player->nodes[player->pc];
        switch (node->type) {
            case PXC_NODE_MODE:
                player->live_mode = (strcmp(node->arg1, "live") == 0);
                player->pc++;
                break;
            case PXC_NODE_BACKDROP:
                copy_str(player->current_backdrop, sizeof(player->current_backdrop), node->text);
                player->pc++;
                break;
            case PXC_NODE_LABEL:
                player->pc++;
                break;
            case PXC_NODE_GOTO: {
                int target = find_label(player, node->arg1);
                if (target >= 0) {
                    player->pc = target + 1;
                } else {
                    player->pc++;
                }
                break;
            }
            case PXC_NODE_IF_GOTO: {
                bool cond = eval_flag_truthy(player->flags, node->arg1);
                if (node->negate) cond = !cond;
                if (cond) {
                    int target = find_label(player, node->arg2);
                    player->pc = (target >= 0) ? (target + 1) : (player->pc + 1);
                } else {
                    player->pc++;
                }
                break;
            }
            case PXC_NODE_SET_FLAG:
                if (player->flags) {
                    if (strcmp(node->arg2, "true") == 0) {
                        game_flags_set_bool(player->flags, node->arg1, true);
                    } else if (strcmp(node->arg2, "false") == 0) {
                        game_flags_set_bool(player->flags, node->arg1, false);
                    } else {
                        char* endptr = NULL;
                        double num = strtod(node->arg2, &endptr);
                        if (endptr && *endptr == '\0' && node->arg2[0] != '\0') {
                            game_flags_set_number(player->flags, node->arg1, num);
                        } else {
                            game_flags_set_string(player->flags, node->arg1, node->arg2);
                        }
                    }
                }
                player->pc++;
                break;
            case PXC_NODE_DIALOGUE:
                copy_str(player->current_speaker, sizeof(player->current_speaker), node->arg1);
                copy_str(player->current_dialogue, sizeof(player->current_dialogue), node->text);
                player->pc++;
                player->state = PXC_STATE_WAITING_INPUT;
                return;
            case PXC_NODE_WAIT:
                player->wait_remaining_ms = node->duration_ms;
                player->pc++;
                player->state = PXC_STATE_WAITING_TIME;
                return;
            case PXC_NODE_WAIT_INPUT:
                player->pc++;
                player->state = PXC_STATE_WAITING_INPUT;
                return;
            case PXC_NODE_CHOICE:
                player->active_choice_count = node->choice_count;
                for (int i = 0; i < node->choice_count; i++) {
                    player->active_choices[i] = node->choices[i];
                }
                player->pc++;
                player->state = PXC_STATE_WAITING_CHOICE;
                return;
            case PXC_NODE_END:
                player->state = PXC_STATE_FINISHED;
                return;
            default:
                player->pc++;
                break;
        }
    }

    if (player->state == PXC_STATE_RUNNING && player->pc >= player->node_count) {
        player->state = PXC_STATE_FINISHED;
    }
}

/**
 * Start for PXC player.
 * @param player Player.
 */
void pxc_player_start(PxcPlayer* player) {
    if (!player) return;
    player->pc = 0;
    player->state = (player->node_count > 0) ? PXC_STATE_RUNNING : PXC_STATE_FINISHED;
    execute_until_pause(player);
}

/**
 * Step for PXC player.
 * @param player Player.
 * @param delta_ms Delta ms.
 */
void pxc_player_step(PxcPlayer* player, int delta_ms) {
    if (!player) return;
    if (player->state == PXC_STATE_WAITING_TIME) {
        player->wait_remaining_ms -= delta_ms;
        if (player->wait_remaining_ms <= 0) {
            player->wait_remaining_ms = 0;
            player->state = PXC_STATE_RUNNING;
            execute_until_pause(player);
        }
    }
}

/**
 * PXC player advance input.
 * @param player Player.
 * @return bool result.
 */
bool pxc_player_advance_input(PxcPlayer* player) {
    if (!player || player->state != PXC_STATE_WAITING_INPUT) return false;
    player->state = PXC_STATE_RUNNING;
    execute_until_pause(player);
    return true;
}

/**
 * PXC player choose.
 * @param player Player.
 * @param choice_index Choice index.
 * @return bool result.
 */
bool pxc_player_choose(PxcPlayer* player, int choice_index) {
    if (!player || player->state != PXC_STATE_WAITING_CHOICE) return false;
    if (choice_index < 0 || choice_index >= player->active_choice_count) return false;

    int target = find_label(player, player->active_choices[choice_index].target_label);
    player->active_choice_count = 0;
    if (target >= 0) {
        player->pc = target + 1;
    }
    player->state = PXC_STATE_RUNNING;
    execute_until_pause(player);
    return true;
}

/**
 * Is finished for PXC player.
 * @param player Player.
 * @return bool result.
 */
bool pxc_player_is_finished(const PxcPlayer* player) {
    return !player || player->state == PXC_STATE_FINISHED;
}
