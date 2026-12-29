#ifndef TRACE_HAL_H
#define TRACE_HAL_H

#include "trace_types.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    void *ctx;
    uint64_t (*get_time_ms)(void *ctx);
    uint32_t (*get_rtc_unix)(void *ctx);
    void (*set_rtc_unix)(void *ctx, uint32_t unix_utc);

    void (*gps_power)(void *ctx, bool on);
    void (*gps_feed_agps)(void *ctx, const uint8_t *data, size_t len);

    void (*ble_set_advertising)(void *ctx, bool on);
    bool (*ble_notify)(void *ctx, const uint8_t *data, size_t len);

    void (*led_set)(void *ctx, TraceLedPattern pattern);
    void (*haptic_play)(void *ctx, TraceHapticPattern pattern);

    uint8_t (*get_battery_pct)(void *ctx);
    void (*enter_deep_sleep)(void *ctx);

    bool (*flash_write)(void *ctx, uint32_t session_id, uint32_t offset,
                        const uint8_t *data, size_t len);
    bool (*flash_read)(void *ctx, uint32_t session_id, uint32_t offset,
                       uint8_t *out, size_t len);
    bool (*flash_delete)(void *ctx, uint32_t session_id);
    bool (*flash_list)(void *ctx, TraceSessionMeta *out, size_t max_count,
                       size_t *out_count);
    uint32_t (*flash_free_bytes)(void *ctx);
} TraceHal;

#ifdef __cplusplus
}
#endif

#endif /* TRACE_HAL_H */
