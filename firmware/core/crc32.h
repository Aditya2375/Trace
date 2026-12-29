#ifndef TRACE_CRC32_H
#define TRACE_CRC32_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

uint32_t trace_crc32_init(void);
uint32_t trace_crc32_update(uint32_t crc, const uint8_t *data, size_t len);
uint32_t trace_crc32_final(uint32_t crc);
uint32_t trace_crc32(const uint8_t *data, size_t len);

#ifdef __cplusplus
}
#endif

#endif /* TRACE_CRC32_H */
