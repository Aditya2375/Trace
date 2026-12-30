# Trace — Product Requirements Document (PRD)

> **Status:** Draft v1.0 (Core C99 firmware & Python companion pipeline implemented; `nRF52840` hardware HAL & live BLE sync next)  
> **Owner:** Shiven Kathuria (`shiven.kath.work@gmail.com`)  
> **Related Docs:** [Architecture & Design Guide](ARCHITECTURE.md) · [Binary Format](BINARY_FORMAT.md) · [BLE Protocol](BLE_PROTOCOL.md) · [Hardware BOM](HARDWARE_BOM.md) · [Roadmap](../ROADMAP.md)

---

## 1. Executive Summary

Trace is a screenless, phone-free 3-button pocket GPS running puck designed for runners who want reliable **time, distance, pace, and a clean route map** without carrying a smartphone, wearing a distracting smartwatch, paying recurring subscriptions, or maintaining fragile biometric sensors. By keeping the pocket hardware strictly a "dumb" offline 1 Hz binary GPS logger (`nRF52840` primary target + `u-blox NEO-M8N` / `Quectel L86`) and offloading Strava-style track cleanup, map rendering, and compact JSON-driven SLM/LLM coaching to a post-run companion app, Trace targets multi-week standby, >12 hours of recording per charge, and sub-5-second post-run syncs. The immediate decision needed is locking `nRF52840` as the primary v1 EVT hardware target and validating real-world pocket GPS lock/accuracy before PCB spin.

---

## 2. Context and Evidence

| Signal / Fact | Detail | Source |
| :--- | :--- | :--- |
| **Pocket vs. wrist GPS geometry** | Arm swing causes rapid antenna orientation changes and body shadowing; torso/pocket placement keeps a ceramic patch antenna more stable and allows a larger `18×18`–`25×25 mm` antenna and `300–500 mAh` LiPo. | [Architecture Guide](ARCHITECTURE.md) |
| **Flash capacity vs. sample size** | Fixed 12-byte `GpsPoint` binary structs (`4 B` Unix time, `4 B` `lat_e7`, `4 B` `lon_e7`) consume `43,200 B/hr` (`~42.19 KiB/hr`) at `1 Hz`, letting `4 MB` flash store ~97 hours of runs without compression. | [Binary Format Spec](BINARY_FORMAT.md) |
| **Offline BLE power & reliability** | Disabling BLE during recording eliminates continuous radio draw (`~6–8 mA` BLE vs. `~2 mA` MCU logging) and live phone-reconnection drops; on-demand 60s sync transfers an hour-long `42 KiB` run in a few seconds. | [BLE Protocol Spec](BLE_PROTOCOL.md) |
| **Pipeline validation (synthetic)** | In local `trace_pipeline` validation on a 3.2 km synthetic run (`samples/demo_run.bin`), 4-stage cleanup removed 3 injected sprint-speed spikes (`>9.5 m/s`), flagged 20 stationary drift samples (`<0.5 m/s`), and simplified 985 raw samples to 32 polyline points (`4.0 m` RDP tolerance). | `companion/tests/test_pipeline.py` |
| **LLM arithmetic limitation** | Passing thousands of raw `(lat, lon)` coordinates wastes context tokens and induces pace/distance arithmetic hallucinations; deterministic code computes exact Haversine splits while the SLM/LLM receives a compact rolling summary JSON. | [Architecture Guide](ARCHITECTURE.md) |

---

## 3. Problem Statement

Runners who want to leave their phone behind and avoid notification-heavy, expensive, subscription-gated GPS watches lack a minimal, screenless, single-purpose device that reliably captures accurate route distance and pace. Existing minimal wearables either rely on overloaded 1-button tap combinations (causing accidental stops mid-run), drain battery with constant Bluetooth streaming, or expose raw GPS jitter, traffic-light drift, and cold-start delays without post-run cleanup or actionable pacing feedback.

---

## 4. Users and Stakeholders

### Primary Users
* **Phone-Free Everyday & Endurance Runners:** Runners training 2–6×/week who want accurate post-run distance, splits, clean route maps, and light coaching without looking at a wrist screen mid-run.

