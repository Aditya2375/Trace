---
version: 1
slug: "web-src-components-waitlistpage-tsx"
primary_target: "web/src/components/WaitlistPage.tsx"
related_targets: []
---

# Surface Brief — Trace Landing & Waitlist (`/waitlist`)

- **Scope & Visitor Mode:** Public product landing and Batch 01 waitlist surface at `/waitlist` (redirected from `/` and `/home`), mode **Persuade**.
- **Audience & Job:** Phone-free runners (2–6×/week) deciding whether a screenless, 3-button, 28 g pocket GPS puck + post-run route cleanup solves their wrist-screen/phone-bulk problem and warrants reserving a Batch 01 spot or trying `/live-demo`.
- **Unresolved Decisions:** None — visual world locked by user to `model-pick` (**Ordnance Survey Contour Folio**, seed `6df9e044`).

## Direction contract

THESIS: A cartographic survey folio that proves Trace's value visually—noisy raw pocket GPS drift cleaning into one true vermilion route line while the scattered hardware assembles into a single 28 g puck.
OWN-WORLD: Uncoated survey vellum (`#F4F1E8`) framed by hairline survey grid ticks (`rgba(20, 37, 56, 0.16)`), deep survey navy ink (`#142538`), vermilion route accent (`#E0522B`), topo pine secondary (`#2D6A4F`), condensed uppercase display headlines, and tabular monospace telemetry coordinates.
STORY: Visitor lands on a sharp one-line problem statement, watches scattered Trace components assemble and spin 360° over survey contours via GSAP ScrollTrigger, reads how 1 Hz binary logging + 4-stage Kalman cleanup solve phone-free accuracy, steps through the 5-stage animated run journey, and reserves a Batch 01 spot beside the twice-daily IST Supabase waitlist count.
FIRST VIEWPORT: Top survey-margin bar (`TRACE` left, `45 × 35 MM · 28 G · 12 B/PT` center badge, `Live Route Demo` + dark navy `Batch 01` right). Below the top rule, asymmetric split: left vellum column (`46%`) holds `"RUN FREE OF THE WRIST SCREEN."`, concise lead copy, vermilion `"Reserve Batch 01"` CTA, and spec strip; right contour folio (`54%`) holds topographic elevation lines, noisy-vs-vermilion route trace, and the Trace V1 puck stage.
FORM: `model-pick` ("Ordnance Survey Contour Folio"), Candidate 1 on grounded list (selected by user from seed `6df9e044`).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
