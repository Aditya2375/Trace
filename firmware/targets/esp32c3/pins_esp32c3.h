#ifndef TRACE_PINS_ESP32C3_H
#define TRACE_PINS_ESP32C3_H

/* Reference pin assignment for ESP32-C3 (SuperMini / WROOM-02) */
#define TRACE_PIN_BTN_POWER       0   /* GPIO0 - Deep sleep RTC wake */
#define TRACE_PIN_BTN_START_STOP  1   /* GPIO1 - Start / Stop recording */
#define TRACE_PIN_BTN_SYNC        2   /* GPIO2 - BLE Sync toggle */

#define TRACE_PIN_VBAT_ADC        3   /* GPIO3 (ADC1_CH3) - 1:1 VBAT divider */
#define TRACE_PIN_LED_GREEN       4   /* GPIO4 - Dual-color LED Green */
#define TRACE_PIN_LED_RED         5   /* GPIO5 - Dual-color LED Red/Amber */
#define TRACE_PIN_HAPTIC_PWM      6   /* GPIO6 - Coin vibration motor MOSFET */
#define TRACE_PIN_GPS_PWR_EN      7   /* GPIO7 - Load switch enable */

#define TRACE_PIN_GPS_UART_RX     20  /* GPIO20 <- GPS TX */
#define TRACE_PIN_GPS_UART_TX     21  /* GPIO21 -> GPS RX */

#endif /* TRACE_PINS_ESP32C3_H */
