"""Trace BLE GATT protocol framing, verification, and live sync client."""

from __future__ import annotations

import asyncio
import os
import struct
import tempfile
import time
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

from .ingest import parse_session_bin

SERVICE_UUID = "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
CTRL_RX_UUID = "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"
DATA_TX_UUID = "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"

CMD_LIST_SESSIONS = 0x01
CMD_GET_SESSION = 0x02
CMD_ACK_SESSION = 0x03
CMD_SET_TIME = 0x04
CMD_PUSH_AGPS = 0x05
CMD_END_SYNC = 0x06

RSP_SESSION_LIST = 0x81
RSP_DATA_CHUNK = 0x82
RSP_ACK_OK = 0x83
RSP_STATUS = 0x84


def build_command(opcode: int, payload: bytes = b"") -> bytes:
    """Pack a Control RX command frame matching `firmware/core/ble_sync.c`."""
    return struct.pack("<BBH", opcode, 0, len(payload)) + payload


def cmd_list_sessions() -> bytes:
    return build_command(CMD_LIST_SESSIONS)


def cmd_get_session(session_id: int) -> bytes:
    return build_command(CMD_GET_SESSION, struct.pack("<I", session_id))


def cmd_ack_session(session_id: int, crc32: int) -> bytes:
    return build_command(CMD_ACK_SESSION, struct.pack("<II", session_id, crc32))


def cmd_set_time(unix_utc: int) -> bytes:
    return build_command(CMD_SET_TIME, struct.pack("<I", unix_utc))


def cmd_end_sync() -> bytes:
    return build_command(CMD_END_SYNC)


@dataclass(frozen=True)
class RemoteSessionInfo:
    session_id: int
    size_bytes: int
    crc32: int


def parse_response_frame(frame: bytes) -> Tuple[int, bytes]:
    if len(frame) < 4:
        raise ValueError("BLE response frame shorter than 4 bytes.")
    opcode, _flags, plen = struct.unpack_from("<BBH", frame, 0)
    if len(frame) < 4 + plen:
        raise ValueError("Truncated BLE response payload.")
    return opcode, frame[4 : 4 + plen]


def parse_session_list(payload: bytes) -> List[RemoteSessionInfo]:
    if len(payload) < 2:
        raise ValueError("Invalid session list payload.")
    (count,) = struct.unpack_from("<H", payload, 0)
    if len(payload) < 2 + count * 12:
        raise ValueError("Truncated session list payload.")
    sessions: List[RemoteSessionInfo] = []
    offset = 2
    for _ in range(count):
        sid, size_b, crc = struct.unpack_from("<III", payload, offset)
        sessions.append(RemoteSessionInfo(session_id=sid, size_bytes=size_b, crc32=crc))
        offset += 12
    return sessions


def reassemble_chunks(frames: List[bytes]) -> Tuple[int, bytes, bool]:
    """Reassemble `RSP_DATA_CHUNK` frames and verify Trace `.bin` payload CRC-32."""
    chunks: Dict[int, bytes] = {}
    session_id = 0
    total_chunks = 0

    for raw in frames:
        op, pl = parse_response_frame(raw)
        if op != RSP_DATA_CHUNK:
            continue
        if len(pl) < 8:
            raise ValueError("Truncated data chunk payload.")
        sid, idx, total = struct.unpack_from("<IHH", pl, 0)
        session_id = sid
        total_chunks = total
        chunks[idx] = pl[8:]

    if total_chunks == 0 or any(i not in chunks for i in range(total_chunks)):
        return session_id, b"", False

    blob = b"".join(chunks[i] for i in range(total_chunks))
    if len(blob) < 24:
        return session_id, blob, False

    expected_crc = struct.unpack_from("<I", blob, len(blob) - 4)[0]
    actual_crc = zlib.crc32(blob[:-8]) & 0xFFFFFFFF
    return session_id, blob, (expected_crc == actual_crc)


class SyncError(RuntimeError):
    """Raised when the puck breaks the sync protocol or disappears mid-transfer."""


@dataclass(frozen=True)
class RemoteStatus:
    battery_pct: int
    free_flash_bytes: int
    pending_runs: int


@dataclass(frozen=True)
class ScannedDevice:
    address: str
    name: str
    rssi: Optional[int] = None


