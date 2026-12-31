"""Command-line interface for Trace companion ingest, cleanup, metrics, and coaching."""

from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path
from typing import List

from .cleanup import CleanupConfig, run_cleanup_pipeline
from .coach import build_coach_payload, format_pace, generate_local_coaching
from .geo import to_geojson, to_gpx
from .ingest import parse_session_bin
from .metrics import compute_run_metrics
from .models import RunHistoryEntry
from .simulate import generate_synthetic_run


def _default_demo_history() -> List[RunHistoryEntry]:
    return [
        RunHistoryEntry(
            "2026-12-27",
            days_ago=2,
            distance_km=5.1,
            moving_time_s=1540,
            avg_pace_s_per_km=302,
            is_hard_effort=False,
        ),
        RunHistoryEntry(
            "2026-12-25",
            days_ago=4,
            distance_km=8.0,
            moving_time_s=2280,
            avg_pace_s_per_km=285,
            is_hard_effort=True,
        ),
        RunHistoryEntry(
            "2026-12-22",
            days_ago=7,
            distance_km=6.2,
            moving_time_s=1910,
            avg_pace_s_per_km=308,
            is_hard_effort=False,
        ),
    ]


def cmd_simulate(args: argparse.Namespace) -> int:
    blob = generate_synthetic_run(
        distance_m=args.distance,
        pace_s_per_km=args.pace,
        session_id=args.session_id,
        inject_spikes=args.spikes,
        traffic_light_pause_s=args.pause,
        seed=args.seed,
    )
    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(blob)
    print(f"Wrote synthetic Trace run ({len(blob)} bytes) to {out_path}")
    return 0


def cmd_analyze(args: argparse.Namespace) -> int:
    data = Path(args.input).read_bytes()
    session = parse_session_bin(data, allow_truncated=True)

    cfg = CleanupConfig(
        max_speed_mps=args.max_speed,
        stationary_speed_mps=args.min_speed,
        rdp_tolerance_m=args.rdp_tolerance,
    )
    cleaned = run_cleanup_pipeline(session.points, config=cfg)
    metrics = compute_run_metrics(cleaned)

    history = _default_demo_history() if args.demo_history else []
    payload = build_coach_payload(metrics, history=history)
    advice = generate_local_coaching(payload)

    print(f"Session #{session.session_id} | CRC valid: {session.crc_valid} | Truncated: {session.truncated}")
    print(
        f"Points: raw={metrics.raw_point_count}, outliers_dropped={cleaned.outliers_removed}, "
        f"stationary_flagged={cleaned.stationary_points_flagged}, simplified={metrics.simplified_point_count}"
    )
    print(
        f"Distance: {metrics.total_distance_m / 1000.0:.2f} km | "
        f"Moving time: {metrics.moving_time_s:.0f}s (Elapsed: {metrics.elapsed_time_s:.0f}s) | "
        f"Moving pace: {format_pace(metrics.moving_pace_s_per_km)}"
    )
    print(f"Encoded Polyline: {metrics.encoded_polyline[:72]}{'...' if len(metrics.encoded_polyline) > 72 else ''}")
    print("\nSplits:")
    for sp in metrics.splits:
        print(f"  km {sp.km_index}: {sp.distance_m:.0f}m in {sp.duration_s:.1f}s ({format_pace(sp.pace_s_per_km)})")

    print("\nCoach Summary:", advice.summary)
    for adj in advice.adjustments:
        print(f"  [{adj['phase']}] {adj['action']}")

    if args.export_geojson:
        Path(args.export_geojson).write_text(
            to_geojson(cleaned.simplified, properties={"session_id": session.session_id}),
            encoding="utf-8",
        )
    if args.export_gpx:
        Path(args.export_gpx).write_text(
            to_gpx(cleaned.smoothed, name=f"Trace Run #{session.session_id}"),
            encoding="utf-8",
        )
    if args.export_json:
        out = {
            "session_id": session.session_id,
            "crc_valid": session.crc_valid,
            "metrics": metrics.to_dict(),
            "coach_payload": payload.to_dict(),
            "coach_advice": advice.to_dict(),
        }
        Path(args.export_json).write_text(json.dumps(out, indent=2), encoding="utf-8")

    return 0


