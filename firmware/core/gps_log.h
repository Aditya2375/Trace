#ifndef TRACE_GPS_LOG_H
#define TRACE_GPS_LOG_H

#include "hal.h"
#include "trace_types.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    const TraceHal *hal;
    bool active;
    uint32_t session_id;
    uint32_t write_offset;
    uint32_t crc_state;
    uint32_t point_count;
    uint64_t last_flush_ms;
    GpsPoint batch[TRACE_BATCH_POINTS];
    size_t batch_count;
} TraceLogger;

bool trace_log_start(TraceLogger *logger, const TraceHal *hal,
                     uint32_t session_id, uint16_t sample_interval_s);
bool trace_log_append(TraceLogger *logger, const GpsPoint *point);
bool trace_log_flush(TraceLogger *logger);
bool trace_log_stop(TraceLogger *logger, uint32_t *out_final_crc);

#ifdef __cplusplus
}
#endif

#endif /* TRACE_GPS_LOG_H */
