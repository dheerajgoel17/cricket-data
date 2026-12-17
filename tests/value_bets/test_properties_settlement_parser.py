"""Property, metamorphic and archived-corpus checks at the settlement/parser boundaries (TOOL-3).

Every example is generated locally from a fixed seed (no network, credentials or repository state), and the
archived results are read from the committed archive.  The properties are deliberately stated against a
simple independent oracle, so a future rewrite of the pure helpers has something to disagree with.
"""
from __future__ import annotations

import datetime as dt
import json
import math
import re
import tempfile
from functools import lru_cache
from pathlib import Path

from hypothesis import example, given, settings
from hypothesis import strategies as st

from cricket_site import parse as site_parse
from value_bets import archive, ledger, tips_settle
from value_bets.tips_parse import parse_odds_words, parse_tip_text, tip_market_text

ARCHIVE_ROOT = Path(__file__).resolve().parents[2] / "value_bets" / "archive"
ARCHIVE_START = "2026-11-01T10:00:00Z"
ARCHIVE_NOW = dt.datetime(2026, 11, 1, 12, 0, tzinfo=dt.timezone.utc)
MATCH = "Alpha vs Beta"
FID = archive.fixture_id(ARCHIVE_START, "Alpha", "Beta")


def props(max_examples: int = 100):
    """Small deterministic Hypothesis runs: fast in the normal pytest job, no example database."""
    return settings(max_examples=max_examples, deadline=None, derandomize=True, database=None)


# ---- line verdicts and P&L ----------------------------------------------------------------


@given(
    value=st.integers(-500, 500).map(lambda n: n / 2),
    line=st.integers(-500, 500).map(lambda n: n / 2),
    offset=st.integers(-100, 100),
)
@props(150)
def test_a_line_verdict_is_the_sign_of_value_minus_line_whatever_the_scale(value, line, offset):
    verdict = ledger.line_verdict(value, line)
    assert verdict == ("cleared" if value > line else "missed" if value < line else "push")
    assert ledger.line_verdict(value + offset, line + offset) == verdict
    assert ledger.line_verdict(-value, -line) == {"cleared": "missed", "missed": "cleared", "push": "push"}[verdict]
    assert ledger.line_verdict(value, None) == "push"
    assert ledger.side_outcome("over", ledger.line_verdict(value, None)) == "push"


@given(
    value=st.integers(-500, 500).map(lambda n: n / 2),
    line=st.integers(-500, 500).map(lambda n: n / 2),
    side=st.sampled_from(["over", "under"]),
)
@props(150)
def test_over_and_under_awards_are_complements_and_a_push_pays_nothing(value, line, side):
    verdict = ledger.line_verdict(value, line)
    here = ledger.side_outcome(side, verdict)
    there = ledger.side_outcome("under" if side == "over" else "over", verdict)
    assert (here, there) == ("push", "push") if verdict == "push" else {here, there} == {"won", "lost"}
    assert ledger.pnl_u(here, 2.0) == {"won": 1.0, "lost": -1.0, "push": 0.0}[here]


@given(
    odds=st.floats(min_value=1.01, max_value=1000.0, allow_nan=False, allow_infinity=False),
    units=st.floats(min_value=0.01, max_value=1000.0, allow_nan=False, allow_infinity=False),
    action=st.sampled_from(["back", "lay"]),
)
@props(100)
def test_a_push_or_void_is_flat_and_a_loss_is_bounded_by_the_stake(odds, units, action):
    assert ledger.pnl_u("push", odds) == ledger.pnl_u("void", odds) == 0.0
    assert ledger.pnl_u("lost", odds) == -1.0
    assert ledger.pnl_u("won", odds) == round(odds - 1.0, 4)
    assert tips_settle.tip_pnl_u("push", odds, action=action, units=units) == 0.0
    assert tips_settle.tip_pnl_u("void", odds, action=action, units=units) == 0.0
    assert tips_settle.tip_pnl_u("lost", odds, action=action, units=units) == round(-units, 4)
    won = tips_settle.tip_pnl_u("won", odds, action=action, units=units)
    assert won == round(units * (odds - 1.0) if action == "back" else units / (odds - 1.0), 4)
    assert won >= 0


# ---- the 80% void rule --------------------------------------------------------------------


# fmt, scheduled overs, balls per over (the formats whose summary markets use the 80% rule)
LIMITED_OVER_FORMATS = ((0, 20, 6), (1, 50, 6), (3, 20, 5), (4, 10, 6), (5, 60, 6))


