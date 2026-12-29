# Trace

**A screenless, phone-free 3-button pocket GPS running puck** — built strictly for **time, distance, pace, and a clean route map**, with zero heart-rate sensors, zero screens, and zero subscriptions.

Trace keeps the hardware dumb and ultra-reliable during the run (logging packed 12-byte binary structs to onboard flash with periodic batch flushes) and offloads Strava-style GPS cleanup, Google Maps polyline rendering, and structured SLM/LLM coaching to a post-run companion pipeline.

```mermaid
flowchart LR
    Puck["Trace Pocket Puck<br/>(nRF52840 / ESP32-C3 + NEO-M8N)"] -->|".bin (12 B/pt) via BLE Sync"| Ingest["Companion Ingest & CRC-32"]
    Ingest -->|"ACK before delete"| Puck
    Ingest --> Cleanup["4-Stage GPS Cleanup<br/>Outlier -> Drift -> Kalman -> RDP"]
    Cleanup --> Metrics["Deterministic Metrics & Splits<br/>+ Google Maps Polyline"]
    Metrics -->|"Compact JSON (no lat/lon)"| Coach["SLM / LLM Coach Layer"]
```

---

## Hardware & Controls

- **MCU + BLE:** `nRF52840` (best battery life) or `ESP32-C3` (fast prototyping)
- **GPS Module:** `u-blox NEO-M8N` or `Quectel L86` with ceramic patch antenna
- **Feedback:** Coin vibration motor (haptic confirmation) + dual-color LED (status/lock)
- **Power & Storage:** `300–500 mAh` LiPo with USB-C charging, `>= 4 MB` flash (`~97 hours` of 1 Hz logs), optional backup coin cell for satellite ephemeris retention
- **Three Dedicated Buttons:**
  1. **Power / Wake:** Long-press to power on/off; short-press to wake and flash battery status.
  2. **Start / Stop:** Starts/ends recording (`2 short buzzes` on start, `1 long buzz` on stop + writes EOF marker).
  3. **Sync:** Wakes BLE for `60 seconds` to push A-GPS/RTC time pre-run or offload `.bin` logs post-run.

See [`docs/HARDWARE_BOM.md`](docs/HARDWARE_BOM.md) and [`docs/PRD_AND_ARCHITECTURE.md`](docs/PRD_AND_ARCHITECTURE.md) for full specs and architectural trade-offs.

---

## Repository Structure

```text
Trace/
├── docs/
│   ├── PRD_AND_ARCHITECTURE.md   # Full product spec, architectural reasoning, Strava analogy
│   ├── BINARY_FORMAT.md          # 12-byte GpsPoint struct, TRCE header/footer, power-loss recovery
│   ├── BLE_PROTOCOL.md           # Custom GATT service, chunked transfer, ACK-before-delete invariant
│   └── HARDWARE_BOM.md           # BOM, nRF52840 & ESP32-C3 pinouts, power budget
├── firmware/
│   ├── core/                     # Hardware-agnostic C99 FSM, logger, CRC-32, BLE sync handler
│   ├── targets/
│   │   ├── nrf52840/             # Pinout, PlatformIO config, board entrypoint
│   │   └── esp32c3/              # Pinout, PlatformIO config, board entrypoint
│   ├── tests/                    # Native C99 unit tests (host-compiled with -Werror)
│   └── Makefile
├── companion/
│   ├── trace_pipeline/           # Python ingest, 4-stage cleanup, metrics, BLE framing, coach, CLI
│   ├── tests/                    # Python unittest suite
│   └── pyproject.toml
├── web/
│   ├── index.html                # Zero-dependency browser `.bin` route & cleanup inspector
│   ├── app.js
│   └── styles.css
├── samples/
│   └── demo_run.bin              # Synthetic 3.2 km run with injected spikes & traffic-light drift
└── .github/workflows/ci.yml
```

---

## Binary Format & Cleanup Pipeline

Each GPS sample is logged as a packed 12-byte little-endian struct (`~42 KiB/hour` at 1 Hz):

```c
typedef struct __attribute__((packed)) {
    uint32_t timestamp_unix;   // seconds since epoch
    int32_t  lat_e7;           // latitude * 1e7 (~1.1 cm resolution)
    int32_t  lon_e7;           // longitude * 1e7
} GpsPoint;
```

Post-run, the companion pipeline transforms noisy raw samples into clean metrics and polylines:

1. **Outlier Rejection:** Discards consecutive jumps exceeding sprint speed (`~9.5 m/s`).
2. **Stationary Drift Dead-Zone:** Flags traffic-light pauses (`< 0.5 m/s` over a 5s window) so drift doesn't pad distance or tank moving pace.
3. **2D Kalman Smoothing:** Blends raw coordinates in local ENU meters for accurate distance and per-km splits.
4. **Ramer–Douglas–Peucker Simplification:** Simplifies the track (`~4 m` tolerance) *after* computing metrics, then encodes a Google Maps polyline.

---

## Quickstart

### 1. Run Firmware Core Tests (C99)

```bash
make -C firmware test
```

### 2. Run Companion Pipeline Tests & CLI Demo (Python 3.9+)

```bash
python3 -m unittest discover -s companion/tests -v

# Generate a synthetic .bin run with spikes & traffic-light drift, then analyze it:
PYTHONPATH=companion python3 -m trace_pipeline.cli simulate -o samples/demo_run.bin
PYTHONPATH=companion python3 -m trace_pipeline.cli analyze samples/demo_run.bin --demo-history
```

### 3. Open the Web Route Inspector

Open `web/index.html` in any browser (or serve locally with `python3 -m http.server -d web 8080`) and either click **Run Synthetic Demo** or upload `samples/demo_run.bin` to inspect raw vs. cleaned tracks, splits, encoded polyline, and coach JSON.

---

## License

MIT — see [LICENSE](LICENSE).