def parse_ack_ok(payload: bytes) -> Tuple[int, int]:
    """Decode `RSP_ACK_OK` into (session_id, status)."""
    if len(payload) < 5:
        raise ValueError("Invalid ACK payload.")
    session_id, status = struct.unpack_from("<IB", payload, 0)
    return session_id, status


def parse_status(payload: bytes) -> RemoteStatus:
    """Decode `RSP_STATUS` (battery, free flash, pending runs)."""
    if len(payload) < 6:
        raise ValueError("Invalid status payload.")
    battery_pct, free_flash_bytes, pending_runs = struct.unpack_from("<BIB", payload, 0)
    return RemoteStatus(
        battery_pct=battery_pct,
        free_flash_bytes=free_flash_bytes,
        pending_runs=pending_runs,
    )


class TraceLink:
    """Transport the sync client talks to.

    Implementations only move opaque GATT payloads: one `send` writes a
    Control RX frame, and `receive` returns the next Data TX notification,
    which may hold a fragment of a frame or several frames at once.
    """

    async def send(self, frame: bytes) -> None:  # pragma: no cover - interface
        raise NotImplementedError

    async def receive(self, timeout: float) -> bytes:  # pragma: no cover - interface
        raise NotImplementedError

    async def close(self) -> None:  # pragma: no cover - interface
        return None


class FrameReader:
    """Reassemble protocol frames from arbitrarily fragmented notifications."""

    def __init__(self) -> None:
        self._buffer = bytearray()

    def feed(self, data: bytes) -> None:
        self._buffer.extend(data)

    def pop(self) -> Optional[Tuple[int, bytes]]:
        if len(self._buffer) < 4:
            return None
        opcode, _flags, payload_len = struct.unpack_from("<BBH", self._buffer, 0)
        if len(self._buffer) < 4 + payload_len:
            return None
        payload = bytes(self._buffer[4 : 4 + payload_len])
        del self._buffer[: 4 + payload_len]
        return opcode, payload

    def pending_bytes(self) -> int:
        return len(self._buffer)


@dataclass(frozen=True)
class SavedSession:
    """A run that arrived intact and was written to the local archive."""

    session_id: int
    path: Path
    size_bytes: int
    crc32: int
    points: int
    truncated: bool
    acknowledged: bool
    deleted_on_device: bool


@dataclass(frozen=True)
class FailedSession:
    """A run the puck still holds, with the reason it was not acknowledged."""

    session_id: int
    reason: str


@dataclass
class SyncReport:
    time_set_unix: Optional[int] = None
    listed: int = 0
    saved: List[SavedSession] = field(default_factory=list)
    failed: List[FailedSession] = field(default_factory=list)
    end_sync_sent: bool = False

    @property
    def ok(self) -> bool:
        return not self.failed

    def to_dict(self) -> Dict[str, object]:
        return {
            "time_set_unix": self.time_set_unix,
            "listed": self.listed,
            "end_sync_sent": self.end_sync_sent,
            "saved": [
                {
                    "session_id": s.session_id,
                    "path": str(s.path),
                    "size_bytes": s.size_bytes,
                    "crc32": s.crc32,
                    "points": s.points,
                    "truncated": s.truncated,
                    "acknowledged": s.acknowledged,
                    "deleted_on_device": s.deleted_on_device,
                }
                for s in self.saved
            ],
            "failed": [
                {"session_id": f.session_id, "reason": f.reason} for f in self.failed
            ],
        }


