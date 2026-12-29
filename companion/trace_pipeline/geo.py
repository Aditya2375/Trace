"""Geodesic math, local ENU projection, Google Maps polyline encoding, and exporters."""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from typing import Iterable, List, Sequence, Tuple
from xml.sax.saxutils import escape

from .models import GeoPoint

EARTH_RADIUS_M = 6371000.0


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in meters between two WGS84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def latlon_to_xy(
    lat: float, lon: float, ref_lat: float, ref_lon: float
) -> Tuple[float, float]:
    """Equirectangular local tangent-plane projection in meters (x=East, y=North)."""
    x = math.radians(lon - ref_lon) * EARTH_RADIUS_M * math.cos(math.radians(ref_lat))
    y = math.radians(lat - ref_lat) * EARTH_RADIUS_M
    return x, y


def xy_to_latlon(
    x: float, y: float, ref_lat: float, ref_lon: float
) -> Tuple[float, float]:
    """Inverse local tangent-plane projection back to WGS84 degrees."""
    lat = ref_lat + math.degrees(y / EARTH_RADIUS_M)
    cos_ref = max(1e-6, math.cos(math.radians(ref_lat)))
    lon = ref_lon + math.degrees(x / (EARTH_RADIUS_M * cos_ref))
    return lat, lon


def _encode_signed_value(val: int) -> str:
    val = ~(val << 1) if val < 0 else (val << 1)
    chunks: List[str] = []
    while val >= 0x20:
        chunks.append(chr((0x20 | (val & 0x1F)) + 63))
        val >>= 5
    chunks.append(chr(val + 63))
    return "".join(chunks)


def encode_polyline(points: Sequence[GeoPoint]) -> str:
    """Encode coordinates using the Google Maps Encoded Polyline Algorithm Format."""
    out: List[str] = []
    prev_lat = 0
    prev_lon = 0
    for pt in points:
        lat_e5 = round(pt.lat * 1e5)
        lon_e5 = round(pt.lon * 1e5)
        out.append(_encode_signed_value(lat_e5 - prev_lat))
        out.append(_encode_signed_value(lon_e5 - prev_lon))
        prev_lat = lat_e5
        prev_lon = lon_e5
    return "".join(out)


def decode_polyline(encoded: str) -> List[Tuple[float, float]]:
    """Decode a Google Maps encoded polyline into (lat, lon) degree tuples."""
    coords: List[Tuple[float, float]] = []
    idx = 0
    lat = 0
    lon = 0
    length = len(encoded)

    while idx < length:
        for is_lon in (False, True):
            shift = 0
            result = 0
            while idx < length:
                b = ord(encoded[idx]) - 63
                idx += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lon:
                lon += delta
            else:
                lat += delta
        coords.append((lat / 1e5, lon / 1e5))
    return coords


def to_geojson(points: Iterable[GeoPoint], properties: dict | None = None) -> str:
    """Export track as a GeoJSON FeatureCollection containing a LineString."""
    coords = [[round(pt.lon, 7), round(pt.lat, 7)] for pt in points]
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": properties or {},
                "geometry": {"type": "LineString", "coordinates": coords},
            }
        ],
    }
    return json.dumps(fc, indent=2)


def to_gpx(points: Iterable[GeoPoint], name: str = "Trace Run") -> str:
    """Export track as a GPX 1.1 XML string."""
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gpx version="1.1" creator="Trace Companion" xmlns="http://www.topografix.com/GPX/1/1">',
        "  <trk>",
        f"    <name>{escape(name)}</name>",
        "    <trkseg>",
    ]
    for pt in points:
        iso = datetime.fromtimestamp(pt.timestamp_unix, tz=timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        lines.append(
            f'      <trkpt lat="{pt.lat:.7f}" lon="{pt.lon:.7f}"><time>{iso}</time></trkpt>'
        )
    lines.extend(["    </trkseg>", "  </trk>", "</gpx>"])
    return "\n".join(lines)
