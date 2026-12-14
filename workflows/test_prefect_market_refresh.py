"""Plain-unittest checks for the Prefect market-refresh flow (no Prefect needed)."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import prefect_market_refresh as flow_module


class SnapshotParsingTest(unittest.TestCase):
    def test_parses_real_snapshot_entries(self):
        entries = flow_module.load_snapshot()
        self.assertGreaterEqual(len(entries), 10)
        for entry in entries:
            self.assertGreater(entry.price_high, 0)
            self.assertGreaterEqual(entry.price_high, entry.price_low)
            self.assertRegex(entry.price_date, r"^\d{4}-\d{2}-\d{2}$")
            self.assertIn(entry.market_level, {"retail", "wholesale"})

    def test_report_has_approval_gate_and_never_publishes(self):
        entries = flow_module.load_snapshot()
        check = flow_module.BoardCheck(
            board="test board",
            url="https://example.invalid",
            reachable=False,
            detail="unreachable: test",
            items_found=[],
            items_missing=[e.item for e in entries],
        )
        report = flow_module.build_report(entries, [check], "2026-12-14")
        self.assertIn("PENDING HUMAN APPROVAL", report)
        self.assertIn("never auto-publishes", report)
        self.assertIn("do not invent prices", report)


if __name__ == "__main__":
    unittest.main()
