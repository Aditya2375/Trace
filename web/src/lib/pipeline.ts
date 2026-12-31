import type {
  CleanupConfig,
  CleanupResult,
  CoachAdvice,
  CoachAdjustment,
  CoachPayload,
  GeoPoint,
  RunMetrics,
  SplitMetric,
} from "../types/trace";
import { encodePolyline, haversineM, latLonToXY, xyToLatLon } from "./polyline";

export const DEFAULT_CLEANUP_CONFIG: CleanupConfig = {
  maxSpeedMps: 9.5,
  stationarySpeedMps: 0.5,
  stationaryWindow: 5,
  kalmanProcessNoise: 0.8,
  kalmanMeasurementNoise: 4.5,
  rdpToleranceM: 4.0,
};

export function rejectOutliers(
  points: readonly GeoPoint[],
  maxSpeedMps = DEFAULT_CLEANUP_CONFIG.maxSpeedMps
): { kept: GeoPoint[]; removed: number } {
  if (points.length <= 1) {
    return { kept: [...points], removed: 0 };
  }
  const kept: GeoPoint[] = [{ ...points[0] }];
  let removed = 0;

  for (let i = 1; i < points.length; i++) {
    const prev = kept[kept.length - 1];
    const curr = points[i];
    const dt = curr.ts - prev.ts;
    if (dt <= 0 || haversineM(prev, curr) / dt > maxSpeedMps) {
      removed++;
    } else {
      kept.push({ ...curr });
    }
  }
  return { kept, removed };
}

export function filterStationaryDrift(
  points: readonly GeoPoint[],
  minSpeedMps = DEFAULT_CLEANUP_CONFIG.stationarySpeedMps,
  windowSize = DEFAULT_CLEANUP_CONFIG.stationaryWindow
): { filtered: GeoPoint[]; flagged: number } {
  const n = points.length;
  if (n <= 2) {
    return { filtered: [...points], flagged: 0 };
  }

  const isMoving = Array.from<boolean>({ length: n }).fill(true);
  const halfWin = Math.max(1, Math.floor(windowSize / 2));

  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - halfWin);
    const hi = Math.min(n - 1, i + halfWin);
    const dt = points[hi].ts - points[lo].ts;
    if (dt > 0 && haversineM(points[lo], points[hi]) / dt < minSpeedMps) {
      isMoving[i] = false;
    }
  }

  let anchor = points[0];
  let flagged = 0;
  const filtered: GeoPoint[] = points.map((pt, i) => {
    if (isMoving[i]) {
      anchor = pt;
      return { ...pt, moving: true };
    }
    flagged++;
    return { ts: pt.ts, lat: anchor.lat, lon: anchor.lon, moving: false };
  });

  return { filtered, flagged };
}

function mat4Mul(a: number[][], b: number[][]): number[][] {
  const out = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[i][k] * b[k][j];
      out[i][j] = sum;
    }
  }
  return out;
}

function mat4Transpose(m: number[][]): number[][] {
  return Array.from({ length: 4 }, (_, i) =>
    Array.from({ length: 4 }, (__, j) => m[j][i])
  );
}

