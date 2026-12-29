"""Binary `.bin` session encoder, decoder, and CRC-32 validator."""

from __future__ import annotations

import struct
import zlib
from typing import Iterable, List, Optional

from .models import ParsedSession, RawPoint

HEADER_STRUCT = struct.Struct("<4sBBHII")  # 16 bytes
POINT_BASIC_STRUCT = struct.Struct("<Iii")  # 12 bytes
POINT_EXT_STRUCT = struct.Struct("<IiiBB")  # 14 bytes
FOOTER_STRUCT = struct.Struct("<II")  # 8 bytes

TRACE_MAGIC = b"TRCE"
TRACE_EOF_MAGIC = 0x454F4654
TRACE_VERSION = 1
FMT_BASIC = 1
FMT_EXT = 2


def encode_session_bin(
    points: Iterable[RawPoint],
    session_id: int = 1,
    sample_interval_s: int = 1,
    start_timestamp: Optional[int] = None,
    extended: bool = False,
    include_footer: bool = True,
) -> bytes:
    """Encode RawPoint records into the Trace `.bin` flash format."""
    pts = list(points)
    start_ts = (
        start_timestamp
        if start_timestamp is not None
        else (pts[0].timestamp_unix if pts else 0)
    )
    fmt_code = FMT_EXT if extended else FMT_BASIC
    buf = bytearray(
        HEADER_STRUCT.pack(
            TRACE_MAGIC,
            TRACE_VERSION,
            fmt_code,
            sample_interval_s,
            session_id,
            start_ts,
        )
    )

    for pt in pts:
        if extended:
            buf.extend(
                POINT_EXT_STRUCT.pack(
                    pt.timestamp_unix,
                    pt.lat_e7,
                    pt.lon_e7,
                    pt.hdop_x10 if pt.hdop_x10 is not None else 10,
                    pt.sat_count if pt.sat_count is not None else 8,
                )
            )
        else:
            buf.extend(POINT_BASIC_STRUCT.pack(pt.timestamp_unix, pt.lat_e7, pt.lon_e7))

    if include_footer:
        crc = zlib.crc32(buf) & 0xFFFFFFFF
        buf.extend(FOOTER_STRUCT.pack(TRACE_EOF_MAGIC, crc))

    return bytes(buf)


def parse_session_bin(data: bytes, allow_truncated: bool = True) -> ParsedSession:
    """Parse a Trace `.bin` file, verifying CRC-32 if an EOF footer is present."""
    if len(data) < HEADER_STRUCT.size:
        raise ValueError(
            f"Buffer too small ({len(data)} bytes) for 16-byte Trace header."
        )

    magic, version, sample_fmt, interval_s, session_id, start_ts = (
        HEADER_STRUCT.unpack_from(data, 0)
    )
    if magic != TRACE_MAGIC:
        raise ValueError(f"Invalid Trace magic header: {magic!r}")
    if version != TRACE_VERSION:
        raise ValueError(f"Unsupported Trace format version: {version}")

    if sample_fmt == FMT_BASIC:
        rec_struct = POINT_BASIC_STRUCT
    elif sample_fmt == FMT_EXT:
        rec_struct = POINT_EXT_STRUCT
    else:
        raise ValueError(f"Unsupported sample format: {sample_fmt}")

    # Detect valid EOF footer
    has_footer = False
    expected_crc: Optional[int] = None
    payload_end = len(data)

    if len(data) >= HEADER_STRUCT.size + FOOTER_STRUCT.size:
        eof_magic, crc_val = FOOTER_STRUCT.unpack_from(
            data, len(data) - FOOTER_STRUCT.size
        )
        if eof_magic == TRACE_EOF_MAGIC:
            has_footer = True
            expected_crc = crc_val
            payload_end = len(data) - FOOTER_STRUCT.size

    if not has_footer and not allow_truncated:
        raise ValueError("Missing Trace EOF footer (truncated recording).")

    payload_bytes = payload_end - HEADER_STRUCT.size
    remainder = payload_bytes % rec_struct.size
    if remainder != 0 and not allow_truncated:
        raise ValueError("Corrupt payload alignment in Trace binary.")

    aligned_end = payload_end - remainder
    actual_crc = zlib.crc32(data[:aligned_end]) & 0xFFFFFFFF
    crc_valid = (expected_crc == actual_crc) if has_footer else False

    points: List[RawPoint] = []
    offset = HEADER_STRUCT.size
    while offset + rec_struct.size <= aligned_end:
        unpacked = rec_struct.unpack_from(data, offset)
        if sample_fmt == FMT_BASIC:
            ts, lat_e7, lon_e7 = unpacked
            points.append(RawPoint(timestamp_unix=ts, lat_e7=lat_e7, lon_e7=lon_e7))
        else:
            ts, lat_e7, lon_e7, hdop_x10, sat_count = unpacked
            points.append(
                RawPoint(
                    timestamp_unix=ts,
                    lat_e7=lat_e7,
                    lon_e7=lon_e7,
                    hdop_x10=hdop_x10,
                    sat_count=sat_count,
                )
            )
        offset += rec_struct.size

    return ParsedSession(
        session_id=session_id,
        version=version,
        sample_format=sample_fmt,
        sample_interval_s=interval_s,
        start_timestamp=start_ts,
        points=points,
        crc32_expected=expected_crc,
        crc32_actual=actual_crc,
        crc_valid=crc_valid,
        truncated=not has_footer,
    )