def cmd_sync(args: argparse.Namespace) -> int:
    from .ble_client import BleakLink, SyncError, TraceSyncClient, scan_devices

    async def run() -> int:
        if args.scan:
            devices = await scan_devices(timeout=args.scan_timeout)
            if not devices:
                print("No Trace puck found. Press Sync on the puck and try again.")
                return 1
            for device in devices:
                rssi = f"{device.rssi} dBm" if device.rssi is not None else "rssi unknown"
                print(f"{device.address}  {device.name}  {rssi}")
            return 0

        link = await BleakLink.connect(
            address=args.address, name=args.name, scan_timeout=args.scan_timeout
        )
        try:
            client = TraceSyncClient(
                link, on_event=lambda message: print(f"  · {message}")
            )
            report = await client.sync(
                Path(args.out_dir),
                set_time=not args.no_set_time,
                acknowledge=not args.no_ack,
            )
        finally:
            await link.close()

        print(
            f"Synced {len(report.saved)}/{report.listed} session(s) into {args.out_dir}"
            + ("" if report.end_sync_sent else " (sync did not close cleanly)")
        )
        for saved in report.saved:
            suffix = " [truncated: recording ended mid-run]" if saved.truncated else ""
            state = "deleted from puck" if saved.deleted_on_device else "kept on puck"
            print(
                f"  #{saved.session_id}: {saved.points} points, {saved.size_bytes} B, "
                f"crc 0x{saved.crc32:08X} -> {saved.path} ({state}){suffix}"
            )
            print(f"      next: trace analyze {saved.path}")
        for failed in report.failed:
            print(f"  #{failed.session_id} kept on the puck: {failed.reason}")
        return 0 if report.ok else 1

    try:
        return asyncio.run(run())
    except ImportError as exc:
        print(exc)
        return 1
    except (SyncError, asyncio.TimeoutError) as exc:
        print(f"Sync failed: {exc}")
        return 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="trace", description="Trace GPS Puck Companion CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    sim = sub.add_parser("simulate", help="Generate a synthetic `.bin` GPS run file")
    sim.add_argument("-o", "--output", default="samples/demo_run.bin")
    sim.add_argument("--distance", type=float, default=3200.0)
    sim.add_argument("--pace", type=float, default=300.0)
    sim.add_argument("--session-id", type=int, default=1)
    sim.add_argument("--spikes", type=int, default=3)
    sim.add_argument("--pause", type=int, default=25)
    sim.add_argument("--seed", type=int, default=42)
    sim.set_defaults(func=cmd_simulate)

    an = sub.add_parser("analyze", help="Analyze a `.bin` run through the cleanup & coach pipeline")
    an.add_argument("input", help="Path to `.bin` file")
    an.add_argument("--max-speed", type=float, default=9.5)
    an.add_argument("--min-speed", type=float, default=0.5)
    an.add_argument("--rdp-tolerance", type=float, default=4.0)
    an.add_argument("--demo-history", action="store_true", help="Include sample training history for coach comparison")
    an.add_argument("--export-geojson", help="Write simplified route to GeoJSON")
    an.add_argument("--export-gpx", help="Write smoothed route to GPX")
    an.add_argument("--export-json", help="Write full metrics and coaching JSON")
    an.set_defaults(func=cmd_analyze)

    sync = sub.add_parser(
        "sync", help="Pull pending runs off the puck over BLE and verify their CRC-32"
    )
    sync.add_argument("--address", help="BLE address of the puck (skips the name scan)")
    sync.add_argument("--name", default="Trace-GPS", help="Advertised name to scan for")
    sync.add_argument("--scan", action="store_true", help="List nearby Trace pucks and exit")
    sync.add_argument("--scan-timeout", type=float, default=8.0)
    sync.add_argument("--out-dir", default="runs", help="Run archive directory")
    sync.add_argument(
        "--no-ack",
        action="store_true",
        help="Download and verify without erasing runs from the puck",
    )
    sync.add_argument("--no-set-time", action="store_true", help="Skip the RTC update")
    sync.set_defaults(func=cmd_sync)

    return parser


def main(argv: List[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
