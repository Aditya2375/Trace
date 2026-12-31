"""Unit tests for the live BLE sync client, against a scripted fake puck."""

import asyncio
import struct
import sys
import tempfile
import unittest
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from trace_pipeline.ble_client import (
    CMD_ACK_SESSION,
    CMD_END_SYNC,
    CMD_GET_SESSION,
    CMD_LIST_SESSIONS,
    CMD_SET_TIME,
    RSP_ACK_OK,
    RSP_DATA_CHUNK,
    RSP_SESSION_LIST,
    SyncError,
    TraceLink,
    TraceSyncClient,
    build_command,
    parse_ack_ok,
    parse_status,
)
from trace_pipeline.ingest import encode_session_bin, parse_session_bin
from trace_pipeline.models import RawPoint

SESSION_FOOTER_MAGIC = 0x454F4654


def make_session(session_id: int, points: int = 40, start_ts: int = 1767000000) -> bytes:
    samples = [
        RawPoint(start_ts + i, 377749000 + i * 30, -1224194000 - i * 20)
        for i in range(points)
    ]
    return encode_session_bin(samples, session_id=session_id, start_timestamp=start_ts)


def session_crc(blob: bytes) -> int:
    """CRC the puck advertises: header..payload, footer excluded when present."""
    has_footer = len(blob) >= 8 and blob[-8:-4] == struct.pack("<I", SESSION_FOOTER_MAGIC)
    return zlib.crc32(blob[: len(blob) - 8] if has_footer else blob) & 0xFFFFFFFF


class FakePuck(TraceLink):
    """Speaks the v1 protocol the way `firmware/core/ble_sync.c` does."""

    def __init__(self, sessions, *, mtu=20, corrupt=(), drop=(), slow=()):
        self.sessions = dict(sessions)
        self.mtu = mtu
        self.corrupt = set(corrupt)
        self.drop = set(drop)
        self.slow = set(slow)
        self.inbox = []
        self.commands = []
        self.acks = []
        self.rtc = None
        self.end_sync = False
        self.closed = False

    def _emit(self, frame: bytes) -> None:
        for offset in range(0, len(frame), self.mtu):
            self.inbox.append(frame[offset : offset + self.mtu])

    async def send(self, frame: bytes) -> None:
        opcode, _flags, payload_len = struct.unpack_from("<BBH", frame, 0)
        payload = frame[4 : 4 + payload_len]
        self.commands.append(opcode)

        if opcode == CMD_SET_TIME:
            self.rtc = struct.unpack("<I", payload)[0]
        elif opcode == CMD_LIST_SESSIONS:
            body = struct.pack("<H", len(self.sessions))
            for session_id, blob in self.sessions.items():
                body += struct.pack("<III", session_id, len(blob), session_crc(blob))
            self._emit(build_command(RSP_SESSION_LIST, body))
        elif opcode == CMD_GET_SESSION:
            session_id = struct.unpack("<I", payload)[0]
            blob = self.sessions.get(session_id)
            if blob is None:
                return
            pieces = [blob[i : i + 128] for i in range(0, len(blob), 128)] or [b""]
            for index, data in enumerate(pieces):
                if session_id in self.drop and index >= 1:
                    return
                if session_id in self.corrupt and index == 0:
                    data = bytes([data[0] ^ 0xFF]) + data[1:]
                self._emit(
                    build_command(
                        RSP_DATA_CHUNK,
                        struct.pack("<IHH", session_id, index, len(pieces)) + data,
                    )
                )
        elif opcode == CMD_ACK_SESSION:
            session_id, crc = struct.unpack("<II", payload)
            blob = self.sessions.get(session_id)
            if blob is None:
                status = 2
            elif session_crc(blob) == crc:
                status = 0
                del self.sessions[session_id]
            else:
                status = 1
            self.acks.append((session_id, crc, status))
            self._emit(build_command(RSP_ACK_OK, struct.pack("<IB", session_id, status)))
        elif opcode == CMD_END_SYNC:
            self.end_sync = True

    async def receive(self, timeout: float) -> bytes:
        if not self.inbox:
            raise asyncio.TimeoutError("no notification pending")
        return self.inbox.pop(0)

    async def close(self) -> None:
        self.closed = True


