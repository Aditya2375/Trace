#include "../core/ble_sync.h"
#include "../core/crc32.h"
#include "../core/gps_log.h"
#include "../core/state_machine.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

#define MAX_MOCK_SESSIONS 8
#define MAX_SESSION_BYTES 8192
#define MAX_NOTIFIES 128

typedef struct {
    bool used;
    uint32_t session_id;
    uint32_t size_bytes;
    uint8_t data[MAX_SESSION_BYTES];
} MockSession;

typedef struct {
    uint64_t time_ms;
    uint32_t rtc_unix;
    uint8_t battery_pct;
    bool gps_on;
    bool ble_on;
    bool entered_deep_sleep;
    TraceLedPattern last_led;
    TraceHapticPattern last_haptic;
    int haptic_count;
    TraceHapticPattern haptics[32];
    uint8_t agps_buf[256];
    size_t agps_len;

    MockSession sessions[MAX_MOCK_SESSIONS];
    int flash_write_calls;

    size_t notify_count;
    uint8_t notifies[MAX_NOTIFIES][256];
    size_t notify_lens[MAX_NOTIFIES];
} MockBoard;

static uint64_t mock_get_time_ms(void *ctx) { return ((MockBoard *)ctx)->time_ms; }
static uint32_t mock_get_rtc_unix(void *ctx) { return ((MockBoard *)ctx)->rtc_unix; }
static void mock_set_rtc_unix(void *ctx, uint32_t u) { ((MockBoard *)ctx)->rtc_unix = u; }
static void mock_gps_power(void *ctx, bool on) { ((MockBoard *)ctx)->gps_on = on; }

static void mock_gps_feed_agps(void *ctx, const uint8_t *data, size_t len) {
    MockBoard *b = (MockBoard *)ctx;
    if (b->agps_len + len <= sizeof(b->agps_buf)) {
        memcpy(&b->agps_buf[b->agps_len], data, len);
        b->agps_len += len;
    }
}

static void mock_ble_adv(void *ctx, bool on) { ((MockBoard *)ctx)->ble_on = on; }

static bool mock_ble_notify(void *ctx, const uint8_t *data, size_t len) {
    MockBoard *b = (MockBoard *)ctx;
    if (b->notify_count >= MAX_NOTIFIES || len > 256u) {
        return false;
    }
    memcpy(b->notifies[b->notify_count], data, len);
    b->notify_lens[b->notify_count] = len;
    b->notify_count++;
    return true;
}

static void mock_led_set(void *ctx, TraceLedPattern p) { ((MockBoard *)ctx)->last_led = p; }

static void mock_haptic_play(void *ctx, TraceHapticPattern p) {
    MockBoard *b = (MockBoard *)ctx;
    b->last_haptic = p;
    if (b->haptic_count < 32) {
        b->haptics[b->haptic_count++] = p;
    }
}

static uint8_t mock_battery_pct(void *ctx) { return ((MockBoard *)ctx)->battery_pct; }
static void mock_deep_sleep(void *ctx) { ((MockBoard *)ctx)->entered_deep_sleep = true; }

static MockSession *find_or_alloc_session(MockBoard *b, uint32_t session_id, bool create) {
    for (int i = 0; i < MAX_MOCK_SESSIONS; i++) {
        if (b->sessions[i].used && b->sessions[i].session_id == session_id) {
            return &b->sessions[i];
        }
    }
    if (!create) {
        return NULL;
    }
    for (int i = 0; i < MAX_MOCK_SESSIONS; i++) {
        if (!b->sessions[i].used) {
            memset(&b->sessions[i], 0, sizeof(b->sessions[i]));
            b->sessions[i].used = true;
            b->sessions[i].session_id = session_id;
            return &b->sessions[i];
        }
    }
    return NULL;
}

