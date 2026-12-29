# Trace BLE Sync Protocol (`v1`)

BLE stays **completely powered off** during Deep Sleep, Standby/Acquiring, and Recording. It is activated solely by pressing the **Sync** button and remains active for up to **60 seconds** (or until sync finishes).

## 1. Custom GATT Service

| Entity | UUID | Properties | Purpose |
| :--- | :--- | :--- | :--- |
| **Trace Sync Service** | `6E400001-B5A3-F393-E0A9-E50E24DCCA9E` | Primary | Root service advertised as `"Trace-GPS"` |
| **Control RX** (App → Puck) | `6E400002-B5A3-F393-E0A9-E50E24DCCA9E` | Write / Write Without Response | Commands: list runs, pull session, ACK/delete, sync RTC, push A-GPS |
| **Data TX** (Puck → App) | `6E400003-B5A3-F393-E0A9-E50E24DCCA9E` | Notify | Session manifest, chunked `.bin` data packets, status responses |

## 2. Packet Framing

Every message on **Control RX** and **Data TX** fits comfortably within standard BLE ATT MTU payloads (20-byte fallback, or 185–247 bytes after MTU negotiation):

```text
+--------+--------+------------------+-------------------+
| Opcode | Flags  | Payload Len (u16)| Payload (0..N B)  |
|  1 B   |  1 B   |       2 B LE     |       N bytes     |
+--------+--------+------------------+-------------------+
```

### Control RX Opcodes (Phone → Puck)

| Opcode | Name | Payload | Behavior |
| :--- | :--- | :--- | :--- |
| `0x01` | `CMD_LIST_SESSIONS` | empty | Requests list of pending `session_id` + byte sizes |
| `0x02` | `CMD_GET_SESSION` | `uint32 session_id` | Begins streaming `.bin` file in indexed chunks |
| `0x03` | `CMD_ACK_SESSION` | `uint32 session_id`, `uint32 crc32` | Confirms phone verified CRC-32; puck deletes file only if `crc32` matches |
| `0x04` | `CMD_SET_TIME` | `uint32 unix_utc` | Updates MCU RTC for faster cold-start time assist |
| `0x05` | `CMD_PUSH_AGPS` | `uint16 seq`, `bytes chunk` | Streams u-blox AssistNow / Quectel EPO ephemeris into GPS UART |
| `0x06` | `CMD_END_SYNC` | empty | Cleanly closes BLE and returns puck to Standby |

### Data TX Opcodes (Puck → Phone)

| Opcode | Name | Payload |
| :--- | :--- | :--- |
| `0x81` | `RSP_SESSION_LIST` | `uint16 count`, repeated `(uint32 session_id, uint32 size_bytes, uint32 crc32)` |
| `0x82` | `RSP_DATA_CHUNK` | `uint32 session_id`, `uint16 chunk_idx`, `uint16 total_chunks`, `bytes data` |
| `0x83` | `RSP_ACK_OK` | `uint32 session_id`, `uint8 status` (`0 = deleted`, `1 = crc_mismatch`, `2 = not_found`) |
| `0x84` | `RSP_STATUS` | `uint8 battery_pct`, `uint32 free_flash_bytes`, `uint8 pending_runs` |

## 3. Safe Deletion Invariant

```mermaid
sequenceDiagram
    participant App as Companion App
    participant Puck as Trace Puck (BLE Sync)
    App->>Puck: CMD_LIST_SESSIONS (0x01)
    Puck-->>App: RSP_SESSION_LIST (session #42, 43,224 B, crc32)
    App->>Puck: CMD_GET_SESSION (#42)
    loop Chunked Notify (0..K-1)
        Puck-->>App: RSP_DATA_CHUNK (idx, total, bytes)
    end
    Note over App: Reassemble .bin & compute IEEE CRC-32
    alt CRC matches
        App->>Puck: CMD_ACK_SESSION (#42, crc32)
        Puck-->>App: RSP_ACK_OK (#42, status=0 deleted)
    else CRC mismatch or BLE drop
        Note over Puck: Session #42 preserved in flash for retry
    end
```

> **Critical rule:** The puck **never** erases a session during transfer or on disconnect. Only `CMD_ACK_SESSION` with a matching `crc32` triggers flash deletion.