class TestLiveSync(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.out_dir = Path(self._tmp.name) / "runs"

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def client(self, puck: FakePuck, **kwargs) -> TraceSyncClient:
        kwargs.setdefault("read_timeout_s", 0.5)
        kwargs.setdefault("session_timeout_s", 1.0)
        return TraceSyncClient(puck, **kwargs)

    async def test_sync_saves_verifies_and_acks(self) -> None:
        puck = FakePuck({7: make_session(7), 9: make_session(9, points=12)})
        report = await self.client(puck).sync(self.out_dir, now=1767000500.0)

        self.assertEqual(puck.rtc, 1767000500)
        self.assertEqual(report.listed, 2)
        self.assertTrue(report.ok)
        self.assertTrue(report.end_sync_sent)
        self.assertTrue(puck.end_sync)
        self.assertEqual(puck.sessions, {}, "acknowledged sessions must be erased on the device")

        saved = {item.session_id: item for item in report.saved}
        self.assertEqual(sorted(saved), [7, 9])
        for session_id, item in saved.items():
            self.assertTrue(item.path.exists())
            self.assertTrue(item.acknowledged)
            self.assertTrue(item.deleted_on_device)
            self.assertFalse(item.truncated)
            parsed = parse_session_bin(item.path.read_bytes(), allow_truncated=False)
            self.assertTrue(parsed.crc_valid)
            self.assertEqual(parsed.session_id, session_id)
        self.assertEqual(saved[7].points, 40)
        self.assertEqual(saved[9].points, 12)

    async def test_frames_reassemble_across_mtu_sized_notifications(self) -> None:
        blob = make_session(3, points=60)
        puck = FakePuck({3: blob}, mtu=20)
        report = await self.client(puck).sync(self.out_dir, set_time=False)

        self.assertTrue(report.ok)
        self.assertEqual(report.saved[0].size_bytes, len(blob))
        self.assertEqual(report.saved[0].path.read_bytes(), blob)

    async def test_crc_mismatch_is_not_acknowledged(self) -> None:
        puck = FakePuck({4: make_session(4), 5: make_session(5)}, corrupt={4})
        report = await self.client(puck).sync(self.out_dir, set_time=False)

        self.assertEqual([item.session_id for item in report.saved], [5])
        self.assertEqual([item.session_id for item in report.failed], [4])
        self.assertIn("crc mismatch", report.failed[0].reason)
        self.assertEqual([ack[0] for ack in puck.acks], [5])
        self.assertIn(4, puck.sessions, "an unverified run must stay on the device")
        self.assertEqual(len(list(self.out_dir.glob("trace-00004-*.bin"))), 0)
        self.assertFalse(report.ok)

    async def test_dropped_chunk_is_not_acknowledged(self) -> None:
        puck = FakePuck({11: make_session(11)}, drop={11})
        report = await self.client(puck).sync(self.out_dir, set_time=False)

        self.assertEqual(report.failed[0].session_id, 11)
        self.assertIn("incomplete transfer", report.failed[0].reason)
        self.assertEqual(puck.acks, [])
        self.assertIn(11, puck.sessions)
        self.assertFalse(report.ok)

    async def test_no_ack_mode_leaves_device_copy_intact(self) -> None:
        puck = FakePuck({12: make_session(12)})
        report = await self.client(puck).sync(self.out_dir, set_time=False, acknowledge=False)

        self.assertTrue(report.ok)
        self.assertFalse(report.saved[0].acknowledged)
        self.assertFalse(report.saved[0].deleted_on_device)
        self.assertIn(12, puck.sessions)
        self.assertEqual(puck.acks, [])
        self.assertNotIn(CMD_ACK_SESSION, puck.commands)

    async def test_resync_overwrites_the_same_archive_file(self) -> None:
        puck = FakePuck({21: make_session(21)})
        client = self.client(puck)
        first = await client.sync(self.out_dir, set_time=False, acknowledge=False)
        second = await client.sync(self.out_dir, set_time=False, acknowledge=False)

        self.assertEqual(first.saved[0].path, second.saved[0].path)
        self.assertEqual(len(list(self.out_dir.glob("*.bin"))), 1)
        self.assertEqual(first.saved[0].path.read_bytes(), make_session(21))

    async def test_truncated_session_is_saved_and_acknowledged(self) -> None:
        blob = make_session(31)
        puck = FakePuck({31: blob[:-8]})
        report = await self.client(puck).sync(self.out_dir, set_time=False)

        self.assertTrue(report.ok)
        self.assertTrue(report.saved[0].truncated)
        self.assertEqual(report.saved[0].size_bytes, len(blob) - 8)
        self.assertIn(31, [ack[0] for ack in puck.acks])

    async def test_unexpected_first_frame_raises(self) -> None:
        class RudePuck(FakePuck):
            async def send(self, frame: bytes) -> None:
                if struct.unpack_from("<B", frame, 0)[0] == CMD_LIST_SESSIONS:
                    self._emit(build_command(RSP_ACK_OK, struct.pack("<IB", 1, 0)))
                else:
                    await super().send(frame)

        with self.assertRaises(SyncError):
            await self.client(RudePuck({})).sync(self.out_dir, set_time=False)

    async def test_command_order_matches_the_spec(self) -> None:
        puck = FakePuck({41: make_session(41, points=3)})
        await self.client(puck).sync(self.out_dir, now=1767000000.0)

        self.assertEqual(
            puck.commands,
            [
                CMD_SET_TIME,
                CMD_LIST_SESSIONS,
                CMD_GET_SESSION,
                CMD_ACK_SESSION,
                CMD_END_SYNC,
            ],
        )


class TestProtocolHelpers(unittest.TestCase):
    def test_parse_ack_ok(self) -> None:
        self.assertEqual(parse_ack_ok(struct.pack("<IB", 42, 0)), (42, 0))
        with self.assertRaises(ValueError):
            parse_ack_ok(b"\x01\x02")

    def test_parse_status(self) -> None:
        status = parse_status(struct.pack("<BIB", 87, 3145728, 2))
        self.assertEqual(status.battery_pct, 87)
        self.assertEqual(status.free_flash_bytes, 3145728)
        self.assertEqual(status.pending_runs, 2)
        with self.assertRaises(ValueError):
            parse_status(b"\x01")

    def test_build_command_frames_control_commands(self) -> None:
        self.assertEqual(build_command(CMD_END_SYNC), b"\x06\x00\x00\x00")
        self.assertEqual(build_command(CMD_SET_TIME, struct.pack("<I", 1767000000)),
                         b"\x04\x00\x04\x00" + struct.pack("<I", 1767000000))


if __name__ == "__main__":
    unittest.main()
