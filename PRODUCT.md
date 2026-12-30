# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary users are phone-free everyday and endurance runners (training 2–6×/week) who want accurate distance, splits, clean route maps, and light coaching without carrying a smartphone, wearing a distracting smartwatch, or paying recurring subscriptions.

Secondary stakeholders are open-source firmware/hardware contributors (`nRF52840` / `ESP32-C3`, KiCad PCB, 3D-printed enclosure) and companion/ML contributors tuning cleanup filters and coaching prompts.

## Product Purpose
Trace is a screenless, phone-free 3-button pocket GPS running puck (`~45 × 35 × 14 mm`, `28 g`) paired with a post-run cleanup, route-mapping, and SLM/LLM coaching companion pipeline. Success for the landing page (`/waitlist`, served from `/` via redirect) is persuading runners to understand the problem Trace solves, see the hardware internals and end-to-end run workflow from start to finish, and reserve a Batch 01 waitlist spot (or inspect the live `/live-demo` route cleanup playground).

## Positioning
Unlike wrist-worn smartwatches (arm-swing GPS shadowing, screens, notifications, constant radio drain, subscriptions) or overloaded 1-button trackers, Trace keeps the pocket hardware a "dumb" offline 1 Hz binary logger (`12-byte` `GpsPoint` structs, `~42 KiB/hr` on `4 MB` flash = `~97h`) with three unmistakable physical buttons (`Power/Wake`, `Start/Stop`, `Sync`), haptic + dual-color LED feedback, and zero-loss ACK-gated BLE offload into a 4-stage Strava-style cleanup pipeline (outlier rejection `> 9.5 m/s`, stationary drift dead-zone `< 0.5 m/s`, 2D ENU Kalman smoothing, post-metrics `4 m` RDP simplification) and compact-JSON coaching.

## Operating Context
End-to-end user journey:
1. Pre-Run Sync (optional, ~10s BLE): push RTC time and A-GPS ephemeris for fast lock.
2. Pocket Lock (~5s 3D fix): long-press Power; dual-color LED pulses while acquiring satellites, turns solid with a ready buzz.
3. Run Phone-Free (`>12–15h` on `400 mAh` LiPo): press Start/Stop (2 short buzzes); BLE stays off while 12-point batches flush to flash every 12s.
4. Safe BLE Offload (60s window): back home, press Sync; companion downloads `.bin`, validates IEEE CRC-32, and sends `ACK` before flash deletes the session.
5. Clean Route & Coach: 4-stage cleanup, Haversine splits, encoded polyline/GPX/GeoJSON, and 2–3 concrete coaching adjustments.

## Capabilities and Constraints
- **Stack (`web/`):** Vite 6 + React 19 + TypeScript + Supabase (`@supabase/supabase-js`) deployed on Vercel (`web/vercel.json`).
- **Existing routes to preserve:** `/live-demo` (`Dashboard` `.bin` inspector & synthetic cleanup demo) must remain functional and accessible; `/waitlist` (and `/` redirect) is the landing & waitlist experience being redesigned.
- **Database schema change requested:** Remove `preferred_target` (referred to by owner as `preferred battery` / target column) from the Supabase `waitlist_signups` table and `web/src/lib/supabase.ts` insert payload; keep `email`, `name`, `weekly_runs`, `notes`, `source`, `created_at`.
- **Scheduled waitlist count sync:** Fetch waitlist count from Supabase (`get_waitlist_count`) twice daily at `00:00 IST` (`18:30 UTC`) and `12:00 PM IST` (`06:30 UTC`) via Vercel Cron and push/update a cached snapshot/API consumed by the landing page.
- **Animation & visual constraints:** Scroll-driven exploded-parts-to-assembled-puck + 360° rotation sequence powered by pre-rendered image frames controlled by GSAP ScrollTrigger; AI-rendered sequence frames generated as placeholder assets in-session, structured with a manifest so real CAD/Blender renders drop in cleanly.

## Brand Commitments
- **Name & Mark:** `TRACE` (`TraceLogoMark` + `TRACE • V1` hardware engraving).
- **Existing Hero Asset:** `web/public/trace-puck-cad.webp` (matte warm-titanium/stone enclosure, clear polycarbonate cutaway lid, cream ceramic GPS patch antenna, dark green PCB, LiPo cell, coin ERM motor, 3 side tactile buttons with signal-orange accent, top amber LED).
- **Honest Claims:** Zero subscriptions, open-source hardware & firmware (`nRF52840` primary, `ESP32-C3` alt), no fabricated customer testimonials, benchmarks, or shipping dates.

## Evidence on Hand
- Real C99 firmware FSM & binary logger (`firmware/`), Python 4-stage cleanup & coaching CLI (`companion/`), synthetic 3.2 km demo run (`samples/demo_run.bin`), and live TypeScript route inspector (`/live-demo` in `web/`).
- Real hardware BOM (`docs/HARDWARE_BOM.md`), PRD (`docs/PRD.md`), Architecture (`docs/ARCHITECTURE.md`), and `web/public/trace-puck-cad.webp`.
- Live Supabase project (`tdwruatdjvvuoiiscntt`, table `public.waitlist_signups`, RPC `get_waitlist_count`).

## Product Principles
1. **Explain the whole system honestly:** Move visitors from the core problem → physical anatomy → software/cleanup intelligence → end-to-end run ritual → waitlist action.
2. **Respect physical craft over hype:** Ground every section in concrete numbers (`12 B/pt`, `97h`, `45×35×14 mm`, `28 g`, `4` cleanup stages) rather than generic fitness-gadget buzzwords.
3. **Zero lost runs, zero wasted attention:** Both the hardware and the site respect user focus—clear hierarchy, accessible controls, reduced-motion fallbacks.