### Secondary Stakeholders
* **Firmware & Hardware Contributors:** Open-source developers building the `nRF52840` / `ESP32-C3` HAL drivers, KiCad PCB, and 3D-printed puck enclosure.
* **Companion & ML Contributors:** Developers tuning the cleanup filters, BLE sync transport, map UI, and offline/cloud SLM coaching prompts.

### Excluded Personas (Explicit Non-Targets)
* Athletes requiring live mid-run pace alerts on a wrist display, structured interval prompts during a workout, ANT+/BLE heart-rate strap pairing, or cellular SOS/live tracking.

### Jobs-to-be-Done (JTBD)
1. *"When I head out for a run without my phone, I want to press one unmistakable start button after a quick GPS lock buzz so I can run distraction-free."*
2. *"When I finish my run, I want to press Sync once at home and immediately see a clean route map, honest moving pace/splits, and 2–3 practical coaching adjustments."*

---

## 5. Goals and Non-Goals

### Measurable Goals
* **G1 — Zero Lost Runs on BLE Drop:** 100% preservation of flash sessions until the companion verifies IEEE CRC-32 and transmits an explicit `CMD_ACK_SESSION` (`0x03`).
* **G2 — Bounded Power-Loss Data Loss:** Periodic 12-point (`~12s`) RAM-to-flash flushes limit unexpected battery-cut losses to `<= 12–15 seconds` of run data.
* **G3 — Clean Post-Run Geometry:** Cleanup pipeline eliminates `100%` of impossible sprint spikes (`> 9.5 m/s`), strips stationary traffic-light drift (`< 0.5 m/s`), and keeps smoothed distance within `±3–5%` of measured course length.
* **G4 — Fast Sync & Multi-Run Battery:** `>= 12 hours` continuous 1 Hz GPS recording on a `400 mAh` LiPo and `< 10 seconds` BLE offload for a 1-hour (`42 KiB`) session.

### Non-Goals
* No on-device screen, touch input, heart-rate/SpO2 optical sensor, barometric altimeter (v1), IMU/step counter (v1 — deferred to v2 `LIS2DW12` hardware revision), or cellular/Wi-Fi radio.
* No on-device Kalman filtering, pace computation, or map rendering (kept strictly in the companion app so thresholds can evolve without reflashing hardware).
* No recurring cloud subscription required to download `.bin` runs or view basic metrics/routes.

---

## 6. User Journeys

### Target Workflow (Happy Path)
1. **Pre-Run Prep (Optional, ~10s):** Runner short-presses **Sync**; companion pushes fresh RTC time (`CMD_SET_TIME`) and A-GPS ephemeris (`CMD_PUSH_AGPS`) over BLE to cut cold-start lock time.
2. **Acquire Fix:** Runner long-presses **Power** (or short-presses to check battery LED). Puck powers GPS (BLE off); dual-color LED pulses slowly until 3D fix, then turns solid with a short ready buzz.
3. **Record Run:** Runner presses **Start/Stop** (`2 short buzzes`). Puck logs `12-byte` `GpsPoint` samples at `1 Hz`, flushing batches to flash every `12s`.
4. **Finish & Offload:** Runner presses **Start/Stop** (`1 long buzz` + writes `TFCE` EOF footer + CRC-32). Back home, runner presses **Sync** (60s BLE window); companion downloads `.bin`, validates CRC-32, sends `ACK` (puck deletes file), runs the 4-stage cleanup pipeline, renders splits + Google Maps polyline, and generates 2–3 coaching adjustments.

### Current Workflow & Gap
* Firmware core FSM, binary logger, Python cleanup/metrics/coach CLI, and static web `.bin` inspector are operational on host; live `nRF52840` HAL drivers, physical PCB/puck, and live mobile BLE client are tracked in [`ROADMAP.md`](../ROADMAP.md).

