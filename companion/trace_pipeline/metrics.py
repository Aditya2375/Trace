"""Deterministic distance, moving time, per-km splits, and polyline computation."""

from __future__ import annotations

from typing import List

from .cleanup import CleanupResult
from .geo import encode_polyline, haversine_m
from .models import RunMetrics, SplitMetric


def compute_run_metrics(cleaned: CleanupResult) -> RunMetrics:
    """Compute distance & splits on the smoothed track; encode polyline on simplified."""
    pts = cleaned.smoothed
    if len(pts) < 2:
        return RunMetrics(
            total_distance_m=0.0,
            elapsed_time_s=0.0,
            moving_time_s=0.0,
            avg_pace_s_per_km=0.0,
            moving_pace_s_per_km=0.0,
            splits=[],
            final_km_pace_fade_s=0.0,
            encoded_polyline=encode_polyline(cleaned.simplified),
            raw_point_count=len(cleaned.raw),
            cleaned_point_count=len(pts),
            simplified_point_count=len(cleaned.simplified),
        )

    total_dist = 0.0
    moving_time = 0.0
    elapsed_time = max(0.0, float(pts[-1].timestamp_unix - pts[0].timestamp_unix))

    splits: List[SplitMetric] = []
    split_dist = 0.0
    split_time = 0.0
    km_index = 1

    for i in range(1, len(pts)):
        p0 = pts[i - 1]
        p1 = pts[i]
        dt = max(0.0, float(p1.timestamp_unix - p0.timestamp_unix))
        seg_dist = haversine_m(p0.lat, p0.lon, p1.lat, p1.lon)

        is_moving = p0.moving or p1.moving
        moving_dt = dt if is_moving else 0.0
        moving_time += moving_dt

        total_dist += seg_dist
        rem_dist = seg_dist
        rem_time = moving_dt

        while split_dist + rem_dist >= 1000.0 and rem_dist > 0.0:
            needed = 1000.0 - split_dist
            frac = needed / rem_dist
            part_time = rem_time * frac

            split_dur = split_time + part_time
            splits.append(
                SplitMetric(
                    km_index=km_index,
                    distance_m=1000.0,
                    duration_s=round(split_dur, 2),
                    pace_s_per_km=round(split_dur, 2),
                )
            )
            km_index += 1
            rem_dist -= needed
            rem_time -= part_time
            split_dist = 0.0
            split_time = 0.0

        split_dist += rem_dist
        split_time += rem_time

    if split_dist >= 50.0 and split_time > 0.0:
        pace = split_time / (split_dist / 1000.0)
        splits.append(
            SplitMetric(
                km_index=km_index,
                distance_m=round(split_dist, 1),
                duration_s=round(split_time, 2),
                pace_s_per_km=round(pace, 2),
            )
        )

    dist_km = total_dist / 1000.0
    avg_pace = (elapsed_time / dist_km) if dist_km > 0.0 else 0.0
    moving_pace = (moving_time / dist_km) if dist_km > 0.0 else 0.0

    full_splits = [s for s in splits if s.distance_m >= 999.0]
    fade_s = 0.0
    if len(full_splits) >= 2:
        earlier_avg = sum(s.pace_s_per_km for s in full_splits[:-1]) / (
            len(full_splits) - 1
        )
        fade_s = round(full_splits[-1].pace_s_per_km - earlier_avg, 2)

    return RunMetrics(
        total_distance_m=round(total_dist, 2),
        elapsed_time_s=round(elapsed_time, 2),
        moving_time_s=round(moving_time, 2),
        avg_pace_s_per_km=round(avg_pace, 2),
        moving_pace_s_per_km=round(moving_pace, 2),
        splits=splits,
        final_km_pace_fade_s=fade_s,
        encoded_polyline=encode_polyline(cleaned.simplified),
        raw_point_count=len(cleaned.raw),
        cleaned_point_count=len(pts),
        simplified_point_count=len(cleaned.simplified),
    )
