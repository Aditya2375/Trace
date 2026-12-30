import { useState } from "react";
import { ROUTE_LIVE_DEMO, ROUTE_WAITLIST } from "../lib/routing";
import { JourneySequenceCards } from "./JourneySequenceCards";
import { PuckSequenceStage } from "./PuckSequenceStage";
import { SolutionBreakdown } from "./SolutionBreakdown";
import { TraceLogoMark } from "./TraceLogoMark";
import { WaitlistFormSection } from "./WaitlistFormSection";

interface WaitlistPageProps {
  onNavigate: (path: string) => void;
}

export function WaitlistPage({ onNavigate }: WaitlistPageProps) {
  const [waitlistCount, setWaitlistCount] = useState<number | null>(null);

  return (
    <div className="os-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="os-nav">
        <a
          href={ROUTE_WAITLIST}
          aria-current="page"
          className="os-brand"
          onClick={(e) => {
            e.preventDefault();
            onNavigate(ROUTE_WAITLIST);
          }}
        >
          <TraceLogoMark size={28} />
          <span>TRACE</span>
        </a>

        <div className="os-grid-badge" aria-label="Hardware dimensions and logging rate">
          <span>45 × 35 × 14 MM</span>
          <span aria-hidden="true">·</span>
          <span>28 G</span>
          <span aria-hidden="true">·</span>
          <span>12 B/PT</span>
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
          <a href="#reserve" className="os-nav-cta">
            Batch 01
          </a>
        </nav>
      </header>

      <main className="os-main" id="main-content">
        <section className="os-hero" aria-labelledby="hero-heading">
          <div className="os-hero-copy">
            <h1 id="hero-heading">
              Run free of the wrist screen.
            </h1>

            <p className="os-hero-lead">
              A 28 g screenless GPS puck built for your running shorts—ditch phone
              bulk, mid-run alerts, and subscription locks, then clean noisy drift
              into an honest route afterward.
            </p>

            <div className="os-hero-actions">
              <a href="#reserve" className="os-hero-btn">
                Reserve Batch 01
              </a>
              <span className="os-hero-specs">
                {waitlistCount !== null
                  ? `${waitlistCount} queued · 15h LiPo · 97h Flash`
                  : "28g · 15h LiPo · 97h Flash"}
              </span>
            </div>
          </div>

          <figure className="os-hero-folio">
            <img
              src="/plates/contour-map.png"
              alt=""
              className="os-contour-plate"
              width={1600}
              height={1156}
              fetchPriority="high"
              decoding="async"
            />
            <img
              src="/plates/puck-object.png"
              alt="Isometric cutaway view of the Trace V1 pocket GPS puck showing its clear polycarbonate lid, ceramic patch antenna, PCB, coin vibration motor, and 3 side buttons"
              className="os-puck-plate"
              width={1280}
              height={720}
              fetchPriority="high"
              decoding="async"
            />
          </figure>
        </section>

        <PuckSequenceStage />
        <SolutionBreakdown onNavigate={onNavigate} />
        <JourneySequenceCards />
        <WaitlistFormSection
          onNavigate={onNavigate}
          onCountUpdated={setWaitlistCount}
        />
      </main>

      <footer className="os-footer">
        <span>Open-source hardware &amp; C99 firmware · Zero subscriptions</span>
        <div className="os-footer-links">
          <a href="#anatomy">Hardware</a>
          <a href="#how-it-works">Cleanup</a>
          <a
            href={ROUTE_LIVE_DEMO}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(ROUTE_LIVE_DEMO);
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
