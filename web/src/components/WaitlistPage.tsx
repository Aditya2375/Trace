import { useEffect, useState, type FormEvent } from "react";
import {
  fetchWaitlistCount,
  isValidEmail,
  submitWaitlistSignup,
  type PreferredTarget,
  type WaitlistResult,
} from "../lib/supabase";

interface WaitlistPageProps {
  onNavigate: (path: string) => void;
}

export function WaitlistPage({ onNavigate }: WaitlistPageProps) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [preferredTarget, setPreferredTarget] = useState<PreferredTarget>("nrf52840");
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

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isValidEmail(email)) {
      setResult({ status: "error", message: "Please enter a valid email address." });
      return;
    }

    setSubmitting(true);
    setResult(null);
    const res = await submitWaitlistSignup({
      email,
      name,
      preferredTarget,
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
      <header className="wl-nav">
        <a
          href="/waitlist"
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
          <span>Trace</span>
        </a>

        <div className="wl-nav-right">
          <a
            href="/"
            className="wl-nav-link"
            onClick={(e) => {
              e.preventDefault();
              onNavigate("/");
            }}
          >
            Route Inspector
          </a>
          <span className="wl-batch-pill">BATCH 01 • OPEN</span>
        </div>
      </header>

      <main className="wl-main">
        <section className="wl-hero">
          <div className="wl-copy">
            <div className="wl-eyebrow">
              <span className="wl-dot" aria-hidden="true" />
              SCREENLESS 3-BUTTON POCKET GPS PUCK
            </div>

            <h1>
              Run phone-free.
              <br />
              Keep the <em>trace.</em>
            </h1>

            <p className="wl-lead">
              Three physical buttons. Zero screens, zero subscriptions, zero wrist bulk.
              Log 1&nbsp;Hz binary routes offline for 15&nbsp;hours, then sync over BLE for
              Strava-grade cleanup, clean maps, and SLM coaching.
            </p>

            <div className="wl-metrics-row">
              <div className="wl-stat">
                <strong>12 B</strong>
                <span>per GPS sample</span>
              </div>
              <div className="wl-stat">
                <strong>97 hrs</strong>
                <span>on 4 MB flash</span>
              </div>
              <div className="wl-stat">
                <strong>$0/mo</strong>
                <span>no subscription</span>
              </div>
              {signupCount !== null && (
                <div className="wl-stat">
                  <strong>{signupCount}</strong>
                  <span>runners queued</span>
                </div>
              )}
            </div>
          </div>

          <section className="wl-form-card" aria-labelledby="waitlist-heading">
            <div className="wl-card-head">
              <span className="eyebrow">Founders Batch 01</span>
              <h2 id="waitlist-heading">Reserve your spot</h2>
              <p>
                Get notified when nRF52840 EVT kits and assembled pocket pucks ship.
              </p>
            </div>

            <form className="wl-form" onSubmit={handleSubmit} noValidate>
              <label className="wl-field">
                <span>Email address *</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  inputMode="email"
                  placeholder="runner@domain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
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
                  <select
                    value={weeklyRuns}
                    onChange={(e) => setWeeklyRuns(e.target.value)}
                  >
                    <option value="1-2 runs/wk">1–2 runs / week</option>
                    <option value="3-4 runs/wk">3–4 runs / week</option>
                    <option value="5+ runs/wk">5+ runs / week</option>
                  </select>
                </label>
              </div>

              <label className="wl-field">
                <span>Preferred hardware track</span>
                <div className="wl-chip-group" role="radiogroup" aria-label="Preferred hardware track">
                  {(
                    [
                      ["nrf52840", "nRF52840 (Max Battery)"],
                      ["esp32c3", "ESP32-C3 (Dev Kit)"],
                      ["unsure", "Ready-to-run Puck"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      role="radio"
                      aria-checked={preferredTarget === val}
                      className={`wl-chip ${preferredTarget === val ? "active" : ""}`}
                      onClick={() => setPreferredTarget(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </label>

              <label className="wl-field">
                <span>What would make Trace a daily staple? (optional)</span>
                <textarea
                  rows={2}
                  placeholder="e.g. Strava GPX export, Apple Health sync, waterproofing..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              <button type="submit" className="wl-submit" disabled={submitting}>
                {submitting ? "Saving your spot..." : "Join Batch 01 Waitlist"}
              </button>

              {result && (
                <div
                  className={`wl-alert ${
                    result.status === "error" ? "wl-alert-err" : "wl-alert-ok"
                  }`}
                  role="status"
                >
                  {result.message}
                </div>
              )}
            </form>
          </section>
        </section>

        <section className="wl-bento" aria-label="How Trace works">
          <article className="wl-bento-card">
            <span className="eyebrow">01 / Controls</span>
            <h3>3 Dedicated Buttons</h3>
            <p>
              Power/Wake, Start/Stop (2 short buzzes on start, 1 long on stop), and a
              60-second BLE Sync button—zero accidental multi-tap stops.
            </p>
          </article>

          <article className="wl-bento-card">
            <span className="eyebrow">02 / Reliability</span>
            <h3>ACK-Before-Delete Sync</h3>
            <p>
              12-second flash flushes protect against battery cuts, and your puck never
              erases a run until your phone verifies CRC-32.
            </p>
          </article>

          <article className="wl-bento-card">
            <span className="eyebrow">03 / Cleanup + Coach</span>
            <h3>Strava-Grade Pipeline</h3>
            <p>
              Rejects sprint-speed spikes, strips traffic-light drift, Kalman-smooths
              splits, and feeds compact JSON (never raw coordinates) to your coach.
            </p>
          </article>
        </section>
      </main>
    </div>
  );
}
