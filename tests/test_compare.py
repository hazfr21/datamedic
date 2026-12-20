"""Check the Python comparator against actual reports produced by the web app."""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "tools" / "compare.py"
FIXTURE = """
const fs = require("node:fs");
const core = require("./src/core.js");
const reports = require("./src/reports.js");
const original = core.parse(fs.readFileSync("examples/store_orders.csv", "utf8"));
const cleaned = core.plan(original, {trim: true, dedupe: true}).data;
const pair = [original, cleaned].map(data => reports.json(data, core.audit(data)));
process.stdout.write(JSON.stringify(pair));
"""


class ComparisonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.original = Path(directory.name) / "before.json"
        cls.cleaned = Path(directory.name) / "after.json"
        original, cleaned = json.loads(subprocess.check_output(
            ["node", "-e", FIXTURE], cwd=ROOT, encoding="utf-8"
        ))
        cls.original.write_text(original, encoding="utf-8")
        cls.cleaned.write_text(cleaned, encoding="utf-8")

    def compare(self, *args):
        return subprocess.run(
            [sys.executable, SCRIPT, *args], capture_output=True, text=True, check=False
        )

    def test_improvement_and_removal_warning(self):
        result = self.compare(self.original, self.cleaned, "--fail-on-drop")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("83.89%", result.stdout)
        self.assertIn("90.80%", result.stdout)
        self.assertIn("Row count changed", result.stdout)
        self.assertNotIn("Order ID", result.stdout)

    def test_regression_gate_is_optional(self):
        self.assertEqual(self.compare(self.cleaned, self.original).returncode, 0)
        self.assertEqual(self.compare(self.cleaned, self.original, "--fail-on-drop").returncode, 1)
        self.assertEqual(self.compare(self.cleaned, self.cleaned, "--fail-on-drop").returncode, 0)

    def test_invalid_inputs_are_distinct_from_regressions(self):
        bad = self.original.with_name("bad.json")
        for key, value in [
            ("version", "unknown"), ("clearRows", True), ("dataRows", 0), ("findings", []),
            ("profiles", [{"name": "another_schema"}]), ("totals", None),
        ]:
            report = json.loads(self.original.read_text(encoding="utf-8"))
            report[key] = value
            bad.write_text(json.dumps(report), encoding="utf-8")
            result = self.compare(self.original, bad)
            self.assertEqual(result.returncode, 2)
            self.assertIn("Cannot compare reports", result.stderr)


if __name__ == "__main__":
    unittest.main()