@given(
    fmt=st.sampled_from(LIMITED_OVER_FORMATS),
    scheduled=st.integers(1, 60),
    deltas=st.tuples(st.integers(-30, 30), st.integers(-30, 30)),
    wickets=st.tuples(st.integers(0, 9), st.integers(0, 9)),
    extra=st.tuples(st.integers(0, 30), st.integers(0, 30)),
)
@props(150)
def test_the_80_percent_void_rule_is_a_threshold_in_both_innings_and_never_goes_backwards(
    fmt, scheduled, deltas, wickets, extra
):
    kind, default_overs, bpo = fmt
    overs = min(scheduled, default_overs)
    need = round(site_parse.OVERS_QUAL * overs * bpo)
    balls = [max(0, need + d) for d in deltas]

    def match(two_innings):
        return {"fmt": kind, "overs": overs, "bpo": bpo, "res": 0, "dls": 0, "days": 1, "winner": None,
                "innings": [{"team": "A", "balls": two_innings[0], "wkts": wickets[0]},
                            {"team": "B", "balls": two_innings[1], "wkts": wickets[1]}]}

    assert bool(site_parse.qualifies(match(balls))) == (balls[0] >= need and balls[1] >= need)
    more = [balls[0] + extra[0], balls[1] + extra[1]]
    assert site_parse.qualifies(match(more)) >= site_parse.qualifies(match(balls))


@given(
    days=st.integers(1, 6),
    res=st.sampled_from([0, 1, 3]),
    balls=st.tuples(st.integers(0, 2000), st.integers(0, 2000)),
)
@props(100)
def test_a_drawn_test_needs_its_overs_but_a_decided_test_always_stands(days, res, balls):
    need = 300 if days >= 5 else 200
    m = {"fmt": 2, "overs": 0, "bpo": 6, "res": res, "days": days,
         "innings": [{"balls": balls[0], "wkts": 5}, {"balls": balls[1], "wkts": 5}]}
    assert bool(site_parse.qualifies(m)) == (res in (0, 1) or balls[0] + balls[1] >= need * 6)


# ---- archive settlement: extraction and replay --------------------------------------------


PIDS = st.sampled_from(["p1", "p2", "p3"])
STATS = st.sampled_from(["runs", "fours", "wickets"])
ENTRY = st.tuples(
    PIDS,
    STATS,
    st.sampled_from([0, 1, 2]),
    st.one_of(st.none(), st.integers(0, 200)),
    st.sampled_from(["final", "out", "live"]),
    st.booleans(),
)


@given(entries=st.lists(ENTRY, max_size=8), match_final=st.booleans())
@props(80)
def test_match_results_depends_on_the_facts_not_the_order_or_duplicates(entries, match_final):
    lines = []
    for pid, stat, inn, value, state, not_in_xi in entries:
        line = {"pid": pid, "stat": stat, "state": state, "notInXI": not_in_xi}
        if inn:
            line["inn"] = inn
        if value is not None:
            line["value"] = value
        lines.append(line)
    m = {"status": "final" if match_final else "live", "lines": lines}

    seen: dict[tuple[str, str, int], set] = {}
    for pid, stat, inn, value, state, not_in_xi in entries:
        if (match_final or inn) and state == "final" and value is not None and not not_in_xi:
            seen.setdefault((pid, stat, inn), set()).add(value)
    want = {key: next(iter(values)) for key, values in seen.items() if len(values) == 1}

    assert archive.match_results(m) == want
    assert archive.match_results({**m, "lines": list(reversed(lines))}) == want
    assert archive.match_results({**m, "lines": lines + lines}) == want


def _write_archive(root: Path, lines: list[dict]) -> Path:
    path = root / ARCHIVE_START[:7] / f"{FID}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"id": FID, "match": MATCH, "start_utc": ARCHIVE_START, "lines": lines,
                                "results": []}), encoding="utf-8")
    return path


def _live(match_id: str, entries: list[tuple], value_index: int) -> dict:
    lines = []
    for pid, stat, inn, first, second in entries:
        line = {"pid": pid, "stat": stat, "value": (first, second)[value_index], "state": "final", "line": 10.5}
        if inn:
            line["inn"] = inn
        lines.append(line)
    return {"matches": [{"id": match_id, "status": "final", "start": ARCHIVE_START,
                         "teams": [{"name": "Alpha"}, {"name": "Beta"}], "lines": lines}]}


