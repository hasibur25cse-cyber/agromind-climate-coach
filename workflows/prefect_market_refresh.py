#!/usr/bin/env python3
"""Weekly market-price refresh check for AgroMind, orchestrated with Prefect.

What this flow does (and deliberately does not do):

1. Reads the current verified price snapshot from
   ``server/src/data/marketData.ts`` (the dated DAM/TCB board snapshot the
   site serves — there is no official live price API).
2. Fetches the DAM and TCB board pages once each and records whether each
   board was reachable and whether each snapshot item still appears on it.
3. Writes a diff/preview report (Markdown + JSON) under ``workflows/output/``.
4. Stops at a human-approval gate: it NEVER edits ``marketData.ts`` and
   never publishes prices. A person reviews the report, approves, and only
   then is the snapshot updated through the normal verify-then-push process.

Honesty rules (same as the rest of AgroMind):
- No price is invented. If a board cannot be fetched, the report says so.
- Prices are a dated government-board snapshot, never "live".
- Changes over 40% would be flagged as possible outliers for human review
  (this check flow reports board presence; price extraction from the board
  HTML is intentionally left to the human reviewer because the boards have
  no stable machine-readable format).

Run with Prefect (preferred):
    pip install prefect
    python workflows/prefect_market_refresh.py

Run without Prefect (plain-Python fallback, same logic, no orchestration):
    python workflows/prefect_market_refresh.py

Schedule weekly with Prefect, e.g.:
    prefect deploy workflows/prefect_market_refresh.py:weekly_market_refresh_check \
        --name weekly-market-refresh --cron "0 11 * * 1" --timezone Asia/Dhaka
"""

from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass
from datetime import date
from pathlib import Path

try:  # Prefect is the orchestrator when available.
    from prefect import flow, task

    PREFECT_AVAILABLE = True
except ImportError:  # Plain-Python fallback: identical logic, no orchestration.
    PREFECT_AVAILABLE = False

    def task(*dargs, **dkwargs):  # type: ignore[no-redef]
        def wrap(fn):
            return fn

        return wrap(dargs[0]) if dargs and callable(dargs[0]) else wrap

    def flow(*dargs, **dkwargs):  # type: ignore[no-redef]
        def wrap(fn):
            return fn

        return wrap(dargs[0]) if dargs and callable(dargs[0]) else wrap


REPO_ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT_FILE = REPO_ROOT / "server" / "src" / "data" / "marketData.ts"
OUTPUT_DIR = Path(__file__).resolve().parent / "output"

BOARDS = {
    "DAM daily Dhaka price board": "http://dam.gov.bd",
    "DAM daily price portal": "http://market.dam.gov.bd",
    "TCB daily retail list (bdrate.fyi republication)": (
        "https://bdrate.fyi/en/market-price-today"
    ),
}

# Helper calls in marketData.ts, e.g.
#   tcb('Potato', 'আলু', 'main', 25, 30, '2026-11-29', {...})
#   damBoard('Rice, medium', '...', 'medium', 'retail', 56, 65)
#   damTicker('Green chilli', '...', 'main', 218, 237)
_ENTRY_RE = re.compile(
    r"\b(?P<kind>tcb|damBoard|damTicker)\(\s*"
    r"'(?P<item>[^']+)'\s*,\s*'[^']*'\s*,\s*'[^']*'\s*,\s*"
    r"(?:'(?P<level>retail|wholesale)'\s*,\s*)?"
    r"(?P<low>\d+(?:\.\d+)?)\s*,\s*(?P<high>\d+(?:\.\d+)?)"
    r"(?:\s*,\s*'(?P<date>\d{4}-\d{2}-\d{2})')?"
)
_DEFAULT_DATES = {"damBoard": "2026-11-25", "damTicker": "2026-12-07"}


@dataclass
class SnapshotEntry:
    item: str
    source_kind: str
    market_level: str
    price_low: float
    price_high: float
    unit: str
    price_date: str


@dataclass
class BoardCheck:
    board: str
    url: str
    reachable: bool
    detail: str
    items_found: list[str]
    items_missing: list[str]


@task(name="load-current-snapshot")
def load_snapshot(path: Path = SNAPSHOT_FILE) -> list[SnapshotEntry]:
    """Parse the served snapshot entries out of marketData.ts (read-only)."""
    text = path.read_text(encoding="utf-8")
    entries: list[SnapshotEntry] = []
    for m in _ENTRY_RE.finditer(text):
        kind = m.group("kind")
        entries.append(
            SnapshotEntry(
                item=m.group("item"),
                source_kind=kind,
                market_level=m.group("level") or "retail",
                price_low=float(m.group("low")),
                price_high=float(m.group("high")),
                unit="kg",
                price_date=m.group("date") or _DEFAULT_DATES.get(kind, "unknown"),
            )
        )
    if not entries:
        raise ValueError(f"No snapshot entries parsed from {path}")
    return entries


