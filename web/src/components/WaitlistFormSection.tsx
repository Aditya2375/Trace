import { useEffect, useState, type FormEvent } from "react";
import { ROUTE_LIVE_DEMO } from "../lib/routing";
import {
  fetchWaitlistCountSnapshot,
  isValidEmail,
  submitWaitlistSignup,
  type WaitlistCountSnapshot,
  type WaitlistResult,
} from "../lib/supabase";

interface WaitlistFormSectionProps {
  onNavigate: (path: string) => void;
  onCountUpdated?: (count: number) => void;
}

export function WaitlistFormSection({
  onNavigate,
  onCountUpdated,
}: WaitlistFormSectionProps) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [weeklyRuns, setWeeklyRuns] = useState("3-4 runs/wk");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<WaitlistResult | null>(null);
  const [snapshot, setSnapshot] = useState<WaitlistCountSnapshot | null>(null);
  const [snapshotChecked, setSnapshotChecked] = useState(false);

  useEffect(() => {
    void fetchWaitlistCountSnapshot()
      .then((snap) => {
        if (snap) {
          setSnapshot(snap);
          onCountUpdated?.(snap.count);
        }
      })
      .finally(() => {
        setSnapshotChecked(true);
      });
  }, [onCountUpdated]);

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
      setSnapshot((prev) => {
        if (!prev) return prev;
        const nextCount = prev.count + 1;
        onCountUpdated?.(nextCount);
        return { ...prev, count: nextCount };
      });
    }
  };

  return (
    <section
      className="os-waitlist-section"
      id="reserve"
      aria-labelledby="waitlist-heading"
    >
      <div className="os-waitlist-ledger">
        <div className="os-waitlist-pitch">
          <h2 id="waitlist-heading">Reserve your Batch 01 puck</h2>
          <p className="os-waitlist-lead">
            No payment today. We are finalizing nRF52840 EVT hardware and field
            testing before Batch 01 units ship—leave your email to hold a spot.
          </p>

          <div className="os-count-ledger" aria-live="polite">
            <div className="os-count-main">
              <span className="os-count-num">
                {snapshot ? snapshot.count.toLocaleString("en-US") : "—"}
              </span>
              <span className="os-count-label">
                {snapshot?.count === 1
                  ? "runner queued for Batch 01"
                  : "runners queued for Batch 01"}
              </span>
            </div>
            <div className="os-count-meta">
              <span>
                {snapshot
                  ? `Synced ${snapshot.syncedAtIst}`
                  : snapshotChecked
                    ? "Live count synced twice daily"
                    : "Checking Batch 01 ledger..."}
              </span>
              <span>
                {snapshot
                  ? `Next scheduled sync: ${snapshot.nextSyncIst}`
                  : "Syncs at 12:00 AM & 12:00 PM IST"}
              </span>
            </div>
          </div>

          <ul className="os-commit-list">
            <li>Open-source firmware &amp; KiCad hardware schematics</li>
            <li>Zero recurring subscriptions to sync or export GPX/GeoJSON</li>
            <li>Apple HealthKit &amp; Android Health Connect support planned</li>
          </ul>
        </div>

        <form className="os-waitlist-form" onSubmit={handleSubmit} noValidate>
          <label className="os-field">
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
              aria-describedby={hasEmailError ? "os-email-error" : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (result?.status === "error") setResult(null);
              }}
            />
            {hasEmailError && (
              <span id="os-email-error" className="os-field-error" role="alert">
                {result.message}
              </span>
            )}
          </label>

          <div className="os-field-row">
            <label className="os-field">
              <span>Name (optional)</span>
              <input
                type="text"
                autoComplete="name"
                placeholder="Alex"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="os-field">
              <span>Weekly runs</span>
              <div className="os-select-wrap">
                <select
                  value={weeklyRuns}
                  onChange={(e) => setWeeklyRuns(e.target.value)}
                >
                  <option value="1-2 runs/wk">1–2 runs / week</option>
                  <option value="3-4 runs/wk">3–4 runs / week</option>
                  <option value="5+ runs/wk">5+ runs / week</option>
                </select>
                <svg
                  className="os-select-chevron"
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

          <label className="os-field">
            <span>What would make Trace your daily puck? (optional)</span>
            <textarea
              rows={3}
              placeholder="e.g. magnetic charging dock, key-ring loop, interval split chimes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <button type="submit" className="os-submit-btn" disabled={submitting}>
            {submitting ? "Saving your spot..." : "Reserve Batch 01"}
          </button>

          {result && result.status !== "error" && (
            <div
              className={`os-alert ${
                result.status === "duplicate" ? "is-dup" : "is-ok"
              }`}
              role="status"
            >
              <p>{result.message}</p>
              <a
                href={ROUTE_LIVE_DEMO}
                className="os-alert-link"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(ROUTE_LIVE_DEMO);
                }}
              >
                Explore the live route cleanup demo →
              </a>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