static bool mock_flash_write(void *ctx, uint32_t session_id, uint32_t offset,
                             const uint8_t *data, size_t len) {
    MockBoard *b = (MockBoard *)ctx;
    b->flash_write_calls++;
    MockSession *s = find_or_alloc_session(b, session_id, true);
    if (!s || offset + len > MAX_SESSION_BYTES) {
        return false;
    }
    memcpy(&s->data[offset], data, len);
    if (offset + len > s->size_bytes) {
        s->size_bytes = offset + (uint32_t)len;
    }
    return true;
}

static bool mock_flash_read(void *ctx, uint32_t session_id, uint32_t offset,
                            uint8_t *out, size_t len) {
    MockBoard *b = (MockBoard *)ctx;
    MockSession *s = find_or_alloc_session(b, session_id, false);
    if (!s || offset + len > s->size_bytes) {
        return false;
    }
    memcpy(out, &s->data[offset], len);
    return true;
}

static bool mock_flash_delete(void *ctx, uint32_t session_id) {
    MockBoard *b = (MockBoard *)ctx;
    MockSession *s = find_or_alloc_session(b, session_id, false);
    if (!s) {
        return false;
    }
    s->used = false;
    return true;
}

static bool mock_flash_list(void *ctx, TraceSessionMeta *out, size_t max_count,
                            size_t *out_count) {
    MockBoard *b = (MockBoard *)ctx;
    size_t n = 0u;
    for (int i = 0; i < MAX_MOCK_SESSIONS && n < max_count; i++) {
        if (b->sessions[i].used && b->sessions[i].size_bytes >= 24u) {
            MockSession *s = &b->sessions[i];
            out[n].session_id = s->session_id;
            out[n].size_bytes = s->size_bytes;
            /* Payload CRC covers [0 .. size_bytes - 8) when finalized */
            out[n].crc32 = trace_crc32(s->data, s->size_bytes - 8u);
            out[n].finalized = true;
            n++;
        }
    }
    *out_count = n;
    return true;
}

static uint32_t mock_flash_free(void *ctx) {
    (void)ctx;
    return 4u * 1024u * 1024u;
}

static void init_mock_hal(MockBoard *board, TraceHal *hal) {
    memset(board, 0, sizeof(*board));
    board->rtc_unix = 1767000000u;
    board->battery_pct = 85u;

    hal->ctx = board;
    hal->get_time_ms = mock_get_time_ms;
    hal->get_rtc_unix = mock_get_rtc_unix;
    hal->set_rtc_unix = mock_set_rtc_unix;
    hal->gps_power = mock_gps_power;
    hal->gps_feed_agps = mock_gps_feed_agps;
    hal->ble_set_advertising = mock_ble_adv;
    hal->ble_notify = mock_ble_notify;
    hal->led_set = mock_led_set;
    hal->haptic_play = mock_haptic_play;
    hal->get_battery_pct = mock_battery_pct;
    hal->enter_deep_sleep = mock_deep_sleep;
    hal->flash_write = mock_flash_write;
    hal->flash_read = mock_flash_read;
    hal->flash_delete = mock_flash_delete;
    hal->flash_list = mock_flash_list;
    hal->flash_free_bytes = mock_flash_free;
}

static void test_struct_sizes_and_crc32(void) {
    assert(sizeof(GpsPoint) == 12u);
    assert(sizeof(GpsPointEx) == 14u);
    assert(sizeof(TraceSessionHeader) == 16u);
    assert(sizeof(TraceSessionFooter) == 8u);

    const uint8_t vec[] = "123456789";
    assert(trace_crc32(vec, 9u) == 0xCBF43926u);
    printf("[PASS] test_struct_sizes_and_crc32\n");
}

