import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, useState } from "react";
import { PUCK_SEQUENCE_MANIFEST } from "../lib/frameManifest";

gsap.registerPlugin(ScrollTrigger);

interface AssemblyMilestone {
  label: string;
  spec: string;
  minProgress: number;
  maxProgress: number;
  jumpProgress: number;
}

const MILESTONES: AssemblyMilestone[] = [
  {
    label: "Scattered Subsystems",
    spec: "6 modules · NEO-M8N patch, nRF52840 PCB, 400 mAh LiPo, ERM motor, clear lid, 3 buttons",
    minProgress: 0,
    maxProgress: 0.28,
    jumpProgress: 0,
  },
  {
    label: "Orthographic Assembly",
    spec: "Converging into 45 × 35 × 14 mm · 28 g IP67 pocket enclosure",
    minProgress: 0.28,
    maxProgress: 0.52,
    jumpProgress: 0.49,
  },
  {
    label: "360° Hardware Inspection",
    spec: "3 tactile side buttons · USB-C charge · clear polycarbonate GPS window",
    minProgress: 0.52,
    maxProgress: 1.01,
    jumpProgress: 0.78,
  },
];

const PART_CALLOUTS = [
  { code: "01", name: "Clear Polycarbonate Lid", detail: "RF-transparent cutaway" },
  { code: "02", name: "Ceramic GPS Patch", detail: "18×18 mm · 1 Hz lock" },
  { code: "03", name: "nRF52840 + 4 MB Flash", detail: "97h binary storage" },
  { code: "04", name: "400 mAh LiPo + ERM", detail: "15h logging · haptic buzz" },
];