export function kalmanSmooth(
  points: readonly GeoPoint[],
  processNoise = DEFAULT_CLEANUP_CONFIG.kalmanProcessNoise,
  measurementNoise = DEFAULT_CLEANUP_CONFIG.kalmanMeasurementNoise
): GeoPoint[] {
  if (points.length <= 2) {
    return [...points];
  }

  const refLat = points[0].lat;
  const refLon = points[0].lon;
  const rVar = measurementNoise * measurementNoise;
  const [x0, y0] = latLonToXY(points[0].lat, points[0].lon, refLat, refLon);

  let state = [x0, y0, 0, 0];
  let pCov: number[][] = [
    [rVar, 0, 0, 0],
    [0, rVar, 0, 0],
    [0, 0, 10, 0],
    [0, 0, 0, 10],
  ];

  const smoothed: GeoPoint[] = [{ ...points[0] }];

  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    const dt = Math.max(0.1, pt.ts - points[i - 1].ts);
    const [zx, zy] = latLonToXY(pt.lat, pt.lon, refLat, refLon);

    if (!pt.moving) {
      state = [zx, zy, 0, 0];
      smoothed.push({ ...pt });
      continue;
    }

    const fMat = [
      [1, 0, dt, 0],
      [0, 1, 0, dt],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ];
    const qVal = processNoise * processNoise;
    const dt2 = dt * dt;
    const dt3 = (dt2 * dt) / 2;
    const dt4 = (dt2 * dt2) / 4;
    const qMat = [
      [dt4 * qVal, 0, dt3 * qVal, 0],
      [0, dt4 * qVal, 0, dt3 * qVal],
      [dt3 * qVal, 0, dt2 * qVal, 0],
      [0, dt3 * qVal, 0, dt2 * qVal],
    ];

    const predState = [
      state[0] + dt * state[2],
      state[1] + dt * state[3],
      state[2],
      state[3],
    ];
    const fpft = mat4Mul(mat4Mul(fMat, pCov), mat4Transpose(fMat));
    const predP = fpft.map((row, r) => row.map((val, c) => val + qMat[r][c]));

    const innovX = zx - predState[0];
    const innovY = zy - predState[1];
    const s00 = predP[0][0] + rVar;
    const s01 = predP[0][1];
    const s10 = predP[1][0];
    const s11 = predP[1][1] + rVar;
    const det = Math.abs(s00 * s11 - s01 * s10) < 1e-12 ? 1e-12 : s00 * s11 - s01 * s10;
    const invS = [
      [s11 / det, -s01 / det],
      [-s10 / det, s00 / det],
    ];

    const kGain = Array.from({ length: 4 }, (_, r) => [
      predP[r][0] * invS[0][0] + predP[r][1] * invS[1][0],
      predP[r][0] * invS[0][1] + predP[r][1] * invS[1][1],
    ]);

    state = predState.map(
      (v, r) => v + kGain[r][0] * innovX + kGain[r][1] * innovY
    );

    const ikh = [
      [1 - kGain[0][0], -kGain[0][1], 0, 0],
      [-kGain[1][0], 1 - kGain[1][1], 0, 0],
      [-kGain[2][0], -kGain[2][1], 1, 0],
      [-kGain[3][0], -kGain[3][1], 0, 1],
    ];
    pCov = mat4Mul(ikh, predP);

    const [latS, lonS] = xyToLatLon(state[0], state[1], refLat, refLon);
    smoothed.push({ ts: pt.ts, lat: latS, lon: lonS, moving: pt.moving });
  }

  return smoothed;
}

export function rdpSimplify(
  points: readonly GeoPoint[],
  toleranceM = DEFAULT_CLEANUP_CONFIG.rdpToleranceM
): GeoPoint[] {
  const n = points.length;
  if (n <= 2 || toleranceM <= 0) {
    return [...points];
  }

  const ref = points[0];
  const xy = points.map((p) => latLonToXY(p.lat, p.lon, ref.lat, ref.lon));
  const keep = Array.from<boolean>({ length: n }).fill(false);
  keep[0] = true;
  keep[n - 1] = true;

  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;

    const [ax, ay] = xy[start];
    const [bx, by] = xy[end];
    const dx = bx - ax;
    const dy = by - ay;
    const segLenSq = dx * dx + dy * dy;

    let maxDist = -1;
    let maxIdx = -1;
    for (let idx = start + 1; idx < end; idx++) {
      const [px, py] = xy[idx];
      const t =
        segLenSq > 1e-12
          ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / segLenSq))
          : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxDist) {
        maxDist = d;
        maxIdx = idx;
      }
    }

    if (maxDist > toleranceM && maxIdx !== -1) {
      keep[maxIdx] = true;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  return points.filter((_, i) => keep[i]);
}

