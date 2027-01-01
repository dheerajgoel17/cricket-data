"""A second opinion on the fall-of-wicket correction, worked out from the raw files only.

    python scripts/check_fow_regrade.py BEFORE AFTER --data data --base all_json.zip

``BEFORE`` and ``AFTER`` are two copies of ``value_bets/inplay``. It shares no code with the grading or with
``regrade_fow.py``: it reads the delivery rows, the scorecard's own batting rows and the official ball-by-ball, adds up the
score at each wicket itself, and judges every saved fall-of-wicket number in both copies. It also proves that nothing but
those grades differs between the copies. Exit 1 if a corrected grade disagrees with it or anything else changed.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import json
import re
import sys
import zipfile
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

MARKET = re.compile(r"^(?P<team>.+?)\s+Runs at Fall of (?:(?P<a>\d+)(?:st|nd|rd|th) Wicket|Wicket (?P<b>\d+))$", re.I)
INNINGS = (re.compile(r"^([12])(?:st|nd) Innings,\s*", re.I), re.compile(r"\s+([12])(?:st|nd) Innings$", re.I))
SCORE = re.compile(r"^\s*(\d+)/(\d+)")
NOT_OUT = {"retired hurt", "retired not out"}
RETIRED_CODE = "11"  # a scorecard row's code for a batter who retired not out
OVERS = {"T20": 20, "IT20": 20, "ODI": 50, "ODM": 50, "T10": 10}
MULTI_DAY = {"Test", "MDM", "FC"}
OTHER_SIDE = {"a", "u19", "19", "under", "xi"}  # a word that makes it a different team: "South Africa A" is not "South Africa"
SAME_WORD = {"pondicherry": "puducherry"}
# other names the books use for a side
OTHER_NAME = (("south australian scorpions", "sa scorpions"), ("south australia", "sa scorpions"), ("sa scorpions scorpions", "sa scorpions"),
              ("england lions", "england a"), ("western fury", "western australia"), ("western aust ", "western australia "),
              ("northern districts knights", "northern brave"), ("northern districts", "northern brave"))


def words(name: str) -> frozenset:
    """A side's name as the words that identify it: no "women" or "w", any punctuation."""
    text = " ".join(w for w in re.findall(r"[a-z0-9]+", str(name).lower()) if w not in ("w", "wom", "women")) + " "
    for other, ours in OTHER_NAME:
        text = text.replace(other + ("" if other.endswith(" ") else " "), ours + ("" if ours.endswith(" ") else " "))
    return frozenset(SAME_WORD.get(w, w) for w in text.split())


def alike(a: str, b: str) -> bool:
    return a == b or (min(len(a), len(b)) >= 5 and (a.startswith(b) or b.startswith(a)))  # "Tasmania", "Tasmanian"


def same_side(a: str, b: str) -> bool:
    """One name may be the longer form of the other ("Canterbury Magicians"), unless the extra word makes another team."""
    x, y = words(a), words(b)
    inside = lambda p, q: all(any(alike(i, j) for j in q) for i in p)  # noqa: E731
    return bool(x and y) and (inside(x, y) or inside(y, x)) and x & OTHER_SIDE == y & OTHER_SIDE


def same_pair(a: tuple, b: tuple) -> bool:
    return (same_side(a[0], b[0]) and same_side(a[1], b[1])) or (same_side(a[0], b[1]) and same_side(a[1], b[0]))


def side_of(match: dict, market_team: str) -> str | None:
    """Which of the match's two sides a market's team name means: the only one its name could be; never one that merely
    shares a word ("South Australia" is not "Western Australia")."""
    both = words(match["team_a"]) & words(match["team_b"]) & OTHER_SIDE  # "U19" on both sides says nothing: books leave it out
    fit = [match[k] for k in ("team_a", "team_b") if same_side(" ".join(words(match[k]) - both), " ".join(words(market_team) - both))]
    return fit[0] if len(fit) == 1 else None


def totals(match: dict) -> tuple:
    return tuple(sorted((tuple(sorted(words(i.get("team", "")))), i.get("runs") or 0, i.get("wickets") or 0) for i in match.get("innings") or []))


