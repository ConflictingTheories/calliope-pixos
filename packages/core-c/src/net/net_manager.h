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
 * Native C Multiplayer & Server v2 Protocol Manager (Roadmap §4).
 *
 * Implements the `packages/server/src/v2` JSON WebSocket wire protocol
 * (`join-zone`, `update-avatar`, `turn-commit`, `session-vote`,
 * `shared-data-upload`, `custom-event`) behind a transport-agnostic callback
 * so desktop, handheld (mongoose / libwebsockets + mbedTLS), and headless
 * tests share identical framing, delta suppression, and event dispatch.
 */

#ifndef PIXOS_NET_MANAGER_H
#define PIXOS_NET_MANAGER_H

#include <stdbool.h>
#include <stddef.h>
#include "generated/directions.h"
#include "generated/events.h"

#define NET_MAX_URL 256
#define NET_MAX_ID 64
#define NET_MAX_PAYLOAD 2048

typedef bool (*NetSendFn)(const char* json_frame, void* user_data);
typedef void (*NetEventFn)(EventType event_type, const char* type_name,
                           const char* payload_json, void* user_data);

typedef struct {
    char server_url[NET_MAX_URL];
    char client_id[NET_MAX_ID];
    char current_zone[NET_MAX_ID];
    char current_session[NET_MAX_ID];

    bool connected;
    bool has_last_avatar;
    float last_x;
    float last_y;
    float last_z;
    Direction last_facing;

    NetSendFn send_fn;
    void* send_user_data;

    NetEventFn on_event_fn;
    void* event_user_data;
} NetManager;

void net_manager_init(NetManager* nm, const char* server_url, const char* client_id);
void net_manager_set_transport(NetManager* nm, NetSendFn send_fn, void* user_data);
void net_manager_set_event_callback(NetManager* nm, NetEventFn on_event_fn, void* user_data);
void net_manager_set_connected(NetManager* nm, bool connected);

/* Outbound server/v2 protocol messages */
bool net_manager_join_zone(NetManager* nm, const char* zone_id);
bool net_manager_send_avatar_update(NetManager* nm, float x, float y, float z, Direction facing);
bool net_manager_send_turn_commit(NetManager* nm, const char* session_id, int turn_number,
                                  const char* actions_json);
bool net_manager_send_vote(NetManager* nm, const char* session_id, const char* choice_id);
bool net_manager_upload_shared_data(NetManager* nm, const char* category, const char* key,
                                    const char* payload_json);
bool net_manager_send_custom_event(NetManager* nm, const char* event_name,
                                   const char* payload_json);

/* Inbound JSON frame parser & EventType dispatcher */
bool net_manager_handle_message(NetManager* nm, const char* json_frame);

#endif /* PIXOS_NET_MANAGER_H */
