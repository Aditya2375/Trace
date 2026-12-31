"""SLM/LLM coaching payload builder, prompt formatter, and deterministic fallback."""

from __future__ import annotations

import json
from typing import Callable, List, Optional, Sequence

from .models import CoachAdvice, CoachPayload, RunHistoryEntry, RunMetrics


def format_pace(sec_per_km: float) -> str:
    """Format seconds/km as `M:SS/km`."""
    if sec_per_km <= 0:
        return "0:00/km"
    mins = int(sec_per_km // 60)
    secs = int(round(sec_per_km % 60))
    if secs == 60:
        mins += 1
        secs = 0
    return f"{mins}:{secs:02d}/km"


def build_coach_payload(
    current: RunMetrics, history: Sequence[RunHistoryEntry] = ()
) -> CoachPayload:
    """Build compact structured run JSON comparing current run to recent history."""
    dist_km = round(current.total_distance_m / 1000.0, 2)
    weekly_7d_km = round(
        dist_km + sum(h.distance_km for h in history if h.days_ago <= 7), 2
    )
    runs_28d = [h for h in history if h.days_ago <= 28]
    rolling_28d_weekly_km = round(
        (dist_km + sum(h.distance_km for h in runs_28d)) / 4.0, 2
    )

    recent_paces = [h.avg_pace_s_per_km for h in history if h.avg_pace_s_per_km > 0]
    recent_avg_pace = (
        round(sum(recent_paces) / len(recent_paces), 1)
        if recent_paces
        else round(current.moving_pace_s_per_km, 1)
    )
    hard_days = [h.days_ago for h in history if h.is_hard_effort]
    days_since_hard = min(hard_days) if hard_days else None

    return CoachPayload(
        current_run={
            "distance_km": dist_km,
            "moving_time_s": round(current.moving_time_s, 1),
            "elapsed_time_s": round(current.elapsed_time_s, 1),
            "moving_pace_s_per_km": round(current.moving_pace_s_per_km, 1),
            "moving_pace_display": format_pace(current.moving_pace_s_per_km),
            "final_km_pace_fade_s": round(current.final_km_pace_fade_s, 1),
            "split_paces_s_per_km": [s.pace_s_per_km for s in current.splits],
        },
        history_summary={
            "rolling_7d_distance_km": weekly_7d_km,
            "rolling_28d_avg_weekly_km": rolling_28d_weekly_km,
            "recent_avg_pace_s_per_km": recent_avg_pace,
            "pace_delta_vs_recent_s_per_km": round(
                current.moving_pace_s_per_km - recent_avg_pace, 1
            ),
            "days_since_last_hard_effort": days_since_hard,
            "recent_run_count": len(history),
        },
    )


def build_coaching_prompt(payload: CoachPayload) -> str:
    """Create a token-efficient prompt for an SLM or LLM coach."""
    return (
        "You are Trace Coach, a concise running coach. Given only this deterministic "
        "run-history JSON, return JSON with keys `summary` (1 sentence) and "
        "`adjustments` (array of 2 to 3 objects with `phase` in [pre, mid, post] and "
        "`action` under 25 words).\n\n"
        f"METRICS_JSON:\n{json.dumps(payload.to_dict(), indent=2)}"
    )


def generate_local_coaching(payload: CoachPayload) -> CoachAdvice:
    """Deterministic local rule engine (works completely offline without an LLM)."""
    cur = payload.current_run
    hist = payload.history_summary
    adjustments: List[dict] = []

    fade = float(cur.get("final_km_pace_fade_s", 0.0))
    pace_delta = float(hist.get("pace_delta_vs_recent_s_per_km", 0.0))
    wk7 = float(hist.get("rolling_7d_distance_km", 0.0))
    wk28 = float(hist.get("rolling_28d_avg_weekly_km", 0.0))
    days_hard = hist.get("days_since_last_hard_effort")

    # 1. Pacing / mid-run guidance
    if fade > 12.0:
        adjustments.append(
            {
                "phase": "mid",
                "action": (
                    f"Final km faded by {fade:.0f}s/km; open the first 2 km "
                    "10s/km easier next run to finish strong."
                ),
            }
        )
    elif fade < -5.0:
        adjustments.append(
            {
                "phase": "mid",
                "action": (
                    f"Strong {abs(fade):.0f}s/km negative split; maintain this "
                    "controlled first-half pacing on tempo efforts."
                ),
            }
        )
    else:
        adjustments.append(
            {
                "phase": "mid",
                "action": "Splits stayed steady; hold even cadence over the middle kilometers.",
            }
        )

    # 2. Load progression / pre-run guidance
    if wk28 > 0 and wk7 > wk28 * 1.25:
        adjustments.append(
            {
                "phase": "pre",
                "action": (
                    f"7-day volume ({wk7:.1f} km) is >25% above your 4-week average "
                    f"({wk28:.1f} km); swap the next run for an easy 30-min shakeout."
                ),
            }
        )
    elif days_hard is not None and days_hard <= 1 and pace_delta < -10.0:
        adjustments.append(
            {
                "phase": "pre",
                "action": (
                    "Back-to-back fast efforts detected; keep tomorrow strictly "
                    "easy recovery pace."
                ),
            }
        )
    else:
        adjustments.append(
            {
                "phase": "pre",
                "action": (
                    "Training load is well-balanced; schedule 4-6 short 15s strides "
                    "after your next easy run."
                ),
            }
        )

    # 3. Post-run recovery guidance
    dist_km = float(cur.get("distance_km", 0.0))
    if dist_km >= 10.0 or fade > 15.0:
        adjustments.append(
            {
                "phase": "post",
                "action": "Prioritize 500 ml electrolytes and 20-30 g protein within 45 minutes.",
            }
        )
    else:
        adjustments.append(
            {
                "phase": "post",
                "action": "Do 5 minutes of calf/hip-flexor mobility and note perceived effort.",
            }
        )

    summary = (
        f"Logged {dist_km:.2f} km at {cur.get('moving_pace_display', '0:00/km')} "
        f"moving pace ({wk7:.1f} km over the last 7 days)."
    )
    return CoachAdvice(
        summary=summary, adjustments=adjustments[:3], source="deterministic-local"
    )


def generate_llm_coaching(
    payload: CoachPayload,
    provider_fn: Optional[Callable[[str], str]] = None,
) -> CoachAdvice:
    """Invoke an optional SLM/LLM provider callback, falling back cleanly offline."""
    if provider_fn is None:
        return generate_local_coaching(payload)

    prompt = build_coaching_prompt(payload)
    try:
        raw_reply = provider_fn(prompt)
        parsed = json.loads(raw_reply)
        if not isinstance(parsed, dict):
            return generate_local_coaching(payload)
        raw_adjustments = parsed.get("adjustments", [])
        summary = str(parsed.get("summary", "")).strip()
        valid_phases = {"pre", "mid", "post"}
        adjustments: List[dict] = []
        if isinstance(raw_adjustments, list):
            for item in raw_adjustments:
                if not isinstance(item, dict):
                    continue
                phase = str(item.get("phase", "")).strip().lower()
                action = str(item.get("action", "")).strip()
                if phase in valid_phases and action:
                    adjustments.append({"phase": phase, "action": action})
        if summary and len(adjustments) >= 2:
            return CoachAdvice(
                summary=summary, adjustments=adjustments[:3], source="llm-provider"
            )
    except Exception:
        pass
    return generate_local_coaching(payload)
