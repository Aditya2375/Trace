<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]
[![CI][ci-shield]][ci-url]



<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/sk-shiven/Trace">
    <img src="docs/assets/logo.jpg" alt="Trace Logo" width="320">
  </a>

  <h3 align="center">Trace</h3>

  <p align="center">
    A screenless, phone-free 3-button pocket GPS running puck — built strictly for time, distance, pace, and a clean route map.
    <br />
    <a href="docs/PRD.md"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="web/index.html">View Web Inspector</a>
    &middot;
    <a href="https://github.com/sk-shiven/Trace/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/sk-shiven/Trace/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>



<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
      </ul>
    </li>
    <li><a href="#usage">Usage</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>



<!-- ABOUT THE PROJECT -->
## About The Project

**Trace** eliminates the screen, wrist bulk, live radio drain, and recurring subscriptions from GPS run tracking. During a run, the pocket puck operates completely offline—logging packed `12-byte` `GpsPoint` binary structs (`~42 KiB/hour` at `1 Hz`) to flash memory via three unmistakable physical buttons (`Power/Wake`, `Start/Stop`, `Sync`) with haptic and dual-color LED feedback.

After the run, a single Sync wakes BLE for 60 seconds to offload CRC-32 verified `.bin` files into the companion pipeline:
* **Zero lost runs on BLE drop:** Device flash never deletes a session until the companion validates IEEE CRC-32 and sends an explicit `ACK`.
* **Strava-style 4-stage cleanup:** Rejects sprint-speed outlier spikes (`> 9.5 m/s`), pins traffic-light stationary drift (`< 0.5 m/s`), runs a 2D Kalman filter in local ENU meters, and applies Ramer–Douglas–Peucker simplification (`~4 m`) after metrics are computed.
* **Token-efficient SLM/LLM coaching:** Deterministic code computes exact Haversine splits and rolling weekly load; the model receives a compact summary JSON (never raw lat/lon arrays) and outputs 2–3 concrete adjustments.

For full design details, see the [PRD](docs/PRD.md), [Architecture Guide](docs/ARCHITECTURE.md), [Binary Format](docs/BINARY_FORMAT.md), [BLE Protocol](docs/BLE_PROTOCOL.md), and [Hardware BOM](docs/HARDWARE_BOM.md).

<p align="right">(<a href="#readme-top">back to top</a>)</p>



### Built With

* [![C99][C99-badge]][C99-url]
* [![Python][Python-badge]][Python-url]
* [![nRF52840][nRF52840-badge]][nRF52840-url]
* [![ESP32-C3][ESP32C3-badge]][ESP32C3-url]
* [![HTML5][HTML5-badge]][HTML5-url]
* [![TypeScript][TypeScript-badge]][TypeScript-url]
* [![React][React-badge]][React-url]

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- GETTING STARTED -->
## Getting Started

Run the portable C99 firmware unit tests, Python companion pipeline, and browser route inspector locally with standard system tools—no physical hardware required.

### Prerequisites

* C99 compiler (`clang` or `gcc`) and `make`
* Python `3.9+`
  ```sh
  python3 --version
  clang --version
  ```

### Installation

1. Clone the repository
   ```sh
   git clone https://github.com/sk-shiven/Trace.git
   cd Trace
   ```
2. Build and run the C99 firmware core host tests
   ```sh
   make -C firmware test
   ```
3. Run the Python companion pipeline unit tests
   ```sh
   python3 -m unittest discover -s companion/tests -v
   ```
4. _(Optional)_ Install the Python companion package in editable mode (add `[ble]` when using `bleak`)
   ```sh
   pip install -e ./companion
   ```

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- USAGE EXAMPLES -->
## Usage

### 1. Simulate & Analyze a Binary Run (`.bin`)

Generate a synthetic `3.2 km` run complete with injected GPS pothole spikes and a 25-second traffic-light pause, then run the 4-stage cleanup, split calculator, Google Maps polyline encoder, and local coach:

```sh
PYTHONPATH=companion python3 -m trace_pipeline.cli simulate -o samples/demo_run.bin
PYTHONPATH=companion python3 -m trace_pipeline.cli analyze samples/demo_run.bin --demo-history
```

Export cleaned tracks to GPX, GeoJSON, or full metrics JSON:

```sh
PYTHONPATH=companion python3 -m trace_pipeline.cli analyze samples/demo_run.bin \
  --export-gpx /tmp/run.gpx \
  --export-geojson /tmp/run.geojson \
  --export-json /tmp/run_summary.json
```

### 2. Sync Runs off the Puck over BLE

With `bleak` installed (`pip install -e './companion[ble]'`), press **Sync** on the puck and pull pending runs over Bluetooth. Each session is CRC-32 verified and written to the archive before the puck is told to erase it, so a dropped connection never costs a run:

```sh
PYTHONPATH=companion python3 -m trace_pipeline.cli sync --scan
PYTHONPATH=companion python3 -m trace_pipeline.cli sync --address AA:BB:CC:DD:EE:FF --out-dir runs
PYTHONPATH=companion python3 -m trace_pipeline.cli analyze runs/trace-00042-1767000000.bin --demo-history
```

Use `--no-ack` to download and verify without deleting anything from the puck.

### 3. Inspect Routes in the Browser (TypeScript + React)

Run the TypeScript route & cleanup dashboard locally and load `samples/demo_run.bin` (or click **Run Synthetic Demo**):

```sh
cd web
npm install
npm run dev
```

_For architecture, binary framing, and BLE GATT opcodes, please refer to the [Documentation](docs/ARCHITECTURE.md)._

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- ROADMAP -->
## Roadmap

