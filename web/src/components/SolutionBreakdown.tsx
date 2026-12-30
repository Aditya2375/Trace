import { useState } from "react";
import { ROUTE_LIVE_DEMO } from "../lib/routing";

interface SolutionBreakdownProps {
  onNavigate: (path: string) => void;
}

interface HardwareButtonSpec {
  id: "power" | "start" | "sync";
  name: string;
  accent?: boolean;
  gesture: string;
  led: string;
  haptic: string;
  behavior: string;
}

const BUTTON_SPECS: HardwareButtonSpec[] = [
  {
    id: "power",
    name: "Power / Wake",
    gesture: "Long-press on/off · Short-press battery",
    led: "Green / Amber pulse while acquiring 3D fix",
    haptic: "1 ready buzz once satellite lock settles",
    behavior:
      "Wakes from ~5 µA deep sleep, turns on the GPS receiver with BLE off, and auto-sleeps after 5 min idle.",
  },
  {
    id: "start",
    name: "Start / Stop",
    accent: true,
    gesture: "Single press (after 3D fix)",
    led: "Quiet slow beacon during run",
    haptic: "2 short buzzes on start · 1 long buzz on stop",
    behavior:
      "Logs 12-byte GpsPoint frames at 1 Hz, flushing 12-point batches to 4 MB flash every 12 seconds.",
  },
  {
    id: "sync",
    name: "Sync",
    gesture: "Short press before or after run",
    led: "Fast blink during 60s BLE window",
    haptic: "Disabled mid-run to block accidental stops",
    behavior:
      "Opens BLE GATT for 60s to push pre-run A-GPS time or offload CRC-32 verified .bin files with zero data loss.",
  },
];

const CLEANUP_STAGES = [
  {
    step: "Spike Rejection",
    rule: "> 9.5 m/s jump dropped",
    detail: "Strips impossible GPS reflections between tall buildings.",
  },
  {
    step: "Drift Dead-Zone",
    rule: "< 0.5 m/s pinned",
    detail: "Prevents traffic-light standing wander from inflating distance.",
  },
  {
    step: "2D ENU Kalman",
    rule: "Local meters filter",
    detail: "Smooths jagged pocket jitter while keeping true corner geometry.",
  },
  {
    step: "RDP + Summary Coach",
    rule: "4.0 m polyline · < 600 tokens",
    detail: "Computes exact Haversine splits before compact JSON coaching.",
  },
];