### Failure & Exception Paths
* **Start pressed before 3D fix:** Puck rejects recording transition, plays error haptic (`TRACE_HAPTIC_ERROR`), and stays in `STANDBY_ACQUIRING`.
* **BLE disconnects mid-transfer:** Transfer aborts; without matching `CMD_ACK_SESSION` CRC-32, flash retains the session for the next Sync press.
* **Battery dies mid-run:** Companion parser (`allow_truncated=True`) detects missing `TFCE` footer, trims any trailing `< 12`-byte partial fragment, and recovers all flushed batches.
* **Idle timeout:** Puck auto-exits `BLE_SYNC` after `60s` and enters `DEEP_SLEEP` after `5 min` idle in `STANDBY_ACQUIRING`.

---

## 7. Requirements

### Functional Requirements

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **FR-1** | **3-Button Hardware Controls** | Dedicated `Power/Wake` (long-press on/off, short-press battery LED), `Start/Stop` (start/stop session with distinct haptics), and `Sync` (60s BLE window, disabled during `RECORDING`). |
| **FR-2** | **4-State Firmware FSM** | Deterministic transitions across `DEEP_SLEEP`, `STANDBY_ACQUIRING`, `RECORDING`, and `BLE_SYNC` verified by C99 host unit tests. |
| **FR-3** | **Packed Binary Logging** | `12-byte` `GpsPoint` records (`_Static_assert(sizeof(GpsPoint) == 12)`), `16-byte` `TRCE` header, periodic `12-point` flash flush, and `8-byte` `TFCE` + IEEE CRC-32 footer. |
| **FR-4** | **ACK-Gated BLE Sync** | Custom GATT service (`6E400001-...`); device never deletes flash data until `CMD_ACK_SESSION` matches session CRC-32. |
| **FR-5** | **4-Stage Cleanup Pipeline** | Sequential execution of (1) outlier rejection (`> 9.5 m/s`), (2) stationary drift dead-zone (`< 0.5 m/s` window), (3) 2D Kalman smoothing in ENU meters, and (4) post-metrics RDP simplification (`3–5 m` tolerance). |
| **FR-6** | **Metrics & Map Export** | Haversine distance & moving time over smoothed track, interpolated per-km splits, Google Maps encoded polyline, plus GPX/GeoJSON export. |
| **FR-7** | **SLM/LLM Coach Layer** | Accepts compact rolling metrics JSON (weekly volume, pace delta, final-km fade, days since hard effort; **zero raw lat/lon**), outputs 2–3 concrete `pre`/`mid`/`post` adjustments with offline deterministic fallback. |
| **FR-8** | **Health Ecosystem Sync** | Opt-in post-cleanup export of `cleaned.smoothed` running workouts, distance, moving time, and routes to **Apple HealthKit** (`HKWorkout` + `HKWorkoutRouteBuilder`) and **Android Health Connect** (`ExerciseSessionRecord`, `DistanceRecord`, `ExerciseRoute`, shared with **Google** and **Samsung Health**), plus optional read of resting HR, sleep, and daily steps into the `FR-7` coach JSON. |

### Edge Cases, Permissions & Content Needs
* **BLE Permissions:** Companion mobile app requires OS Bluetooth scan/connect permissions (and coarse location permission on older Android versions) strictly during user-initiated Sync.
* **Health Platform Permissions & Declarations:** Opt-in **Apple HealthKit** (`NSHealthShareUsageDescription`, `NSHealthUpdateUsageDescription`) and **Android Health Connect** (`WRITE_EXERCISE`, `WRITE_DISTANCE`, `WRITE_EXERCISE_ROUTE`, plus optional read scopes for resting HR, sleep, and steps); Android release builds require the Google Play Console Health Apps declaration, and legacy Google Fit APIs are excluded in favor of Health Connect (which also syncs natively with Samsung Health).
* **Accessibility & Sensory Design:** Screenless device relies on unambiguous tactile differentiation (button spacing + 2-short vs. 1-long haptics) and colorblind-friendly flash patterns (pulse vs. solid vs. fast blink) rather than color alone.
* **Localization:** Metric units (`km`, `min/km`) as default core representation with companion display support for imperial (`mi`, `min/mi`) in mobile UI.

---

## 8. Success Metrics

