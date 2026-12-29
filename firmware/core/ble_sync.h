#ifndef TRACE_BLE_SYNC_H
#define TRACE_BLE_SYNC_H

#include "hal.h"
#include "trace_types.h"

#ifdef __cplusplus
extern "C" {
#endif

#define TRACE_BLE_CMD_LIST_SESSIONS 0x01u
#define TRACE_BLE_CMD_GET_SESSION   0x02u
#define TRACE_BLE_CMD_ACK_SESSION   0x03u
#define TRACE_BLE_CMD_SET_TIME      0x04u
#define TRACE_BLE_CMD_PUSH_AGPS     0x05u
#define TRACE_BLE_CMD_END_SYNC      0x06u

#define TRACE_BLE_RSP_SESSION_LIST  0x81u
#define TRACE_BLE_RSP_DATA_CHUNK    0x82u
#define TRACE_BLE_RSP_ACK_OK        0x83u
#define TRACE_BLE_RSP_STATUS        0x84u

#define TRACE_BLE_ACK_DELETED       0u
#define TRACE_BLE_ACK_CRC_MISMATCH  1u
#define TRACE_BLE_ACK_NOT_FOUND     2u

#define TRACE_BLE_CHUNK_DATA_MAX    128u
#define TRACE_BLE_MAX_SESSIONS      16u

typedef struct {
    const TraceHal *hal;
    bool end_sync_requested;
} TraceBleSync;

void trace_ble_sync_init(TraceBleSync *sync, const TraceHal *hal);
bool trace_ble_sync_handle_rx(TraceBleSync *sync, const uint8_t *packet, size_t len);

#ifdef __cplusplus
}
#endif

#endif /* TRACE_BLE_SYNC_H */
