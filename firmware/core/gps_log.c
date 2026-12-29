#include "gps_log.h"
#include "crc32.h"
#include <string.h>

static void write_u16_le(uint8_t *dst, uint16_t v) {
    dst[0] = (uint8_t)(v & 0xFFu);
    dst[1] = (uint8_t)((v >> 8) & 0xFFu);
}

static void write_u32_le(uint8_t *dst, uint32_t v) {
    dst[0] = (uint8_t)(v & 0xFFu);
    dst[1] = (uint8_t)((v >> 8) & 0xFFu);
    dst[2] = (uint8_t)((v >> 16) & 0xFFu);
    dst[3] = (uint8_t)((v >> 24) & 0xFFu);
}

bool trace_log_start(TraceLogger *logger, const TraceHal *hal,
                     uint32_t session_id, uint16_t sample_interval_s) {
    if (!logger || !hal || !hal->flash_write) {
        return false;
    }

    memset(logger, 0, sizeof(*logger));
    logger->hal = hal;
    logger->session_id = session_id;
    logger->crc_state = trace_crc32_init();

    uint32_t start_ts = hal->get_rtc_unix ? hal->get_rtc_unix(hal->ctx) : 0u;
    uint8_t hdr[16];
    hdr[0] = TRACE_MAGIC_0;
    hdr[1] = TRACE_MAGIC_1;
    hdr[2] = TRACE_MAGIC_2;
    hdr[3] = TRACE_MAGIC_3;
    hdr[4] = TRACE_FORMAT_VERSION;
    hdr[5] = TRACE_SAMPLE_FMT_BASIC;
    write_u16_le(&hdr[6], sample_interval_s);
    write_u32_le(&hdr[8], session_id);
    write_u32_le(&hdr[12], start_ts);

    if (!hal->flash_write(hal->ctx, session_id, 0u, hdr, sizeof(hdr))) {
        return false;
    }

    logger->crc_state = trace_crc32_update(logger->crc_state, hdr, sizeof(hdr));
    logger->write_offset = sizeof(hdr);
    logger->last_flush_ms = hal->get_time_ms ? hal->get_time_ms(hal->ctx) : 0u;
    logger->active = true;
    return true;
}

bool trace_log_flush(TraceLogger *logger) {
    if (!logger || !logger->active || !logger->hal || !logger->hal->flash_write) {
        return false;
    }
    if (logger->batch_count == 0u) {
        if (logger->hal->get_time_ms) {
            logger->last_flush_ms = logger->hal->get_time_ms(logger->hal->ctx);
        }
        return true;
    }

    uint8_t raw[TRACE_BATCH_POINTS * sizeof(GpsPoint)];
    size_t byte_len = logger->batch_count * sizeof(GpsPoint);
    for (size_t i = 0; i < logger->batch_count; i++) {
        uint8_t *slot = &raw[i * sizeof(GpsPoint)];
        write_u32_le(&slot[0], logger->batch[i].timestamp_unix);
        write_u32_le(&slot[4], (uint32_t)logger->batch[i].lat_e7);
        write_u32_le(&slot[8], (uint32_t)logger->batch[i].lon_e7);
    }

    if (!logger->hal->flash_write(logger->hal->ctx, logger->session_id,
                                  logger->write_offset, raw, byte_len)) {
        return false;
    }

    logger->crc_state = trace_crc32_update(logger->crc_state, raw, byte_len);
    logger->write_offset += (uint32_t)byte_len;
    logger->batch_count = 0u;
    if (logger->hal->get_time_ms) {
        logger->last_flush_ms = logger->hal->get_time_ms(logger->hal->ctx);
    }
    return true;
}

bool trace_log_append(TraceLogger *logger, const GpsPoint *point) {
    if (!logger || !logger->active || !point) {
        return false;
    }

    logger->batch[logger->batch_count++] = *point;
    logger->point_count++;

    bool time_due = false;
    if (logger->hal && logger->hal->get_time_ms) {
        uint64_t now = logger->hal->get_time_ms(logger->hal->ctx);
        if ((now - logger->last_flush_ms) >= TRACE_FLUSH_INTERVAL_MS) {
            time_due = true;
        }
    }

    if (logger->batch_count >= TRACE_BATCH_POINTS || time_due) {
        return trace_log_flush(logger);
    }
    return true;
}

bool trace_log_stop(TraceLogger *logger, uint32_t *out_final_crc) {
    if (!logger || !logger->active) {
        return false;
    }

    if (!trace_log_flush(logger)) {
        return false;
    }

    uint32_t final_crc = trace_crc32_final(logger->crc_state);
    uint8_t footer[8];
    write_u32_le(&footer[0], TRACE_EOF_MAGIC);
    write_u32_le(&footer[4], final_crc);

    if (!logger->hal->flash_write(logger->hal->ctx, logger->session_id,
                                  logger->write_offset, footer, sizeof(footer))) {
        return false;
    }

    logger->write_offset += sizeof(footer);
    logger->active = false;
    if (out_final_crc) {
        *out_final_crc = final_crc;
    }
    return true;
}
