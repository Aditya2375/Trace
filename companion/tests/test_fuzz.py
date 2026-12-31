"""Property-based fuzz tests for Trace companion binary/BLE parsers and cleanup."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

try:
    from hypothesis import given, settings
    from hypothesis import strategies as st

    HAS_HYPOTHESIS = True
except ImportError:  # pragma: no cover - optional dev dependency
    HAS_HYPOTHESIS = False

    def given(*_args, **_kwargs):
        return lambda fn: fn

    def settings(*_args, **_kwargs):
        return lambda fn: fn

    class _DummyStrategies:
        def __getattr__(self, _name):
            return lambda *_a, **_kw: None

    st = _DummyStrategies()

from trace_pipeline.ble_client import (
    FrameReader,
    parse_response_frame,
    parse_session_list,
    reassemble_chunks,
)
from trace_pipeline.cleanup import CleanupConfig, run_cleanup_pipeline
from trace_pipeline.coach import build_coach_payload, generate_local_coaching
from trace_pipeline.ingest import parse_session_bin
from trace_pipeline.metrics import compute_run_metrics
from trace_pipeline.models import RawPoint


@unittest.skipUnless(HAS_HYPOTHESIS, "hypothesis optional dev dependency not installed")
class TestPropertyFuzz(unittest.TestCase):
    @settings(max_examples=150, deadline=None)
    @given(data=st.binary(min_size=0, max_size=512))
    def test_parse_session_bin_never_crashes_on_arbitrary_bytes(self, data: bytes) -> None:
        try:
            session = parse_session_bin(data, allow_truncated=True)
        except ValueError:
            return
        self.assertGreaterEqual(session.session_id, 0)
        self.assertIsInstance(session.points, list)

    @settings(max_examples=150, deadline=None)
    @given(
        chunks=st.lists(st.binary(min_size=0, max_size=128), min_size=0, max_size=12),
        payload=st.binary(min_size=0, max_size=128),
    )
    def test_ble_framers_handle_arbitrary_bytes(self, chunks, payload: bytes) -> None:
        reader = FrameReader()
        for chunk in chunks:
            reader.feed(chunk)
        while reader.pop() is not None:
            pass

        try:
            parse_response_frame(payload)
        except ValueError:
            pass

        try:
            parse_session_list(payload)
        except ValueError:
            pass

        try:
            reassemble_chunks(chunks)
        except ValueError:
            pass

    @settings(max_examples=60, deadline=None)
    @given(
        count=st.integers(min_value=0, max_value=40),
        base_lat=st.integers(min_value=-850_000_000, max_value=850_000_000),
        base_lon=st.integers(min_value=-1_750_000_000, max_value=1_750_000_000),
        dlat=st.integers(min_value=-5000, max_value=5000),
        dlon=st.integers(min_value=-5000, max_value=5000),
    )
    def test_cleanup_metrics_coach_invariants(
        self, count: int, base_lat: int, base_lon: int, dlat: int, dlon: int
    ) -> None:
        pts = [
            RawPoint(1767000000 + i, base_lat + i * dlat, base_lon + i * dlon)
            for i in range(count)
        ]
        cleaned = run_cleanup_pipeline(pts, CleanupConfig())
        metrics = compute_run_metrics(cleaned)
        self.assertGreaterEqual(metrics.total_distance_m, 0.0)
        self.assertGreaterEqual(metrics.elapsed_time_s, 0.0)
        self.assertLessEqual(metrics.moving_time_s, metrics.elapsed_time_s + 1e-6)

        payload = build_coach_payload(metrics)
        payload_str = json.dumps(payload.to_dict())
        self.assertNotIn("lat", payload_str)
        self.assertNotIn("lon", payload_str)
        advice = generate_local_coaching(payload)
        self.assertGreaterEqual(len(advice.adjustments), 2)


if __name__ == "__main__":
    unittest.main()