export function PuckSequenceStage() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const pinRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<Array<HTMLImageElement | null>>(
    Array.from({ length: PUCK_SEQUENCE_MANIFEST.totalFrames }, () => null)
  );
  const progressRef = useRef<{ value: number }>({ value: 0 });
  const scrollTriggerRef = useRef<ScrollTrigger | null>(null);

  const [progress, setProgress] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  const drawFrame = (normProgress: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const total = PUCK_SEQUENCE_MANIFEST.totalFrames;
    const targetIdx = Math.max(0, Math.min(total - 1, Math.round(normProgress * (total - 1))));

    // Pick target frame if loaded, otherwise nearest loaded frame so canvas never blanks
    let img = imagesRef.current[targetIdx];
    if (!img || !img.complete || img.naturalWidth === 0) {
      for (let offset = 1; offset < total; offset++) {
        const up = imagesRef.current[targetIdx + offset];
        if (up && up.complete && up.naturalWidth > 0) {
          img = up;
          break;
        }
        const down = imagesRef.current[targetIdx - offset];
        if (down && down.complete && down.naturalWidth > 0) {
          img = down;
          break;
        }
      }
    }

    if (!img || !img.complete || img.naturalWidth === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || PUCK_SEQUENCE_MANIFEST.width));
    const cssH = Math.max(240, Math.round(rect.height || PUCK_SEQUENCE_MANIFEST.height));

    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Contain-fit inside stage canvas
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = cssW / cssH;
    let drawW = cssW;
    let drawH = cssH;
    if (imgRatio > boxRatio) {
      drawH = cssW / imgRatio;
    } else {
      drawW = cssH * imgRatio;
    }
    const dx = (cssW - drawW) / 2;
    const dy = (cssH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  };

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onMqChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onMqChange);

    let cancelled = false;
    const total = PUCK_SEQUENCE_MANIFEST.totalFrames;

    // Load keyframe stride first for immediate first paint, then fill remaining frames
    const loadOrder: number[] = [];
    for (let i = 0; i < total; i += 6) loadOrder.push(i);
    for (let i = 0; i < total; i++) {
      if (i % 6 !== 0) loadOrder.push(i);
    }

    const loadIndex = (idx: number) => {
      const img = new Image();
      img.decoding = "async";
      img.src = PUCK_SEQUENCE_MANIFEST.getFrameUrl(idx);
      img.onload = () => {
        if (cancelled) return;
        imagesRef.current[idx] = img;
        setLoadedCount((c) => c + 1);
        if (idx === 0 || Math.abs(progressRef.current.value * (total - 1) - idx) < 4) {
          drawFrame(progressRef.current.value);
        }
      };
    };

    // Load keyframes right away, stagger backfill cleanly
    const keyframes = loadOrder.slice(0, 12);
    const backfill = loadOrder.slice(12);
    keyframes.forEach(loadIndex);

    const timer = window.setTimeout(() => {
      if (!cancelled) {
        backfill.forEach(loadIndex);
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      mq.removeEventListener("change", onMqChange);
    };
  }, []);

  useEffect(() => {
    const onResize = () => drawFrame(progressRef.current.value);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      progressRef.current.value = 0.49;
      setProgress(0.49);
      drawFrame(0.49);
      return;
    }

    const ctx = gsap.context(() => {
      const st = ScrollTrigger.create({
        trigger: sectionRef.current,
        start: "top top",
        end: "+=115%",
        pin: pinRef.current,
        scrub: 0.3,
        anticipatePin: 1,
        onUpdate: (self) => {
          progressRef.current.value = self.progress;
          setProgress(self.progress);
          drawFrame(self.progress);
        },
      });
      scrollTriggerRef.current = st;
    }, sectionRef);

    return () => {
      scrollTriggerRef.current = null;
      ctx.revert();
    };
  }, [reducedMotion]);

  const activeMilestone =
    MILESTONES.find((m) => progress >= m.minProgress && progress < m.maxProgress) ??
    MILESTONES[MILESTONES.length - 1];

  const handleManualScrub = (nextProgress: number) => {
    const clamped = Math.max(0, Math.min(1, nextProgress));
    progressRef.current.value = clamped;
    setProgress(clamped);
    drawFrame(clamped);

    const st = scrollTriggerRef.current;
    if (st && !reducedMotion) {
      const targetScroll = st.start + (st.end - st.start) * clamped;
      window.scrollTo({ top: targetScroll, behavior: "smooth" });
    }
  };

  const currentFrameNumber =
    Math.round(progress * (PUCK_SEQUENCE_MANIFEST.totalFrames - 1)) + 1;
  const yawAngle =
    progress < 0.5
      ? 0
      : Math.round(((progress - 0.5) / 0.5) * 360);

  return (
    <section
      ref={sectionRef}
      className="os-sequence-section"
      id="anatomy"
      aria-labelledby="anatomy-heading"
    >
      <div ref={pinRef} className="os-sequence-pin">
        <div className="os-sequence-head">
          <div>
            <h2 id="anatomy-heading">Six modules. Zero screens. Assembled in your pocket.</h2>
            <p className="os-sequence-sub">
              Scroll to converge the exploded Trace V1 hardware into one sealed 28 g puck,
              then rotate 360° across the three physical buttons and clear GPS window.
            </p>
          </div>

          <div className="os-sequence-telemetry" aria-live="polite">
            <span className="os-mono-pill">
              FRAME {String(currentFrameNumber).padStart(2, "0")}/
              {PUCK_SEQUENCE_MANIFEST.totalFrames}
            </span>
            <span className="os-mono-pill">
              {progress < 0.5
                ? `ASSEMBLE ${Math.round((progress / 0.5) * 100)}%`
                : `ORBIT ${yawAngle}°`}
            </span>
          </div>
        </div>

        <div className="os-sequence-stage">
          <div className="os-canvas-frame">
            <canvas
              ref={canvasRef}
              className="os-sequence-canvas"
              aria-label="Interactive pre-rendered hardware sequence of the Trace V1 GPS puck assembling from scattered internal parts and rotating 360 degrees"
            />
            {loadedCount === 0 && (
              <img
                src={PUCK_SEQUENCE_MANIFEST.fallbackImage}
                alt="Trace V1 pocket GPS puck cutaway render"
                className="os-sequence-fallback"
              />
            )}

            <div className="os-stage-phase-bar">
              <strong>{activeMilestone.label}</strong>
              <span>{activeMilestone.spec}</span>
            </div>
          </div>

          <aside className="os-parts-ledger" aria-label="Hardware internals and sequence controls">
            <div className="os-phase-tabs" role="group" aria-label="Sequence phase jump">
              {MILESTONES.map((m) => {
                const isActive = activeMilestone.label === m.label;
                return (
                  <button
                    key={m.label}
                    type="button"
                    className={`os-phase-tab ${isActive ? "is-active" : ""}`}
                    onClick={() => handleManualScrub(m.jumpProgress)}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <label className="os-scrub-control">
              <span>Scrub Assembly &amp; 360° Orbit</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(progress * 100)}
                onChange={(e) => handleManualScrub(Number(e.target.value) / 100)}
              />
            </label>

            <ol className="os-callout-list">
              {PART_CALLOUTS.map((part) => (
                <li key={part.code} className="os-callout-item">
                  <span className="os-callout-code">{part.code}</span>
                  <div>
                    <div className="os-callout-name">{part.name}</div>
                    <div className="os-callout-detail">{part.detail}</div>
                  </div>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </div>
    </section>
  );
}
