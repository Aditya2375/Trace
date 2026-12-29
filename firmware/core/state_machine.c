#include "state_machine.h"
#include <string.h>

static uint64_t now_ms(const TraceFsm *fsm) {
    if (fsm->hal && fsm->hal->get_time_ms) {
        return fsm->hal->get_time_ms(fsm->hal->ctx);
    }
    return 0u;
}

static void show_battery_status(const TraceFsm *fsm) {
    if (!fsm->hal || !fsm->hal->led_set) {
        return;
    }
    uint8_t pct = fsm->hal->get_battery_pct
                      ? fsm->hal->get_battery_pct(fsm->hal->ctx)
                      : 100u;
    fsm->hal->led_set(fsm->hal->ctx,
                      pct >= 25u ? TRACE_LED_BATTERY_GOOD : TRACE_LED_BATTERY_LOW);
}

static void enter_deep_sleep(TraceFsm *fsm) {
    if (fsm->logger.active) {
        trace_log_stop(&fsm->logger, NULL);
    }
    fsm->state = TRACE_STATE_DEEP_SLEEP;
    fsm->has_3d_fix = false;
    fsm->state_entered_ms = now_ms(fsm);
    if (fsm->hal) {
        if (fsm->hal->ble_set_advertising) {
            fsm->hal->ble_set_advertising(fsm->hal->ctx, false);
        }
        if (fsm->hal->gps_power) {
            fsm->hal->gps_power(fsm->hal->ctx, false);
        }
        if (fsm->hal->led_set) {
            fsm->hal->led_set(fsm->hal->ctx, TRACE_LED_OFF);
        }
        if (fsm->hal->enter_deep_sleep) {
            fsm->hal->enter_deep_sleep(fsm->hal->ctx);
        }
    }
}

static void enter_standby(TraceFsm *fsm) {
    uint64_t t = now_ms(fsm);
    fsm->state = TRACE_STATE_STANDBY_ACQUIRING;
    fsm->state_entered_ms = t;
    fsm->last_activity_ms = t;
    if (fsm->hal) {
        if (fsm->hal->ble_set_advertising) {
            fsm->hal->ble_set_advertising(fsm->hal->ctx, false);
        }
        if (fsm->hal->gps_power) {
            fsm->hal->gps_power(fsm->hal->ctx, true);
        }
        if (fsm->hal->led_set) {
            fsm->hal->led_set(fsm->hal->ctx,
                              fsm->has_3d_fix ? TRACE_LED_FIX_SOLID
                                              : TRACE_LED_ACQUIRING_PULSE);
        }
    }
}

static void enter_ble_sync(TraceFsm *fsm) {
    uint64_t t = now_ms(fsm);
    fsm->state = TRACE_STATE_BLE_SYNC;
    fsm->has_3d_fix = false;
    fsm->state_entered_ms = t;
    fsm->last_activity_ms = t;
    if (fsm->hal) {
        if (fsm->hal->gps_power) {
            fsm->hal->gps_power(fsm->hal->ctx, false);
        }
        if (fsm->hal->ble_set_advertising) {
            fsm->hal->ble_set_advertising(fsm->hal->ctx, true);
        }
        if (fsm->hal->led_set) {
            fsm->hal->led_set(fsm->hal->ctx, TRACE_LED_BLE_SYNC_FAST);
        }
        if (fsm->hal->haptic_play) {
            fsm->hal->haptic_play(fsm->hal->ctx, TRACE_HAPTIC_SYNC_START);
        }
    }
}

void trace_fsm_init(TraceFsm *fsm, const TraceHal *hal, uint32_t initial_session_id) {
    memset(fsm, 0, sizeof(*fsm));
    fsm->hal = hal;
    fsm->state = TRACE_STATE_DEEP_SLEEP;
    fsm->next_session_id = initial_session_id > 0u ? initial_session_id : 1u;
    fsm->sample_interval_s = 1u;
    fsm->state_entered_ms = now_ms(fsm);
    fsm->last_activity_ms = fsm->state_entered_ms;
}

