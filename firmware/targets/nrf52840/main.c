/*
 * Trace nRF52840 Reference Application Entrypoint
 *
 * Bridges board peripherals (GPIO button interrupts, UARTE GPS NMEA stream,
 * QSPI/LittleFS flash, SoftDevice/NimBLE GATT, PWM LED/Haptics, System OFF)
 * to the hardware-agnostic Trace core in firmware/core/.
 */

#include "pins_nrf52840.h"
#include "../../core/ble_sync.h"
#include "../../core/state_machine.h"

static TraceFsm g_fsm;
static TraceBleSync g_ble_sync;

/*
 * Implement TraceHal callbacks against Nordic nRF Connect SDK / Arduino BSP:
 * - hal_gps_power: toggles TRACE_PIN_GPS_PWR_EN load switch
 * - hal_ble_set_advertising: enables/disables GATT service 6E400001-...
 * - hal_flash_write / flash_read / flash_delete / flash_list: QSPI flash / LittleFS
 * - hal_enter_deep_sleep: arms SENSE_LOW on TRACE_PIN_BTN_POWER and enters System OFF
 */
void trace_nrf52840_init(const TraceHal *board_hal, uint32_t next_session_id) {
    trace_fsm_init(&g_fsm, board_hal, next_session_id);
    trace_ble_sync_init(&g_ble_sync, board_hal);
}

void trace_nrf52840_poll(void) {
    TraceEvent tick = {.type = TRACE_EVT_TICK};
    trace_fsm_handle_event(&g_fsm, &tick);

    if (g_ble_sync.end_sync_requested) {
        g_ble_sync.end_sync_requested = false;
        TraceEvent done = {.type = TRACE_EVT_BLE_SYNC_DONE};
        trace_fsm_handle_event(&g_fsm, &done);
    }
}
