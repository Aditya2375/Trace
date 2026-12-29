# 3-Button Offline GPS Running Puck: Design & Architecture Doc

## 1. Product Design Document (PRD & Technical Spec)

### Goal & Scope
A screenless, phone-free pocket GPS logger focused strictly on **time, distance, pace, and a clean route map**—no heart rate sensor, no display, and no recurring subscription. The device stays offline during the run, logs raw coordinates to onboard flash, and hands everything off to a companion app afterward for Strava-style cleanup, Google Maps rendering, and SLM/LLM coaching nudges.

### Hardware Overview & Controls
* **MCU + BLE:** `nRF52840` (best for low-power battery life) or `ESP32-C3` (easier Arduino/ESP-IDF prototyping).
* **GPS Module:** `u-blox NEO-M8N` or `Quectel L86` (with ceramic patch antenna).
* **Feedback:** One coin vibration motor (haptic confirmation) + one dual-color LED (status/lock indicator).
* **Power & Storage:** `~300–500 mAh` LiPo battery with USB-C charging, onboard flash memory (even 4 MB holds hundreds of hours of runs), and an optional backup coin cell to retain satellite ephemeris data.
* **Three Physical Buttons:**
  1. **Power / Wake:** Long-press to power on/off; short-press to wake and flash battery status on the LED.
  2. **Start / Stop:** Starts or ends a recording session with distinct haptic patterns (e.g., two short buzzes on start, one long buzz on stop).
  3. **Sync:** Wakes the BLE radio for ~60 seconds to connect with the phone app, push fresh A-GPS/RTC time data before a run, or offload stored run logs after a run.

### Firmware State Machine
1. **Deep Sleep:** MCU, GPS, and BLE are off. Only the Power button interrupt is armed.
2. **Standby / Acquiring Fix:** GPS powers on while BLE remains off. LED pulses slowly until a valid 3D satellite fix is achieved, then turns solid (with a brief ready buzz).
3. **Recording:** Logs one point every `1–2 seconds` to flash memory. Start/Stop button ends the session, writes an end-of-file marker, and returns to Standby (or Deep Sleep after an idle timeout).
4. **BLE Sync:** Triggered solely by the Sync button. Advertises a custom BLE service, streams pending run files in chunks, deletes verified logs once the phone sends an `ACK`, and shuts BLE down automatically on timeout or completion.

```mermaid
stateDiagram-v2
    [*] --> DeepSleep
    DeepSleep --> StandbyAcquiring: Power long-press (wake)
    StandbyAcquiring --> DeepSleep: Power long-press OR idle timeout
    StandbyAcquiring --> Recording: Start/Stop press (with 3D fix)
    Recording --> StandbyAcquiring: Start/Stop press (writes EOF marker)
    StandbyAcquiring --> BleSync: Sync press (BLE radio on 60s)
    BleSync --> StandbyAcquiring: Sync complete OR 60s timeout
    BleSync --> DeepSleep: Power long-press
```

### Binary Log Format & BLE Protocol
Logging raw fixed-size binary structs instead of JSON keeps flash usage tiny and BLE transfers fast:

```c
// 12 bytes per GPS sample
typedef struct __attribute__((packed)) {
    uint32_t timestamp_unix;   // seconds since epoch
    int32_t  lat_e7;           // latitude * 1e7 (~1.1 cm resolution)
    int32_t  lon_e7;           // longitude * 1e7
} GpsPoint;
```

* At `1 Hz`, a **1-hour run** (`3,600` points) is only `43,200` bytes (`~42 KiB`).
* A simple BLE transfer takes roughly a few seconds even over conservative packet sizes.
* Optionally add a `uint8_t hdop` or satellite-count byte if you want the app to discard low-confidence fixes explicitly.

