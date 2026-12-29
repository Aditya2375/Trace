#ifndef TRACE_STATE_MACHINE_H
#define TRACE_STATE_MACHINE_H

#include "gps_log.h"
#include "hal.h"
#include "trace_types.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    TRACE_STATE_DEEP_SLEEP = 0,
    TRACE_STATE_STANDBY_ACQUIRING,
    TRACE_STATE_RECORDING,
    TRACE_STATE_BLE_SYNC
} TraceState;

typedef enum {
    TRACE_EVT_NONE = 0,
    TRACE_EVT_BTN_POWER_SHORT,
    TRACE_EVT_BTN_POWER_LONG,
    TRACE_EVT_BTN_START_STOP,
    TRACE_EVT_BTN_SYNC,
    TRACE_EVT_GPS_FIX_3D,
    TRACE_EVT_GPS_FIX_LOST,
    TRACE_EVT_GPS_SAMPLE,
    TRACE_EVT_BLE_SYNC_DONE,
    TRACE_EVT_TICK
} TraceEventType;

typedef struct {
    TraceEventType type;
    GpsPoint sample;
} TraceEvent;

typedef struct {
    const TraceHal *hal;
    TraceState state;
    bool has_3d_fix;
    uint32_t next_session_id;
    uint16_t sample_interval_s;
    uint64_t state_entered_ms;
    uint64_t last_activity_ms;
    TraceLogger logger;
} TraceFsm;

void trace_fsm_init(TraceFsm *fsm, const TraceHal *hal, uint32_t initial_session_id);
void trace_fsm_handle_event(TraceFsm *fsm, const TraceEvent *evt);

#ifdef __cplusplus
}
#endif

#endif /* TRACE_STATE_MACHINE_H */
