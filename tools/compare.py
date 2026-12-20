"""Compare two DataMedic JSON reports without reading the source spreadsheets."""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from typing import Sequence

CHECKS = ("missing", "duplicate", "format", "outlier")


def nonnegative(value: object, field: str) -> int:
    """Reject bool as well as negative and fractional counters."""
    if type(value) is not int or value < 0:
        raise ValueError(f"Expected a nonnegative integer for {field}")
    return value


@dataclass(frozen=True, slots=True)
class Audit:
    columns: tuple[str, ...]
    rows: int
    clear: int
    counts: tuple[int, ...]

    @property
    def clear_rate(self) -> Fraction:
        return Fraction(self.clear, self.rows)

    @classmethod
    def read(cls, path: Path) -> Audit:
        with path.open(encoding="utf-8-sig") as stream:
            report = json.load(stream)
        if not isinstance(report, dict) or report.get("version") != "1.0":
            raise ValueError("Both inputs must be DataMedic v1.0 JSON reports")
        try:
            rows = nonnegative(report["dataRows"], "dataRows")
            clear = nonnegative(report["clearRows"], "clearRows")
            if not rows or clear > rows:
                raise ValueError("Expected at least one row and a valid clear row count")
            columns = tuple(p["name"] for p in report["profiles"])
            if not columns or not all(isinstance(c, str) for c in columns):
                raise ValueError("Missing or invalid column names")
            counts = tuple(nonnegative(report["totals"][key], key) for key in CHECKS)
            findings = report["findings"]
            if not isinstance(findings, list) or len(findings) != sum(counts):
                raise ValueError("Finding count does not match report totals")
            actual = dict.fromkeys(CHECKS, 0)
            flagged: set[int] = set()
            for item in findings:
                row = nonnegative(item["row"], "row")
                if not 2 <= row <= rows + 1:
                    raise ValueError("Finding outside the reported table")
                flagged.add(row)
                actual[item["kind"]] += 1
            if tuple(actual.values()) != counts or rows - len(flagged) != clear:
                raise ValueError("Summary does not match the individual findings")
        except (KeyError, TypeError) as error:
            raise ValueError("Incomplete report or unknown finding category") from error
        return cls(columns, rows, clear, counts)


def compare(before: Audit, after: Audit) -> tuple[str, bool]:
    if before.columns != after.columns:
        raise ValueError("Column names or order changed, so these reports cannot be compared")
    delta = after.clear_rate - before.clear_rate
    lines = [
        f"{'Measure':<22}{'Before':>12}{'After':>12}{'Change':>12}",
        "-" * 58,
    ]
    for label, old, new in [
        ("Rows", before.rows, after.rows),
        ("Flagged rows", before.rows - before.clear, after.rows - after.clear),
        ("Findings", sum(before.counts), sum(after.counts)),
        *zip(CHECKS, before.counts, after.counts, strict=True),
    ]:
        lines.append(f"{label.capitalize():<22}{old:>12,}{new:>12,}{new - old:>+12,}")
    lines.append(
        f"{'Clear row rate':<22}{float(before.clear_rate):>12.2%}"
        f"{float(after.clear_rate):>12.2%}{float(delta * 100):>+9.2f} pp"
    )
    if before.rows != after.rows:
        lines.append("Row count changed. Check additions or removals before interpreting the rates.")
    return "\n".join(lines), delta < 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument(
        "--fail-on-drop", action="store_true",
        help="Exit with code 1 if the fraction of rows without flags decreased",
    )
    args = parser.parse_args(argv)
    try:
        summary, worse = compare(Audit.read(args.before), Audit.read(args.after))
    except (OSError, ValueError) as error:
        print(f"Cannot compare reports. {error}", file=sys.stderr)
        return 2
    print(summary)
    return int(args.fail_on_drop and worse)


if __name__ == "__main__":
    raise SystemExit(main())