class Raw:
    def __init__(self, data: Path, base: Path | None):
        self.data, self.zip = data, zipfile.ZipFile(base) if base else None
        self.scraped, self.public, self._balls, self._official = [], [], {}, {}
        for path in sorted((data / "provisional").glob("*.json")):
            d = json.loads(path.read_text(encoding="utf-8"))
            if d.get("match_id") and d.get("result"):
                self.scraped.append(d)
        for path in sorted((data / "matches").glob("*.csv.gz")):
            with gzip.open(path, "rt", newline="", encoding="utf-8") as fh:
                self.public += [r for r in csv.DictReader(fh) if r.get("result")]

    def balls(self, match_id: str, day: str) -> list[dict]:
        for month in {day[:7], (date.fromisoformat(day) + timedelta(days=1)).isoformat()[:7], (date.fromisoformat(day) - timedelta(days=1)).isoformat()[:7]}:
            if month not in self._balls:
                by: dict[str, list] = {}
                path = self.data / "balls" / f"{month}.csv.gz"
                if path.is_file():
                    with gzip.open(path, "rt", newline="", encoding="utf-8") as fh:
                        for row in csv.DictReader(fh):
                            by.setdefault(row["match_id"], []).append(row)
                self._balls[month] = by
            if rows := self._balls[month].get(match_id):
                return rows
        return []

    def official(self, match_id: str) -> dict | None:
        if match_id not in self._official:
            name = f"{match_id}.json"
            self._official[match_id] = json.loads(self.zip.read(name)) if self.zip and name in self.zip.NameToInfo else None
        return self._official[match_id]

    def scores(self, match: dict) -> set[tuple[int, int]]:
        """Every (runs, wickets) a match passed through: the official ball-by-ball, else our delivery rows."""
        if official := self.official(match["match_id"]):
            out = set()
            for inn in official.get("innings") or []:
                runs = wickets = 0
                for over in inn.get("overs") or []:
                    for ball in over["deliveries"]:
                        runs += ball["runs"]["total"]
                        wickets += sum(w.get("kind") not in NOT_OUT for w in ball.get("wickets") or [])
                        out.add((runs, wickets))
            return out
        return {(int(h[1]), int(h[2])) for r in self.balls(match["match_id"], match["date"]) if (h := SCORE.match(str(r.get("score") or "")))}

    def match_of(self, doc: dict) -> dict | None:
        """The one match between these two sides around this start; of several, the one whose balls pass through the saved scores."""
        start = date.fromisoformat(doc["start"][:10])
        near = {(start + timedelta(days=k)).isoformat() for k in (-1, 0, 1)}
        female = doc.get("gender") == "female"
        fits = lambda m: m.get("date") in near and (m.get("gender") == "female") == female and same_pair((m["team_a"], m["team_b"]), (doc["a"], doc["b"]))  # noqa: E731
        public = [m for m in self.public if fits(m)]  # the official record replaces a scrape of the same day
        found = public + [m for m in self.scraped if fits(m) and m["date"] not in {p["date"] for p in public}]
        kept: list[dict] = []
        for m in found:  # one match saved under two page names has the same day and the same totals
            if not any(m["date"] == k["date"] and m.get("innings") and totals(m) == totals(k) for k in kept):
                kept.append(m)
        found = kept
        if len(found) < 2:
            return found[0] if found else None
        saved = {(int(h[1]), int(h[2])) for market in (doc.get("moves") or {}).values() for p in market.get("points") or []
                 if (h := SCORE.match(str(p.get("score") or ""))) and int(h[1]) >= 30}
        good = []
        for m in found:
            tape = self.scores(m)
            if len(saved) >= 10 and len(saved & tape) >= 0.8 * len(saved):
                good.append(m)
        # the official record and a scrape of it dated a day away (a start late at night): both fit, and it is one match
        official = [m for m in good if m in public]
        if len(official) == 1 and all(abs((date.fromisoformat(m["date"]) - date.fromisoformat(official[0]["date"])).days) <= 1 for m in good):
            return official[0]
        return good[0] if len(good) == 1 else None

    def innings(self, match: dict, team: str, inn: int) -> tuple[list[tuple[str, list[int], int]], dict]:
        """``[(source, score at each wicket, final score)]`` for one side's innings, only from sources that hold all of it, and
        what is known about the match (``multi``, ``short``)."""
        out, about = [], {"multi": match.get("match_type") in MULTI_DAY, "short": None}
        team = side_of(match, team)
        if not team:
            return [], about
        card = [i for i in match.get("innings") or [] if i.get("runs") is not None]
        mine = [i for i in card if same_side(i.get("team", ""), team)]
        nth = (inn or 1) - 1
        if about["multi"] and not inn:
            return [], about
        stated = mine[nth] if nth < len(mine) else None
        if stated:  # the scorecard's own batting rows
            falls = []
            for row in (stated.get("card") or {}).get("bat") or []:
                f = row.split("/")[0].split(".")
                if len(f) >= 8 and f[6].isdigit() and f[7] != RETIRED_CODE:
                    falls.append(int(f[6]))
            if (stated.get("card") or {}).get("bat") and len(falls) == stated.get("wickets"):
                out.append(("scorecard rows", sorted(falls), stated["runs"]))
            tape = [r for r in self.balls(match["match_id"], match["date"]) if same_side(r.get("team_name", ""), team)]
            numbers = sorted({int(r["innings"]) for r in tape})
            if nth < len(numbers):  # our own delivery rows, added up
                runs, falls, agree = 0, [], True
                for r in sorted((r for r in tape if int(r["innings"]) == numbers[nth]), key=lambda r: int(r["seq"])):
                    runs += int(r["total"] or 0)
                    if r.get("wicket") == "1" and r.get("dismissal") not in NOT_OUT:
                        falls.append(runs)
                        printed = SCORE.match(str(r.get("score") or ""))
                        agree = agree and bool(printed) and int(printed[1]) == runs
                if agree and runs == stated["runs"] and len(falls) == stated.get("wickets"):
                    out.append(("delivery rows", falls, runs))
        official = self.official(match["match_id"])
        if official:
            sides = [i for i in official.get("innings") or [] if not i.get("super_over") and same_side(i.get("team", ""), team)]
            if nth < len(sides):
                runs, falls = (sides[nth].get("penalty_runs") or {}).get("pre", 0), []
                for over in sides[nth].get("overs") or []:
                    for ball in over["deliveries"]:
                        runs += ball["runs"]["total"]
                        falls += [runs for w in ball.get("wickets") or [] if w.get("kind") not in NOT_OUT]
                out.append(("official ball-by-ball", falls, runs + (sides[nth].get("penalty_runs") or {}).get("post", 0)))
            card = card or [{"team": i.get("team"), "runs": sum(b["runs"]["total"] for o in i.get("overs") or [] for b in o["deliveries"]),
                             "wickets": sum(w.get("kind") not in NOT_OUT for o in i.get("overs") or [] for b in o["deliveries"] for w in b.get("wickets") or []),
                             "balls": sum(not ({"wides", "noballs"} & set(b.get("extras") or {})) for o in i.get("overs") or [] for b in o["deliveries"])}
                            for i in official.get("innings") or [] if not i.get("super_over")]
        overs = OVERS.get(match.get("match_type"))
        if overs and len(card) >= 1 and not about["multi"]:  # cut short from outside: an innings under 80% that did not end by itself
            outcome = (official or {}).get("info", {}).get("outcome") or {}
            rain = bool(outcome.get("method")) or bool(re.search(r"d/?l|vjd", str(match.get("result_margin") or ""), re.I))

            def ended(k: int) -> bool:
                i = card[k]
                return (i.get("wickets") or 0) >= 10 or (i.get("balls") or 0) >= 0.8 * overs * 6 or (k == 1 and not rain and i["runs"] > card[0]["runs"])
            about["short"] = not (len(card) >= 2 and ended(0) and ended(1))
        return out, about

    def judge(self, match: dict | None, team: str, inn: int, wicket: int, line: float) -> tuple[object, str]:
        """``("void" | (figure, outcome) | None, what it rests on or why it cannot be told)``."""
        if not match:
            return None, "no single finished match"
        sources, about = self.innings(match, team, inn if (match.get("match_type") in MULTI_DAY) else 0)
        if not sources:
            return None, "no source holds the whole innings"
        values, void = {}, False
        for name, falls, final in sources:
            if len(falls) >= wicket:
                values[name] = falls[wicket - 1]
            elif about["short"]:
                void = True
            else:
                values[name] = final
        if void and not values:
            return "void", " + ".join(n for n, *_ in sources)
        if void or len(set(values.values())) != 1:
            return None, "the sources disagree"
        value = next(iter(values.values()))
        return (value, "over" if value > line else "under" if value < line else "push"), " + ".join(values)