static void test_fsm_lifecycle_and_batch_flush(void) {
    MockBoard board;
    TraceHal hal;
    init_mock_hal(&board, &hal);

    TraceFsm fsm;
    trace_fsm_init(&fsm, &hal, 1u);
    assert(fsm.state == TRACE_STATE_DEEP_SLEEP);

    /* Power long-press wakes into Standby/Acquiring */
    TraceEvent evt = {.type = TRACE_EVT_BTN_POWER_LONG};
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_STANDBY_ACQUIRING);
    assert(board.gps_on == true);
    assert(board.ble_on == false);
    assert(board.last_led == TRACE_LED_ACQUIRING_PULSE);

    /* Cannot start recording before 3D fix */
    evt.type = TRACE_EVT_BTN_START_STOP;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_STANDBY_ACQUIRING);
    assert(board.last_haptic == TRACE_HAPTIC_ERROR);

    /* 3D Fix turns LED solid and gives ready buzz */
    evt.type = TRACE_EVT_GPS_FIX_3D;
    trace_fsm_handle_event(&fsm, &evt);
    assert(board.last_led == TRACE_LED_FIX_SOLID);
    assert(board.last_haptic == TRACE_HAPTIC_READY_SHORT);

    /* Start recording -> 2 short buzzes */
    evt.type = TRACE_EVT_BTN_START_STOP;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_RECORDING);
    assert(board.last_haptic == TRACE_HAPTIC_START_TWO_SHORT);
    assert(board.flash_write_calls == 1); /* Header written */

    /* Log 15 points at 1 Hz; batch size 12 triggers periodic flash flush */
    for (int i = 0; i < 15; i++) {
        board.time_ms += 1000u;
        TraceEvent s = {
            .type = TRACE_EVT_GPS_SAMPLE,
            .sample = {
                .timestamp_unix = board.rtc_unix + (uint32_t)i,
                .lat_e7 = 377749000 + i * 100,
                .lon_e7 = -1224194000 + i * 80,
            },
        };
        trace_fsm_handle_event(&fsm, &s);
    }
    assert(board.flash_write_calls == 2); /* Header + first 12-point batch */
    assert(board.sessions[0].size_bytes == 16u + 12u * 12u);

    /* Stop recording -> flushes remaining 3 points + 8-byte EOF footer */
    evt.type = TRACE_EVT_BTN_START_STOP;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_STANDBY_ACQUIRING);
    assert(board.last_haptic == TRACE_HAPTIC_STOP_ONE_LONG);
    assert(board.sessions[0].size_bytes == 16u + 15u * 12u + 8u);

    /* Sync button enables BLE and disables GPS */
    evt.type = TRACE_EVT_BTN_SYNC;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_BLE_SYNC);
    assert(board.ble_on == true);
    assert(board.gps_on == false);

    /* 60s BLE timeout returns to Standby */
    board.time_ms += TRACE_BLE_SYNC_TIMEOUT_MS;
    evt.type = TRACE_EVT_TICK;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_STANDBY_ACQUIRING);
    assert(board.ble_on == false);
    assert(board.gps_on == true);

    /* Standby idle timeout enters Deep Sleep */
    board.time_ms += TRACE_STANDBY_IDLE_TIMEOUT_MS;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_DEEP_SLEEP);
    assert(board.entered_deep_sleep == true);
    printf("[PASS] test_fsm_lifecycle_and_batch_flush\n");
}

static void make_cmd(uint8_t *buf, uint8_t op, const uint8_t *payload, uint16_t plen) {
    buf[0] = op;
    buf[1] = 0u;
    buf[2] = (uint8_t)(plen & 0xFFu);
    buf[3] = (uint8_t)((plen >> 8) & 0xFFu);
    if (plen > 0u && payload) {
        memcpy(&buf[4], payload, plen);
    }
}

