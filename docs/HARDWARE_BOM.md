# Trace Hardware & Bill of Materials (BOM)

Trace is designed as a compact, screenless pocket puck (`~45 × 35 × 14 mm`) built around commodity, low-power modules.

## 1. Component Selection

| Subsystem | Primary Choice | Alternative | Notes |
| :--- | :--- | :--- | :--- |
| **MCU + BLE** | `nRF52840` (e.g., Seeed XIAO nRF52840 / nRF52840 module) | `ESP32-C3` (SuperMini / WROOM) | `nRF52840` delivers ~1.5 µA deep sleep and ~5 mA active BLE; `ESP32-C3` offers fast Arduino/ESP-IDF prototyping. |
| **GPS Receiver** | `u-blox NEO-M8N` | `Quectel L86` | Ceramic patch antenna (`18×18` or `25×25 mm`) works reliably inside a running short pocket. |
| **Flash Storage** | Onboard QSPI / SPI NOR Flash (`4–16 MB`, e.g., `W25Q32` / `W25Q128`) | Internal MCU Flash partition (`>= 1 MB`) | 4 MB stores ~97 hours of 1 Hz 12-byte `GpsPoint` logs. |
| **Battery & Charging** | `3.7 V 400 mAh` LiPo + USB-C (`BQ25185` or `TP4056`) | `300–500 mAh` LiPo | Provides >12–16 hours of active GPS logging on nRF52840. |
| **Ephemeris Backup** | Optional `CR1220` / `MS621FE` coin cell on GPS `V_BCKP` | Pre-run BLE A-GPS push | Retains almanac/RTC for <5 s warm starts. |
| **Haptics** | `10×2.7 mm` ERM coin vibration motor + N-MOSFET (`2N7002`) + flyback diode | LRA + `DRV2605` | Driven via PWM GPIO for distinct start/stop/ready buzzes. |
| **Status LED** | Common-cathode Dual-Color LED (Green + Amber/Red) |WS2812B (higher idle draw) | Dual-color discrete LED uses negligible current and stays visible in daylight. |
| **Inputs** | 3× Tactile momentary switches (`Power`, `Start/Stop`, `Sync`) | — | Hardware debounce RC or 30 ms firmware debounce; dedicated wake interrupt on Power. |

## 2. Reference Pin Map

### `nRF52840` Target (`firmware/targets/nrf52840/pins_nrf52840.h`)

| Signal | Pin | Direction / Mode |
| :--- | :--- | :--- |
| `BTN_POWER` | `P0.02` | Input, Pull-up, Sense Low (System OFF Wake) |
| `BTN_START_STOP` | `P0.03` | Input, Pull-up, Interrupt |
| `BTN_SYNC` | `P0.28` | Input, Pull-up, Interrupt |
| `GPS_UART_TX` | `P0.24` | UART TX → GPS RX |
| `GPS_UART_RX` | `P0.25` | UART RX ← GPS TX (`9600` / `38400` baud) |
| `GPS_PWR_EN` | `P0.13` | Output (High-side load switch for GPS `VCC`) |
| `LED_GREEN` | `P0.26` | Output / PWM |
| `LED_RED` | `P0.30` | Output / PWM |
| `HAPTIC_PWM` | `P0.04` | Output / PWM → MOSFET gate |
| `VBAT_ADC` | `P0.31` (AIN7) | Analog Input (1:1 resistor divider) |

### `ESP32-C3` Target (`firmware/targets/esp32c3/pins_esp32c3.h`)

| Signal | GPIO | Direction / Mode |
| :--- | :--- | :--- |
| `BTN_POWER` | `GPIO0` | Deep Sleep Wake (`RTC_GPIO`) |
| `BTN_START_STOP` | `GPIO1` | Input, Pull-up |
| `BTN_SYNC` | `GPIO2` | Input, Pull-up |
| `GPS_UART_TX` | `GPIO21` | UART1 TX |
| `GPS_UART_RX` | `GPIO20` | UART1 RX |
| `GPS_PWR_EN` | `GPIO7` | Output (Load switch enable) |
| `LED_GREEN` | `GPIO4` | Output / LEDC PWM |
| `LED_RED` | `GPIO5` | Output / LEDC PWM |
| `HAPTIC_PWM` | `GPIO6` | Output / LEDC PWM |
| `VBAT_ADC` | `GPIO3` (`ADC1_CH3`) | Analog 1:1 resistor divider |

> Note: On ESP32-C3, keep `VBAT_ADC` on `GPIO4` (`ADC1_CH4`) or `GPIO3` (`ADC1_CH3`) as configured in `pins_esp32c3.h`.

## 3. Estimated Power Budget (`400 mAh` LiPo)

| Mode | MCU + BLE | GPS | Total Draw | Runtime / Standby |
| :--- | :--- | :--- | :--- | :--- |
| **Deep Sleep** | `~2 µA` (`nRF52840`) | `0 µA` (load-switched off) | `~5 µA` (w/ divider & LDO) | Months |
| **Standby / Acquiring** | `~1.5 mA` | `~25–35 mA` | `~32 mA` | ~12.5 hours |
| **Recording (1 Hz)** | `~2 mA` (periodic flash write) | `~25 mA` (tracking) | `~27 mA` | ~14.8 hours (~15 × 1 hr runs) |
| **BLE Sync (60s window)** | `~6–8 mA` | `0 µA` | `~8 mA` | Negligible (~0.13 mAh per sync) |

## 4. v2 Hardware Candidates (Deferred Post-v1)

* **3-Axis Ultra-Low-Power IMU (`ST LIS2DW12` or `Bosch BMA400`):** Deferred from v1 to keep initial EVT hardware purely GPS-only. Planned for v2 on I2C/SPI to provide microamp-class wake-on-motion interrupts, hardware stationary gating, running cadence (`spm`), and pocket step counting (including indoor/treadmill fallback).