def market_of(record: dict) -> tuple[str, int, int] | None:
    name, inn = str(record.get("market") or "").strip(), 0
    for pattern in INNINGS:
        if found := pattern.search(name):
            inn, name = int(found[1]), pattern.sub("", name)
    found = MARKET.match(name)
    return (found["team"], int(found["a"] or found["b"]), inn) if found else None


def grade_of(bet: dict):
    return "void" if bet.get("void") else (bet.get("result"), bet.get("verdict")) if "verdict" in bet else None


def fall_numbers(doc: dict):
    """``(address, market, the dict that holds the line and its grade)`` for every fall-of-wicket number of a file."""
    for i, record in enumerate(doc.get("lines") or []):
        if market := market_of(record):
            yield ("lines", i, "latest"), market, record
            if isinstance(record.get("opened"), dict) and record["opened"].get("line") != record.get("line"):
                yield ("lines", i, "opened"), market, record["opened"]
    for key, move in (doc.get("moves") or {}).items():
        if market := market_of(move):
            for j, point in enumerate(move.get("points") or []):
                yield ("moves", key, j), market, point


def without_grades(doc: dict) -> dict:
    copy = json.loads(json.dumps(doc))
    for _, _, bet in fall_numbers(copy):
        for k in ("result", "verdict", "void"):
            bet.pop(k, None)
    return copy


