#include "../core/ble_sync.h"
#include "../core/crc32.h"
#include "../core/gps_log.h"
#include "../core/state_machine.h"
#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef struct {
    uint64_t time_ms;
    uint32_t rtc_unix;
    uint8_t session_buf[512];
    uint32_t session_len;
    bool session_exists;
} FuzzBoard;

static uint64_t fuzz_time_ms(void *ctx) { return ((FuzzBoard *)ctx)->time_ms; }
static uint32_t fuzz_rtc(void *ctx) { return ((FuzzBoard *)ctx)->rtc_unix; }
static void fuzz_set_rtc(void *ctx, uint32_t u) { ((FuzzBoard *)ctx)->rtc_unix = u; }
static void fuzz_gps_power(void *ctx, bool on) { (void)ctx; (void)on; }
static void fuzz_gps_agps(void *ctx, const uint8_t *d, size_t l) { (void)ctx; (void)d; (void)l; }
static void fuzz_ble_adv(void *ctx, bool on) { (void)ctx; (void)on; }
static bool fuzz_ble_notify(void *ctx, const uint8_t *d, size_t l) {
    (void)ctx; (void)d;
    return l <= 256u;
}
static void fuzz_led(void *ctx, TraceLedPattern p) { (void)ctx; (void)p; }
static void fuzz_haptic(void *ctx, TraceHapticPattern p) { (void)ctx; (void)p; }
static uint8_t fuzz_batt(void *ctx) { (void)ctx; return 80u; }
static void fuzz_sleep(void *ctx) { (void)ctx; }

static bool fuzz_flash_write(void *ctx, uint32_t sid, uint32_t off, const uint8_t *d, size_t l) {
    FuzzBoard *b = (FuzzBoard *)ctx;
    (void)sid;
    if (off + l > sizeof(b->session_buf)) {
        return false;
    }
    memcpy(&b->session_buf[off], d, l);
    if (off + l > b->session_len) {
        b->session_len = off + (uint32_t)l;
    }
    b->session_exists = true;
    return true;
}

static bool fuzz_flash_read(void *ctx, uint32_t sid, uint32_t off, uint8_t *out, size_t l) {
    FuzzBoard *b = (FuzzBoard *)ctx;
    if (!b->session_exists || sid != 1u || off + l > b->session_len) {
        return false;
    }
    memcpy(out, &b->session_buf[off], l);
    return true;
}

static bool fuzz_flash_delete(void *ctx, uint32_t sid) {
    FuzzBoard *b = (FuzzBoard *)ctx;
    if (sid != 1u || !b->session_exists) {
        return false;
    }
    b->session_exists = false;
    return true;
}

static bool fuzz_flash_list(void *ctx, TraceSessionMeta *out, size_t max_c, size_t *out_c) {
    FuzzBoard *b = (FuzzBoard *)ctx;
    if (!b->session_exists || max_c == 0u || b->session_len < 24u) {
        *out_c = 0u;
        return true;
    }
    out[0].session_id = 1u;
    out[0].size_bytes = b->session_len;
    out[0].crc32 = trace_crc32(b->session_buf, b->session_len - 8u);
    out[0].finalized = true;
    *out_c = 1u;
    return true;
}

static uint32_t fuzz_flash_free(void *ctx) { (void)ctx; return 1024u * 1024u; }

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size);

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size) {
    FuzzBoard board;
    memset(&board, 0, sizeof(board));
    board.rtc_unix = 1767000000u;

    TraceHal hal = {
        .ctx = &board,
        .get_time_ms = fuzz_time_ms,
        .get_rtc_unix = fuzz_rtc,
        .set_rtc_unix = fuzz_set_rtc,
        .gps_power = fuzz_gps_power,
        .gps_feed_agps = fuzz_gps_agps,
        .ble_set_advertising = fuzz_ble_adv,
        .ble_notify = fuzz_ble_notify,
        .led_set = fuzz_led,
        .haptic_play = fuzz_haptic,
        .get_battery_pct = fuzz_batt,
        .enter_deep_sleep = fuzz_sleep,
        .flash_write = fuzz_flash_write,
        .flash_read = fuzz_flash_read,
        .flash_delete = fuzz_flash_delete,
        .flash_list = fuzz_flash_list,
        .flash_free_bytes = fuzz_flash_free,
    };

    TraceLogger logger;
    if (trace_log_start(&logger, &hal, 1u, 1u)) {
        GpsPoint pt = {.timestamp_unix = 1767000000u, .lat_e7 = 377749000, .lon_e7 = -1224194000};
        (void)trace_log_append(&logger, &pt);
        (void)trace_log_stop(&logger, NULL);
    }

    TraceBleSync sync;
    trace_ble_sync_init(&sync, &hal);

    /* Feed fuzzer bytes directly and in chunked packets into BLE RX parser */
    (void)trace_ble_sync_handle_rx(&sync, data, size);
    if (size > 4u) {
        size_t mid = size / 2u;
        (void)trace_ble_sync_handle_rx(&sync, data, mid);
        (void)trace_ble_sync_handle_rx(&sync, data + mid, size - mid);
    }

    /* Fuzz state-machine transitions using fuzzer bytes */
    TraceFsm fsm;
    trace_fsm_init(&fsm, &hal, 1u);
    for (size_t i = 0u; i < size && i < 32u; i++) {
        TraceEvent evt = {.type = (TraceEventType)(data[i] % (TRACE_EVT_TICK + 1))};
        if (evt.type == TRACE_EVT_GPS_SAMPLE) {
            evt.sample.timestamp_unix = 1767000000u + (uint32_t)i;
            evt.sample.lat_e7 = 377749000;
            evt.sample.lon_e7 = -1224194000;
        }
        board.time_ms += (uint64_t)data[i] * 1000u;
        trace_fsm_handle_event(&fsm, &evt);
    }

    (void)trace_crc32(data, size);
    return 0;
}
