# Trace Roadmap & Engineering TODO

This roadmap tracks what is complete and what remains to take **Trace** from a host-verified architecture and pipeline to a physical `nRF52840` pocket puck and cross-platform companion app.

> **Priority Order:** `nRF52840` hardware/BLE bring-up → Python/Web live BLE sync → React Native / Flutter mobile app → Live SLM/LLM coaching → Field validation.

---

## Phase 0 — Foundation & Host-Verified Core (Completed)

- [x] Product Requirements Document ([`docs/PRD.md`](docs/PRD.md)) & Architecture Guide ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md))
- [x] Binary log format (`12-byte` `GpsPoint`, `TRCE` header, `TFCE` CRC-32 footer) ([`docs/BINARY_FORMAT.md`](docs/BINARY_FORMAT.md))
- [x] BLE GATT protocol & `ACK`-before-delete specification ([`docs/BLE_PROTOCOL.md`](docs/BLE_PROTOCOL.md))
- [x] Hardware BOM & reference pinouts for `nRF52840` and `ESP32-C3` ([`docs/HARDWARE_BOM.md`](docs/HARDWARE_BOM.md))
- [x] Portable C99 firmware core (`state_machine`, `gps_log`, `ble_sync`, `crc32`) + native host unit tests (`make -C firmware test`)
- [x] Python companion ingest, 4-stage Strava-style cleanup pipeline, metrics/splits, Google Maps polyline encoder, local coach fallback, and CLI (`companion/trace_pipeline/`)
- [x] Zero-dependency browser `.bin` route & cleanup inspector (`web/`)
- [x] GitHub Actions CI for C99 firmware tests & Python companion tests (`.github/workflows/ci.yml`)

---

## Phase 1 — `nRF52840` Hardware Bring-Up (Primary Firmware Target)

- [ ] **Board Bring-Up & Pin Validation** (`firmware/targets/nrf52840/main.c`)
  - [ ] Implement `TraceHal` button GPIO interrupts with 30 ms debounce + short/long-press timer (`BTN_POWER`, `BTN_START_STOP`, `BTN_SYNC`)
  - [ ] Wire `BTN_POWER` `SENSE_LOW` System OFF deep-sleep wakeup
  - [ ] Implement PWM patterns for dual-color LED (`TRACE_LED_*`) and coin vibration motor (`TRACE_HAPTIC_*`)
  - [ ] Implement `VBAT_ADC` 1:1 divider sampling with battery percentage curve
- [ ] **GPS UART & Ephemeris Assist**
  - [ ] Add `u-blox NEO-M8N` / `Quectel L86` NMEA/UBX parser feeding `TRACE_EVT_GPS_FIX_3D` and 1 Hz `GpsPoint` samples
  - [ ] Route `CMD_PUSH_AGPS` chunks from BLE directly to GPS UART RX
  - [ ] Benchmark cold-start vs. warm-start TTFF with `CR1220` backup cell vs. BLE A-GPS push
- [ ] **Persistent Flash & BLE GATT Server**
  - [ ] Implement `flash_write`, `flash_read`, `flash_delete`, `flash_list`, `flash_free_bytes` over QSPI/LittleFS
  - [ ] Implement GATT service `6E400001-B5A3-F393-E0A9-E50E24DCCA9E` (`RX` write, `TX` notify) calling `trace_ble_sync_handle_rx()`
  - [ ] Verify PlatformIO / nRF Connect SDK build and flash onto Seeed XIAO nRF52840 dev kit
- [ ] **Secondary Target Parity (`ESP32-C3`)**
  - [ ] Port `TraceHal` callbacks to `firmware/targets/esp32c3/main.c` using ESP-IDF NimBLE + LittleFS

---

## Phase 2 — Python & Web Live BLE Sync (Desktop Companion v1)

- [ ] **Live `bleak` BLE Sync Client** (`companion/trace_pipeline/ble_client.py`)
  - [ ] Implement device scan for `"Trace-GPS"` service UUID and MTU negotiation
  - [ ] Implement full sync workflow: `CMD_SET_TIME` → `CMD_LIST_SESSIONS` → `CMD_GET_SESSION` → CRC-32 verify → `CMD_ACK_SESSION` → `CMD_END_SYNC`
  - [ ] Add `trace sync` CLI subcommand saving verified `.bin` files into local run archive