def _read_results(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")).get("results", [])


SETTLE_ENTRY = st.tuples(
    PIDS,
    STATS,
    st.sampled_from([0, 1]),
    st.integers(0, 80),
    st.integers(0, 80),
)
_SETTLE_CASES = st.lists(SETTLE_ENTRY, max_size=5, unique_by=lambda row: row[:3])


@given(entries=_SETTLE_CASES)
@props(30)
def test_settle_replay_is_idempotent_and_the_read_order_does_not_matter(entries):
    lines = [{"pid": pid, "stat": stat, **({"inn": inn} if inn else {}), "line": 10.5}
             for pid, stat, inn, _first, _second in entries]
    first, second = _live("m1", entries, 0), _live("m1", entries, 1)
    want = {(pid, stat, inn): a for pid, stat, inn, a, b in entries if a == b}
    want_rows = sorted(({"pid": pid, "stat": stat, **({"inn": inn} if inn else {}), "value": value}
                        for (pid, stat, inn), value in want.items()),
                       key=lambda row: (row["pid"], row["stat"], row.get("inn", 0)))

    with tempfile.TemporaryDirectory() as tmp:
        one, two, three = (Path(tmp) / name for name in ("one", "two", "three"))
        path = _write_archive(one, lines)
        written, bad = archive.settle(one, [first, second], ARCHIVE_NOW)
        assert bad == [] and written == ([FID] if want else [])
        assert _read_results(path) == want_rows
        before = path.read_bytes()
        assert archive.settle(one, [first, second], ARCHIVE_NOW) == ([], [])
        assert path.read_bytes() == before, "a replay of the same snapshot writes nothing"

        _write_archive(two, lines)
        archive.settle(two, [second, first], ARCHIVE_NOW)
        assert _read_results(two / ARCHIVE_START[:7] / f"{FID}.json") == want_rows

        _write_archive(three, lines)
        reversed_reads = [{"matches": [{**body["matches"][0], "lines": list(reversed(body["matches"][0]["lines"]))}]}
                          for body in (first, second)]
        archive.settle(three, reversed_reads, ARCHIVE_NOW)
        assert _read_results(three / ARCHIVE_START[:7] / f"{FID}.json") == want_rows


# ---- tip parsing: normalisation, safety and bounds ----------------------------------------


@given(
    text=st.text(max_size=300),
    key=st.sampled_from(["tc_edge", "the_boss", "someone_else"]),
)
@props(100)
def test_tipster_normalisation_is_idempotent_and_other_tipsters_are_left_alone(text, key):
    once = tip_market_text(text, key)
    assert tip_market_text(once, key) == once
    if key not in ("tc_edge", "the_boss"):
        assert once == text


@given(st.text(max_size=200))
@props(100)
def test_reading_a_post_does_not_depend_on_whitespace_around_it(text):
    assert parse_tip_text(text) == parse_tip_text("  " + text + "  \n\n")


_TIP_ATOMS = (
    "over", "under", "yes", "no", "not", "runs", "fours", "sixes", "wickets", "balls", "overs",
    "total", "team", "match", "innings", "1st", "2nd", "first", "second", "premium", "fall", "of",
    "wicket", "lambi", "bat", "valid", "only", "if", "@", "at", "stake", "units", "u", "points",
    "half", "small", "big", "low", "evens", "to", "score", "face", "draw", "back", "lay", "laid",
    "T20", "ODI", "Test", "vs", "v", "#", ":", ".", ",", "(", ")", "/", "+", "%", "✅", "❌",
    "—", "’", "Karachi", "India", "Australia", "North Stars", "five", "one", "twenty", "point",
    "fifty", "no boundary", "boundaries", "session", "match total", "player performance", "PP",
)
_TIP_ATOM = st.sampled_from(_TIP_ATOMS)
_SMALL_NUMBER = st.one_of(
    st.integers(0, 999).map(str),
    st.integers(0, 999).map(lambda n: f"{n}.5"),
)
# Over 308 digits float() is +inf: the parser must not crash on it or return it as a number.
_HUGE_NUMBER = st.integers(310, 420).map(lambda n: "9" * n)
_TIP_LINE = st.lists(st.one_of(_TIP_ATOM, _SMALL_NUMBER, _HUGE_NUMBER), min_size=1, max_size=12).map(" ".join)
_TIP_TEXT = st.lists(_TIP_LINE, min_size=1, max_size=4).map("\n".join)


@given(_TIP_TEXT)
@example("IND fall of 4 wicket Runs " + "1" * 400 + " Not")
@example("IND to score 10 overs Yes " + "1" * 400)
@example("India over " + "9" * 400)
@example("Virat Kohli Over 24.5 runs @ " + "9" * 400)
@props(120)
def test_parsing_any_text_is_total_and_a_pick_is_finite_and_in_domain(text):
    pick = parse_tip_text(text)  # must not raise, whatever the OCR or the post says
    if pick is None:
        return
    assert isinstance(pick, dict)
    if pick.get("kind") is not None:
        assert pick["kind"] in ("prop", "fancy")
    if pick.get("side") is not None:
        assert pick["side"] in ("over", "under")
    if pick.get("line") is not None:
        assert isinstance(pick["line"], (int, float)) and math.isfinite(pick["line"])
    if pick.get("odds") is not None:
        assert isinstance(pick["odds"], (int, float)) and math.isfinite(pick["odds"]) and pick["odds"] >= 1.01
    if pick.get("units") is not None:
        assert 0 < pick["units"] <= 1000
    if pick.get("intent") is not None:
        assert pick["intent"] in ("tip", "commentary", "result_update")


@given(st.text(max_size=200))
@example("9" * 400 + " point five")
@props(100)
def test_odds_words_only_return_a_finite_decimal_price(text):
    price = parse_odds_words(text)
    assert price is None or (isinstance(price, (int, float)) and math.isfinite(price) and price >= 1.01)


# ---- archived-corpus differential pass ----------------------------------------------------


@lru_cache(maxsize=1)
def _archived_results() -> tuple[tuple[Path, dict], ...]:
    docs = []
    for path in sorted(ARCHIVE_ROOT.glob("*/*.json")):
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(doc, dict) and doc.get("results"):
            docs.append((path, doc))
    return tuple(docs)


def _result_lines(results: list[dict]) -> list[dict]:
    return [{"pid": row["pid"], "stat": row["stat"], **({"inn": row["inn"]} if row.get("inn") else {}),
             "line": 0, "value": row["value"], "state": "final"} for row in results]


def test_the_archived_results_are_the_final_snapshot_replay():
    """Differential on the committed archive: the stored results are exactly what the pure match_results
    reads from a final snapshot rebuilt from those lines, for every archived result (ids, innings, values)."""
    docs = _archived_results()
    assert len(docs) >= 300, "the archived corpus is missing or was moved"
    checked = 0
    for path, doc in docs:
        results = doc["results"]
        keys = [(row["pid"], row["stat"], row.get("inn", 0)) for row in results]
        assert keys == sorted(keys) and len(keys) == len(set(keys)), path
        want = dict(zip(keys, (row["value"] for row in results), strict=True))
        m = {"id": doc.get("id"), "status": "final", "lines": _result_lines(results)}
        assert archive.match_results(m) == want, path
        assert archive.match_results(m) == archive.match_results(m), path
        checked += len(results)
    assert checked >= 3000, checked


def test_every_archived_result_file_replays_through_settle_without_a_write():
    """The other side of the archive differential: settle() with the archived values as both reads sees
    nothing left to add or change, so the file bytes stay exactly as committed."""
    docs = _archived_results()
    assert docs
    with tempfile.TemporaryDirectory() as tmp:
        for n, (path, doc) in enumerate(docs):
            fixture = doc.get("fixture") or {}
            a, b = fixture.get("a"), fixture.get("b")
            if not (a and b):
                sides = re.split(r"\s+vs\s+", doc.get("match") or "", maxsplit=1, flags=re.I)
                if len(sides) != 2:
                    continue
                a, b = sides
            results = doc["results"]
            match = {"id": doc.get("id"), "status": "final", "start": doc.get("start_utc"),
                     "teams": [{"name": a}, {"name": b}], "lines": _result_lines(results)}
            root = Path(tmp) / str(n)
            target = root / path.parent.name / path.name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(path.read_bytes())
            before = target.read_bytes()
            written, bad = archive.settle(root, [{"matches": [match]}, {"matches": [match]}], ARCHIVE_NOW)
            assert (written, bad) == ([], []), path
            assert target.read_bytes() == before, path