def _atomic_write(path: Path, blob: bytes) -> None:
    """Write the run so a crash leaves either the old file or the new one."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), prefix=".trace-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(blob)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, path)
    except BaseException:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


class TraceSyncClient:
    """Drive the `v1` sync workflow against a puck over any `TraceLink`.

    Order of operations matches `docs/BLE_PROTOCOL.md`: set the RTC, list
    pending sessions, pull each one, verify its CRC-32, persist it locally, and
    only then send `CMD_ACK_SESSION` so the device can erase it. A session that
    fails verification is never acknowledged, so the puck keeps it for a retry.
    """

    def __init__(
        self,
        link: TraceLink,
        *,
        read_timeout_s: float = 5.0,
        session_timeout_s: float = 60.0,
        clock: Callable[[], float] = time.time,
        on_event: Optional[Callable[[str], None]] = None,
    ) -> None:
        self._link = link
        self._reader = FrameReader()
        self._read_timeout_s = read_timeout_s
        self._session_timeout_s = session_timeout_s
        self._clock = clock
        self._on_event = on_event or (lambda _message: None)

    async def _next_frame(self, timeout: float) -> Tuple[int, bytes]:
        loop = asyncio.get_event_loop()
        deadline = loop.time() + timeout
        while True:
            frame = self._reader.pop()
            if frame is not None:
                return frame
            remaining = deadline - loop.time()
            if remaining <= 0:
                raise asyncio.TimeoutError("timed out waiting for a frame from the puck")
            data = await self._link.receive(remaining)
            if data:
                self._reader.feed(data)

    async def sync(
        self,
        out_dir: Path,
        *,
        set_time: bool = True,
        acknowledge: bool = True,
        now: Optional[float] = None,
    ) -> SyncReport:
        archive = Path(out_dir)
        archive.mkdir(parents=True, exist_ok=True)
        report = SyncReport()

        if set_time:
            unix_utc = int(now if now is not None else self._clock())
            await self._link.send(cmd_set_time(unix_utc))
            report.time_set_unix = unix_utc
            self._on_event(f"RTC set to {unix_utc}")

        await self._link.send(cmd_list_sessions())
        opcode, payload = await self._next_frame(self._read_timeout_s)
        if opcode != RSP_SESSION_LIST:
            raise SyncError(f"expected a session list (0x81), got opcode 0x{opcode:02X}")

        sessions = parse_session_list(payload)
        report.listed = len(sessions)
        self._on_event(f"{len(sessions)} session(s) pending on the puck")

        for info in sessions:
            saved, failed = await self._sync_one(info, archive, acknowledge)
            if saved is not None:
                report.saved.append(saved)
            if failed is not None:
                report.failed.append(failed)

        await self._link.send(cmd_end_sync())
        report.end_sync_sent = True
        return report

    async def _sync_one(
        self, info: RemoteSessionInfo, archive: Path, acknowledge: bool
    ) -> Tuple[Optional[SavedSession], Optional[FailedSession]]:
        await self._link.send(cmd_get_session(info.session_id))
        chunks, total_chunks = await self._collect_chunks(info.session_id)
        if total_chunks is None or len(chunks) != total_chunks:
            reason = (
                f"incomplete transfer ({len(chunks)}/{total_chunks or 0} chunks)"
                if total_chunks
                else "no data chunks received"
            )
            return None, FailedSession(info.session_id, reason)

        blob = b"".join(chunks[index] for index in range(total_chunks))
        if len(blob) != info.size_bytes:
            return None, FailedSession(
                info.session_id,
                f"size mismatch: puck advertised {info.size_bytes} B, received {len(blob)} B",
            )

        has_footer = blob[-8:-4] == struct.pack("<I", 0x454F4654)
        payload_end = len(blob) - 8 if has_footer else len(blob)
        transfer_crc = zlib.crc32(blob[:payload_end]) & 0xFFFFFFFF
        if transfer_crc != info.crc32:
            return None, FailedSession(
                info.session_id,
                f"crc mismatch: puck advertised 0x{info.crc32:08X}, received 0x{transfer_crc:08X}",
            )

        try:
            parsed = parse_session_bin(blob, allow_truncated=True)
        except ValueError as exc:
            return None, FailedSession(info.session_id, f"unreadable session: {exc}")

        if has_footer and parsed.crc32_expected != info.crc32:
            return None, FailedSession(
                info.session_id,
                "crc mismatch between session footer and puck manifest",
            )

        path = archive / f"trace-{info.session_id:05d}-{parsed.start_timestamp}.bin"
        try:
            _atomic_write(path, blob)
        except OSError as exc:
            return None, FailedSession(info.session_id, f"could not write {path}: {exc}")

        deleted = False
        if acknowledge:
            await self._link.send(cmd_ack_session(info.session_id, info.crc32))
            opcode, payload = await self._next_frame(self._read_timeout_s)
            if opcode != RSP_ACK_OK:
                return None, FailedSession(
                    info.session_id, f"unexpected reply to ACK: 0x{opcode:02X}"
                )
            ack_session_id, status = parse_ack_ok(payload)
            if ack_session_id != info.session_id:
                return None, FailedSession(
                    info.session_id, "ACK reply was for a different session"
                )
            if status != 0:
                return None, FailedSession(
                    info.session_id,
                    "puck rejected the ACK "
                    f"(status {status}: {'crc mismatch' if status == 1 else 'not found'})",
                )
            deleted = True

        return (
            SavedSession(
                session_id=info.session_id,
                path=path,
                size_bytes=len(blob),
                crc32=info.crc32,
                points=len(parsed.points),
                truncated=parsed.truncated,
                acknowledged=acknowledge,
                deleted_on_device=deleted,
            ),
            None,
        )

    async def _collect_chunks(self, session_id: int) -> Tuple[Dict[int, bytes], Optional[int]]:
        chunks: Dict[int, bytes] = {}
        total_chunks: Optional[int] = None
        loop = asyncio.get_event_loop()
        deadline = loop.time() + self._session_timeout_s

        while True:
            if total_chunks is not None and len(chunks) == total_chunks:
                return chunks, total_chunks
            remaining = deadline - loop.time()
            if remaining <= 0:
                return chunks, total_chunks
            try:
                opcode, payload = await self._next_frame(min(remaining, self._read_timeout_s))
            except asyncio.TimeoutError:
                return chunks, total_chunks
            if opcode != RSP_DATA_CHUNK or len(payload) < 8:
                continue
            chunk_session_id, chunk_index, chunk_total = struct.unpack_from("<IHH", payload, 0)
            if chunk_session_id != session_id:
                continue
            total_chunks = chunk_total
            chunks[chunk_index] = payload[8:]


def _import_bleak():
    try:
        import bleak  # noqa: F401  (imported lazily so the pipeline stays stdlib-only)
    except ImportError as exc:  # pragma: no cover - depends on the environment
        raise ImportError(
            "Live BLE sync needs the optional bleak dependency: "
            "pip install 'trace-companion[ble]'"
        ) from exc
    return bleak


async def scan_devices(timeout: float = 8.0) -> List[ScannedDevice]:
    """Discover nearby Trace pucks advertising the sync service."""
    bleak = _import_bleak()
    discovered = await bleak.BleakScanner.discover(timeout=timeout, return_adv=True)

    pucks: List[ScannedDevice] = []
    service_uuid = SERVICE_UUID.lower()
    for address, (device, advertisement) in discovered.items():
        name = device.name or advertisement.local_name or ""
        advertised = [uuid.lower() for uuid in (advertisement.service_uuids or [])]
        if service_uuid in advertised or name == "Trace-GPS":
            pucks.append(
                ScannedDevice(
                    address=address,
                    name=name or "Trace-GPS",
                    rssi=advertisement.rssi,
                )
            )
    return sorted(pucks, key=lambda puck: puck.rssi if puck.rssi is not None else -999, reverse=True)


class BleakLink(TraceLink):
    """`TraceLink` backed by a real BLE connection."""

    def __init__(self, client) -> None:
        self._client = client
        self._queue: "asyncio.Queue[bytes]" = asyncio.Queue()

    @classmethod
    async def connect(
        cls,
        address: Optional[str] = None,
        *,
        name: str = "Trace-GPS",
        scan_timeout: float = 10.0,
        connect_timeout: float = 20.0,
    ) -> "BleakLink":
        bleak = _import_bleak()

        if address is None:
            device = await bleak.BleakScanner.find_device_by_filter(
                lambda candidate, advertisement: (
                    (candidate.name or "") == name
                    or SERVICE_UUID.lower()
                    in [uuid.lower() for uuid in (advertisement.service_uuids or [])]
                ),
                timeout=scan_timeout,
            )
            if device is None:
                raise SyncError(f"no {name} puck found within {scan_timeout:.0f}s")
        else:
            device = await bleak.BleakScanner.find_device_by_address(
                address, timeout=scan_timeout
            )
            if device is None:
                raise SyncError(f"no device at {address} answered within {scan_timeout:.0f}s")

        client = bleak.BleakClient(device, timeout=connect_timeout)
        await client.connect()
        link = cls(client)
        await client.start_notify(DATA_TX_UUID, link._on_notification)
        return link

    @property
    def mtu_size(self) -> int:
        return getattr(self._client, "mtu_size", 23) or 23

    def _on_notification(self, _sender, data: bytearray) -> None:
        self._queue.put_nowait(bytes(data))

    async def send(self, frame: bytes) -> None:
        await self._client.write_gatt_char(CTRL_RX_UUID, frame, response=True)

    async def receive(self, timeout: float) -> bytes:
        return await asyncio.wait_for(self._queue.get(), timeout)

    async def close(self) -> None:
        try:
            await self._client.stop_notify(DATA_TX_UUID)
        except Exception:  # pragma: no cover - best effort on teardown
            pass
        await self._client.disconnect()
