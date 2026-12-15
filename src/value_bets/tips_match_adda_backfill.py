"""Import reviewed Match Adda cricket entries without exposing transcript data."""
import argparse
import json
import math
import os
import re
from datetime import datetime, timedelta

from .tips_poll import post_tips

KEY = "match_adda_plays"
MARKETS = {
    "match_winner", "team_total_runs", "team_total_fours", "team_total_sixes",
    "match_total_fours", "match_total_sixes", "match_total_boundaries",
}
BASE_FIELDS = {"post", "posted_at", "start_utc", "match_a", "match_b", "market", "team", "side", "line", "odds", "units", "inn"}
OPTIONAL_FIELDS = {"legs", "sheet_pnl_u"}
LEG_FIELDS = {"type", "posted_at", "team", "action", "odds", "units", "evidence"}
LEG_OPTIONAL_FIELDS = {"stake_basis"}
LEG_TYPES = {"loss_cut", "bookset", "exit"}
EVIDENCE = {"caption", "screenshot", "sheet", "scorecard", "receipt"}
_OVERS = re.compile(r"^overs_([1-9]\d?)$")


def date(s):
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("time zone required")
    return d


def market_ok(market):
    return market in MARKETS or bool(_OVERS.fullmatch(market))


def normalize(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= 40:
        raise ValueError("expected 1–40 reviewed cricket entries")
    tips, seen, selections = [], set(), set()
    for i, row in enumerate(rows, 1):
        try:
            if not BASE_FIELDS.issubset(row) or not set(row).issubset(BASE_FIELDS | OPTIONAL_FIELDS) or type(row["post"]) is not int or row["post"] < 1 or row["post"] in seen:
                raise ValueError
            if any(not re.fullmatch(r"[\w .&'()-]{2,80}", row[k]) for k in ("match_a", "match_b")):
                raise ValueError
            if not re.fullmatch(r"[\w .&'()-]{0,80}", row["team"]):
                raise ValueError
            if row["match_a"].casefold() == row["match_b"].casefold() or row["team"] not in ("", row["match_a"], row["match_b"]):
                raise ValueError
            market = row["market"]
            if not market_ok(market) or row["side"] not in {"over", "under"} or type(row["inn"]) is not int or not 0 <= row["inn"] <= 2:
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
            legs = row.get("legs", [])
            if not isinstance(legs, list) or len(legs) > 8:
                raise ValueError
            previous = date(row["posted_at"])
            latest = date(row["start_utc"])
            for leg in legs:
                if not isinstance(leg, dict) or not LEG_FIELDS.issubset(leg) or not set(leg).issubset(LEG_FIELDS | LEG_OPTIONAL_FIELDS) or leg["type"] not in LEG_TYPES:
                    raise ValueError
                if not re.fullmatch(r"[\w .&'()-]{2,80}", leg["team"]):
                    raise ValueError
                if leg["team"] not in (row["match_a"], row["match_b"]):
                    raise ValueError
                if leg["action"] not in {"back", "lay"} or not isinstance(leg["evidence"], list) or any(tag not in EVIDENCE for tag in leg["evidence"]):
                    raise ValueError
                if any(type(leg[k]) not in (int, float) or not math.isfinite(leg[k]) for k in ("odds", "units")):
                    raise ValueError
                if not (1.01 <= leg["odds"] <= 100 and 0 < leg["units"] <= 50):
                    raise ValueError
                same_stake = (leg.get("stake_basis") == "same_stake" and market == "match_winner"
                              and leg["type"] in {"loss_cut", "bookset"} and leg["action"] == "lay"
                              and leg["team"] == row["team"] and "caption" in leg["evidence"]
                              and any(tag in leg["evidence"] for tag in ("sheet", "screenshot"))
                              and math.isclose(leg["units"], row["units"] * (leg["odds"] - 1), abs_tol=0.00005))
                if leg.get("stake_basis") not in (None, "same_stake") or not ("receipt" in leg["evidence"] or same_stake):
                    raise ValueError
                if leg.get("stake_basis") == "same_stake" and not same_stake:
                    raise ValueError
                leg_at = date(leg["posted_at"])
                if leg_at < previous or leg_at > latest + timedelta(days=5):
                    raise ValueError
                previous = leg_at
            if "sheet_pnl_u" in row and (type(row["sheet_pnl_u"]) not in (int, float) or not math.isfinite(row["sheet_pnl_u"])):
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
        for n, leg in enumerate(row.get("legs", []), 1):
            leg_pick = {k: pick[k] for k in ("market", "side", "line", "team", "inn")}
            leg_pick.update(team=leg["team"], action=leg["action"], odds=leg["odds"], units=leg["units"],
                            side="over" if leg["action"] == "back" else "under", intent="tip", kind="fancy")
            tips.append({
                "id": f"tg:{KEY}:{row['post']}:leg-{n}", "source": "telegram",
                "tipster_key": KEY, "tipster_name": "Match Adda | Plays",
                "posted_at": leg["posted_at"], "start_utc": row["start_utc"],
                "match_a": row["match_a"], "match_b": row["match_b"],
                "text": "", "url": "", "parent_id": f"tg:{KEY}:{row['post']}",
                "trade_leg": {"type": leg["type"], "evidence": list(dict.fromkeys(leg["evidence"])),
                              **({"stake_basis": "same_stake"} if leg.get("stake_basis") else {})},
                "pick": leg_pick,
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
    parent_count = sum(1 for tip in tips if not tip.get("parent_id"))
    leg_count = len(tips) - parent_count
    suffix = f" ({leg_count} linked trade legs)" if leg_count else ""
    print(f"Validated {parent_count} unique reviewed cricket entries{suffix}.", flush=True)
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
