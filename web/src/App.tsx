import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { CoachPanel } from "./components/CoachPanel";
import { MetricsPanel } from "./components/MetricsPanel";
import { RouteCanvas } from "./components/RouteCanvas";
import { generateDemoSession, parseTraceBin } from "./lib/binParser";
import {
  buildCoachPayload,
  computeRunMetrics,
  DEFAULT_CLEANUP_CONFIG,
  generateLocalCoaching,
  runCleanupPipeline,
} from "./lib/pipeline";
import type { CleanupConfig, CleanupStage, ParsedBinSession } from "./types/trace";

const WaitlistPage = lazy(() =>
  import("./components/WaitlistPage").then((m) => ({ default: m.WaitlistPage }))
);

function isWaitlistPath(pathname: string): boolean {
  return pathname === "/waitlist" || pathname.startsWith("/waitlist/");
}

function Dashboard({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [session, setSession] = useState<ParsedBinSession>(() => generateDemoSession());
  const [stage, setStage] = useState<CleanupStage>("compare");
  const [config, setConfig] = useState<CleanupConfig>(DEFAULT_CLEANUP_CONFIG);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cleanup = useMemo(
    () => runCleanupPipeline(session.points, config),
    [session.points, config]
  );
  const metrics = useMemo(() => computeRunMetrics(cleanup), [cleanup]);
  const coachPayload = useMemo(() => buildCoachPayload(metrics), [metrics]);
  const coachAdvice = useMemo(() => generateLocalCoaching(coachPayload), [coachPayload]);

  const loadBuffer = (buf: ArrayBuffer) => {
    try {
      const parsed = parseTraceBin(buf);
      setSession(parsed);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse .bin file");
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadBuffer(await file.arrayBuffer());
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    loadBuffer(await file.arrayBuffer());
  };

  return (
    <div
      className={`app-shell ${dragging ? "is-dragging" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <a href="#inspector-main" className="skip-link">
        Skip to content
      </a>

      <header className="topbar">
        <div className="brand">
          <span className="puck-led" aria-hidden="true" />
          <div>
            <h1>Trace</h1>
            <p className="subtitle">
              3-Button Offline GPS Puck • TypeScript Companion &amp; Cleanup Inspector
            </p>
          </div>
        </div>

        <div className="actions">
          <a
            href="/waitlist"
            className="btn btn-secondary nav-pill-link"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/waitlist");
            }}
          >
            Join Waitlist
          </a>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            Load <code>.bin</code> File
          </button>
          <input
            ref={fileInputRef}
            id="binInput"
            type="file"
            accept=".bin"
            className="sr-only"
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setError(null);
              setSession(generateDemoSession());
            }}
          >
            Run Synthetic Demo
          </button>
        </div>
      </header>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <section className="tuning-bar">
        <label>
          Max Speed ({config.maxSpeedMps.toFixed(1)} m/s)
          <input
            type="range"
            min="6.0"
            max="14.0"
            step="0.5"
            value={config.maxSpeedMps}
            onChange={(e) =>
              setConfig((c) => ({ ...c, maxSpeedMps: Number(e.target.value) }))
            }
          />
        </label>
        <label>
          Drift Dead-Zone ({config.stationarySpeedMps.toFixed(2)} m/s)
          <input
            type="range"
            min="0.2"
            max="1.2"
            step="0.05"
            value={config.stationarySpeedMps}
            onChange={(e) =>
              setConfig((c) => ({ ...c, stationarySpeedMps: Number(e.target.value) }))
            }
          />
        </label>
        <label>
          RDP Tolerance ({config.rdpToleranceM.toFixed(1)} m)
          <input
            type="range"
            min="1.0"
            max="10.0"
            step="0.5"
            value={config.rdpToleranceM}
            onChange={(e) =>
              setConfig((c) => ({ ...c, rdpToleranceM: Number(e.target.value) }))
            }
          />
        </label>
        <span className="mono format-chip">
          {(session.byteLength / 1024).toFixed(1)} KiB • 12 B/pt
        </span>
      </section>

      <main className="grid" id="inspector-main">
        <RouteCanvas cleanup={cleanup} stage={stage} onStageChange={setStage} />
        <MetricsPanel session={session} cleanup={cleanup} metrics={metrics} />
        <CoachPanel payload={coachPayload} advice={coachAdvice} />
      </main>
    </div>
  );
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    document.title = isWaitlistPath(pathname)
      ? "Trace — Screenless 3-Button GPS Running Puck"
      : "Trace — Offline GPS Puck Route Inspector";
  }, [pathname]);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = (path: string) => {
    if (path !== window.location.pathname) {
      window.history.pushState({}, "", path);
      setPathname(path);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    }
  };

  if (isWaitlistPath(pathname)) {
    return (
      <Suspense fallback={null}>
        <WaitlistPage onNavigate={navigate} />
      </Suspense>
    );
  }

  return <Dashboard onNavigate={navigate} />;
}
