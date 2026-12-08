#include "net/net_manager.h"
#include "generated/directions.h"
#include "generated/events.h"
#include "generated/shader_types.h"
#include "vendor/cJSON.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    int send_count;
    char last_sent[2048];
    int event_count;
    EventType last_event;
    char last_event_name[64];
} MockTransport;

static bool mock_send(const char* frame, void* ud) {
    MockTransport* mt = (MockTransport*)ud;
    mt->send_count++;
    snprintf(mt->last_sent, sizeof(mt->last_sent), "%s", frame);
    return true;
}

static void mock_on_event(EventType ev, const char* name, const char* payload, void* ud) {
    (void)payload;
    MockTransport* mt = (MockTransport*)ud;
    mt->event_count++;
    mt->last_event = ev;
    snprintf(mt->last_event_name, sizeof(mt->last_event_name), "%s", name);
}

static void test_v2_protocol_and_delta_suppression(void) {
    MockTransport mt;
    memset(&mt, 0, sizeof(mt));

    NetManager nm;
    net_manager_init(&nm, "ws://localhost:8080/v2", "rg353v-player-1");
    net_manager_set_transport(&nm, mock_send, &mt);
    net_manager_set_event_callback(&nm, mock_on_event, &mt);

    net_manager_set_connected(&nm, true);
    assert(mt.last_event == EVENT_NET_CONNECT);

    assert(net_manager_join_zone(&nm, "emberfall_town"));
    assert(mt.send_count == 1);
    assert(strstr(mt.last_sent, "\"type\":\"join-zone\"") != NULL);
    assert(strstr(mt.last_sent, "\"zoneId\":\"emberfall_town\"") != NULL);

    /* First avatar update sends; identical second update is suppressed */
    assert(net_manager_send_avatar_update(&nm, 4.0f, 7.0f, 1.0f, DIR_E));
    assert(mt.send_count == 2);
    assert(net_manager_send_avatar_update(&nm, 4.0f, 7.0f, 1.0f, DIR_E));
    assert(mt.send_count == 2);

    /* Turning clockwise triggers a fresh update */
    assert(net_manager_send_avatar_update(&nm, 4.0f, 7.0f, 1.0f, direction_rotate_cw(DIR_E)));
    assert(mt.send_count == 3);

    /* Turn commit, vote, shared data, and custom event */
    assert(net_manager_send_turn_commit(&nm, "sess-1", 3, "[{\"op\":\"move\"}]"));
    assert(strstr(mt.last_sent, "\"type\":\"turn-commit\"") != NULL);

    assert(net_manager_send_vote(&nm, "sess-1", "enter_spire"));
    assert(strstr(mt.last_sent, "\"type\":\"session-vote\"") != NULL);

    assert(net_manager_upload_shared_data(&nm, "ghosts", "run-01", "{\"timeMs\":42100}"));
    assert(strstr(mt.last_sent, "\"type\":\"shared-data-upload\"") != NULL);

    assert(net_manager_send_custom_event(&nm, "bell_rung", "{\"zone\":\"spire\"}"));
    assert(strstr(mt.last_sent, "\"type\":\"custom-event\"") != NULL);

    /* Inbound dispatch */
    assert(net_manager_handle_message(&nm, "{\"type\":\"player-joined\",\"clientId\":\"p2\"}"));
    assert(mt.last_event == EVENT_PLAYER_JOIN);

    /* Generated header sanity check */
    assert(direction_opposite(DIR_N) == DIR_S);
    assert(UNIFORM_MAT4 == 5);
}

int main(void) {
    test_v2_protocol_and_delta_suppression();
    printf("[test_net_manager] PASS\n");
    return 0;
}
