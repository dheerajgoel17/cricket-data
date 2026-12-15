"""Import reviewed Match Adda cricket entries without exposing transcript data."""
import argparse
import json
import math
import os
import re
from datetime import datetime

from .tips_poll import post_tips

KEY = "match_adda_plays"
MARKETS = {
    "match_winner", "team_total_runs", "team_total_fours", "team_total_sixes",
    "match_total_fours", "match_total_sixes", "match_total_boundaries",
}
FIELDS = {"post", "posted_at", "start_utc", "match_a", "match_b", "market", "team", "side", "line", "odds", "units", "inn"}
_OVERS = re.compile(r"^overs_([1-9]\d?)$")


def date(s):
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("time zone required")
    return d


def _market_ok(market: str) -> bool:
    return market in MARKETS or bool(_OVERS.fullmatch(market))


def normalize(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= 40:
        raise ValueError("expected 1–40 reviewed cricket entries")
    tips, seen, selections = [], set(), set()
    for i, row in enumerate(rows, 1):
        try:
            if set(row) != FIELDS or type(row["post"]) is not int or row["post"] < 1 or row["post"] in seen:
                raise ValueError
            if any(not re.fullmatch(r"[\w .&'()-]{2,80}", row[k]) for k in ("match_a", "match_b")):
                raise ValueError
            if not re.fullmatch(r"[\w .&'()-]{0,80}", row["team"]):
                raise ValueError
            if row["match_a"].casefold() == row["match_b"].casefold() or row["team"] not in ("", row["match_a"], row["match_b"]):
                raise ValueError
            market = row["market"]
            if not _market_ok(market) or row["side"] not in {"over", "under"} or type(row["inn"]) is not int or not 0 <= row["inn"] <= 2:
                raise ValueError
            if any(type(row[k]) not in (int, float) or not math.isfinite(row[k]) for k in ("odds", "units", "line")):
                raise ValueError
            if not (1.01 <= row["odds"] <= 100 and 0 < row["units"] <= 50 and row["line"] > 0):
                raise ValueError
            if market == "match_winner" and (not row["team"] or row["side"] != "over" or row["line"] != 0.5 or row["inn"]):
                raise ValueError
            if market.startswith("team_total_") and not row["team"]:
                raise ValueError
            if _OVERS.fullmatch(market) and not row["team"]:
                raise ValueError
            if market.startswith("match_total_") and (row["team"] or row["inn"]):
                raise ValueError
            start, posted = date(row["start_utc"]), date(row["posted_at"])
            if abs((start - posted).total_seconds()) > 5 * 86400:
                raise ValueError
            selection = (start, frozenset((row["match_a"], row["match_b"])), market, row["team"], row["side"], row["inn"], row["line"])
            if selection in selections:
                raise ValueError
            selections.add(selection)
        except (AttributeError, KeyError, TypeError, ValueError):
            raise ValueError(f"entry {i} failed validation") from None
        seen.add(row["post"])
        pick = {k: row[k] for k in ("market", "side", "line", "team", "odds", "units", "inn")}
        pick.update(kind="fancy", intent="tip", action="back")
        tips.append({
            "id": f"tg:{KEY}:{row['post']}", "source": "telegram",
            "tipster_key": KEY, "tipster_name": "Match Adda | Plays",
            "posted_at": row["posted_at"], "start_utc": row["start_utc"],
            "match_a": row["match_a"], "match_b": row["match_b"],
            "text": "", "url": "", "pick": pick,
        })
    return tips


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    try:
        tips = normalize(json.loads(os.environ.get("TIPS_MATCH_ADDA_REVIEWED_BACKFILL", "")))
    except json.JSONDecodeError:
        ap.exit(1, "Reviewed manifest missing or invalid.\n")
    except ValueError as e:
        ap.exit(1, f"{e}\n")
    print(f"Validated {len(tips)} unique reviewed cricket entries.", flush=True)
    if not args.apply:
        return
    try:
        result = post_tips(tips)
    except Exception:
        ap.exit(1, "Ingest failed; inspect production before retrying.\n")
    total = len(result.get("accepted") or [])
    print(f"Ingest accepted {total} entries (includes existing IDs).")
    if total != len(tips):
        ap.exit(1, "Not all reviewed entries were accepted; inspect production before retrying.\n")


if __name__ == "__main__":
    main()
