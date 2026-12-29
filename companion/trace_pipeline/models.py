"""Core data models for the Trace companion pipeline."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional


@dataclass(frozen=True)
class RawPoint:
    """Raw 12-byte (or 14-byte extended) sample decoded from device flash."""

    timestamp_unix: int
    lat_e7: int
    lon_e7: int
    hdop_x10: Optional[int] = None
    sat_count: Optional[int] = None

    def to_geo(self) -> "GeoPoint":
        return GeoPoint(
            timestamp_unix=self.timestamp_unix,
            lat=self.lat_e7 / 1e7,
            lon=self.lon_e7 / 1e7,
        )


@dataclass(frozen=True)
class GeoPoint:
    """Floating-point coordinate sample in WGS84 degrees."""

    timestamp_unix: float
    lat: float
    lon: float
    moving: bool = True


@dataclass
class ParsedSession:
    """Decoded Trace binary session with integrity metadata."""

    session_id: int
    version: int
    sample_format: int
    sample_interval_s: int
    start_timestamp: int
    points: List[RawPoint]
    crc32_expected: Optional[int]
    crc32_actual: int
    crc_valid: bool
    truncated: bool


@dataclass(frozen=True)
class SplitMetric:
    """Per-kilometer split summary."""

    km_index: int
    distance_m: float
    duration_s: float
    pace_s_per_km: float


@dataclass
class RunMetrics:
    """Deterministic metrics computed from the smoothed run track."""

    total_distance_m: float
    elapsed_time_s: float
    moving_time_s: float
    avg_pace_s_per_km: float
    moving_pace_s_per_km: float
    splits: List[SplitMetric]
    final_km_pace_fade_s: float
    encoded_polyline: str
    raw_point_count: int
    cleaned_point_count: int
    simplified_point_count: int

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class RunHistoryEntry:
    """Compact historical run record for rolling load & fatigue context."""

    date_iso: str
    days_ago: int
    distance_km: float
    moving_time_s: float
    avg_pace_s_per_km: float
    is_hard_effort: bool = False


@dataclass
class CoachPayload:
    """Compact JSON payload passed to SLM/LLM coach (no raw coordinates)."""

    current_run: Dict[str, Any]
    history_summary: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "current_run": self.current_run,
            "history_summary": self.history_summary,
        }


@dataclass
class CoachAdvice:
    """Structured coaching output containing 2-3 actionable adjustments."""

    summary: str
    adjustments: List[Dict[str, str]] = field(default_factory=list)
    source: str = "deterministic-fallback"

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)
