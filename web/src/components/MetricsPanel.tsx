import { useState } from "react";
import { formatDuration, formatPace } from "../lib/pipeline";
import { toGeoJson, toGpx } from "../lib/polyline";
import type { CleanupResult, ParsedBinSession, RunMetrics } from "../types/trace";

interface MetricsPanelProps {
  session: ParsedBinSession;
  cleanup: CleanupResult;
  metrics: RunMetrics;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function MetricsPanel({ session, cleanup, metrics }: MetricsPanelProps) {
  const [copied, setCopied] = useState(false);
  const maxPace = Math.max(...metrics.splits.map((s) => s.paceSPerKm), 360);

  const handleCopyPolyline = async () => {
    try {
      await navigator.clipboard.writeText(metrics.encodedPolyline);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="panel stats-panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Session #{session.sessionId}</span>
          <h2>Run Metrics</h2>
        </div>
        <span className={`badge ${session.crcValid ? "badge-ok" : "badge-warn"}`}>
          {session.crcValid ? "CRC-32 Valid" : session.truncated ? "Truncated Recovery" : "CRC Mismatch"}
        </span>
      </div>

      <div className="kpi-grid">
        <div className="kpi">
          <span className="kpi-label">Distance</span>
          <strong className="kpi-val">{(metrics.totalDistanceM / 1000).toFixed(2)} km</strong>
        </div>
        <div className="kpi">
          <span className="kpi-label">Moving Pace</span>
          <strong className="kpi-val">{formatPace(metrics.movingPaceSPerKm)}</strong>
        </div>
        <div className="kpi">
          <span className="kpi-label">Moving Time</span>
          <strong className="kpi-val">{formatDuration(metrics.movingTimeS)}</strong>
        </div>
        <div className="kpi">
          <span className="kpi-label">Elapsed Time</span>
          <strong className="kpi-val">{formatDuration(metrics.elapsedTimeS)}</strong>
        </div>
      </div>

      <h3>Per-Kilometer Splits</h3>
      <div className="splits-list">
        {metrics.splits.map((sp) => (
          <div key={sp.kmIndex} className="split-row">
            <span className="mono">km {sp.kmIndex}</span>
            <div className="split-bar-bg">
              <div
                className="split-bar-fill"
                style={{ width: `${Math.min(100, (sp.paceSPerKm / maxPace) * 100)}%` }}
              />
            </div>
            <span className="mono split-pace">{formatPace(sp.paceSPerKm)}</span>
          </div>
        ))}
      </div>

      <div className="section-row">
        <h3>Google Maps Encoded Polyline</h3>
        <button type="button" className="btn-inline" onClick={handleCopyPolyline}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="code-box mono">{metrics.encodedPolyline || "—"}</pre>

      <div className="export-row">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            downloadText(
              `trace-session-${session.sessionId}.gpx`,
              toGpx(cleanup.smoothed, `Trace Session #${session.sessionId}`),
              "application/gpx+xml"
            )
          }
        >
          Export GPX
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            downloadText(
              `trace-session-${session.sessionId}.geojson`,
              toGeoJson(cleanup.simplified, { sessionId: session.sessionId }),
              "application/geo+json"
            )
          }
        >
          Export GeoJSON
        </button>
      </div>
    </section>
  );
}
