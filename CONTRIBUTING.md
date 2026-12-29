# Contributing to Trace

Thanks for helping build **Trace** — an open, screenless, phone-free GPS running puck and companion pipeline.

## Repository Layout

- `docs/` — Product design, hardware BOM, binary log format, and BLE protocol specifications.
- `firmware/` — Portable C99 core state machine, packed binary logger, BLE sync framing, board pinouts (`nRF52840` & `ESP32-C3`), and native host unit tests.
- `companion/` — Python post-run ingest, Strava-style GPS cleanup pipeline (outlier rejection, stationary drift dead-zone, 2D Kalman smoothing, Ramer–Douglas–Peucker simplification), split metrics, Google Maps polyline encoder, and SLM/LLM coaching engine.
- `web/` — Zero-dependency browser route inspector for inspecting `.bin` runs and comparing raw vs. cleaned tracks.

## Running Tests Locally

### Firmware Host Tests (C99)
```bash
make -C firmware test
```

### Companion Pipeline Tests (Python 3)
```bash
python3 -m unittest discover -s companion/tests -v
```

## Guidelines

1. Keep `firmware/core/` free of vendor SDK calls so the state machine, logger, and BLE protocol remain 100% host-testable in standard C99.
2. Never change the 12-byte packed `GpsPoint` struct layout without bumping the binary format version in `docs/BINARY_FORMAT.md` and updating both `firmware/` and `companion/`.
3. Preserve the `ACK`-before-delete invariant in BLE sync: the device must never erase a logged run until the companion confirms CRC-32 verification.
