"""Trace companion pipeline for binary GPS ingest, cleanup, metrics, and coaching."""

from .ble_client import (
    BleakLink,
    SyncReport,
    TraceSyncClient,
    scan_devices,
)
from .cleanup import (
    CleanupConfig,
    CleanupResult,
    filter_stationary_drift,
    kalman_smooth,
    moving_average_smooth,
    rdp_simplify,
    reject_outliers,
    run_cleanup_pipeline,
)
from .coach import build_coach_payload, build_coaching_prompt, generate_local_coaching
from .geo import decode_polyline, encode_polyline, haversine_m, to_geojson, to_gpx
from .ingest import encode_session_bin, parse_session_bin
from .metrics import compute_run_metrics
from .models import (
    CoachAdvice,
    CoachPayload,
    GeoPoint,
    ParsedSession,
    RawPoint,
    RunHistoryEntry,
    RunMetrics,
    SplitMetric,
)
from .simulate import generate_synthetic_run

__all__ = [
    "BleakLink",
    "CleanupConfig",
    "CleanupResult",
    "CoachAdvice",
    "CoachPayload",
    "GeoPoint",
    "ParsedSession",
    "RawPoint",
    "RunHistoryEntry",
    "RunMetrics",
    "SplitMetric",
    "SyncReport",
    "TraceSyncClient",
    "build_coach_payload",
    "build_coaching_prompt",
    "compute_run_metrics",
    "decode_polyline",
    "encode_polyline",
    "encode_session_bin",
    "filter_stationary_drift",
    "generate_local_coaching",
    "generate_synthetic_run",
    "haversine_m",
    "kalman_smooth",
    "moving_average_smooth",
    "parse_session_bin",
    "rdp_simplify",
    "reject_outliers",
    "run_cleanup_pipeline",
    "scan_devices",
    "to_geojson",
    "to_gpx",
]