@task(name="fetch-board", retries=0)
def fetch_board(board: str, url: str, items: list[str]) -> BoardCheck:
    """Fetch one board page once; record reachability + item presence.

    No retry loop and no invented data: an unreachable board is reported
    as unreachable, and the old dated snapshot stays in place.
    """
    request = urllib.request.Request(
        url, headers={"User-Agent": "AgroMind weekly market check (read-only)"}
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            html = response.read().decode("utf-8", errors="ignore")
            status = response.status
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return BoardCheck(board, url, False, f"unreachable: {exc}", [], list(items))
    lowered = html.lower()
    found = [i for i in items if i.split(",")[0].strip().lower() in lowered]
    missing = [i for i in items if i not in found]
    return BoardCheck(board, url, True, f"HTTP {status}, {len(html)} bytes", found, missing)


@task(name="build-diff-report")
def build_report(
    entries: list[SnapshotEntry], checks: list[BoardCheck], run_date: str
) -> str:
    lines = [
        f"# Weekly market-price refresh check — {run_date}",
        "",
        "Status: **PENDING HUMAN APPROVAL — nothing published, "
        "`marketData.ts` untouched.**",
        "",
        "Prices on the site remain the dated government-board snapshot below "
        "(not live). This report only checks board reachability and item "
        "presence; a person must read the boards, compare figures, flag any "
        ">40% change as a possible outlier, and approve before any update.",
        "",
        "## Current snapshot entries",
        "",
        "| Item | Source | Level | Price (Tk/kg) | Price date |",
        "|---|---|---|---|---|",
    ]
    for e in entries:
        lines.append(
            f"| {e.item} | {e.source_kind} | {e.market_level} | "
            f"{e.price_low:g}–{e.price_high:g} | {e.price_date} |"
        )
    lines += ["", "## Board checks", ""]
    for c in checks:
        lines.append(f"### {c.board} ({c.url})")
        lines.append(f"- Reachable: {'yes' if c.reachable else 'NO'} — {c.detail}")
        if c.reachable:
            lines.append(f"- Snapshot items found on board: {len(c.items_found)}")
            if c.items_missing:
                lines.append(
                    "- Not found (keep old dated price, verify manually): "
                    + ", ".join(c.items_missing)
                )
        else:
            lines.append(
                "- Board unreachable: keep the old dated snapshot; do not "
                "invent prices."
            )
        lines.append("")
    lines += [
        "## Approval gate",
        "",
        "A human reviewer must approve any price change. Approved updates go "
        "through the normal verify-then-push process and append a dated "
        "history point in the same commit. This flow never auto-publishes.",
        "",
    ]
    return "\n".join(lines)


@task(name="write-report")
def write_report(report: str, payload: dict, run_date: str) -> tuple[Path, Path]:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    md_path = OUTPUT_DIR / f"market-refresh-{run_date}.md"
    json_path = OUTPUT_DIR / f"market-refresh-{run_date}.json"
    md_path.write_text(report, encoding="utf-8")
    json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return md_path, json_path


@flow(name="weekly-market-refresh-check")
def weekly_market_refresh_check(run_date: str | None = None) -> dict:
    """Prefect flow: snapshot -> board checks -> report -> approval gate."""
    run_date = run_date or date.today().isoformat()
    entries = load_snapshot()
    items = sorted({e.item for e in entries})
    checks = [fetch_board(board, url, items) for board, url in BOARDS.items()]
    report = build_report(entries, checks, run_date)
    payload = {
        "run_date": run_date,
        "orchestrator": "prefect" if PREFECT_AVAILABLE else "plain-python fallback",
        "status": "PENDING_HUMAN_APPROVAL",
        "published": False,
        "snapshot_entries": [asdict(e) for e in entries],
        "board_checks": [asdict(c) for c in checks],
    }
    md_path, json_path = write_report(report, payload, run_date)
    result = {
        "status": "PENDING_HUMAN_APPROVAL",
        "published": False,
        "entries": len(entries),
        "boards_reachable": sum(1 for c in checks if c.reachable),
        "report": str(md_path),
        "json": str(json_path),
    }
    print(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    weekly_market_refresh_check(sys.argv[1] if len(sys.argv) > 1 else None)
