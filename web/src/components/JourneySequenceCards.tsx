import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, useState } from "react";

gsap.registerPlugin(ScrollTrigger);

interface JourneyStep {
  num: string;
  phase: string;
  timing: string;
  signal: string;
  detail: string;
}

const RUNNER_JOURNEY: JourneyStep[] = [
  {
    num: "01",
    phase: "Pre-Run Sync",
    timing: "~10 s · BLE",
    signal: "CMD_SET_TIME · A-GPS",
    detail:
      "Optional short tap on Sync before lacing up pushes fresh satellite ephemeris so outdoor fix drops under 8 seconds.",
  },
  {
    num: "02",
    phase: "Pocket Lock",
    timing: "~5 s · 3D Fix",
    signal: "LED PULSE → SOLID",
    detail:
      "Long-press Power. The dual-color LED pulses while acquiring satellites, then turns solid with one ready buzz.",
  },
  {
    num: "03",
    phase: "Run Phone-Free",
    timing: "15 h LiPo",
    signal: "2 SHORT BUZZES · BLE OFF",
    detail:
      "Press Start/Stop and slip the 28 g puck into your shorts. Radio stays off while 12-byte points flush every 12 s.",
  },
  {
    num: "04",
    phase: "Safe BLE Offload",
    timing: "60 s Window",
    signal: "IEEE CRC-32 · ACK",
    detail:
      "Back home, press Sync. Your .bin run transfers in seconds and never deletes from flash until checksum ACK succeeds.",
  },
  {
    num: "05",
    phase: "Clean Route & Coach",
    timing: "Post-Run",
    signal: "KALMAN · < 600 TOKENS",
    detail:
      "Spikes and stoplight drift are stripped, splits are calculated in meters, and 2–3 concrete coaching cues appear.",
  },
];

export function JourneySequenceCards() {
  const containerRef = useRef<HTMLElement | null>(null);
  const cardsRef = useRef<Array<HTMLLIElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(2);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      const cards = cardsRef.current.filter(Boolean) as HTMLLIElement[];
      if (cards.length === 0) return;

      gsap.fromTo(
        cards,
        { y: 18 },
        {
          y: 0,
          duration: 0.5,
          stagger: 0.08,
          ease: "power3.out",
          scrollTrigger: {
            trigger: containerRef.current,
            start: "top 82%",
            once: true,
          },
        }
      );

      cards.forEach((card, idx) => {
        ScrollTrigger.create({
          trigger: card,
          start: "top 68%",
          end: "bottom 42%",
          onEnter: () => setActiveIndex(idx),
          onEnterBack: () => setActiveIndex(idx),
        });
      });
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      ref={containerRef}
      className="os-journey-section"
      id="journey"
      aria-labelledby="journey-heading"
    >
      <div className="os-journey-head">
        <div>
          <h2 id="journey-heading">Start to finish, every run in five steps</h2>
          <p className="os-journey-sub">
            Click or scroll through the complete field ritual—from pre-run satellite
            assist to verified offload and post-run splits.
          </p>
        </div>

        <div className="os-journey-meter" aria-hidden="true">
          <span>STEP {RUNNER_JOURNEY[activeIndex].num} / 05</span>
          <div className="os-meter-track">
            <div
              className="os-meter-fill"
              style={{
                transform: `scaleX(${(activeIndex + 1) / RUNNER_JOURNEY.length})`,
              }}
            />
          </div>
        </div>
      </div>

      <ol className="os-journey-grid">
        {RUNNER_JOURNEY.map((step, idx) => {
          const isActive = idx === activeIndex;
          return (
            <li
              key={step.num}
              ref={(el) => {
                cardsRef.current[idx] = el;
              }}
              className={`os-journey-card ${isActive ? "is-active" : ""}`}
            >
              <button
                type="button"
                className="os-journey-card-btn"
                aria-pressed={isActive}
                onClick={() => setActiveIndex(idx)}
              >
                <div className="os-card-top">
                  <span className="os-step-num">{step.num}</span>
                  <span className="os-step-timing">{step.timing}</span>
                </div>
                <h3>{step.phase}</h3>
                <p>{step.detail}</p>
                <div className="os-card-signal">{step.signal}</div>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
