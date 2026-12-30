import { ROUTE_LIVE_DEMO, ROUTE_WAITLIST } from "../lib/routing";
import { TraceLogoMark } from "./TraceLogoMark";

interface NotFoundPageProps {
  pathname: string;
  onNavigate: (path: string) => void;
}

export function NotFoundPage({ pathname, onNavigate }: NotFoundPageProps) {
  return (
    <div className="wl-shell nf-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="wl-nav">
        <a
          href={ROUTE_WAITLIST}
          className="wl-brand"
          onClick={(e) => {
            e.preventDefault();
            onNavigate(ROUTE_WAITLIST);
          }}
        >
          <TraceLogoMark />
          <span>TRACE</span>
        </a>

        <nav className="wl-nav-right" aria-label="Primary">
          <a
            href={ROUTE_LIVE_DEMO}
            className="wl-nav-link"
            onClick={(e) => {
              e.preventDefault();
              onNavigate(ROUTE_LIVE_DEMO);
            }}
          >
            Live Route Demo
          </a>
          <a
            href={`${ROUTE_WAITLIST}#reserve`}
            className="wl-nav-cta"
            onClick={(e) => {
              e.preventDefault();
              onNavigate(`${ROUTE_WAITLIST}#reserve`);
            }}
          >
            Batch 01
          </a>
        </nav>
      </header>

      <main className="wl-main nf-main" id="main-content">
        <section className="nf-grid" aria-labelledby="not-found-heading">
          <div className="nf-copy">
            <div className="nf-status-pill">
              <span className="nf-led" aria-hidden="true" />
              <span>SIGNAL LOST · HTTP 404</span>
            </div>

            <h1 id="not-found-heading">
              Off the <em>trace.</em>
            </h1>

            <p className="wl-lead">
              No GPS lock at this coordinate. The page you tried to open does not
              exist on this device, or the link has moved.
            </p>

            <div className="nf-path-box" aria-label="Requested path">
              <span className="nf-path-label">ROUTE</span>
              <code className="nf-path-value">{pathname}</code>
            </div>

            <div className="nf-actions">
              <a
                href={ROUTE_WAITLIST}
                className="wl-hero-btn"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(ROUTE_WAITLIST);
                }}
              >
                Go to Waitlist
              </a>
              <a
                href={ROUTE_LIVE_DEMO}
                className="nf-secondary-btn"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(ROUTE_LIVE_DEMO);
                }}
              >
                Open Live Route Demo
              </a>
            </div>
          </div>

          <figure className="wl-cad-frame nf-visual-card" aria-hidden="true">
            <div className="nf-radar">
              <svg viewBox="0 0 360 280" fill="none" className="nf-track-svg">
                <g stroke="rgba(255,255,255,0.06)" strokeWidth="1">
                  <line x1="0" y1="70" x2="360" y2="70" />
                  <line x1="0" y1="140" x2="360" y2="140" />
                  <line x1="0" y1="210" x2="360" y2="210" />
                  <line x1="90" y1="0" x2="90" y2="280" />
                  <line x1="180" y1="0" x2="180" y2="280" />
                  <line x1="270" y1="0" x2="270" y2="280" />
                </g>

                <path
                  d="M36 226 C72 214, 88 170, 126 164 C162 158, 178 192, 212 162"
                  stroke="#F26422"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <path
                  d="M212 162 C240 138, 256 96, 294 82"
                  stroke="#F26422"
                  strokeOpacity="0.45"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray="7 9"
                />

                <circle cx="36" cy="226" r="6" fill="#F26422" />
                <circle cx="212" cy="162" r="5" fill="#F3F1EC" />
                <circle
                  cx="294"
                  cy="82"
                  r="18"
                  stroke="#F26422"
                  strokeOpacity="0.32"
                  strokeWidth="2"
                />
                <circle
                  cx="294"
                  cy="82"
                  r="7"
                  fill="#111317"
                  stroke="#F26422"
                  strokeWidth="3"
                />
                <text
                  x="275"
                  y="54"
                  fill="#FF9462"
                  fontFamily="IBM Plex Mono, monospace"
                  fontSize="13"
                  fontWeight="600"
                >
                  404?
                </text>
              </svg>
            </div>
            <figcaption className="wl-cad-caption">
              <span>WAYPOINT · NOT FOUND</span>
              <span>/WAITLIST · /LIVE-DEMO</span>
            </figcaption>
          </figure>
        </section>
      </main>

      <footer className="wl-footer">
        <span>Open-source hardware &amp; firmware · Zero subscriptions</span>
        <div className="wl-footer-links">
          <a
            href={ROUTE_WAITLIST}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(ROUTE_WAITLIST);
            }}
          >
            Waitlist
          </a>
          <a
            href={ROUTE_LIVE_DEMO}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(ROUTE_LIVE_DEMO);
            }}
          >
            Live Route Demo
          </a>
          <a href="https://github.com/sk-shiven/Trace" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