### Companion App & LLM/SLM Pipeline
1. **Ingest:** Connects over BLE during Sync mode, downloads `.bin` run files, validates CRC/checksum, and sends `ACK`.
2. **Cleanup Pipeline:** Converts raw `int32` coordinates back to floating-point degrees, runs outlier rejection, stationary drift filtering, smoothing, and polyline simplification.
3. **Metrics & Map:** Computes total moving time, distance (Haversine sum over smoothed points), per-km splits, and renders the simplified polyline on Google Maps.
4. **SLM/LLM Coach Layer:** Instead of feeding thousands of raw coordinates to a model, pass a compact JSON summary comparing the current run to recent history (rolling weekly distance, average pace, final-km pace fade, days since last hard effort). The model outputs 2–3 concrete pre-, mid-, or post-run adjustments.

---

## 2. Architectural Reasoning Guide

| Decision | Chosen Approach | Alternative Considered | Why This Wins Here |
| :--- | :--- | :--- | :--- |
| **Form Factor** | Screenless pocket puck | Wristband | Keeping electronics in a pocket avoids rapid arm-swing shadowing and lets you pack a slightly larger antenna and battery without worrying about wrist comfort or waterproofing around a strap. |
| **Connectivity** | Offline flash logging + on-demand BLE | Live Bluetooth streaming to phone | You don't carry your phone on the run, and turning BLE off during runs avoids constant radio drain and reconnection bugs. |
| **Controls** | 3 dedicated buttons | 1–2 overloaded buttons | Eliminates accidental stop/reset presses from multi-tap confusion when running blind without a screen. |
| **Compute Split** | "Dumb" logger, smart phone app | On-device Kalman filtering & pace math | Offloading smoothing and map geometry to the phone keeps firmware tiny, makes tuning filter thresholds instant (no reflashing hardware), and preserves raw GPS logs so you can re-process old runs if you improve the algorithm later. |
| **Data Format** | Packed 12-byte binary structs | CSV / JSON on device | Smaller flash footprint and faster BLE dumps with no string parsing overhead on the microcontroller. |
| **LLM Input** | Structured rolling run metrics | Raw GPS coordinate logs | LLMs are unreliable at arithmetic over raw lat/lon arrays and waste tokens on geometry. Deterministic code computes exact splits; the model handles pattern recognition and coaching phrasing. |

### Key Failure Modes & Mitigations
* **Slow cold-start GPS lock:** Push fresh A-GPS ephemeris data over BLE during a quick pre-run Sync, or include a small backup coin cell to retain satellite almanac data.
* **Dropped BLE connection mid-sync:** Never delete a run file on the device until the phone verifies a checksum and sends an `ACK` command.
* **Battery dying mid-run:** Flush logged points to flash in small periodic batches (e.g., every 10–15 seconds) rather than holding the entire run in RAM, so a sudden shutoff loses at most a few seconds of data.

---

## 3. Analogy: Mirroring Strava's Pipeline in the App

Imagine you asked a friend with a slightly shaky hand to trace your exact route across a city map with a marker while riding a bumpy bus.

By the time you get back, the drawing is mostly right, but it has three annoying messes:
1. A couple of wild spikes where the bus hit a pothole and the marker accidentally darted across three blocks.
2. A scribbled ink blot at every traffic light where the hand kept wiggling in place.
3. A slightly jittery, jagged line along straight roads.

Here is how the app's Strava-style cleanup pipeline fixes that sketch step by step:

* **Step 1 — Outlier Rejection ("Erase the pothole spikes"):** Any jump between two consecutive points that implies an impossible speed (faster than a sprint, around `~9–10 m/s`) is thrown out immediately.
* **Step 2 — Stationary Drift Dead-Zone ("Clean up the traffic-light blots"):** When movement over a short window stays below a slow walking pace (`~0.5 m/s`), the app assumes you stopped moving and ignores the micro-wiggling so it doesn't pad your mileage or tank your pace.
* **Step 3 — Kalman Filter / Moving Average ("Smooth the shaky hand"):** Instead of trusting every individual dot blindly, the app blends each new point with your recent direction and speed. You get steady, trustworthy total distance and per-km splits.
* **Step 4 — Ramer–Douglas–Peucker Simplification ("Trace with a clean ruler"):** Once the real distance and splits are already computed from the smoothed track, the app drops redundant middle points along nearly straight segments (within a `~3–5 m` tolerance) so the final line rendered on Google Maps looks crisp and clean.
