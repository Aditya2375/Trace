"""Strava-style 4-stage GPS cleanup pipeline for raw Trace coordinates."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import List, Sequence, Tuple

from .geo import haversine_m, latlon_to_xy, xy_to_latlon
from .models import GeoPoint, RawPoint


@dataclass(frozen=True)
class CleanupConfig:
    """Tunable parameters for the post-run GPS cleanup pipeline."""

    max_speed_mps: float = 9.5
    stationary_speed_mps: float = 0.5
    stationary_window: int = 5
    kalman_process_noise: float = 0.8
    kalman_measurement_noise: float = 4.5
    rdp_tolerance_m: float = 4.0
    max_hdop: float = 5.0


@dataclass
class CleanupResult:
    """Tracks produced at each stage of the cleanup pipeline."""

    raw: List[GeoPoint]
    no_outliers: List[GeoPoint]
    drift_filtered: List[GeoPoint]
    smoothed: List[GeoPoint]
    simplified: List[GeoPoint]
    outliers_removed: int
    stationary_points_flagged: int


def reject_outliers(
    points: Sequence[GeoPoint], max_speed_mps: float = 9.5
) -> Tuple[List[GeoPoint], int]:
    """Step 1: Discard jumps between consecutive points exceeding sprint speed."""
    if len(points) <= 1:
        return list(points), 0

    kept: List[GeoPoint] = [points[0]]
    removed = 0

    for pt in points[1:]:
        prev = kept[-1]
        dt = pt.timestamp_unix - prev.timestamp_unix
        if dt <= 0:
            removed += 1
            continue
        dist = haversine_m(prev.lat, prev.lon, pt.lat, pt.lon)
        if (dist / dt) > max_speed_mps:
            removed += 1
            continue
        kept.append(pt)

    return kept, removed


def filter_stationary_drift(
    points: Sequence[GeoPoint],
    min_speed_mps: float = 0.5,
    window_size: int = 5,
) -> Tuple[List[GeoPoint], int]:
    """Step 2: Pin stationary drift blobs (e.g. traffic lights) to anchor positions."""
    n = len(points)
    if n <= 2:
        return list(points), 0

    is_moving = [True] * n
    half_win = max(1, window_size // 2)

    for i in range(n):
        lo = max(0, i - half_win)
        hi = min(n - 1, i + half_win)
        dt = points[hi].timestamp_unix - points[lo].timestamp_unix
        if dt <= 0:
            continue
        net_dist = haversine_m(
            points[lo].lat, points[lo].lon, points[hi].lat, points[hi].lon
        )
        if (net_dist / dt) < min_speed_mps:
            is_moving[i] = False

    out: List[GeoPoint] = []
    anchor_lat = points[0].lat
    anchor_lon = points[0].lon
    stationary_count = 0

    for i, pt in enumerate(points):
        if is_moving[i]:
            anchor_lat = pt.lat
            anchor_lon = pt.lon
            out.append(
                GeoPoint(
                    timestamp_unix=pt.timestamp_unix,
                    lat=pt.lat,
                    lon=pt.lon,
                    moving=True,
                )
            )
        else:
            stationary_count += 1
            out.append(
                GeoPoint(
                    timestamp_unix=pt.timestamp_unix,
                    lat=anchor_lat,
                    lon=anchor_lon,
                    moving=False,
                )
            )

    return out, stationary_count


def _mat4_mul(a: List[List[float]], b: List[List[float]]) -> List[List[float]]:
    return [
        [sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)]
        for i in range(4)
    ]


def _mat4_transpose(m: List[List[float]]) -> List[List[float]]:
    return [[m[j][i] for j in range(4)] for i in range(4)]


def kalman_smooth(
    points: Sequence[GeoPoint],
    process_noise: float = 0.8,
    measurement_noise: float = 4.5,
) -> List[GeoPoint]:
    """Step 3: 2D constant-velocity Kalman filter over local ENU coordinates."""
    if len(points) <= 2:
        return list(points)

    ref_lat = points[0].lat
    ref_lon = points[0].lon
    r_var = measurement_noise ** 2

    x0, y0 = latlon_to_xy(points[0].lat, points[0].lon, ref_lat, ref_lon)
    state = [x0, y0, 0.0, 0.0]
    p_cov = [
        [r_var, 0.0, 0.0, 0.0],
        [0.0, r_var, 0.0, 0.0],
        [0.0, 0.0, 10.0, 0.0],
        [0.0, 0.0, 0.0, 10.0],
    ]

    smoothed: List[GeoPoint] = [points[0]]

    for i in range(1, len(points)):
        pt = points[i]
        dt = max(0.1, float(pt.timestamp_unix - points[i - 1].timestamp_unix))
        zx, zy = latlon_to_xy(pt.lat, pt.lon, ref_lat, ref_lon)

        if not pt.moving:
            state = [zx, zy, 0.0, 0.0]
            smoothed.append(pt)
            continue

        # State transition F and process noise Q (piecewise white acceleration)
        f_mat = [
            [1.0, 0.0, dt, 0.0],
            [0.0, 1.0, 0.0, dt],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ]
        q_val = process_noise ** 2
        dt2 = dt * dt
        dt3 = dt2 * dt / 2.0
        dt4 = dt2 * dt2 / 4.0
        q_mat = [
            [dt4 * q_val, 0.0, dt3 * q_val, 0.0],
            [0.0, dt4 * q_val, 0.0, dt3 * q_val],
            [dt3 * q_val, 0.0, dt2 * q_val, 0.0],
            [0.0, dt3 * q_val, 0.0, dt2 * q_val],
        ]

        # Predict
        pred_state = [
            state[0] + dt * state[2],
            state[1] + dt * state[3],
            state[2],
            state[3],
        ]
        fp = _mat4_mul(f_mat, p_cov)
        fpft = _mat4_mul(fp, _mat4_transpose(f_mat))
        pred_p = [
            [fpft[r][c] + q_mat[r][c] for c in range(4)] for r in range(4)
        ]

        # Update with H = [[1,0,0,0],[0,1,0,0]]
        innov_x = zx - pred_state[0]
        innov_y = zy - pred_state[1]

        s00 = pred_p[0][0] + r_var
        s01 = pred_p[0][1]
        s10 = pred_p[1][0]
        s11 = pred_p[1][1] + r_var
        det = s00 * s11 - s01 * s10
        if abs(det) < 1e-12:
            det = 1e-12
        inv_s = [
            [s11 / det, -s01 / det],
            [-s10 / det, s00 / det],
        ]

        # K = P * H^T * S^-1 (4x2)
        k_gain = [[0.0, 0.0] for _ in range(4)]
        for r in range(4):
            k_gain[r][0] = pred_p[r][0] * inv_s[0][0] + pred_p[r][1] * inv_s[1][0]
            k_gain[r][1] = pred_p[r][0] * inv_s[0][1] + pred_p[r][1] * inv_s[1][1]

        state = [
            pred_state[r] + k_gain[r][0] * innov_x + k_gain[r][1] * innov_y
            for r in range(4)
        ]

        # P = (I - K H) * pred_p
        ikh = [
            [1.0 - k_gain[0][0], -k_gain[0][1], 0.0, 0.0],
            [-k_gain[1][0], 1.0 - k_gain[1][1], 0.0, 0.0],
            [-k_gain[2][0], -k_gain[2][1], 1.0, 0.0],
            [-k_gain[3][0], -k_gain[3][1], 0.0, 1.0],
        ]
        p_cov = _mat4_mul(ikh, pred_p)

        lat_s, lon_s = xy_to_latlon(state[0], state[1], ref_lat, ref_lon)
        smoothed.append(
            GeoPoint(
                timestamp_unix=pt.timestamp_unix,
                lat=lat_s,
                lon=lon_s,
                moving=pt.moving,
            )
        )

    return smoothed


def moving_average_smooth(
    points: Sequence[GeoPoint], window_size: int = 3
) -> List[GeoPoint]:
    """Alternative lightweight centered moving average smoother."""
    n = len(points)
    if n <= 2 or window_size <= 1:
        return list(points)
    half = window_size // 2
    out: List[GeoPoint] = []
    for i, pt in enumerate(points):
        if not pt.moving:
            out.append(pt)
            continue
        lo = max(0, i - half)
        hi = min(n, i + half + 1)
        seg = points[lo:hi]
        avg_lat = sum(p.lat for p in seg) / len(seg)
        avg_lon = sum(p.lon for p in seg) / len(seg)
        out.append(
            GeoPoint(
                timestamp_unix=pt.timestamp_unix,
                lat=avg_lat,
                lon=avg_lon,
                moving=pt.moving,
            )
        )
    return out


def _perpendicular_distance_m(
    p: Tuple[float, float], a: Tuple[float, float], b: Tuple[float, float]
) -> float:
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq <= 1e-12:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / seg_len_sq
    t = max(0.0, min(1.0, t))
    proj_x = a[0] + t * dx
    proj_y = a[1] + t * dy
    return math.hypot(p[0] - proj_x, p[1] - proj_y)


def rdp_simplify(
    points: Sequence[GeoPoint], tolerance_m: float = 4.0
) -> List[GeoPoint]:
    """Step 4: Ramer-Douglas-Peucker simplification in local ENU meters."""
    n = len(points)
    if n <= 2 or tolerance_m <= 0.0:
        return list(points)

    ref_lat = points[0].lat
    ref_lon = points[0].lon
    xy = [latlon_to_xy(p.lat, p.lon, ref_lat, ref_lon) for p in points]

    keep = [False] * n
    keep[0] = True
    keep[-1] = True
    stack: List[Tuple[int, int]] = [(0, n - 1)]

    while stack:
        start, end = stack.pop()
        if end - start <= 1:
            continue
        max_dist = -1.0
        max_idx = -1
        for idx in range(start + 1, end):
            d = _perpendicular_distance_m(xy[idx], xy[start], xy[end])
            if d > max_dist:
                max_dist = d
                max_idx = idx
        if max_dist > tolerance_m and max_idx != -1:
            keep[max_idx] = True
            stack.append((start, max_idx))
            stack.append((max_idx, end))

    return [points[i] for i in range(n) if keep[i]]


def run_cleanup_pipeline(
    raw_points: Sequence[RawPoint], config: CleanupConfig | None = None
) -> CleanupResult:
    """Execute the full 4-step Strava-style cleanup pipeline on raw samples."""
    cfg = config or CleanupConfig()

    # Filter optional extended HDOP if present
    filtered_raw: List[GeoPoint] = []
    for rp in raw_points:
        if rp.hdop_x10 is not None and (rp.hdop_x10 / 10.0) > cfg.max_hdop:
            continue
        filtered_raw.append(rp.to_geo())

    no_outliers, outliers_removed = reject_outliers(
        filtered_raw, max_speed_mps=cfg.max_speed_mps
    )
    drift_filtered, stationary_flagged = filter_stationary_drift(
        no_outliers,
        min_speed_mps=cfg.stationary_speed_mps,
        window_size=cfg.stationary_window,
    )
    smoothed = kalman_smooth(
        drift_filtered,
        process_noise=cfg.kalman_process_noise,
        measurement_noise=cfg.kalman_measurement_noise,
    )
    simplified = rdp_simplify(smoothed, tolerance_m=cfg.rdp_tolerance_m)

    return CleanupResult(
        raw=filtered_raw,
        no_outliers=no_outliers,
        drift_filtered=drift_filtered,
        smoothed=smoothed,
        simplified=simplified,
        outliers_removed=outliers_removed,
        stationary_points_flagged=stationary_flagged,
    )
