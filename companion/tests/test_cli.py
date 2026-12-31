"""CLI integration tests for `trace simulate`, `trace analyze`, and `trace sync`."""

import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from trace_pipeline import cli


class TestCliWorkflow(unittest.TestCase):
    def test_simulate_and_analyze_exports(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            bin_path = tmp_dir / "run.bin"
            gpx_path = tmp_dir / "run.gpx"
            geojson_path = tmp_dir / "run.geojson"
            json_path = tmp_dir / "run.json"

            with redirect_stdout(StringIO()):
                rc_sim = cli.main(["simulate", "-o", str(bin_path), "--distance", "1600"])
            self.assertEqual(rc_sim, 0)
            self.assertTrue(bin_path.exists())

            with redirect_stdout(StringIO()):
                rc_an = cli.main(
                    [
                        "analyze",
                        str(bin_path),
                        "--demo-history",
                        "--export-gpx",
                        str(gpx_path),
                        "--export-geojson",
                        str(geojson_path),
                        "--export-json",
                        str(json_path),
                    ]
                )
            self.assertEqual(rc_an, 0)
            self.assertIn("<gpx", gpx_path.read_text(encoding="utf-8"))

            geo = json.loads(geojson_path.read_text(encoding="utf-8"))
            self.assertEqual(geo["type"], "FeatureCollection")
            self.assertGreater(len(geo["features"][0]["geometry"]["coordinates"]), 2)

            summary = json.loads(json_path.read_text(encoding="utf-8"))
            self.assertTrue(summary["crc_valid"])
            coach_str = json.dumps(summary["coach_payload"])
            self.assertNotIn("lat", coach_str)
            self.assertNotIn("lon", coach_str)

    def test_sync_reports_missing_bleak_gracefully(self) -> None:
        with mock.patch(
            "trace_pipeline.ble_client.BleakLink.connect",
            side_effect=ImportError("Live BLE sync needs the optional bleak dependency"),
        ):
            buf = StringIO()
            with redirect_stdout(buf):
                rc = cli.main(["sync", "--out-dir", "/tmp/trace-test-runs"])
            self.assertEqual(rc, 1)
            self.assertIn("bleak", buf.getvalue().lower())


if __name__ == "__main__":
    unittest.main()
