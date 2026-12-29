export interface RawGpsSample {
  timestampUnix: number;
  latE7: number;
  lonE7: number;
  hdopX10?: number;
  satCount?: number;
}

export interface GeoPoint {
  ts: number;
  lat: number;
  lon: number;
  moving: boolean;
}

export interface ParsedBinSession {
  sessionId: number;
  version: number;
  sampleFormat: number;
  sampleIntervalS: number;
  startTimestamp: number;
  points: GeoPoint[];
  crc32Expected: number | null;
  crc32Actual: number;
  crcValid: boolean;
  truncated: boolean;
  byteLength: number;
}

export interface CleanupConfig {
  maxSpeedMps: number;
  stationarySpeedMps: number;
  stationaryWindow: number;
  kalmanProcessNoise: number;
  kalmanMeasurementNoise: number;
  rdpToleranceM: number;
}

export type CleanupStage =
  | "compare"
  | "raw"
  | "noOutliers"
  | "driftFiltered"
  | "smoothed"
  | "simplified";

export interface CleanupResult {
  raw: GeoPoint[];
  noOutliers: GeoPoint[];
  driftFiltered: GeoPoint[];
  smoothed: GeoPoint[];
  simplified: GeoPoint[];
  outliersRemoved: number;
  stationaryPointsFlagged: number;
}

export interface SplitMetric {
  kmIndex: number;
  distanceM: number;
  durationS: number;
  paceSPerKm: number;
}

export interface RunMetrics {
  totalDistanceM: number;
  elapsedTimeS: number;
  movingTimeS: number;
  avgPaceSPerKm: number;
  movingPaceSPerKm: number;
  splits: SplitMetric[];
  finalKmPaceFadeS: number;
  encodedPolyline: string;
  rawPointCount: number;
  cleanedPointCount: number;
  simplifiedPointCount: number;
}

export interface CoachAdjustment {
  phase: "pre" | "mid" | "post";
  action: string;
}

export interface CoachPayload {
  current_run: {
    distance_km: number;
    moving_time_s: number;
    elapsed_time_s: number;
    moving_pace_s_per_km: number;
    moving_pace_display: string;
    final_km_pace_fade_s: number;
    split_paces_s_per_km: number[];
  };
  history_summary: {
    rolling_7d_distance_km: number;
    rolling_28d_avg_weekly_km: number;
    recent_avg_pace_s_per_km: number;
    pace_delta_vs_recent_s_per_km: number;
    days_since_last_hard_effort: number;
    recent_run_count: number;
  };
}

export interface CoachAdvice {
  summary: string;
  adjustments: CoachAdjustment[];
  source: "deterministic-local";
}