export function SolutionBreakdown({ onNavigate }: SolutionBreakdownProps) {
  const [selectedBtn, setSelectedBtn] = useState<HardwareButtonSpec["id"]>("start");
  const activeSpec =
    BUTTON_SPECS.find((b) => b.id === selectedBtn) ?? BUTTON_SPECS[1];

  return (
    <section
      className="os-solution-section"
      id="how-it-works"
      aria-labelledby="solution-heading"
    >
      <div className="os-solution-header">
        <h2 id="solution-heading">
          Keep the puck dumb. Let the pipeline do the math.
        </h2>
        <p className="os-solution-lead">
          Watches drain batteries trying to render maps and notifications mid-stride.
          Trace splits the job: an offline 1 Hz pocket logger captures raw geometry,
          then your phone cleans, exports, and coaches afterward.
        </p>
      </div>

      <div className="os-solution-split">
        <div className="os-hardware-folio">
          <div className="os-folio-head">
            <h3>Three unmistakable buttons</h3>
            <span className="os-mono-tag">12 B/pt · 42 KiB/hr · 97h flash</span>
          </div>

          <p className="os-folio-copy">
            No overloaded single-button tap codes. Each tactile switch owns one job
            with distinct haptic feedback so you never stop a run by mistake.
          </p>

          <div className="os-button-switchbar" role="tablist" aria-label="Hardware buttons">
            {BUTTON_SPECS.map((btn) => {
              const isSelected = btn.id === activeSpec.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`os-hw-tab ${btn.accent ? "is-accent" : ""} ${
                    isSelected ? "is-selected" : ""
                  }`}
                  onClick={() => setSelectedBtn(btn.id)}
                >
                  <span className="os-hw-dot" aria-hidden="true" />
                  <span>{btn.name}</span>
                </button>
              );
            })}
          </div>

          <dl className="os-hw-readout" role="tabpanel">
            <div className="os-readout-row">
              <dt>Gesture</dt>
              <dd>{activeSpec.gesture}</dd>
            </div>
            <div className="os-readout-row">
              <dt>Haptic</dt>
              <dd>{activeSpec.haptic}</dd>
            </div>
            <div className="os-readout-row">
              <dt>LED State</dt>
              <dd>{activeSpec.led}</dd>
            </div>
            <div className="os-readout-row os-readout-summary">
              <dt>Firmware</dt>
              <dd>{activeSpec.behavior}</dd>
            </div>
          </dl>

          <div className="os-fact-strip">
            <div>
              <strong>~5 µA</strong>
              <span>Deep sleep draw</span>
            </div>
            <div>
              <strong>≤ 15 s</strong>
              <span>Max loss on power cut</span>
            </div>
            <div>
              <strong>CRC-32</strong>
              <span>ACK before flash delete</span>
            </div>
          </div>
        </div>

        <div className="os-pipeline-folio">
          <div className="os-folio-head">
            <h3>4-Stage Post-Run Cleanup</h3>
            <span className="os-mono-tag">Haversine splits · GPX / GeoJSON</span>
          </div>

          <figure className="os-route-diagram">
            <svg
              viewBox="0 0 540 200"
              fill="none"
              className="os-route-svg"
              aria-label="Diagram comparing noisy raw dashed GPS track with smoothed vermilion survey route"
            >
              <g stroke="rgba(20, 37, 56, 0.1)" strokeWidth="1">
                <line x1="0" y1="50" x2="540" y2="50" />
                <line x1="0" y1="100" x2="540" y2="100" />
                <line x1="0" y1="150" x2="540" y2="150" />
                <line x1="108" y1="0" x2="108" y2="200" />
                <line x1="216" y1="0" x2="216" y2="200" />
                <line x1="324" y1="0" x2="324" y2="200" />
                <line x1="432" y1="0" x2="432" y2="200" />
              </g>

              <path
                d="M28 152 L68 134 L88 148 L112 72 L134 126 L168 114 L182 132 L212 108 L236 122 L276 82 L302 104 L344 74 L366 138 L384 68 L434 62 L478 48 L512 42"
                stroke="#142538"
                strokeWidth="2"
                strokeDasharray="5 5"
                strokeOpacity="0.65"
              />

              <path
                d="M28 152 C92 136, 148 122, 212 110 C274 98, 342 82, 404 68 C448 58, 482 48, 512 42"
                stroke="#E0522B"
                strokeWidth="4"
                strokeLinecap="round"
              />

              <circle cx="112" cy="72" r="5" fill="#142538" />
              <circle cx="366" cy="138" r="5" fill="#142538" />
              <circle cx="28" cy="152" r="5.5" fill="#F4F1E8" stroke="#E0522B" strokeWidth="3" />
              <circle cx="274" cy="96" r="5.5" fill="#F4F1E8" stroke="#E0522B" strokeWidth="3" />
              <circle cx="512" cy="42" r="5.5" fill="#F4F1E8" stroke="#E0522B" strokeWidth="3" />

              <text x="122" y="68" fill="#142538" fontFamily="IBM Plex Mono, monospace" fontSize="11">
                SPIKE &gt; 9.5 m/s
              </text>
              <text x="376" y="142" fill="#142538" fontFamily="IBM Plex Mono, monospace" fontSize="11">
                STOPLIGHT DRIFT
              </text>
              <text x="274" y="78" fill="#E0522B" fontFamily="IBM Plex Mono, monospace" fontSize="11" fontWeight="600">
                CLEAN SURVEY LINE
              </text>
            </svg>
          </figure>

          <ol className="os-cleanup-list">
            {CLEANUP_STAGES.map((stage) => (
              <li key={stage.step} className="os-cleanup-item">
                <div className="os-cleanup-head">
                  <strong>{stage.step}</strong>
                  <span>{stage.rule}</span>
                </div>
                <p>{stage.detail}</p>
              </li>
            ))}
          </ol>

          <div className="os-pipeline-footer">
            <span>Apple HealthKit &amp; Android Health Connect opt-in export</span>
            <a
              href={ROUTE_LIVE_DEMO}
              className="os-inline-demo-link"
              onClick={(e) => {
                e.preventDefault();
                onNavigate(ROUTE_LIVE_DEMO);
              }}
            >
              Inspect live 3.2 km demo →
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
