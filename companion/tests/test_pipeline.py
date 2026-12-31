"""End-to-end unit tests for cleanup pipeline, metrics, BLE framing, and coach."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from trace_pipeline.ble_client import (
    RSP_DATA_CHUNK,
    build_command,
    reassemble_chunks,
)
from trace_pipeline.cleanup import (
    CleanupConfig,
    filter_stationary_drift,
    rdp_simplify,
    reject_outliers,
    run_cleanup_pipeline,
)
from trace_pipeline.coach import (
    build_coach_payload,
    generate_llm_coaching,
    generate_local_coaching,
)
from trace_pipeline.geo import decode_polyline, xy_to_latlon
from trace_pipeline.ingest import parse_session_bin
from trace_pipeline.metrics import compute_run_metrics
from trace_pipeline.models import GeoPoint, RunHistoryEntry
from trace_pipeline.simulate import generate_synthetic_run


class TestCleanupAndMetrics(unittest.TestCase):
    def test_outlier_rejection_removes_pothole_spike(self) -> None:
        base_lat, base_lon = 37.7749, -122.4194
        pts = []
        for s in range(10):
            lat, lon = xy_to_latlon(s * 3.3, 0.0, base_lat, base_lon)
            if s == 5:
                # 150m wild spike in 1 second (150 m/s >> 9.5 m/s)
                lat, lon = xy_to_latlon(s * 3.3, 150.0, base_lat, base_lon)
            pts.append(GeoPoint(1767000000 + s, lat, lon))

        kept, removed = reject_outliers(pts, max_speed_mps=9.5)
        self.assertEqual(removed, 1)
        self.assertEqual(len(kept), 9)
        self.assertNotIn(1767000005, [p.timestamp_unix for p in kept])

    def test_stationary_drift_dead_zone(self) -> None:
        base_lat, base_lon = 37.7749, -122.4194
        pts = []
        # 10s moving at 3.5 m/s, then 15s stationary jittering +/-1m, then 10s moving
        for s in range(35):
            if s < 10:
                x = s * 3.5
                y = 0.0
            elif s < 25:
                x = 9 * 3.5 + (0.8 if s % 2 == 0 else -0.8)
                y = 0.6 if s % 3 == 0 else -0.6
            else:
                x = (9 + (s - 24)) * 3.5
                y = 0.0
            lat, lon = xy_to_latlon(x, y, base_lat, base_lon)
            pts.append(GeoPoint(1767000000 + s, lat, lon))

        filtered, flagged = filter_stationary_drift(pts, min_speed_mps=0.5, window_size=5)
        self.assertGreaterEqual(flagged, 10)
        self.assertTrue(any(not p.moving for p in filtered))

    def test_rdp_simplifies_straight_line(self) -> None:
        base_lat, base_lon = 37.7749, -122.4194
        # Straight line north 500m (51 points) + 90-deg turn east 500m (50 points)
        pts = []
        for i in range(51):
            lat, lon = xy_to_latlon(0.0, i * 10.0, base_lat, base_lon)
            pts.append(GeoPoint(1767000000 + i, lat, lon))
        for i in range(1, 51):
            lat, lon = xy_to_latlon(i * 10.0, 500.0, base_lat, base_lon)
            pts.append(GeoPoint(1767000050 + i, lat, lon))

        simplified = rdp_simplify(pts, tolerance_m=4.0)
        self.assertEqual(len(simplified), 3)

    def test_end_to_end_synthetic_run_and_coach(self) -> None:
        blob = generate_synthetic_run(
            distance_m=3200.0,
            pace_s_per_km=300.0,
            inject_spikes=3,
            traffic_light_pause_s=25,
            seed=42,
        )
        session = parse_session_bin(blob)
        self.assertTrue(session.crc_valid)

        cleaned = run_cleanup_pipeline(session.points, CleanupConfig())
        self.assertEqual(cleaned.outliers_removed, 3)
        self.assertGreaterEqual(cleaned.stationary_points_flagged, 15)

        metrics = compute_run_metrics(cleaned)
        # True moving distance is ~3200m; should stay within +/- 7% after smoothing
        self.assertGreater(metrics.total_distance_m, 2950.0)
        self.assertLess(metrics.total_distance_m, 3450.0)
        self.assertLess(metrics.moving_time_s, metrics.elapsed_time_s)
        self.assertGreaterEqual(len(metrics.splits), 3)
        self.assertAlmostEqual(
            sum(s.duration_s for s in metrics.splits), metrics.moving_time_s, delta=1.5
        )
        self.assertLess(metrics.simplified_point_count, metrics.cleaned_point_count)

        decoded = decode_polyline(metrics.encoded_polyline)
        self.assertEqual(len(decoded), metrics.simplified_point_count)

        history = [
            RunHistoryEntry("2026-12-27", 2, 5.0, 1520, 304, False),
            RunHistoryEntry("2026-12-24", 5, 8.0, 2240, 280, True),
        ]
        payload = build_coach_payload(metrics, history)
        payload_json = json.dumps(payload.to_dict())
        self.assertNotIn("lat", payload_json)
        self.assertNotIn("lon", payload_json)

        advice = generate_local_coaching(payload)
        self.assertGreaterEqual(len(advice.adjustments), 2)
        self.assertLessEqual(len(advice.adjustments), 3)

        # Mock LLM provider override
        llm_advice = generate_llm_coaching(
            payload,
            provider_fn=lambda _p: json.dumps(
                {
                    "summary": "Solid aerobic 3.2 km run.",
                    "adjustments": [
                        {"phase": "pre", "action": "Warm up 5 min easy."},
                        {"phase": "post", "action": "Hydrate and stretch calves."},
                    ],
                }
            ),
        )
        self.assertEqual(llm_advice.source, "llm-provider")
        self.assertEqual(len(llm_advice.adjustments), 2)

        # Malformed or schema-invalid LLM output must fall back to local coach
        bad_replies = (
            "not-json",
            json.dumps({"summary": "Missing list"}),
            json.dumps({"summary": "Ok", "adjustments": ["bad"]}),
        )
        for bad_reply in bad_replies:
            fallback = generate_llm_coaching(payload, provider_fn=lambda _p, r=bad_reply: r)
            self.assertEqual(fallback.source, "deterministic-local")
            self.assertGreaterEqual(len(fallback.adjustments), 2)

    def test_ble_chunk_reassembly_and_crc(self) -> None:
        blob = generate_synthetic_run(distance_m=500.0, inject_spikes=0, traffic_light_pause_s=0)
        chunk_size = 128
        total = (len(blob) + chunk_size - 1) // chunk_size
        frames = []
        import struct

        for idx in range(total):
            part = blob[idx * chunk_size : (idx + 1) * chunk_size]
            pl = struct.pack("<IHH", 1, idx, total) + part
            frames.append(build_command(RSP_DATA_CHUNK, pl))

        sid, reassembled, crc_ok = reassemble_chunks(frames)
        self.assertEqual(sid, 1)
        self.assertTrue(crc_ok)
        self.assertEqual(reassembled, blob)


if __name__ == "__main__":
    unittest.main()
