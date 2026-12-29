import { useEffect, useState, type FormEvent } from "react";
import {
  fetchWaitlistCount,
  isValidEmail,
  submitWaitlistSignup,
  type WaitlistResult,
} from "../lib/supabase";

interface WaitlistPageProps {
  onNavigate: (path: string) => void;
}

interface JourneyStep {
  phase: string;
  timing: string;
  detail: string;
  active?: boolean;
}

const USER_JOURNEY: JourneyStep[] = [
  {
    phase: "Pre-Run Sync",
    timing: "10s · BLE",
    detail:
      "Tap Sync before heading out so the puck fetches fresh satellite timing and locks outdoors in seconds.",
  },
  {
    phase: "Pocket Lock",
    timing: "~5s · 3D Fix",
    detail:
      "Long-press Power. The dual-color LED pulses while acquiring satellites, then turns solid with a short ready buzz.",
  },
  {
    phase: "Run Phone-Free",
    timing: "15h LiPo",
    detail:
      "Press Start/Stop for two short buzzes. Radio stays off while coordinates flush safely to flash every 12 seconds.",
    active: true,
  },
  {
    phase: "Safe BLE Offload",
    timing: "60s window",
    detail:
      "Back home, press Sync. Your run transfers in chunks and stays on flash until your phone verifies the checksum.",
  },
  {
    phase: "Clean Route & Coach",
    timing: "Post-run",
    detail:
      "GPS spikes and traffic-light pauses are cleaned out, splits are smoothed, and summary metrics drive 2–3 coaching nudges.",
  },
];