static void test_ble_sync_ack_invariant(void) {
    MockBoard board;
    TraceHal hal;
    init_mock_hal(&board, &hal);

    TraceLogger logger;
    assert(trace_log_start(&logger, &hal, 42u, 1u));
    for (int i = 0; i < 20; i++) {
        GpsPoint pt = {
            .timestamp_unix = 1767000000u + (uint32_t)i,
            .lat_e7 = 377749000 + i * 50,
            .lon_e7 = -1224194000 - i * 40,
        };
        assert(trace_log_append(&logger, &pt));
    }
    uint32_t expected_crc = 0u;
    assert(trace_log_stop(&logger, &expected_crc));

    TraceBleSync sync;
    trace_ble_sync_init(&sync, &hal);

    uint8_t cmd[32];
    /* 1. List sessions */
    make_cmd(cmd, TRACE_BLE_CMD_LIST_SESSIONS, NULL, 0u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 4u));
    assert(board.notify_count == 1u);
    assert(board.notifies[0][0] == TRACE_BLE_RSP_SESSION_LIST);

    /* 2. Get session 42 chunks and reassemble */
    uint8_t sid_pl[4] = {42u, 0u, 0u, 0u};
    make_cmd(cmd, TRACE_BLE_CMD_GET_SESSION, sid_pl, 4u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 8u));
    assert(board.notify_count >= 3u);

    uint8_t reassembled[1024];
    size_t reassembled_len = 0u;
    for (size_t i = 1u; i < board.notify_count; i++) {
        assert(board.notifies[i][0] == TRACE_BLE_RSP_DATA_CHUNK);
        uint16_t plen = (uint16_t)board.notifies[i][2] |
                        ((uint16_t)board.notifies[i][3] << 8);
        uint16_t data_len = (uint16_t)(plen - 8u);
        memcpy(&reassembled[reassembled_len], &board.notifies[i][12], data_len);
        reassembled_len += data_len;
    }
    assert(reassembled_len == 16u + 20u * 12u + 8u);
    assert(trace_crc32(reassembled, reassembled_len - 8u) == expected_crc);

    /* 3. Wrong CRC ACK must NOT delete the run */
    uint8_t bad_ack[8] = {42u, 0u, 0u, 0u, 0xDEu, 0xADu, 0xBEu, 0xEFu};
    make_cmd(cmd, TRACE_BLE_CMD_ACK_SESSION, bad_ack, 8u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 12u));
    assert(board.notifies[board.notify_count - 1u][8] == TRACE_BLE_ACK_CRC_MISMATCH);
    assert(board.sessions[0].used == true);

    /* 4. Valid CRC ACK deletes the run */
    uint8_t good_ack[8] = {
        42u, 0u, 0u, 0u,
        (uint8_t)(expected_crc & 0xFFu),
        (uint8_t)((expected_crc >> 8) & 0xFFu),
        (uint8_t)((expected_crc >> 16) & 0xFFu),
        (uint8_t)((expected_crc >> 24) & 0xFFu),
    };
    make_cmd(cmd, TRACE_BLE_CMD_ACK_SESSION, good_ack, 8u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 12u));
    assert(board.notifies[board.notify_count - 1u][8] == TRACE_BLE_ACK_DELETED);
    assert(board.sessions[0].used == false);

    /* 5. Time sync & A-GPS push */
    uint8_t time_pl[4] = {0x10u, 0x20u, 0x30u, 0x69u};
    make_cmd(cmd, TRACE_BLE_CMD_SET_TIME, time_pl, 4u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 8u));
    assert(board.rtc_unix == 0x69302010u);

    uint8_t agps_pl[6] = {0u, 0u, 0xB5u, 0x62u, 0x01u, 0x02u};
    make_cmd(cmd, TRACE_BLE_CMD_PUSH_AGPS, agps_pl, 6u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 10u));
    assert(board.agps_len == 4u);

    make_cmd(cmd, TRACE_BLE_CMD_END_SYNC, NULL, 0u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 4u));
    assert(sync.end_sync_requested == true);

    printf("[PASS] test_ble_sync_ack_invariant\n");
}