- [ ] **Web Route Inspector Enhancements (`web/`)**
  - [ ] Add Web Bluetooth experimental sync button to pull `.bin` sessions directly from puck in Chromium
  - [ ] Add optional Google Maps / Leaflet street-tile backdrop toggle under the simplified polyline
  - [ ] Persist synced run history in local storage / JSON store for rolling 7-day & 28-day coach context

---

## Phase 3 — Physical Puck Hardware & Enclosure

- [ ] Assemble breadboard/perfboard EVT prototype (`nRF52840` + `NEO-M8N` + 400 mAh LiPo + USB-C charger + MOSFET haptic driver)
- [ ] Measure real current draw across Deep Sleep (`target <= 5 µA`), Acquiring, Recording (`target ~27 mA`), and BLE Sync
- [ ] Create KiCad schematic & 2-layer/4-layer PCB layout (`~45 × 35 mm` footprint)
- [ ] Design 3D-printable enclosure (`STL`/`STEP`) with 3 tactile button plungers, LED light pipe, and USB-C port

---

## Phase 4 — Cross-Platform Mobile App (React Native / Flutter)

- [ ] Scaffold mobile app (`mobile/`) wrapping BLE Sync, local SQLite run archive, and Google Maps rendering
- [ ] Port or bind 4-stage GPS cleanup pipeline and per-km split view to mobile client
- [ ] Add A-GPS ephemeris fetch + automatic pre-run push during Sync
- [ ] Add unit preferences (`km` / `mi`) and GPX/Strava-compatible file export
- [ ] Integrate iOS **Apple Health (`HealthKit`)** workout + `HKWorkoutRouteBuilder` sync (writing `cleaned.smoothed` routes, moving time, and distance)
- [ ] Integrate Android **Health Connect** (`ExerciseSessionRecord`, `DistanceRecord`, `ExerciseRoute`) covering both **Google** and **Samsung Health** (`Settings → Health Connect`), including Play Console Health Apps declaration and a thin native Swift/Kotlin bridge where cross-platform wrapper route APIs lag
- [ ] Add optional bi-directional HealthKit / Health Connect reads (resting HR, sleep duration, daily steps) to enrich the compact SLM Coach summary JSON (`coach.py`) without adding sensors to the puck

---

## Phase 5 — Live SLM / LLM Coach & Field Validation

- [ ] Connect `generate_llm_coaching()` (`companion/trace_pipeline/coach.py`) to configurable local SLM (Ollama / llama.cpp) and cloud LLM providers (Gemini / OpenAI)
- [ ] Enforce structured JSON output validation with automatic fallback to `generate_local_coaching()`
- [ ] Conduct 5–10 runner Field Alpha across open roads, tree cover, and urban canyons; benchmark distance error against certified 5K/10K courses
- [ ] Tune `CleanupConfig` defaults (`max_speed_mps`, `stationary_speed_mps`, Kalman noise, `rdp_tolerance_m`) using real pocket `.bin` captures

---

## v2 Hardware — Ultra-Low-Power IMU (`LIS2DW12` / Step Count & Cadence)

- [ ] Add an ultra-low-power 3-axis MEMS accelerometer (e.g., ST `LIS2DW12` or `BMA400`, microamp-class draw) on I2C/SPI in the v2 KiCad schematic (`docs/HARDWARE_BOM.md`)
- [ ] Wire hardware motion-interrupt wake / stationary gating so `STANDBY_ACQUIRING` and traffic-light zero-speed detection have physical accelerometer confirmation alongside GPS speed
- [ ] Enable on-chip step counting and running cadence (`spm`) for outdoor cadence metrics and indoor/treadmill fallback when GPS fix is unavailable
- [ ] Extend [`docs/BINARY_FORMAT.md`](docs/BINARY_FORMAT.md) with an additive v2 sample/summary extension (`step_count` / cadence) while preserving backward compatibility with `v1` `12-byte` `GpsPoint` logs
- [ ] Export IMU-derived step count & cadence to **Apple HealthKit** / **Android Health Connect** and feed cadence stability into the SLM Coach JSON (`coach.py`)
