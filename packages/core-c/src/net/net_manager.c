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

#include "net_manager.h"
#include "vendor/cJSON.h"
#include <math.h>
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
 * Sends JSON object.
 * @param nm Nm.
 * @param root Root.
 * @return bool result.
 */
static bool send_json_object(NetManager* nm, cJSON* root) {
    if (!nm || !root || !nm->connected || !nm->send_fn) {
        if (root) cJSON_Delete(root);
        return false;
    }
    char* serialized = cJSON_PrintUnformatted(root);
    cJSON_Delete(root);
    if (!serialized) return false;
    bool ok = nm->send_fn(serialized, nm->send_user_data);
    free(serialized);
    return ok;
}

/**
 * Emits NET event.
 * @param nm Nm.
 * @param ev Ev.
 * @param type_name Type name.
 * @param payload_json Payload json.
 */
static void emit_net_event(NetManager* nm, EventType ev, const char* type_name,
                           const char* payload_json) {
    if (nm && nm->on_event_fn) {
        nm->on_event_fn(ev, type_name ? type_name : "", payload_json ? payload_json : "{}",
                        nm->event_user_data);
    }
}

/**
 * Init for NET manager.
 * @param nm Nm.
 * @param server_url Server url.
 * @param client_id Client id.
 */
void net_manager_init(NetManager* nm, const char* server_url, const char* client_id) {
    if (!nm) return;
    memset(nm, 0, sizeof(NetManager));
    copy_str(nm->server_url, sizeof(nm->server_url), server_url);
    copy_str(nm->client_id, sizeof(nm->client_id), client_id);
    nm->last_facing = DIR_S;
}

/**
 * Set transport for NET manager.
 * @param nm Nm.
 * @param send_fn Send fn.
 * @param user_data User data.
 */
void net_manager_set_transport(NetManager* nm, NetSendFn send_fn, void* user_data) {
    if (!nm) return;
    nm->send_fn = send_fn;
    nm->send_user_data = user_data;
}

/**
 * Set event callback for NET manager.
 * @param nm Nm.
 * @param on_event_fn On event fn.
 * @param user_data User data.
 */
void net_manager_set_event_callback(NetManager* nm, NetEventFn on_event_fn, void* user_data) {
    if (!nm) return;
    nm->on_event_fn = on_event_fn;
    nm->event_user_data = user_data;
}

/**
 * Set connected for NET manager.
 * @param nm Nm.
 * @param connected Connected.
 */
void net_manager_set_connected(NetManager* nm, bool connected) {
    if (!nm) return;
    bool was = nm->connected;
    nm->connected = connected;
    if (!connected) {
        nm->has_last_avatar = false;
    }
    if (connected && !was) {
        emit_net_event(nm, EVENT_NET_CONNECT, "connect", "{}");
    } else if (!connected && was) {
        emit_net_event(nm, EVENT_NET_DISCONNECT, "disconnect", "{}");
    }
}

/**
 * NET manager join zone.
 * @param nm Nm.
 * @param zone_id Zone id.
 * @return bool result.
 */
bool net_manager_join_zone(NetManager* nm, const char* zone_id) {
    if (!nm || !zone_id || zone_id[0] == '\0') return false;
    copy_str(nm->current_zone, sizeof(nm->current_zone), zone_id);
    nm->has_last_avatar = false;

    cJSON* root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "join-zone");
    cJSON_AddStringToObject(root, "zoneId", zone_id);
    cJSON_AddStringToObject(root, "clientId", nm->client_id);
    return send_json_object(nm, root);
}

/**
 * Send avatar update for NET manager.
 * @param nm Nm.
 * @param x X.
 * @param y Y.
 * @param z Z.
 * @param facing Facing.
 * @return bool result.
 */
bool net_manager_send_avatar_update(NetManager* nm, float x, float y, float z, Direction facing) {
    if (!nm || !nm->connected) return false;
    const float eps = 0.001f;
    if (nm->has_last_avatar &&
        fabsf(x - nm->last_x) < eps &&
        fabsf(y - nm->last_y) < eps &&
        fabsf(z - nm->last_z) < eps &&
        facing == nm->last_facing) {
        /* Delta suppression: skip redundant frame when avatar state has not changed */
        return true;
    }

    cJSON* root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "update-avatar");
    cJSON_AddStringToObject(root, "zoneId", nm->current_zone);
    cJSON_AddStringToObject(root, "clientId", nm->client_id);

    cJSON* pos = cJSON_CreateArray();
    cJSON_AddItemToArray(pos, cJSON_CreateNumber(x));
    cJSON_AddItemToArray(pos, cJSON_CreateNumber(y));
    cJSON_AddItemToArray(pos, cJSON_CreateNumber(z));
    cJSON_AddItemToObject(root, "position", pos);
    cJSON_AddNumberToObject(root, "facing", (int)direction_from_facing((int)facing));

    bool sent = send_json_object(nm, root);
    if (sent) {
        nm->has_last_avatar = true;
        nm->last_x = x;
        nm->last_y = y;
        nm->last_z = z;
        nm->last_facing = facing;
    }
    return sent;
}

