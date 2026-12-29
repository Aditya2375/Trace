"""Synthetic GPS run generator with realistic jitter, spikes, and traffic-light stops."""

from __future__ import annotations

import math
import random
from typing import List

from .geo import xy_to_latlon
from .ingest import encode_session_bin
from .models import RawPoint


def generate_synthetic_run(
    distance_m: float = 3200.0,
    pace_s_per_km: float = 300.0,
    start_lat: float = 37.7749,
    start_lon: float = -122.4194,
    start_timestamp: int = 1767000000,
    session_id: int = 1,
    inject_spikes: int = 3,
    traffic_light_pause_s: int = 25,
    jitter_sigma_m: float = 2.2,
    seed: int = 42,
) -> bytes:
    """Generate a realistic `.bin` Trace run with pothole spikes & traffic-light drift."""
    rng = random.Random(seed)
    speed_mps = 1000.0 / pace_s_per_km
    moving_duration_s = max(60, int(round(distance_m / speed_mps)))
    pause_at_s = moving_duration_s // 2

    # Rectangular-ish out-and-loop trajectory in local ENU meters
    points: List[RawPoint] = []
    ts = start_timestamp
    x = 0.0
    y = 0.0
    err_x = 0.0
    err_y = 0.0
    heading_rad = 0.35

    spike_steps = set()
    if inject_spikes > 0 and moving_duration_s > 40:
        step = moving_duration_s // (inject_spikes + 1)
        for k in range(1, inject_spikes + 1):
            spike_steps.add(k * step)

    for s in range(moving_duration_s):
        # Gentle corner turns every quarter of the run
        if s in (
            moving_duration_s // 4,
            moving_duration_s // 2,
            (3 * moving_duration_s) // 4,
        ):
            heading_rad += math.pi / 2.0

        x += speed_mps * math.cos(heading_rad)
        y += speed_mps * math.sin(heading_rad)

        # Inject a traffic-light stationary stop in the middle
        if s == pause_at_s and traffic_light_pause_s > 0:
            for _ in range(traffic_light_pause_s):
                err_x = 0.7 * err_x + rng.gauss(0.0, 0.45)
                err_y = 0.7 * err_y + rng.gauss(0.0, 0.45)
                lat, lon = xy_to_latlon(x + err_x, y + err_y, start_lat, start_lon)
                points.append(
                    RawPoint(
                        timestamp_unix=ts,
                        lat_e7=int(round(lat * 1e7)),
                        lon_e7=int(round(lon * 1e7)),
                    )
                )
                ts += 1

        # Correlated GPS receiver wander (realistic 1 Hz ceramic patch drift)
        err_x = 0.75 * err_x + rng.gauss(0.0, jitter_sigma_m * 0.45)
        err_y = 0.75 * err_y + rng.gauss(0.0, jitter_sigma_m * 0.45)
        jx = x + err_x
        jy = y + err_y

        # Inject wild "pothole" outlier spike (~60-90 m jump in 1s)
        if s in spike_steps:
            jx += 75.0 * (1 if s % 2 == 0 else -1)
            jy -= 65.0

        lat, lon = xy_to_latlon(jx, jy, start_lat, start_lon)
        points.append(
            RawPoint(
                timestamp_unix=ts,
                lat_e7=int(round(lat * 1e7)),
                lon_e7=int(round(lon * 1e7)),
            )
        )
        ts += 1

    return encode_session_bin(
        points, session_id=session_id, sample_interval_s=1, start_timestamp=start_timestamp
    )