export function runCleanupPipeline(
  raw: readonly GeoPoint[],
  config: CleanupConfig = DEFAULT_CLEANUP_CONFIG
): CleanupResult {
  const { kept: noOutliers, removed: outliersRemoved } = rejectOutliers(
    raw,
    config.maxSpeedMps
  );
  const { filtered: driftFiltered, flagged: stationaryPointsFlagged } =
    filterStationaryDrift(
      noOutliers,
      config.stationarySpeedMps,
      config.stationaryWindow
    );
  const smoothed = kalmanSmooth(
    driftFiltered,
    config.kalmanProcessNoise,
    config.kalmanMeasurementNoise
  );
  const simplified = rdpSimplify(smoothed, config.rdpToleranceM);

  return {
    raw: [...raw],
    noOutliers,
    driftFiltered,
    smoothed,
    simplified,
    outliersRemoved,
    stationaryPointsFlagged,
  };
}

export function computeRunMetrics(cleaned: CleanupResult): RunMetrics {
  const pts = cleaned.smoothed;
  if (pts.length < 2) {
    return {
      totalDistanceM: 0,
      elapsedTimeS: 0,
      movingTimeS: 0,
      avgPaceSPerKm: 0,
      movingPaceSPerKm: 0,
      splits: [],
      finalKmPaceFadeS: 0,
      encodedPolyline: encodePolyline(cleaned.simplified),
      rawPointCount: cleaned.raw.length,
      cleanedPointCount: pts.length,
      simplifiedPointCount: cleaned.simplified.length,
    };
  }

  let totalDist = 0;
  let movingTime = 0;
  const elapsedTime = Math.max(0, pts[pts.length - 1].ts - pts[0].ts);

  const splits: SplitMetric[] = [];
  let splitDist = 0;
  let splitTime = 0;
  let kmIndex = 1;

  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const dt = Math.max(0, p1.ts - p0.ts);
    const segDist = haversineM(p0, p1);
    const movingDt = p0.moving || p1.moving ? dt : 0;

    movingTime += movingDt;
    totalDist += segDist;

    let remDist = segDist;
    let remTime = movingDt;
    while (splitDist + remDist >= 1000 && remDist > 0) {
      const needed = 1000 - splitDist;
      const partTime = remTime * (needed / remDist);
      const splitDur = splitTime + partTime;
      splits.push({
        kmIndex: kmIndex++,
        distanceM: 1000,
        durationS: Number(splitDur.toFixed(2)),
        paceSPerKm: Number(splitDur.toFixed(2)),
      });
      remDist -= needed;
      remTime -= partTime;
      splitDist = 0;
      splitTime = 0;
    }

    splitDist += remDist;
    splitTime += remTime;
  }

  if (splitDist >= 50 && splitTime > 0) {
    splits.push({
      kmIndex,
      distanceM: Number(splitDist.toFixed(1)),
      durationS: Number(splitTime.toFixed(2)),
      paceSPerKm: Number((splitTime / (splitDist / 1000)).toFixed(2)),
    });
  }

  const distKm = totalDist / 1000;
  const avgPace = distKm > 0 ? elapsedTime / distKm : 0;
  const movingPace = distKm > 0 ? movingTime / distKm : 0;

  const fullSplits = splits.filter((s) => s.distanceM >= 999);
  let fadeS = 0;
  if (fullSplits.length >= 2) {
    const earlierAvg =
      fullSplits.slice(0, -1).reduce((acc, s) => acc + s.paceSPerKm, 0) /
      (fullSplits.length - 1);
    fadeS = Number((fullSplits[fullSplits.length - 1].paceSPerKm - earlierAvg).toFixed(2));
  }

  return {
    totalDistanceM: Number(totalDist.toFixed(2)),
    elapsedTimeS: Number(elapsedTime.toFixed(2)),
    movingTimeS: Number(movingTime.toFixed(2)),
    avgPaceSPerKm: Number(avgPace.toFixed(2)),
    movingPaceSPerKm: Number(movingPace.toFixed(2)),
    splits,
    finalKmPaceFadeS: fadeS,
    encodedPolyline: encodePolyline(cleaned.simplified),
    rawPointCount: cleaned.raw.length,
    cleanedPointCount: pts.length,
    simplifiedPointCount: cleaned.simplified.length,
  };
}

