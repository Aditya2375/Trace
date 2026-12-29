"""Trace BLE GATT protocol framing & verification client."""

from __future__ import annotations

import struct
import zlib
from dataclasses import dataclass
from typing import Dict, List, Tuple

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
        sid, idx, total = struct.unpack_from("<IHH", pl, 0)
        session_id = sid
        total_chunks = total
        chunks[idx] = pl[8:]

    if total_chunks == 0 or len(chunks) != total_chunks:
        return session_id, b"", False

    blob = b"".join(chunks[i] for i in range(total_chunks))
    if len(blob) < 24:
        return session_id, blob, False

    expected_crc = struct.unpack_from("<I", blob, len(blob) - 4)[0]
    actual_crc = zlib.crc32(blob[:-8]) & 0xFFFFFFFF
    return session_id, blob, (expected_crc == actual_crc)
