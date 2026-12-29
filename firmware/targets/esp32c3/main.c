/*
 * Trace ESP32-C3 Reference Application Entrypoint
 *
 * Bridges ESP-IDF peripherals (GPIO deep-sleep ext1/gpio wakeup, UART1 NMEA,
 * SPIFFS/LittleFS flash, NimBLE GATT server, LEDC PWM) to firmware/core/.
 */

#include "pins_esp32c3.h"
#include "../../core/ble_sync.h"
#include "../../core/state_machine.h"

static TraceFsm g_fsm;
static TraceBleSync g_ble_sync;

void trace_esp32c3_init(const TraceHal *board_hal, uint32_t next_session_id) {
    trace_fsm_init(&g_fsm, board_hal, next_session_id);
    trace_ble_sync_init(&g_ble_sync, board_hal);
}

void trace_esp32c3_poll(void) {
    TraceEvent tick = {.type = TRACE_EVT_TICK};
    trace_fsm_handle_event(&g_fsm, &tick);

    if (g_ble_sync.end_sync_requested) {
        g_ble_sync.end_sync_requested = false;
        TraceEvent done = {.type = TRACE_EVT_BLE_SYNC_DONE};
        trace_fsm_handle_event(&g_fsm, &done);
    }
}
