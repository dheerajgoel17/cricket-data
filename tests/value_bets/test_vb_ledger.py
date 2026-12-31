"""Internal edge-bet ledger: keys, 1u P&L, over/under settlement, upsert payload, archive join skip."""
import json

from value_bets import ledger, store


def test_bet_key_matches_alert_key():
    v = {"event_key": "e1", "market_type": "batter_runs", "team_scope": "", "selection": "X over 24.5",
         "line": 24.5, "side": "over"}
    assert ledger.bet_key(v) == store.alert_key(v)


def test_line_verdict_and_side_outcome():
    assert ledger.line_verdict(30, 24.5) == "cleared"
    assert ledger.line_verdict(20, 24.5) == "missed"
    assert ledger.line_verdict(24.5, 24.5) == "push"
    assert ledger.side_outcome("over", "cleared") == "won"
    assert ledger.side_outcome("over", "missed") == "lost"
    assert ledger.side_outcome("under", "cleared") == "lost"
    assert ledger.side_outcome("under", "missed") == "won"
    assert ledger.side_outcome("over", "push") == "push"


def test_pnl_u_flat_one_unit():
    assert ledger.pnl_u("won", 2.5) == 1.5
    assert ledger.pnl_u("won", 1.9) == 0.9
    assert ledger.pnl_u("lost", 2.5) == -1.0
    assert ledger.pnl_u("push", 2.5) == 0.0
    assert ledger.pnl_u("void", 2.5) == 0.0


def test_model_row_ou_open_and_unsettled_winner():
    ou = ledger.model_row({
        "event_key": "e", "match": "A vs B", "start_utc": "2026-11-01T10:00:00Z", "format": "T20",
        "gender": "male", "market_type": "batter_runs", "market": "X runs", "team_scope": "",
        "selection": "X over 24.5", "player_id": "p1", "player_team": "A", "line": 24.5, "side": "over",
        "best_odds": 1.9, "best_source": "s", "effective_odds_after_commission": 1.9,
        "fair_odds": 1.82, "lay_odds": 2.0, "back_liquidity": 50, "overround": 0.06, "implied_prob": 0.5263,
        "fair_prob": 0.55, "model_prob": 0.6, "market_prob": 0.5, "edge": 0.05, "edge_pct": 5.0,
        "fair_basis": "blend", "confidence": "medium", "why": "form", "notes": "2 sources",
        "n_sources": 2, "kelly_quarter_stake_pct": 1.2,
    }, seen_at="2026-11-01T01:00:00Z")
    assert ou["kind"] == "model" and ou["status"] == "open" and ou["stat"] == "runs" and ou["player_id"] == "p1"
    assert ou["fair_odds"] == 1.82 and ou["overround"] == 0.06 and ou["implied_prob"] == 0.5263
    assert ou["rates"]["n_sources"] == 2 and ou["notes"] == "2 sources"

    win = ledger.model_row({
        "event_key": "e", "match": "A vs B", "start_utc": "2026-11-01T10:00:00Z", "format": "T20",
        "gender": "male", "market_type": "match_winner", "market": "winner", "team_scope": "",
        "selection": "A", "line": None, "side": None, "best_odds": 1.8, "best_source": "s",
        "edge": 0.06, "edge_pct": 6.0, "fair_prob": 0.6, "fair_basis": "blend", "confidence": "low", "why": "",
    }, seen_at="2026-11-01T01:00:00Z")
    assert win["status"] == "unsettled"


def test_fancy_row_prefixed_key():
    r = ledger.fancy_row({
        "alert_id": "2026-11-01-a-v-b|overs_6|A|0|under", "match": "A vs B",
        "start_utc": "2026-11-01T10:00:00Z", "format": "T20", "key": "overs_6", "team": "A",
        "inn": 0, "side": "under", "line": 40.5, "best_odds": 2.1, "best_source": "bk",
        "hits": 10, "played": 15, "window": 20, "chance": 0.5, "edge": 0.2, "edge_pct": 20.0,
    }, seen_at="2026-11-01T01:00:00Z")
    assert r["kind"] == "fancy" and r["bet_key"].startswith("fancy|") and r["status"] == "open"
    assert r["hits"] == 10 and r["played"] == 15 and r["sample_window"] == 20
    assert r["implied_prob"] == ledger._implied(2.1) and r["market_prob"] == r["implied_prob"]