/**
 * Send turn commit for NET manager.
 * @param nm Nm.
 * @param session_id Session id.
 * @param turn_number Turn number.
 * @param actions_json Actions json.
 * @return bool result.
 */
bool net_manager_send_turn_commit(NetManager* nm, const char* session_id, int turn_number,
                                  const char* actions_json) {
    if (!nm || !session_id) return false;
    copy_str(nm->current_session, sizeof(nm->current_session), session_id);

    cJSON* root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "turn-commit");
    cJSON_AddStringToObject(root, "sessionId", session_id);
    cJSON_AddStringToObject(root, "clientId", nm->client_id);
    cJSON_AddNumberToObject(root, "turn", turn_number);

    cJSON* actions = actions_json ? cJSON_Parse(actions_json) : NULL;
    if (!actions) actions = cJSON_CreateArray();
    cJSON_AddItemToObject(root, "actions", actions);
    return send_json_object(nm, root);
}

/**
 * Send vote for NET manager.
 * @param nm Nm.
 * @param session_id Session id.
 * @param choice_id Choice id.
 * @return bool result.
 */
bool net_manager_send_vote(NetManager* nm, const char* session_id, const char* choice_id) {
    if (!nm || !session_id || !choice_id) return false;
    cJSON* root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "session-vote");
    cJSON_AddStringToObject(root, "sessionId", session_id);
    cJSON_AddStringToObject(root, "clientId", nm->client_id);
    cJSON_AddStringToObject(root, "choice", choice_id);
    return send_json_object(nm, root);
}

/**
 * Upload shared data for NET manager.
 * @param nm Nm.
 * @param category Category.
 * @param key Key.
 * @param payload_json Payload json.
 * @return bool result.
 */
bool net_manager_upload_shared_data(NetManager* nm, const char* category, const char* key,
                                    const char* payload_json) {
    if (!nm || !category || !key) return false;
    cJSON* root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "shared-data-upload");
    cJSON_AddStringToObject(root, "category", category);
    cJSON_AddStringToObject(root, "key", key);
    cJSON_AddStringToObject(root, "clientId", nm->client_id);

    cJSON* data = payload_json ? cJSON_Parse(payload_json) : NULL;
    if (!data) data = cJSON_CreateObject();
    cJSON_AddItemToObject(root, "data", data);
    return send_json_object(nm, root);
}

/**
 * Send custom event for NET manager.
 * @param nm Nm.
 * @param event_name Event name.
 * @param payload_json Payload json.
 * @return bool result.
 */
bool net_manager_send_custom_event(NetManager* nm, const char* event_name,
                                   const char* payload_json) {
    if (!nm || !event_name) return false;
    cJSON* root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "custom-event");
    cJSON_AddStringToObject(root, "event", event_name);
    cJSON_AddStringToObject(root, "zoneId", nm->current_zone);
    cJSON_AddStringToObject(root, "clientId", nm->client_id);

    cJSON* payload = payload_json ? cJSON_Parse(payload_json) : NULL;
    if (!payload) payload = cJSON_CreateObject();
    cJSON_AddItemToObject(root, "payload", payload);
    return send_json_object(nm, root);
}

/**
 * Handle message for NET manager.
 * @param nm Nm.
 * @param json_frame Json frame.
 * @return bool result.
 */
bool net_manager_handle_message(NetManager* nm, const char* json_frame) {
    if (!nm || !json_frame) return false;
    cJSON* root = cJSON_Parse(json_frame);
    if (!root || !cJSON_IsObject(root)) {
        if (root) cJSON_Delete(root);
        emit_net_event(nm, EVENT_NET_ERROR, "parse-error", "{}");
        return false;
    }

    const cJSON* type_item = cJSON_GetObjectItemCaseSensitive(root, "type");
    if (!cJSON_IsString(type_item) || !type_item->valuestring) {
        cJSON_Delete(root);
        return false;
    }

    const char* msg_type = type_item->valuestring;
    EventType ev = EVENT_PLAYER_UPDATE;
    if (strcmp(msg_type, "player-joined") == 0 || strcmp(msg_type, "join-zone") == 0) {
        ev = EVENT_PLAYER_JOIN;
    } else if (strcmp(msg_type, "player-left") == 0) {
        ev = EVENT_PLAYER_LEAVE;
    } else if (strcmp(msg_type, "update-avatar") == 0 || strcmp(msg_type, "zone-state") == 0) {
        ev = EVENT_PLAYER_UPDATE;
    } else if (strcmp(msg_type, "chat") == 0 || strcmp(msg_type, "session-commentary") == 0) {
        ev = EVENT_CHAT_MESSAGE;
    } else if (strcmp(msg_type, "error") == 0) {
        ev = EVENT_NET_ERROR;
    }

    emit_net_event(nm, ev, msg_type, json_frame);
    cJSON_Delete(root);
    return true;
}