def check(before: Path, after: Path, raw: Raw, since: str = "") -> dict:
    saved, corrected, rests, problems = Counter(), Counter(), Counter(), []
    names = {p.relative_to(before).as_posix() for p in before.glob("*/*.json")}
    others = {p.relative_to(after).as_posix() for p in after.glob("*/*.json")}
    problems += [("file only in one copy", n) for n in sorted(names ^ others)]
    for name in sorted(names & others):
        old, new = (json.loads((root / name).read_text(encoding="utf-8")) for root in (before, after))
        if since and str(old.get("start") or "") < since:  # both are UTC "YYYY-MM-DDTHH:MMZ"
            if old != new:
                problems.append(("a match from before the cut-off was changed", name))
            continue
        if without_grades(old) != without_grades(new):
            problems.append(("something other than a fall-of-wicket grade changed", name))
            continue
        match, looked = None, False
        for (address, market, a), (_, _, b) in zip(fall_numbers(old), fall_numbers(new), strict=True):
            was, now = grade_of(a), grade_of(b)
            if was is None:
                if now is not None:
                    problems.append(("a number that had no grade was given one", f"{name} {address}"))
                continue
            if not looked:
                match, looked = raw.match_of(old), True
            team, wicket, inn = market
            truth, basis = raw.judge(match, team, inn, wicket, a.get("line"))
            if truth is None:
                saved["cannot verify: " + basis] += 1
                corrected["cannot verify, left as saved" if was == now else "cannot verify, BUT CHANGED"] += 1
                if was != now:
                    problems.append(("changed without a second source", f"{name} {address} {was} -> {now}: {basis}"))
                continue
            saved["right" if was == truth else "wrong outcome" if "void" in (was, truth) or was[1] != truth[1] else "right outcome, wrong figure"] += 1
            rests[basis] += 1
            if now == truth:
                corrected["agrees"] += 1
            else:
                corrected["DISAGREES"] += 1
                problems.append(("disagrees", f"{name} {address} line {a.get('line')}: saved {was}, corrected {now}, raw files say {truth} ({basis})"))
    return {"saved": dict(saved), "corrected": dict(corrected), "rests_on": dict(rests), "problems": problems}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Second opinion on a fall-of-wicket correction")
    ap.add_argument("before")
    ap.add_argument("after")
    ap.add_argument("--data", default=str(Path(__file__).resolve().parents[1] / "data"))
    ap.add_argument("--base", help="the Base ball-by-ball archive")
    ap.add_argument("--since", default="", help="matches that started before this (UTC) must be untouched and are not judged")
    ap.add_argument("--report", help="write every problem to this file")
    args = ap.parse_args(argv)
    got = check(Path(args.before), Path(args.after), Raw(Path(args.data), Path(args.base) if args.base else None), args.since)
    if args.report:
        Path(args.report).write_text(json.dumps(got), encoding="utf-8")
    print(json.dumps({k: v for k, v in got.items() if k != "problems"}, indent=1))
    print("problems:", len(got["problems"]), Counter(p[0] for p in got["problems"]).most_common())
    for p in got["problems"][:12]:
        print("  ", *p)
    return 1 if got["problems"] else 0


if __name__ == "__main__":
    sys.exit(main())