def test_settle_ou_from_archive(tmp_path, monkeypatch):
    root = tmp_path / "archive" / "2026-11"
    root.mkdir(parents=True)
    (root / "2026-11-01-a-v-b.json").write_text(json.dumps({
        "id": "2026-11-01-a-v-b", "match": "Alpha vs Beta", "start_utc": "2026-11-01T10:00:00Z",
        "lines": [{"pid": "p1", "stat": "runs", "line": 24.5, "team": "Alpha"}],
        "results": [{"pid": "p1", "stat": "runs", "value": 40}],
    }))
    open_row = {
        "bet_key": "k1", "kind": "model", "match": "Alpha vs Beta", "start_utc": "2026-11-01T10:00:00Z",
        "market_type": "batter_runs", "player_id": "p1", "stat": "runs", "inn": 0, "line": 24.5,
        "side": "over", "best_odds": 2.0, "status": "open",
    }
    patches = []

    def fake_list(base, key):
        return [open_row]

    def fake_patch(base, key, bet_key, upd, settled_at):
        patches.append((bet_key, upd))

    monkeypatch.setenv("SUPABASE_URL", "https://db.example.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "sb_secret_test")
    monkeypatch.setattr(ledger, "_list_open", fake_list)
    monkeypatch.setattr(ledger, "_patch_settled", fake_patch)
    out = ledger.settle(tmp_path / "archive")
    assert out["settled"] == 1
    assert patches[0][1]["status"] == "won" and patches[0][1]["pnl_u"] == 1.0
    assert patches[0][1]["result_value"] == 40


def test_settle_skips_when_no_archive_result(tmp_path, monkeypatch):
    (tmp_path / "archive" / "2026-11").mkdir(parents=True)
    (tmp_path / "archive" / "2026-11" / "x.json").write_text(json.dumps({
        "match": "Alpha vs Beta", "start_utc": "2026-11-01T10:00:00Z", "lines": [], "results": [],
    }))
    monkeypatch.setenv("SUPABASE_URL", "https://db.example.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "sb_secret_test")
    monkeypatch.setattr(ledger, "_list_open", lambda *a: [{
        "bet_key": "k", "kind": "model", "match": "Alpha vs Beta", "start_utc": "2026-11-01T10:00:00Z",
        "market_type": "batter_runs", "player_id": "p1", "stat": "runs", "inn": 0, "line": 24.5,
        "side": "over", "best_odds": 2.0, "status": "open",
    }])
    patches = []
    monkeypatch.setattr(ledger, "_patch_settled", lambda *a, **k: patches.append(a))
    out = ledger.settle(tmp_path / "archive")
    assert out["settled"] == 0 and out["left_open"] == 1 and not patches


def test_an_unplaced_player_stays_open_even_when_the_match_has_results(tmp_path, monkeypatch):
    (tmp_path / "archive" / "2026-11").mkdir(parents=True)
    (tmp_path / "archive" / "2026-11" / "x.json").write_text(json.dumps({
        "match": "Alpha vs Beta", "start_utc": "2026-11-01T10:00:00Z", "lines": [], "results": [{"pid": "p9", "stat": "runs", "value": 40}],
    }))
    monkeypatch.setenv("SUPABASE_URL", "https://db.example.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "sb_secret_test")
    monkeypatch.setattr(ledger, "_list_open", lambda *a: [{
        "bet_key": "k", "kind": "model", "match": "Alpha vs Beta", "start_utc": "2026-11-01T10:00:00Z",
        "market_type": "batter_runs", "selection": "Nobody Known over 24.5", "player_id": None, "stat": "runs", "inn": 0, "line": 24.5,
        "side": "over", "best_odds": 2.0, "status": "open",
    }])
    patches = []
    monkeypatch.setattr(ledger, "_patch_settled", lambda *a, **k: patches.append(a))
    out = ledger.settle(tmp_path / "archive")
    assert out["settled"] == 0 and out["left_open"] == 1 and not patches


def test_upsert_noop_without_secrets(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_KEY", raising=False)
    assert ledger.upsert_model([{"event_key": "e", "market_type": "batter_runs", "selection": "x",
                                 "line": 1, "side": "over", "best_odds": 2}])["skipped"] is True


def test_parse_alert_key_and_history_to_value():
    key = "male|Bangladesh|Zimbabwe|2026-10-17|batter_sixes||Najmul Hossain Shanto over 0.5|0.5|over"
    p = ledger.parse_alert_key(key)
    assert p["event_key"] == "male|Bangladesh|Zimbabwe|2026-10-17"
    assert p["market_type"] == "batter_sixes" and p["line"] == 0.5 and p["side"] == "over"
    assert ledger.player_name_from_selection(p["selection"]) == "Najmul Hossain Shanto"
    v = ledger.history_to_value({
        "alert_id": "abc", "alert_key": key, "alerted_at_ist": "2026-10-17 12:04 IST",
        "match": "Bangladesh vs Zimbabwe", "start_ist": "2026-10-17 17:00 IST",
        "market": "sixes", "selection": p["selection"], "best_odds": 3.4, "best_source": "s",
        "fair_odds": 3.046, "edge_pct": 11.62, "why": "x",
    })
    assert v["start_utc"] == "2026-10-17T11:30:00Z"
    assert v["stat"] == "sixes" and v["edge"] == 0.1162
    assert ledger.bet_key(v) == key


def test_resolve_player_id_from_archive_name():
    arc = {"lines": [
        {"pid": "p1", "stat": "sixes", "player": "Najmul Hossain Shanto", "book_name": "Shanto"},
        {"pid": "p2", "stat": "sixes", "player": "Other", "book_name": "Other"},
    ], "results": {}}
    row = {"selection": "Najmul Hossain Shanto over 0.5", "stat": "sixes"}
    assert ledger.resolve_player_id(row, arc) == "p1"
    assert ledger.resolve_player_id({**row, "player_id": "px"}, arc) == "px"


def test_backfill_history_file(tmp_path, monkeypatch):
    p = tmp_path / "alerts_history.jsonl"
    key = "male|A|B|2026-10-17|batter_runs||X over 24.5|24.5|over"
    p.write_text(json.dumps({
        "alert_id": "1", "alert_key": key, "alerted_at_ist": "2026-10-17 12:00 IST",
        "match": "A vs B", "start_ist": "2026-10-17 17:00 IST", "market": "runs",
        "selection": "X over 24.5", "best_odds": 1.9, "best_source": "s",
        "fair_odds": 1.8, "edge_pct": 5.0, "why": "",
    }) + "\n")
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_KEY", raising=False)
    out = ledger.backfill_history(p)
    assert out["parsed"] == 1 and out["unique"] == 1 and out["skipped"] is True


def test_fetch_by_keys_url_encodes_spaces():
    """Fancy bet_keys carry team names with spaces; a raw space crashes http.client (InvalidURL)."""
    seen = []

    def fake_req(method, url, key, data=None, headers=None, timeout=60):
        seen.append(url)
        return 200, b"[]"

    ledger._req, prev = fake_req, ledger._req
    try:
        out = ledger._fetch_by_keys(
            "https://db.example.invalid", "k",
            ["fancy|2026-11-05-a-v-b|team_total_runs|Adelaide Strikers Women|0|under"],
        )
    finally:
        ledger._req = prev
    assert out == {} and len(seen) == 1
    assert " " not in seen[0].split("?", 1)[1]  # query string has no raw spaces
    assert "Adelaide%20Strikers%20Women" in seen[0]


def _file(root, name, match, start, results=(), lines=(), **extra):
    (root / "2026-12").mkdir(parents=True, exist_ok=True)
    (root / "2026-12" / f"{name}.json").write_text(json.dumps({
        "match": match, "start_utc": start,
        "lines": [{"pid": p, "stat": "runs", "line": line, "team": "Alpha"} for p, line in lines],
        "results": [{"pid": p, "stat": "runs", "value": v} for p, v in results], **extra,
    }))


def _bet(**kw):
    return {"bet_key": "k", "kind": "model", "match": "Alpha vs Beta", "start_utc": "2026-12-10T10:00:00Z", "gender": "female",
            "market_type": "batter_runs", "player_id": "p1", "stat": "runs", "inn": 0, "line": 20.5, "side": "under",
            "best_odds": 1.8, "status": "open", **kw}


def _settle(tmp_path, monkeypatch, *bets):
    got = {}
    monkeypatch.setenv("SUPABASE_URL", "https://db.example.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "sb_secret_test")
    monkeypatch.setattr(ledger, "_list_open", lambda *a: list(bets))
    monkeypatch.setattr(ledger, "_patch_settled", lambda base, key, bet_key, upd, at: got.__setitem__(bet_key, upd))
    ledger.settle(tmp_path)
    return got


def test_settle_reads_the_result_from_a_second_file_of_the_match(tmp_path, monkeypatch):
    # one match filed twice: the first file has no result for p1, the other says 32, so under 20.5 is lost
    _file(tmp_path, "a", "Alpha Women vs Beta Women", "2026-12-10T10:00:00Z", results=[("p9", 4)], lines=[("p9", 9.5)])
    _file(tmp_path, "b", "Alpha (W) vs Beta (W)", "2026-12-10T10:30:00Z", results=[("p1", 32)], lines=[("p1", 20.5)])
    got = _settle(tmp_path, monkeypatch, _bet())
    assert got["k"]["status"] == "lost" and got["k"]["result_value"] == 32 and got["k"]["pnl_u"] == -1.0


def test_settle_never_takes_a_mens_figure_for_a_womens_bet(tmp_path, monkeypatch):
    _file(tmp_path, "men", "Alpha vs Beta", "2026-12-10T10:00:00Z", results=[("p1", 90)], lines=[("p1", 20.5)])
    _file(tmp_path, "women", "Alpha Women vs Beta Women", "2026-12-10T10:00:00Z", results=[("p1", 3)], lines=[("p1", 20.5)])
    got = _settle(tmp_path, monkeypatch, _bet(), _bet(bet_key="m", gender="male"))
    assert got["k"]["result_value"] == 3 and got["k"]["status"] == "won"
    assert got["m"]["result_value"] == 90 and got["m"]["status"] == "lost"


def test_settle_keeps_a_double_header_and_rival_schedule_ids_apart(tmp_path, monkeypatch):
    # the second match of the day starts four hours later; its figure must not grade the first match's bet
    _file(tmp_path, "first", "Alpha Women vs Beta Women", "2026-12-10T10:00:00Z", lines=[("p1", 20.5)])
    _file(tmp_path, "second", "Alpha Women vs Beta Women", "2026-12-10T14:00:00Z", results=[("p1", 50)], lines=[("p1", 20.5)])
    assert _settle(tmp_path, monkeypatch, _bet()) == {}
    # two files an hour apart that the schedule knows as different matches
    _file(tmp_path, "first", "Alpha Women vs Beta Women", "2026-12-10T10:00:00Z", lines=[("p1", 20.5)], fixture={"match_id": "one"})
    _file(tmp_path, "second", "Alpha Women vs Beta Women", "2026-12-10T11:00:00Z", results=[("p1", 50)], fixture={"match_id": "two"})
    assert _settle(tmp_path, monkeypatch, _bet()) == {}


def test_settle_does_not_void_a_bet_for_want_of_a_figure(tmp_path, monkeypatch):
    # the match is graded and p1 was priced, but no file has a figure for them: that is not proof they sat out
    _file(tmp_path, "a", "Alpha Women vs Beta Women", "2026-12-10T10:00:00Z", results=[("p9", 40)], lines=[("p1", 20.5), ("p9", 9.5)])
    top = _bet(bet_key="t", market_type="top_batter_match", line=None, side=None)
    assert _settle(tmp_path, monkeypatch, _bet(), top) == {}


def test_summary_counts_a_bet_entered_twice_once(tmp_path, monkeypatch):
    def row(key, match, start, status, pnl, seen, **kw):
        return _bet(bet_key=key, match=match, start_utc=start, status=status, pnl_u=pnl, first_seen_at=seen, selection="P One under 20.5", **kw)

    rows = [
        row("a", "Alpha Women vs Beta Women", "2026-12-10T10:00:00Z", "won", 0.8, "2026-12-09T01:00:00Z"),
        row("b", "Alpha (W) vs Beta (W)", "2026-12-10T10:30:00Z", "won", 0.9, "2026-12-09T02:00:00Z"),  # same bet, other spelling
        row("v", "Alpha Women vs Beta Women", "2026-12-10T10:00:00Z", "void", 0.0, "2026-12-08T01:00:00Z", line=30.5),
        row("g", "Alpha W vs Beta W", "2026-12-10T10:00:00Z", "lost", -1.0, "2026-12-09T03:00:00Z", line=30.5),  # graded copy beats the void one
        row("d", "Alpha Women vs Beta Women", "2026-12-10T14:00:00Z", "lost", -1.0, "2026-12-09T01:00:00Z"),  # second match of the day
        row("m", "Alpha vs Beta", "2026-12-10T10:00:00Z", "won", 0.8, "2026-12-09T01:00:00Z", gender="male"),
    ]
    monkeypatch.setenv("SUPABASE_URL", "https://db.example.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "sb_secret_test")
    monkeypatch.setattr(ledger, "_fetch_all_settled", lambda *a: rows)
    doc = ledger.summary(tmp_path / "pnl.json")
    # counted: a (+0.8), g (-1), d (-1), m (+0.8)
    assert doc["n"] == 4 and doc["repeats_not_counted"] == 2 and doc["pnl_u"] == -0.4
