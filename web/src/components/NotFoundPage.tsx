import { ROUTE_LIVE_DEMO, ROUTE_WAITLIST } from "../lib/routing";
import { TraceLogoMark } from "./TraceLogoMark";

interface NotFoundPageProps {
  pathname: string;
  onNavigate: (path: string) => void;
}

export function NotFoundPage({ pathname, onNavigate }: NotFoundPageProps) {
  return (
    <div className="os-shell nf-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="os-nav">
        <a
          href={ROUTE_WAITLIST}
          className="os-brand"
          onClick={(e) => {
            e.preventDefault();
            onNavigate(ROUTE_WAITLIST);
          }}
        >
          <TraceLogoMark size={28} />
          <span>TRACE</span>
        </a>

        <div className="os-grid-badge">
          <span>HTTP 404</span>
          <span aria-hidden="true">·</span>
          <span>SIGNAL LOST</span>
        </div>

        <nav className="os-nav-right" aria-label="Primary">
          <a
            href={ROUTE_LIVE_DEMO}
            className="os-nav-link"
            onClick={(e) => {
              e.preventDefault();
              onNavigate(ROUTE_LIVE_DEMO);
            }}
          >
            Live Route Demo
          </a>
          <a
            href={`${ROUTE_WAITLIST}#reserve`}
            className="os-nav-cta"
            onClick={(e) => {
              e.preventDefault();
              onNavigate(`${ROUTE_WAITLIST}#reserve`);
            }}
          >
            Batch 01
          </a>
        </nav>
      </header>

      <main className="os-main nf-main" id="main-content">
        <section className="nf-grid" aria-labelledby="not-found-heading">
          <div className="nf-copy">
            <h1 id="not-found-heading">Off the trace.</h1>

            <p className="os-hero-lead">
              No GPS lock at this coordinate. The page you tried to open does not
              exist on this device, or the link has moved.
            </p>

            <div className="nf-path-box" aria-label="Requested path">
              <span className="nf-path-label">ROUTE</span>
              <code>{pathname}</code>
            </div>

            <div className="nf-actions">
              <a
                href={ROUTE_WAITLIST}
                className="os-hero-btn"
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

          <figure className="nf-visual-card" aria-hidden="true">
            <div className="nf-radar">
              <svg viewBox="0 0 360 280" fill="none" className="nf-track-svg">
                <g stroke="rgba(20,37,56,0.1)" strokeWidth="1">
                  <line x1="0" y1="70" x2="360" y2="70" />
                  <line x1="0" y1="140" x2="360" y2="140" />
                  <line x1="0" y1="210" x2="360" y2="210" />
                  <line x1="90" y1="0" x2="90" y2="280" />
                  <line x1="180" y1="0" x2="180" y2="280" />
                  <line x1="270" y1="0" x2="270" y2="280" />
                </g>

                <path
                  d="M36 226 C72 214, 88 170, 126 164 C162 158, 178 192, 212 162"
                  stroke="#E0522B"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <path
                  d="M212 162 C240 138, 256 96, 294 82"
                  stroke="#142538"
                  strokeOpacity="0.45"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray="7 9"
                />

                <circle cx="36" cy="226" r="6" fill="#E0522B" />
                <circle cx="212" cy="162" r="5" fill="#142538" />
                <circle
                  cx="294"
                  cy="82"
                  r="18"
                  stroke="#E0522B"
                  strokeOpacity="0.32"
                  strokeWidth="2"
                />
                <circle
                  cx="294"
                  cy="82"
                  r="7"
                  fill="#F4F1E8"
                  stroke="#E0522B"
                  strokeWidth="3"
                />
                <text
                  x="275"
                  y="54"
                  fill="#142538"
                  fontFamily="IBM Plex Mono, monospace"
                  fontSize="13"
                  fontWeight="600"
                >
                  404?
                </text>
              </svg>
            </div>
            <figcaption className="nf-caption">
              <span>WAYPOINT · NOT FOUND</span>
              <span>/WAITLIST · /LIVE-DEMO</span>
            </figcaption>
          </figure>
        </section>
      </main>

      <footer className="os-footer">
        <span>Open-source hardware &amp; C99 firmware · Zero subscriptions</span>
        <div className="os-footer-links">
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
