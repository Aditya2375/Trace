#ifndef TRACE_PINS_NRF52840_H
#define TRACE_PINS_NRF52840_H

/* Reference pin assignment for nRF52840 (e.g., Seeed XIAO nRF52840 / QFN48) */
#define TRACE_PIN_BTN_POWER       2   /* P0.02 - System OFF wake capable */
#define TRACE_PIN_BTN_START_STOP  3   /* P0.03 - Start / Stop recording */
#define TRACE_PIN_BTN_SYNC        28  /* P0.28 - BLE Sync toggle */

#define TRACE_PIN_GPS_UART_TX     24  /* P0.24 -> GPS RX */
#define TRACE_PIN_GPS_UART_RX     25  /* P0.25 <- GPS TX */
#define TRACE_PIN_GPS_PWR_EN      13  /* P0.13 - Load switch enable */

#define TRACE_PIN_LED_GREEN       26  /* P0.26 - Dual-color LED Green */
#define TRACE_PIN_LED_RED         30  /* P0.30 - Dual-color LED Red/Amber */
#define TRACE_PIN_HAPTIC_PWM      4   /* P0.04 - Coin vibration motor MOSFET */
#define TRACE_PIN_VBAT_ADC        31  /* P0.31 (AIN7) - 1:1 VBAT divider */

#endif /* TRACE_PINS_NRF52840_H */