Priority order: **`nRF52840` primary firmware &rarr; Python/Web live BLE sync &rarr; React Native / Flutter mobile app**. See [`ROADMAP.md`](ROADMAP.md) for the complete engineering checklist.

- [x] **Phase 0:** PRD, Architecture Guide, Binary/BLE/BOM specs, host-tested C99 firmware core, Python 4-stage cleanup & coaching pipeline, Web `.bin` inspector, and GitHub Actions CI
- [ ] **Phase 1 (`nRF52840` Firmware Bring-Up):** Implement `TraceHal` GPIO/debounce, `NEO-M8N`/`L86` UART parser, LittleFS/QSPI flash storage, BLE GATT server (`6E400001-...`), and LED/haptic PWM (followed by `ESP32-C3` parity)
- [ ] **Phase 2 (Python & Web Live BLE Sync):** Add live `bleak` GATT scan/transfer/ACK loop (`trace sync`) and Web Bluetooth / map tile toggle in `web/`
- [ ] **Phase 3 (Hardware & Enclosure):** Breadboard EVT prototype, power profiling, KiCad PCB, and 3D-printed pocket puck enclosure
- [ ] **Phase 4 (Mobile Companion App):** Cross-platform React Native or Flutter app with BLE ingest, SQLite run archive, Google Maps rendering, and Apple HealthKit / Android Health Connect (Google & Samsung Health) sync
- [ ] **Phase 5 (Live SLM/LLM Coach & Field Alpha):** Connect Ollama/Gemini/OpenAI provider and tune `CleanupConfig` thresholds across real pocket runs
- [ ] **v2 Hardware (Future — `LIS2DW12` IMU):** Add an ultra-low-power 3-axis accelerometer for step counts, running cadence (`spm`), wake-on-motion, and stationary gating

See the [open issues](https://github.com/sk-shiven/Trace/issues) for a full list of proposed features and known issues.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- CONTRIBUTING -->
## Contributing

Contributions are what make the open source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for our phased contributor guide, issue priority levels, and definition of done.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Run the verification suites (`make -C firmware test && python3 -m unittest discover -s companion/tests -v`)
4. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
5. Push to the Branch (`git push origin feature/AmazingFeature`)
6. Open a Pull Request

### Top contributors:

<a href="https://github.com/sk-shiven/Trace/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=sk-shiven/Trace" alt="contrib.rocks image" />
</a>

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- LICENSE -->
## License

Distributed under the MIT License. See [`LICENSE`](LICENSE) for more information.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- CONTACT -->
## Contact

Shiven Kathuria — `shiven.kath.work@gmail.com`

* GitHub Issues & PRs: [https://github.com/sk-shiven/Trace/issues](https://github.com/sk-shiven/Trace/issues)
* Project Link: [https://github.com/sk-shiven/Trace](https://github.com/sk-shiven/Trace)

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

* [othneildrew/Best-README-Template](https://github.com/othneildrew/Best-README-Template) for the README layout
* [The Good Docs Project](https://thegooddocsproject.dev/) for the contributor guide structure
* [Ramer–Douglas–Peucker algorithm](https://en.wikipedia.org/wiki/Ramer%E2%80%93Douglas%E2%80%93Peucker_algorithm) & [Google Encoded Polyline Algorithm](https://developers.google.com/maps/documentation/utilities/polylinealgorithm)
* [Img Shields](https://shields.io)

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/sk-shiven/Trace.svg?style=for-the-badge
[contributors-url]: https://github.com/sk-shiven/Trace/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/sk-shiven/Trace.svg?style=for-the-badge
[forks-url]: https://github.com/sk-shiven/Trace/network/members
[stars-shield]: https://img.shields.io/github/stars/sk-shiven/Trace.svg?style=for-the-badge
[stars-url]: https://github.com/sk-shiven/Trace/stargazers
[issues-shield]: https://img.shields.io/github/issues/sk-shiven/Trace.svg?style=for-the-badge
[issues-url]: https://github.com/sk-shiven/Trace/issues
[license-shield]: https://img.shields.io/github/license/sk-shiven/Trace.svg?style=for-the-badge
[license-url]: https://github.com/sk-shiven/Trace/blob/main/LICENSE
[ci-shield]: https://img.shields.io/github/actions/workflow/status/sk-shiven/Trace/ci.yml?branch=main&style=for-the-badge&label=CI
[ci-url]: https://github.com/sk-shiven/Trace/actions/workflows/ci.yml
[C99-badge]: https://img.shields.io/badge/C99-Firmware_Core-00599C?style=for-the-badge&logo=c&logoColor=white
[C99-url]: firmware/core/
[Python-badge]: https://img.shields.io/badge/Python-Companion_Pipeline-3776AB?style=for-the-badge&logo=python&logoColor=white
[Python-url]: companion/
[nRF52840-badge]: https://img.shields.io/badge/nRF52840-Primary_Target-00A9CE?style=for-the-badge
[nRF52840-url]: firmware/targets/nrf52840/
[ESP32C3-badge]: https://img.shields.io/badge/ESP32--C3-Proto_Target-E7352C?style=for-the-badge&logo=espressif&logoColor=white
[ESP32C3-url]: firmware/targets/esp32c3/
[HTML5-badge]: https://img.shields.io/badge/HTML5%2FJS-Web_Inspector-E34F26?style=for-the-badge&logo=html5&logoColor=white
[HTML5-url]: web/
[TypeScript-badge]: https://img.shields.io/badge/TypeScript-Dashboard-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: web/src/
[React-badge]: https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: web/src/App.tsx