| Category | Metric | Baseline | Target | Owner | Review Date |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Outcome** | Run-to-app sync success rate | N/A (pre-EVT) | `>= 99.5%` zero-data-loss offloads | Firmware & BLE Lead | EVT Milestone |
| **Outcome** | Distance accuracy vs. certified 5K/10K | Raw GPS `+4–8%` drift | Within `±2.5%` post-cleanup | Companion Lead | Field Alpha |
| **Diagnostic** | Warm-start GPS TTFF (with A-GPS / coin cell) | ~35–45s cold start | `<= 8s` outdoors | Hardware/FW Lead | EVT Milestone |
| **Diagnostic** | 1-hour run BLE transfer duration | N/A | `<= 8s` for `42 KiB` | BLE Lead | EVT Milestone |
| **Guardrail** | Unexpected mid-run crash / power-loss loss | Unflushed RAM = full loss | `<= 15s` max data loss | Firmware Lead | Continuous CI |
| **Guardrail** | LLM coaching token budget per run | Raw coords (`>20k` tokens) | `< 600` input tokens (summary JSON) | Coach Lead | Beta |

---

## 9. Launch and Rollout

1. **Phase 0 — Host Core & Simulation (Complete):** Portable C99 FSM/logger/BLE core, Python 4-stage pipeline, web `.bin` inspector, and GitHub Actions CI.
2. **Phase 1 — `nRF52840` Breadboard EVT & Desktop `bleak` Sync:** Implement `TraceHal` board drivers on `nRF52840` + `NEO-M8N` and sync real `.bin` runs to Python/Web inspector.
3. **Phase 2 — Field Alpha Cohort (5–10 runners, 3D-printed puck):** Validate pocket antenna lock, battery curve, and tune `CleanupConfig` parameters across urban/tree-cover routes.
4. **Phase 3 — Mobile App Beta (React Native / Flutter) & Custom PCB:** Ship BLE mobile ingest, Google Maps polyline UI, persistent run history, Apple HealthKit + Android Health Connect (Google & Samsung Health) sync, and live SLM/LLM coaching.
5. **v2 Hardware Revision (Post-v1):** Add an ultra-low-power 3-axis IMU (such as ST `LIS2DW12`) for hardware step counting, cadence (`spm`), wake-on-motion, and indoor/stationary gating without breaking the `v1` `12-byte` `.bin` parser.
6. **Rollback & Documentation:** Firmware supports DFU/UF2 bootloader recovery; `.bin` format versions (`version` byte in `TRCE` header) allow non-breaking parser upgrades without losing archived raw runs.

---

## 10. Risks and Decisions

### Key Risks & Mitigations
* **Slow cold-start GPS lock in dense cities:** Mitigated via pre-run BLE `CMD_SET_TIME` + `CMD_PUSH_AGPS` and optional `CR1220` `V_BCKP` coin cell.
* **BLE connection drop mid-transfer:** Mitigated via chunked sequencing + strict `ACK`-before-delete on matching CRC-32.
* **Mid-run battery depletion:** Mitigated via 12-second periodic flash flushes and truncated-tail parser recovery.
* **Pocket signal attenuation / multipath spikes:** Mitigated via ceramic patch antenna placement away from arm swing and post-run outlier/Kalman pipeline.

### Open Questions & Decision Log

| Date | Decision / Question | Status | Owner |
| :--- | :--- | :--- | :--- |
| 2026-12-29 | Use screenless 3-button pocket puck + "dumb logger / smart companion" compute split. | **Decided** | Shiven Kathuria |
| 2026-12-29 | Standardize on 12-byte packed `GpsPoint` struct (`TRCE` header + `TFCE` CRC-32 footer). | **Decided** | Shiven Kathuria |
| 2026-12-29 | Prioritize `nRF52840` as primary v1 hardware target and Python/`bleak` + Web before React Native/Flutter app. | **Decided** | Shiven Kathuria |
| 2026-12-30 | Defer 3-axis IMU (`LIS2DW12` or `BMA400`) for step count, cadence, and wake-on-motion to v2 hardware so v1 remains strictly GPS-only. | **Decided** | Shiven Kathuria |
| Open | Select `u-blox NEO-M8N` vs. `Quectel L86` based on EVT pocket TTFF & current draw benchmarks. | **Open** | Hardware/FW |
| Open | Choose React Native vs. Flutter for cross-platform mobile BLE + Google Maps app. | **Open** | Companion Lead |
