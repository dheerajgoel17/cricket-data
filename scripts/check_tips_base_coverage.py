"""Read-only, aggregate coverage check for the ball-by-ball archive used by Tips."""

import argparse
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from cricket_data.store import Store


def coverage(data: Path, archive: Path, today: date) -> tuple[int, int, bool]:
    days = {today - timedelta(days=n) for n in range(4)}
    date_keys = {d.isoformat() for d in days}
    expected = {
        f"{row['match_id']}.json"
        for month in sorted({d.strftime("%Y-%m") for d in days})
        for row in Store(data).read("matches", month)
        if row.get("date") in date_keys and row.get("source") == "cricsheet"
        and row.get("result") in {"win", "tie", "draw"} and (row.get("match_id") or "").isdigit()
    }
    try:
        with zipfile.ZipFile(archive) as z:
            available = set(z.namelist())
    except (OSError, zipfile.BadZipFile):
        return len(expected), 0, False
    return len(expected), len(expected & available), True


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--data", type=Path, default=Path("data"))
    args = parser.parse_args()
    expected, present, readable = coverage(args.data, args.archive, datetime.now(timezone.utc).date())
    print(f"Tips Base delivery coverage: expected={expected} present={present} missing={expected - present}")
    if not readable:
        print("::warning::Tips Base archive missing or unreadable; some grading may be unavailable")
    elif present < expected:
        print("::warning::Tips Base archive missing recent canonical matches; some grading may be unavailable")


if __name__ == "__main__":
    main()
