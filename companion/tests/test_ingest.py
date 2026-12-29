"""Unit tests for Trace binary ingest, CRC validation, and power-loss recovery."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from trace_pipeline.ingest import (
    HEADER_STRUCT,
    POINT_BASIC_STRUCT,
    POINT_EXT_STRUCT,
    encode_session_bin,
    parse_session_bin,
)
from trace_pipeline.models import RawPoint


class TestBinaryIngest(unittest.TestCase):
    def test_struct_sizes(self) -> None:
        self.assertEqual(HEADER_STRUCT.size, 16)
        self.assertEqual(POINT_BASIC_STRUCT.size, 12)
        self.assertEqual(POINT_EXT_STRUCT.size, 14)

    def test_roundtrip_and_crc(self) -> None:
        pts = [
            RawPoint(1767000000 + i, 377749000 + i * 25, -1224194000 + i * 15)
            for i in range(10)
        ]
        blob = encode_session_bin(pts, session_id=7)
        self.assertEqual(len(blob), 16 + 10 * 12 + 8)

        parsed = parse_session_bin(blob, allow_truncated=False)
        self.assertEqual(parsed.session_id, 7)
        self.assertTrue(parsed.crc_valid)
        self.assertFalse(parsed.truncated)
        self.assertEqual(parsed.points, pts)

    def test_crc_corruption_detected(self) -> None:
        pts = [RawPoint(1767000000 + i, 377749000 + i * 10, -1224194000) for i in range(5)]
        blob = bytearray(encode_session_bin(pts, session_id=3))
        blob[20] ^= 0xFF  # Corrupt payload byte
        parsed = parse_session_bin(bytes(blob), allow_truncated=True)
        self.assertFalse(parsed.crc_valid)

    def test_power_loss_recovery_trims_partial_tail(self) -> None:
        pts = [RawPoint(1767000000 + i, 377749000 + i * 10, -1224194000) for i in range(6)]
        # Simulate battery dying mid-write: no footer + 5 stray bytes at tail
        blob = encode_session_bin(pts, session_id=9, include_footer=False) + b"\x01\x02\x03\x04\x05"
        parsed = parse_session_bin(blob, allow_truncated=True)
        self.assertTrue(parsed.truncated)
        self.assertFalse(parsed.crc_valid)
        self.assertEqual(parsed.points, pts)

    def test_extended_format_roundtrip(self) -> None:
        pts = [
            RawPoint(1767000000 + i, 377749000 + i * 10, -1224194000, hdop_x10=12, sat_count=9)
            for i in range(4)
        ]
        blob = encode_session_bin(pts, session_id=12, extended=True)
        parsed = parse_session_bin(blob)
        self.assertTrue(parsed.crc_valid)
        self.assertEqual(parsed.points, pts)


if __name__ == "__main__":
    unittest.main()
