#include "crc32.h"

uint32_t trace_crc32_init(void) {
    return 0xFFFFFFFFu;
}

uint32_t trace_crc32_update(uint32_t crc, const uint8_t *data, size_t len) {
    for (size_t i = 0; i < len; i++) {
        crc ^= (uint32_t)data[i];
        for (int b = 0; b < 8; b++) {
            uint32_t mask = (uint32_t)(-(int32_t)(crc & 1u));
            crc = (crc >> 1) ^ (0xEDB88320u & mask);
        }
    }
    return crc;
}

uint32_t trace_crc32_final(uint32_t crc) {
    return crc ^ 0xFFFFFFFFu;
}

uint32_t trace_crc32(const uint8_t *data, size_t len) {
    return trace_crc32_final(trace_crc32_update(trace_crc32_init(), data, len));
}
