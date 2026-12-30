---
name: Trace — Ordnance Survey Contour Folio
description: Uncoated survey vellum, deep navy typography, vermilion route lines, and precision hardware telemetry for the Trace pocket GPS puck.
colors:
  vellum: "#f4f1e8"
  vellum-deep: "#ece7da"
  sheet: "#faf8f2"
  navy: "#142538"
  navy-hover: "#1d354f"
  slate: "#3a4a5c"
  muted: "#4b5c6e"
  vermilion: "#e0522b"
  vermilion-btn: "#c8421e"
  vermilion-btn-hover: "#b23716"
  pine: "#2d6a4f"
  rule: "rgba(20, 37, 56, 0.16)"
  rule-strong: "rgba(20, 37, 56, 0.28)"
typography:
  display:
    fontFamily: "Public Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "clamp(2.5rem, 4.3vw, 3.625rem)"
    fontWeight: 700
    lineHeight: 0.96
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Public Sans, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 500
    lineHeight: 1.55
    letterSpacing: "normal"
  mono:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.78rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.04em"
rounded:
  xs: "3px"
  sm: "4px"
  md: "6px"
  lg: "12px"
  xl: "14px"
spacing:
  xs: "0.45rem"
  sm: "0.85rem"
  md: "1.25rem"
  lg: "2.25rem"
  xl: "4.25rem"
components:
  button-primary:
    backgroundColor: "{colors.vermilion-btn}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.xs}"
    padding: "0.82rem 1.55rem"
  button-primary-hover:
    backgroundColor: "{colors.vermilion-btn-hover}"
  button-nav:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.xs}"
    padding: "0.55rem 1.25rem"
---

## Overview

Trace's public landing and waitlist surface (`/waitlist`) uses an **Ordnance Survey Contour Folio** visual system: uncoated survey vellum paired with deep navy ink, crisp 1 px grid hairlines, vermilion route accents, and hardware-grounded typography.

## Colors

- **Ground & Paper Surfaces:** `--os-vellum` (`#f4f1e8`) with subtle tiled paper texture (`web/public/plates/vellum-texture.png`), `--os-vellum-deep` (`#ece7da`) for recessed contour bays, and `--os-sheet` (`#faf8f2`) for elevated folio sheets.
- **Ink:** `--os-navy` (`#142538`) for headlines and primary text; `--os-slate` (`#3a4a5c`) and `--os-muted` (`#4b5c6e`) for supporting copy and coordinates.
- **Accents:** `--os-vermilion` (`#e0522b`) for clean survey route paths and active markers; `--os-vermilion-btn` (`#c8421e`) for filled primary buttons to maintain >= 4.5:1 contrast with `#faf8f2` text; `--os-pine` (`#2d6a4f`) for firmware/pipeline telemetry tags.

## Typography

- **Display & UI Sans:** `Public Sans` (weights 400–800). Hero `h1` targets `58px` (`capHeight` ~42.5 px) uppercase at `0.96` line height.
- **Telemetry & Coordinates:** `IBM Plex Mono` with `font-variant-numeric: tabular-nums` reserved strictly for measurements, frame indices, hardware timings, and synced Batch 01 counts.

## Layout

- **Survey Frame:** Full-width `1344px` max container divided by `1px solid var(--os-rule-strong)` horizontal and vertical rules across 5 acts: Hero Folio → Pinned GSAP ScrollTrigger Hardware Sequence → Hardware vs. Cleanup Split → 5-Step Journey Grid → Batch 01 Waitlist Ledger.
- **Responsive:** Asymmetric splits collapse cleanly to single-column stacks below `920px`; the 5-step journey grid steps down `5 → 2 → 1` columns.

## Elevation & Depth

- Depth is declared strictly through tonal paper shifts (`#f4f1e8` → `#ece7da` → `#faf8f2`) and crisp `1px` borders (`--os-rule` / `--os-rule-strong`) with zero soft drop shadows or glass blur.

## Shapes

- Controls use crisp `3px–4px` survey corners (`--os-hero-btn`, `--os-nav-cta`, `--os-submit-btn`); large folio containers use `10px–14px` corners.

## Components

- `PuckSequenceStage`: Pinned GSAP ScrollTrigger canvas scrubbing 72 pre-rendered WebP frames (`01–36` scattered assembly → `37–72` 360° orbit) with manual scrub slider, phase jump tabs, and `prefers-reduced-motion` fallback.
- `SolutionBreakdown`: Interactive 3-button hardware state inspector (`Power/Wake`, `Start/Stop`, `Sync`) beside a 4-stage post-run GPS cleanup diagram linking to `/live-demo`.
- `JourneySequenceCards`: 5 chronological step cards with scroll-linked active state and GPU-composited `scaleX` progress meter.
- `WaitlistFormSection`: Reservation form paired with twice-daily (`00:00` & `12:00 PM IST`) synced Supabase interest count.

## Do's and Don'ts

- **Do:** Keep `Public Sans` bold uppercase for major claims and reserve `IBM Plex Mono` for real hardware/GPS numbers.
- **Do:** Preserve `opacity: 1` defaults on scroll-animated cards and `prefers-reduced-motion` fallbacks.
- **Don't:** Add kickers/eyebrows above headings, drop shadows on cards, or emojis in place of stroke icons.
