CC ?= clang
CFLAGS ?= -std=c99 -Wall -Wextra -Werror -pedantic -O2 -Icore

CORE_SRCS = core/crc32.c core/gps_log.c core/state_machine.c core/ble_sync.c
TEST_BIN = build/test_firmware

.PHONY: all test clean

all: $(TEST_BIN)

build:
	mkdir -p build

$(TEST_BIN): $(CORE_SRCS) tests/test_firmware.c | build
	$(CC) $(CFLAGS) $(CORE_SRCS) tests/test_firmware.c -o $(TEST_BIN)

test: $(TEST_BIN)
	./$(TEST_BIN)

clean:
	rm -rf build
