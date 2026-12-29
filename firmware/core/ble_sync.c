#include "ble_sync.h"
#include <string.h>

static uint16_t read_u16_le(const uint8_t *p) {
    return (uint16_t)p[0] | ((uint16_t)p[1] << 8);
}

static uint32_t read_u32_le(const uint8_t *p) {
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) |
           ((uint32_t)p[3] << 24);
}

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

static bool send_frame(const TraceHal *hal, uint8_t opcode, const uint8_t *payload,
                       uint16_t payload_len) {
    if (!hal || !hal->ble_notify || (4u + payload_len) > 256u) {
        return false;
    }
    uint8_t buf[256];
    buf[0] = opcode;
    buf[1] = 0u;
    write_u16_le(&buf[2], payload_len);
    if (payload_len > 0u && payload) {
        memcpy(&buf[4], payload, payload_len);
    }
    return hal->ble_notify(hal->ctx, buf, 4u + payload_len);
}

static bool find_session(const TraceHal *hal, uint32_t session_id,
                         TraceSessionMeta *out_meta) {
    if (!hal || !hal->flash_list) {
        return false;
    }
    TraceSessionMeta metas[TRACE_BLE_MAX_SESSIONS];
    size_t count = 0u;
    if (!hal->flash_list(hal->ctx, metas, TRACE_BLE_MAX_SESSIONS, &count)) {
        return false;
    }
    for (size_t i = 0; i < count; i++) {
        if (metas[i].session_id == session_id) {
            *out_meta = metas[i];
            return true;
        }
    }
    return false;
}

void trace_ble_sync_init(TraceBleSync *sync, const TraceHal *hal) {
    memset(sync, 0, sizeof(*sync));
    sync->hal = hal;
}

bool trace_ble_sync_handle_rx(TraceBleSync *sync, const uint8_t *packet, size_t len) {
    if (!sync || !sync->hal || !packet || len < 4u) {
        return false;
    }

    uint8_t opcode = packet[0];
    uint16_t payload_len = read_u16_le(&packet[2]);
    if (len < (size_t)(4u + payload_len)) {
        return false;
    }
    const uint8_t *payload = &packet[4];

    switch (opcode) {
    case TRACE_BLE_CMD_LIST_SESSIONS: {
        TraceSessionMeta metas[TRACE_BLE_MAX_SESSIONS];
        size_t count = 0u;
        if (!sync->hal->flash_list ||
            !sync->hal->flash_list(sync->hal->ctx, metas, TRACE_BLE_MAX_SESSIONS, &count)) {
            return false;
        }
        if (count > 15u) {
            count = 15u;
        }
        uint8_t rsp[2u + 15u * 12u];
        write_u16_le(&rsp[0], (uint16_t)count);
        for (size_t i = 0; i < count; i++) {
            uint8_t *entry = &rsp[2u + i * 12u];
            write_u32_le(&entry[0], metas[i].session_id);
            write_u32_le(&entry[4], metas[i].size_bytes);
            write_u32_le(&entry[8], metas[i].crc32);
        }
        return send_frame(sync->hal, TRACE_BLE_RSP_SESSION_LIST, rsp,
                          (uint16_t)(2u + count * 12u));
    }

    case TRACE_BLE_CMD_GET_SESSION: {
        if (payload_len < 4u || !sync->hal->flash_read) {
            return false;
        }
        uint32_t session_id = read_u32_le(payload);
        TraceSessionMeta meta;
        if (!find_session(sync->hal, session_id, &meta)) {
            return false;
        }
        uint16_t total_chunks = (uint16_t)((meta.size_bytes + TRACE_BLE_CHUNK_DATA_MAX - 1u) /
                                           TRACE_BLE_CHUNK_DATA_MAX);
        if (total_chunks == 0u) {
            total_chunks = 1u;
        }
        for (uint16_t idx = 0; idx < total_chunks; idx++) {
            uint32_t offset = (uint32_t)idx * TRACE_BLE_CHUNK_DATA_MAX;
            uint32_t remaining = meta.size_bytes > offset ? (meta.size_bytes - offset) : 0u;
            uint16_t chunk_len = remaining > TRACE_BLE_CHUNK_DATA_MAX
                                     ? TRACE_BLE_CHUNK_DATA_MAX
                                     : (uint16_t)remaining;
            uint8_t rsp[8u + TRACE_BLE_CHUNK_DATA_MAX];
            write_u32_le(&rsp[0], session_id);
            write_u16_le(&rsp[4], idx);
            write_u16_le(&rsp[6], total_chunks);
            if (chunk_len > 0u &&
                !sync->hal->flash_read(sync->hal->ctx, session_id, offset, &rsp[8], chunk_len)) {
                return false;
            }
            if (!send_frame(sync->hal, TRACE_BLE_RSP_DATA_CHUNK, rsp,
                            (uint16_t)(8u + chunk_len))) {
                return false;
            }
        }
        return true;
    }

    case TRACE_BLE_CMD_ACK_SESSION: {
        if (payload_len < 8u) {
            return false;
        }
        uint32_t session_id = read_u32_le(&payload[0]);
        uint32_t ack_crc = read_u32_le(&payload[4]);
        TraceSessionMeta meta;
        uint8_t status = TRACE_BLE_ACK_NOT_FOUND;

        if (find_session(sync->hal, session_id, &meta)) {
            if (meta.crc32 == ack_crc && sync->hal->flash_delete &&
                sync->hal->flash_delete(sync->hal->ctx, session_id)) {
                status = TRACE_BLE_ACK_DELETED;
            } else {
                status = TRACE_BLE_ACK_CRC_MISMATCH;
            }
        }

        uint8_t rsp[5];
        write_u32_le(&rsp[0], session_id);
        rsp[4] = status;
        return send_frame(sync->hal, TRACE_BLE_RSP_ACK_OK, rsp, sizeof(rsp));
    }

    case TRACE_BLE_CMD_SET_TIME: {
        if (payload_len < 4u || !sync->hal->set_rtc_unix) {
            return false;
        }
        uint32_t unix_utc = read_u32_le(payload);
        sync->hal->set_rtc_unix(sync->hal->ctx, unix_utc);
        return true;
    }

    case TRACE_BLE_CMD_PUSH_AGPS: {
        if (payload_len < 2u || !sync->hal->gps_feed_agps) {
            return false;
        }
        sync->hal->gps_feed_agps(sync->hal->ctx, &payload[2], (size_t)(payload_len - 2u));
        return true;
    }

    case TRACE_BLE_CMD_END_SYNC:
        sync->end_sync_requested = true;
        return true;

    default:
        return false;
    }
}