static void test_fsm_power_battery_and_ble_error_paths(void) {
    MockBoard board;
    TraceHal hal;
    init_mock_hal(&board, &hal);
    board.battery_pct = 15u; /* Low battery branch */

    TraceFsm fsm;
    trace_fsm_init(&fsm, &hal, 0u);
    assert(fsm.next_session_id == 1u);

    /* Short power press wakes and shows low battery */
    TraceEvent evt = {.type = TRACE_EVT_BTN_POWER_SHORT};
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_STANDBY_ACQUIRING);

    /* Short power press while awake checks battery */
    board.battery_pct = 90u;
    trace_fsm_handle_event(&fsm, &evt);
    assert(board.last_led == TRACE_LED_BATTERY_GOOD);

    /* 3D fix then lost fix */
    evt.type = TRACE_EVT_GPS_FIX_3D;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.has_3d_fix);
    evt.type = TRACE_EVT_GPS_FIX_LOST;
    trace_fsm_handle_event(&fsm, &evt);
    assert(!fsm.has_3d_fix);
    assert(board.last_led == TRACE_LED_ACQUIRING_PULSE);

    /* Re-acquire fix, start recording, test timed tick flush, then power-off during recording */
    evt.type = TRACE_EVT_GPS_FIX_3D;
    trace_fsm_handle_event(&fsm, &evt);
    evt.type = TRACE_EVT_BTN_START_STOP;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_RECORDING);

    TraceEvent s = {
        .type = TRACE_EVT_GPS_SAMPLE,
        .sample = {.timestamp_unix = board.rtc_unix, .lat_e7 = 377749000, .lon_e7 = -1224194000},
    };
    trace_fsm_handle_event(&fsm, &s);
    board.time_ms += TRACE_FLUSH_INTERVAL_MS;
    evt.type = TRACE_EVT_TICK;
    trace_fsm_handle_event(&fsm, &evt);
    assert(board.flash_write_calls >= 2);

    evt.type = TRACE_EVT_BTN_POWER_LONG;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_DEEP_SLEEP);
    assert(!fsm.logger.active);

    /* Enter BLE sync and exit via TRACE_EVT_BLE_SYNC_DONE */
    trace_fsm_handle_event(&fsm, &evt);
    evt.type = TRACE_EVT_BTN_SYNC;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_BLE_SYNC);
    evt.type = TRACE_EVT_BLE_SYNC_DONE;
    trace_fsm_handle_event(&fsm, &evt);
    assert(fsm.state == TRACE_STATE_STANDBY_ACQUIRING);

    /* BLE sync malformed & missing-session edge cases */
    TraceBleSync sync;
    trace_ble_sync_init(&sync, &hal);
    uint8_t short_pkt[2] = {0x01u, 0x00u};
    assert(!trace_ble_sync_handle_rx(&sync, short_pkt, 2u));
    assert(!trace_ble_sync_handle_rx(&sync, NULL, 0u));

    uint8_t cmd[16];
    make_cmd(cmd, 0x7Fu, NULL, 0u);
    assert(!trace_ble_sync_handle_rx(&sync, cmd, 4u));

    uint8_t missing_sid[4] = {99u, 0u, 0u, 0u};
    make_cmd(cmd, TRACE_BLE_CMD_GET_SESSION, missing_sid, 4u);
    assert(!trace_ble_sync_handle_rx(&sync, cmd, 8u));

    uint8_t missing_ack[8] = {99u, 0u, 0u, 0u, 0u, 0u, 0u, 0u};
    make_cmd(cmd, TRACE_BLE_CMD_ACK_SESSION, missing_ack, 8u);
    assert(trace_ble_sync_handle_rx(&sync, cmd, 12u));
    assert(board.notifies[board.notify_count - 1u][8] == TRACE_BLE_ACK_NOT_FOUND);

    make_cmd(cmd, TRACE_BLE_CMD_SET_TIME, missing_sid, 2u);
    assert(!trace_ble_sync_handle_rx(&sync, cmd, 6u));
    make_cmd(cmd, TRACE_BLE_CMD_PUSH_AGPS, missing_sid, 1u);
    assert(!trace_ble_sync_handle_rx(&sync, cmd, 5u));

    printf("[PASS] test_fsm_power_battery_and_ble_error_paths\n");
}

int main(void) {
    test_struct_sizes_and_crc32();
    test_fsm_lifecycle_and_batch_flush();
    test_ble_sync_ack_invariant();
    test_fsm_power_battery_and_ble_error_paths();
    printf("All Trace firmware core tests passed.\n");
    return 0;
}