export function WaitlistPage({ onNavigate }: WaitlistPageProps) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [weeklyRuns, setWeeklyRuns] = useState("3-4 runs/wk");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<WaitlistResult | null>(null);
  const [signupCount, setSignupCount] = useState<number | null>(null);

  useEffect(() => {
    void fetchWaitlistCount().then((count) => {
      if (count !== null) setSignupCount(count);
    });
  }, []);

  const hasEmailError = result?.status === "error";

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isValidEmail(email)) {
      setResult({
        status: "error",
        message: "Enter a valid email address (for example, alex@domain.com).",
      });
      return;
    }

    setSubmitting(true);
    setResult(null);
    const res = await submitWaitlistSignup({
      email,
      name,
      weeklyRuns,
      notes,
    });
    setResult(res);
    setSubmitting(false);

    if (res.status === "created") {
      setEmail("");
      setName("");
      setNotes("");
      const updated = await fetchWaitlistCount();
      if (updated !== null) setSignupCount(updated);
    }
  };

  return (
    <div className="wl-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="wl-nav">
        <a
          href="/waitlist"
          aria-current="page"
          className="wl-brand"
          onClick={(e) => {
            e.preventDefault();
            onNavigate("/waitlist");
          }}
        >
          <svg width="32" height="32" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <path
              d="M12 24C19 24 22 30 16 37C10 44 17 51 24 46C31 41 28 24 38 16C48 8 56 18 48 27C40 36 28 34 32 45C35 53 45 50 49 44"
              stroke="#F26422"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <circle cx="11" cy="24" r="5" fill="#F26422" />
            <polygon points="54,39 43,43 50,51" fill="#F26422" />
          </svg>
          <span>TRACE</span>
        </a>

        <nav className="wl-nav-right" aria-label="Primary">
          <a
            href="/"
            className="wl-nav-link"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/");
            }}
          >
            Live Route Demo
          </a>
          <a href="#reserve" className="wl-nav-cta">
            Batch 01
          </a>
        </nav>
      </header>

      <main className="wl-main" id="main-content">
        <section className="wl-hero">
          <div className="wl-copy">
            <h1>
              Run phone-free.
              <br />
              Keep the <em>trace.</em>
            </h1>

            <p className="wl-lead">
              A screenless, 3-button pocket GPS logger built strictly for time,
              distance, pace, and an honest line on the map—zero wrist bulk,
              zero mid-run distractions, and zero monthly fees.
            </p>

            <div className="wl-hero-actions">
              <a href="#reserve" className="wl-hero-btn">
                Join Batch 01 Waitlist
              </a>
              <span className="wl-hero-spec">
                {signupCount !== null && signupCount >= 25
                  ? `${signupCount} queued · 45 × 35 mm · 97h flash`
                  : "45 × 35 × 14 mm · 28 g · 97h flash"}
              </span>
            </div>
          </div>

          <figure className="wl-cad-frame">
            <img
              src="/trace-puck-cad.webp"
              alt="3D cutaway CAD view of the Trace GPS running puck with a clear polycarbonate lid over the ceramic patch antenna, battery, and coin vibration motor"
              width={1024}
              height={1024}
              fetchPriority="high"
              decoding="async"
            />
            <figcaption className="wl-cad-caption">
              <span>TRACE · V1 CLEAR-LID CAD</span>
              <span>CERAMIC PATCH · 3 BUTTONS · USB-C</span>
            </figcaption>
          </figure>
        </section>

        <section className="wl-lower">
          <div className="wl-timeline-col" aria-labelledby="journey-heading">
            <h2 id="journey-heading">From lace-up to post-run coach</h2>
            <p className="wl-section-intro">
              Every run follows five quiet steps—the puck logs raw coordinates in
              your pocket while your phone handles cleanup and splits afterward.
            </p>

            <ol className="wl-timeline">
              {USER_JOURNEY.map((step) => (
                <li
                  key={step.phase}
                  className={`wl-tl-item ${step.active ? "is-highlight" : ""}`}
                >
                  <span className="wl-tl-dot" aria-hidden="true" />
                  <div className="wl-tl-body">
                    <div className="wl-tl-head">
                      <h3>{step.phase}</h3>
                      <span className="wl-tl-time">{step.timing}</span>
                    </div>
                    <p>{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <section
            className="wl-form-card"
            id="reserve"
            aria-labelledby="waitlist-heading"
          >
            <h2 id="waitlist-heading">Reserve your Batch 01 spot</h2>
            <p className="wl-form-sub">
              No payment today. We'll email you once initial units are ready to ship.
            </p>

            <form className="wl-form" onSubmit={handleSubmit} noValidate>
              <label className="wl-field">
                <span>
                  Email address <abbr title="required">*</abbr>
                </span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  placeholder="runner@domain.com"
                  aria-invalid={hasEmailError}
                  aria-describedby={hasEmailError ? "wl-email-error" : undefined}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (result?.status === "error") setResult(null);
                  }}
                />
                {hasEmailError && (
                  <span id="wl-email-error" className="wl-field-error" role="alert">
                    {result.message}
                  </span>
                )}
              </label>

              <div className="wl-field-row">
                <label className="wl-field">
                  <span>Name (optional)</span>
                  <input
                    type="text"
                    autoComplete="name"
                    placeholder="Alex"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>

                <label className="wl-field">
                  <span>Weekly runs</span>
                  <div className="wl-select-wrap">
                    <select
                      value={weeklyRuns}
                      onChange={(e) => setWeeklyRuns(e.target.value)}
                    >
                      <option value="1-2 runs/wk">1–2 runs / week</option>
                      <option value="3-4 runs/wk">3–4 runs / week</option>
                      <option value="5+ runs/wk">5+ runs / week</option>
                    </select>
                    <svg
                      className="wl-select-chevron"
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M4 6l4 4 4-4"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </label>
              </div>

              <label className="wl-field">
                <span>What would make Trace your daily puck? (optional)</span>
                <textarea
                  rows={3}
                  placeholder="e.g. magnetic charging dock, key-ring loop, pace audio cues..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              <button type="submit" className="wl-submit" disabled={submitting}>
                {submitting ? "Saving your spot..." : "Join Batch 01 Waitlist"}
              </button>

              {result && result.status !== "error" && (
                <div
                  className={`wl-alert ${
                    result.status === "duplicate" ? "wl-alert-dup" : "wl-alert-ok"
                  }`}
                  role="status"
                >
                  <p>{result.message}</p>
                  <a
                    href="/"
                    className="wl-alert-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate("/");
                    }}
                  >
                    Try the live route cleanup demo while you wait →
                  </a>
                </div>
              )}
            </form>
          </section>
        </section>
      </main>

      <footer className="wl-footer">
        <span>Open-source hardware &amp; firmware · Zero subscriptions</span>
        <div className="wl-footer-links">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/");
            }}
          >
            Live Route Demo
          </a>
          <a
            href="https://github.com/sk-shiven/Trace"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