void trace_fsm_handle_event(TraceFsm *fsm, const TraceEvent *evt) {
    if (!fsm || !evt) {
        return;
    }
    uint64_t t = now_ms(fsm);

    switch (evt->type) {
    case TRACE_EVT_BTN_POWER_SHORT:
        if (fsm->state == TRACE_STATE_DEEP_SLEEP) {
            show_battery_status(fsm);
            enter_standby(fsm);
        } else {
            fsm->last_activity_ms = t;
            show_battery_status(fsm);
        }
        break;

    case TRACE_EVT_BTN_POWER_LONG:
        if (fsm->state == TRACE_STATE_DEEP_SLEEP) {
            enter_standby(fsm);
        } else {
            enter_deep_sleep(fsm);
        }
        break;

    case TRACE_EVT_BTN_START_STOP:
        fsm->last_activity_ms = t;
        if (fsm->state == TRACE_STATE_STANDBY_ACQUIRING) {
            if (!fsm->has_3d_fix) {
                if (fsm->hal && fsm->hal->haptic_play) {
                    fsm->hal->haptic_play(fsm->hal->ctx, TRACE_HAPTIC_ERROR);
                }
                break;
            }
            if (trace_log_start(&fsm->logger, fsm->hal, fsm->next_session_id,
                                fsm->sample_interval_s)) {
                fsm->next_session_id++;
                fsm->state = TRACE_STATE_RECORDING;
                fsm->state_entered_ms = t;
                if (fsm->hal) {
                    if (fsm->hal->led_set) {
                        fsm->hal->led_set(fsm->hal->ctx, TRACE_LED_RECORDING_BLINK);
                    }
                    if (fsm->hal->haptic_play) {
                        fsm->hal->haptic_play(fsm->hal->ctx, TRACE_HAPTIC_START_TWO_SHORT);
                    }
                }
            }
        } else if (fsm->state == TRACE_STATE_RECORDING) {
            trace_log_stop(&fsm->logger, NULL);
            if (fsm->hal && fsm->hal->haptic_play) {
                fsm->hal->haptic_play(fsm->hal->ctx, TRACE_HAPTIC_STOP_ONE_LONG);
            }
            enter_standby(fsm);
        }
        break;

    case TRACE_EVT_BTN_SYNC:
        if (fsm->state == TRACE_STATE_STANDBY_ACQUIRING) {
            enter_ble_sync(fsm);
        }
        break;

    case TRACE_EVT_GPS_FIX_3D:
        if (fsm->state == TRACE_STATE_STANDBY_ACQUIRING) {
            bool newly_locked = !fsm->has_3d_fix;
            fsm->has_3d_fix = true;
            if (newly_locked && fsm->hal) {
                if (fsm->hal->led_set) {
                    fsm->hal->led_set(fsm->hal->ctx, TRACE_LED_FIX_SOLID);
                }
                if (fsm->hal->haptic_play) {
                    fsm->hal->haptic_play(fsm->hal->ctx, TRACE_HAPTIC_READY_SHORT);
                }
            }
        } else if (fsm->state == TRACE_STATE_RECORDING) {
            fsm->has_3d_fix = true;
        }
        break;

    case TRACE_EVT_GPS_FIX_LOST:
        fsm->has_3d_fix = false;
        if (fsm->state == TRACE_STATE_STANDBY_ACQUIRING && fsm->hal && fsm->hal->led_set) {
            fsm->hal->led_set(fsm->hal->ctx, TRACE_LED_ACQUIRING_PULSE);
        }
        break;

    case TRACE_EVT_GPS_SAMPLE:
        if (fsm->state == TRACE_STATE_RECORDING) {
            fsm->last_activity_ms = t;
            trace_log_append(&fsm->logger, &evt->sample);
        }
        break;

    case TRACE_EVT_BLE_SYNC_DONE:
        if (fsm->state == TRACE_STATE_BLE_SYNC) {
            enter_standby(fsm);
        }
        break;

    case TRACE_EVT_TICK:
        if (fsm->state == TRACE_STATE_RECORDING && fsm->logger.active) {
            if ((t - fsm->logger.last_flush_ms) >= TRACE_FLUSH_INTERVAL_MS) {
                trace_log_flush(&fsm->logger);
            }
        } else if (fsm->state == TRACE_STATE_BLE_SYNC) {
            if ((t - fsm->state_entered_ms) >= TRACE_BLE_SYNC_TIMEOUT_MS) {
                enter_standby(fsm);
            }
        } else if (fsm->state == TRACE_STATE_STANDBY_ACQUIRING) {
            if ((t - fsm->last_activity_ms) >= TRACE_STANDBY_IDLE_TIMEOUT_MS) {
                enter_deep_sleep(fsm);
            }
        }
        break;

    case TRACE_EVT_NONE:
    default:
        break;
    }
}
