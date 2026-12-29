#ifndef TRACE_TYPES_H
#define TRACE_TYPES_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define TRACE_MAGIC_0 'T'
#define TRACE_MAGIC_1 'R'
#define TRACE_MAGIC_2 'C'
#define TRACE_MAGIC_3 'E'

#define TRACE_EOF_MAGIC 0x454F4654u /* "TFCE" little-endian */
#define TRACE_FORMAT_VERSION 1u
#define TRACE_SAMPLE_FMT_BASIC 1u
#define TRACE_SAMPLE_FMT_EXT 2u

#define TRACE_BATCH_POINTS 12u
#define TRACE_FLUSH_INTERVAL_MS 12000u
#define TRACE_BLE_SYNC_TIMEOUT_MS 60000u
#define TRACE_STANDBY_IDLE_TIMEOUT_MS 300000u

/* 12 bytes per GPS sample */
typedef struct __attribute__((packed)) {
    uint32_t timestamp_unix; /* seconds since epoch */
    int32_t lat_e7;          /* latitude * 1e7 (~1.1 cm resolution) */
    int32_t lon_e7;          /* longitude * 1e7 */
} GpsPoint;

/* Optional 14-byte extended sample with fix confidence */
typedef struct __attribute__((packed)) {
    uint32_t timestamp_unix;
    int32_t lat_e7;
    int32_t lon_e7;
    uint8_t hdop_x10;
    uint8_t sat_count;
} GpsPointEx;

/* 16-byte session file header */
typedef struct __attribute__((packed)) {
    uint8_t magic[4];
    uint8_t version;
    uint8_t sample_format;
    uint16_t sample_interval_s;
    uint32_t session_id;
    uint32_t start_timestamp;
} TraceSessionHeader;

/* 8-byte session EOF footer */
typedef struct __attribute__((packed)) {
    uint32_t eof_magic;
    uint32_t crc32;
} TraceSessionFooter;

typedef struct {
    uint32_t session_id;
    uint32_t size_bytes;
    uint32_t crc32;
    bool finalized;
} TraceSessionMeta;

#if defined(__STDC_VERSION__) && __STDC_VERSION__ >= 201112L
_Static_assert(sizeof(GpsPoint) == 12, "GpsPoint must be exactly 12 bytes");
_Static_assert(sizeof(GpsPointEx) == 14, "GpsPointEx must be exactly 14 bytes");
_Static_assert(sizeof(TraceSessionHeader) == 16, "TraceSessionHeader must be 16 bytes");
_Static_assert(sizeof(TraceSessionFooter) == 8, "TraceSessionFooter must be 8 bytes");
#endif

typedef enum {
    TRACE_LED_OFF = 0,
    TRACE_LED_BATTERY_GOOD,
    TRACE_LED_BATTERY_LOW,
    TRACE_LED_ACQUIRING_PULSE,
    TRACE_LED_FIX_SOLID,
    TRACE_LED_RECORDING_BLINK,
    TRACE_LED_BLE_SYNC_FAST
} TraceLedPattern;

typedef enum {
    TRACE_HAPTIC_NONE = 0,
    TRACE_HAPTIC_READY_SHORT,
    TRACE_HAPTIC_START_TWO_SHORT,
    TRACE_HAPTIC_STOP_ONE_LONG,
    TRACE_HAPTIC_SYNC_START,
    TRACE_HAPTIC_ERROR
} TraceHapticPattern;

#ifdef __cplusplus
}
#endif

#endif /* TRACE_TYPES_H */
