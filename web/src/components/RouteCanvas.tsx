import { useEffect, useRef } from "react";
import type { CleanupResult, CleanupStage, GeoPoint } from "../types/trace";

interface RouteCanvasProps {
  cleanup: CleanupResult;
  stage: CleanupStage;
  onStageChange: (stage: CleanupStage) => void;
}

const STAGE_OPTIONS: Array<{ id: CleanupStage; label: string }> = [
  { id: "compare", label: "Raw vs. Cleaned" },
  { id: "raw", label: "1. Raw GPS" },
  { id: "noOutliers", label: "2. Outliers Removed" },
  { id: "driftFiltered", label: "3. Drift Dead-Zone" },
  { id: "smoothed", label: "4. Kalman Smoothed" },
  { id: "simplified", label: "5. RDP Simplified" },
];

export function RouteCanvas({ cleanup, stage, onStageChange }: RouteCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = 760;
    const cssHeight = 460;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, cssWidth, cssHeight);

    // Subtle precision coordinate grid
    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1;
    for (let x = 38; x < cssWidth; x += 38) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, cssHeight);
      ctx.stroke();
    }
    for (let y = 38; y < cssHeight; y += 38) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssWidth, y);
      ctx.stroke();
    }

    const boundsPts = cleanup.raw.length > 0 ? cleanup.raw : cleanup.simplified;
    if (boundsPts.length === 0) return;

    const lats = boundsPts.map((p) => p.lat);
    const lons = boundsPts.map((p) => p.lon);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);

    const pad = 40;
    const w = cssWidth - pad * 2;
    const h = cssHeight - pad * 2;
    const spanLon = Math.max(1e-5, maxLon - minLon);
    const spanLat = Math.max(1e-5, maxLat - minLat);
    const scale = Math.min(w / spanLon, h / spanLat);

    const proj = (pt: GeoPoint): [number, number] => [
      pad + (pt.lon - minLon) * scale + (w - spanLon * scale) / 2,
      cssHeight - pad - (pt.lat - minLat) * scale - (h - spanLat * scale) / 2,
    ];

    const drawPath = (
      pts: readonly GeoPoint[],
      color: string,
      width: number,
      dash: number[] = []
    ) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.setLineDash(dash);
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const [x, y] = proj(p);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    };

    if (stage === "compare") {
      drawPath(cleanup.raw, "rgba(217, 83, 79, 0.55)", 1.5, [4, 4]);
      drawPath(cleanup.simplified, "#F26422", 3.2);
    } else if (stage === "raw") {
      drawPath(cleanup.raw, "#D9534F", 2.0);
    } else {
      drawPath(cleanup[stage], "#F26422", 3.0);
    }

    const activeTrack =
      stage === "compare" ? cleanup.simplified : cleanup[stage];
    if (activeTrack.length > 0) {
      const [sx, sy] = proj(activeTrack[0]);
      ctx.fillStyle = "#F3F1EC";
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();

      const [ex, ey] = proj(activeTrack[activeTrack.length - 1]);
      ctx.fillStyle = "#F26422";
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [cleanup, stage]);

  return (
    <section className="panel map-panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">4-Stage Pipeline</span>
          <h2>Route Cleanup Visualizer</h2>
        </div>
        <div className="stage-pills" role="tablist" aria-label="Pipeline stage">
          {STAGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={stage === opt.id}
              className={`stage-pill ${stage === opt.id ? "active" : ""}`}
              onClick={() => onStageChange(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="route-canvas"
        aria-label="GPS route cleanup visualization"
      />

      <div className="pipeline-bar">
        <span>
          Raw: <strong>{cleanup.raw.length}</strong> pts
        </span>
        <span>
          Outliers dropped: <strong>{cleanup.outliersRemoved}</strong>
        </span>
        <span>
          Stationary flagged: <strong>{cleanup.stationaryPointsFlagged}</strong>
        </span>
        <span>
          RDP simplified: <strong>{cleanup.simplified.length}</strong> pts
        </span>
      </div>
    </section>
  );
}
