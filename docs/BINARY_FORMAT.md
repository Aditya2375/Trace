# Trace Binary Log Format Specification (`v1`)

Trace stores each run as a compact, little-endian binary stream optimized for minimal flash wear, periodic RAM-to-flash flushing, and fast BLE offloading.

## 1. Core Sample Struct (`GpsPoint` — 12 bytes)

```c
typedef struct __attribute__((packed)) {
    uint32_t timestamp_unix;   // UTC seconds since Unix epoch (1970-01-01)
    int32_t  lat_e7;           // Latitude  * 1e7 (~1.11 cm resolution at equator)
    int32_t  lon_e7;           // Longitude * 1e7
} GpsPoint;
```

- **Size:** Exactly `12` bytes (`_Static_assert(sizeof(GpsPoint) == 12)`).
- **Endianness:** Little-endian (`<Iii` in Python `struct`).
- **Storage density:**
  - At `1 Hz`: `12 B/s` → `720 B/min` → `43,200 B/hr` (`42.19 KiB/hr`).
  - A `4 MiB` SPI NOR flash chip holds **~97 hours** of raw 1 Hz runs (after reserving space for headers and wear leveling).

### Optional Extended Sample (`GpsPointEx` — 14 bytes)

For builds that capture fix quality metadata on-device:

```c
typedef struct __attribute__((packed)) {
    uint32_t timestamp_unix;
    int32_t  lat_e7;
    int32_t  lon_e7;
    uint8_t  hdop_x10;         // HDOP * 10 (e.g., 12 => 1.2)
    uint8_t  sat_count;        // Satellites used in fix
} GpsPointEx;
```

## 2. Session File Framing (`.bin`)

A `.bin` file wraps raw `GpsPoint` records with a 16-byte header and an 8-byte EOF footer so the companion app can detect truncated runs (e.g., battery loss mid-run) and verify end-to-end integrity over BLE.

### Header (`16 bytes`, magic `TRCE`)

| Offset | Size | Field | Description |
| :--- | :--- | :--- | :--- |
| `0x00` | `4` | `magic[4]` | ASCII `"TRCE"` (`0x54 0x52 0x43 0x45`) |
| `0x04` | `1` | `version` | Format version (`0x01`) |
| `0x05` | `1` | `sample_format` | `0x01` = 12-byte `GpsPoint`, `0x02` = 14-byte `GpsPointEx` |
| `0x06` | `2` | `sample_interval_s` | Nominal logging period in seconds (default `1`) |
| `0x08` | `4` | `session_id` | Monotonic session counter |
| `0x0C` | `4` | `start_timestamp` | UTC Unix timestamp of session start |

### Payload

Contiguous sequence of `N` packed `GpsPoint` (or `GpsPointEx`) structs, flushed to flash every **10–15 seconds** (e.g., 12-point batch = `144 bytes`).

### Footer (`8 bytes`, optional if battery died mid-run)

| Offset | Size | Field | Description |
| :--- | :--- | :--- | :--- |
| `0x00` | `4` | `eof_magic` | `0x454F4654` (`"TFCE"` / end-of-file marker) |
| `0x04` | `4` | `crc32` | IEEE 802.3 CRC-32 over `[Header .. Payload]` |

## 3. Power-Loss Recovery

If battery dies before the footer is written:
1. All previously flushed 10–15s batches remain intact on flash.
2. When the companion app parses a `.bin` stream without an EOF footer, it trims any trailing partial `< 12`-byte fragment and recovers every complete `GpsPoint` up to the last flush.
3. For normal sessions with a valid footer, the companion verifies `crc32` before sending the BLE `ACK` command.