export function formatPace(secPerKm: number): string {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) {
    return "0:00/km";
  }
  let mins = Math.floor(secPerKm / 60);
  let secs = Math.round(secPerKm % 60);
  if (secs === 60) {
    mins += 1;
    secs = 0;
  }
  return `${mins}:${String(secs).padStart(2, "0")}/km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function buildCoachPayload(metrics: RunMetrics): CoachPayload {
  const distKm = Number((metrics.totalDistanceM / 1000).toFixed(2));
  const demoPrior7d = 19.3;
  const demoPrior28d = 76.0;
  const recentAvgPace = 301.0;

  return {
    current_run: {
      distance_km: distKm,
      moving_time_s: Number(metrics.movingTimeS.toFixed(1)),
      elapsed_time_s: Number(metrics.elapsedTimeS.toFixed(1)),
      moving_pace_s_per_km: Number(metrics.movingPaceSPerKm.toFixed(1)),
      moving_pace_display: formatPace(metrics.movingPaceSPerKm),
      final_km_pace_fade_s: Number(metrics.finalKmPaceFadeS.toFixed(1)),
      split_paces_s_per_km: metrics.splits.map((s) => s.paceSPerKm),
    },
    history_summary: {
      rolling_7d_distance_km: Number((demoPrior7d + distKm).toFixed(2)),
      rolling_28d_avg_weekly_km: Number(((demoPrior28d + distKm) / 4).toFixed(2)),
      recent_avg_pace_s_per_km: recentAvgPace,
      pace_delta_vs_recent_s_per_km: Number(
        (metrics.movingPaceSPerKm - recentAvgPace).toFixed(1)
      ),
      days_since_last_hard_effort: 4,
      recent_run_count: 3,
    },
  };
}

export function generateLocalCoaching(payload: CoachPayload): CoachAdvice {
  const cur = payload.current_run;
  const hist = payload.history_summary;
  const adjustments: CoachAdjustment[] = [];

  if (cur.final_km_pace_fade_s > 12) {
    adjustments.push({
      phase: "mid",
      action: `Final km faded by ${Math.round(cur.final_km_pace_fade_s)}s/km; open the first 2 km 10s/km easier next run.`,
    });
  } else if (cur.final_km_pace_fade_s < -5) {
    adjustments.push({
      phase: "mid",
      action: `Strong ${Math.round(Math.abs(cur.final_km_pace_fade_s))}s/km negative split; hold this controlled opening effort.`,
    });
  } else {
    adjustments.push({
      phase: "mid",
      action: "Splits stayed steady; hold even cadence through the middle kilometers.",
    });
  }

  if (hist.rolling_7d_distance_km > hist.rolling_28d_avg_weekly_km * 1.25) {
    adjustments.push({
      phase: "pre",
      action: `7-day volume (${hist.rolling_7d_distance_km.toFixed(1)} km) is >25% above your 4-week average; keep tomorrow strictly easy.`,
    });
  } else {
    adjustments.push({
      phase: "pre",
      action: "Training load is balanced; add 4-6 short 15s strides after your next easy run.",
    });
  }

  adjustments.push({
    phase: "post",
    action: "Do 5 minutes of calf/hip-flexor mobility and hydrate within 30 minutes.",
  });

  return {
    summary: `Logged ${cur.distance_km.toFixed(2)} km at ${cur.moving_pace_display} moving pace (${hist.rolling_7d_distance_km.toFixed(1)} km over the last 7 days).`,
    adjustments,
    source: "deterministic-local",
  };
}
