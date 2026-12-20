

def test_receipt_reply_is_not_a_new_entry():
    from value_bets.tips_poll import drop_receipts

    play = {"id": "tg:-1:334", "pick": {"market": "team_total_fours", "side": "over", "line": 11.5, "team": "WP"}}
    receipt = {"id": "tg:-1:335", "pick": {"market": "team_total_fours", "side": "over", "line": 11.5, "team": "wp"}}
    again = {"id": "tg:-1:336", "pick": {"market": "team_total_fours", "side": "over", "line": 12.5, "team": "WP"}}
    assert drop_receipts([receipt], [play]) == []
    assert drop_receipts([again], [play]) == [again]  # a different line is a repeat entry and keeps its own stake and price
    assert drop_receipts([receipt], []) == [receipt]


def test_stake_sized_lays_are_stored_as_liability():
    from value_bets.tips_poll import _payload

    pick = {"intent": "tip", "kind": "fancy", "market": "match_winner", "side": "under", "line": 0.5, "action": "lay", "units": 2.0, "odds": 1.5, "liability_u": 2.0, "team": "India U19"}
    stake = {"tipster_key": "x_iamenaam", "name": "Enaam", "lay_units": "stake"}
    other = {"tipster_key": "the_boss", "name": "Boss"}
    assert _payload(stake, source="telegram", ext_id="x:1", text="INDIA U19 LAID AT 1.5 TWO STAKES", posted_at="2026-11-08T10:56:00Z", announced_pick=pick)["units"] == 1.0
    assert _payload(other, source="telegram", ext_id="x:2", text="Laying India U19 1.5 with 2 points", posted_at="2026-11-08T10:56:00Z", announced_pick=pick)["units"] == 2.0
    # The reviewed case: 2 stakes at 1.58 is 1.16 units of liability, not 2u.
    exact = {**pick, "odds": 1.58, "liability_u": 2.0}
    assert _payload(stake, source="telegram", ext_id="x:3", text="THUNDES LAID AT 1.58 2 STAKES #BBL16", posted_at="2026-12-19T09:48:19Z", announced_pick=exact)["units"] == 1.16


def test_a_first_read_of_the_x_feed_ignores_posts_older_than_two_months(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from value_bets import tips_poll, tips_x

    now = datetime.now(timezone.utc)
    posts = [{"id": "1", "text": "Hobart To Score Over 150.5 @ Evens", "posted_at": (now - timedelta(days=3)).isoformat()},
             {"id": "2", "text": "Old Team Over 150.5 @ Evens", "posted_at": (now - timedelta(days=400)).isoformat()}]
    monkeypatch.setattr(tips_x, "fetch_handle_timeline", lambda handle, **kw: list(posts))
    tips, _ = tips_poll.collect([{"tipster_key": "x_t", "name": "T", "x_handle": "t"}], {"tg": {}, "x": {}}, avatars=False)
    assert [t["id"] for t in tips] == ["x:1"]


def test_x_parlay_poll_reads_the_attached_photo(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from value_bets import tips_ocr, tips_poll, tips_x

    photo = "https://pbs.twimg.com/media/ticket.jpg"
    post = {"id": "1", "text": "Playing this parlay", "photo_url": photo,
            "posted_at": (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()}
    monkeypatch.setattr(tips_x, "fetch_handle_timeline", lambda handle, **kwargs: [post])

    def read_image(url, **kwargs):
        assert url == photo
        return ("Karnataka U23 - Jammu And Kashmiri\nKarnataka U23 1.50\nWinner (Incl. Super Over)\n"
                "Assam U23 - Uttar Pradesh U23\nUttar Pradesh U23 1.60\nWinner (Incl. Super Over)\n"
                "Total odds: 2.40")

    monkeypatch.setattr(tips_ocr, "ocr_public_photo", read_image)
    (row,), state = tips_poll.collect([{"tipster_key": "example", "x_handle": "example"}], {}, avatars=False)
    assert (row["id"], row["pick"]["kind"], row["pick"]["odds"]) == ("x:1", "parlay", 2.40)
    assert state["x"]["example"] == 1


def test_a_telegram_post_that_shares_the_tipsters_own_x_post_with_a_line_of_chatter_is_read_through_the_link():
    from value_bets.tips_poll import _own_link

    link = "https://x.com/kad75263/status/2121238551350349846?a=QQZipsNcT4u8JH0lGac&s=46"
    assert _own_link(link, "kad75263") == "2121238551350349846"
    assert _own_link(f"{link} Go and check bet there 🤝 If maximum like then will post good parley", "kad75263") == "2121238551350349846"
    assert _own_link(f"{link} Go and check bet there", "someoneelse") == ""
    assert _own_link("Total fours under 46.5 Australia vs England https://x.com/kad75263/status/2121238551350349846", "kad75263") == ""  # the post is a pick itself


def test_parlay_is_one_ticket_and_requires_every_leg():
    from value_bets.tips_poll import _announced_rows

    caption = "Playing this parley\nThree events"
    text = (caption + "\n1. Karnataka to win @ 1.50\n2. Uttar Pradesh to win @ 1.60\n"
            "3. Any player to score 50 in first innings yes Assam vs Bengal @ 1.20\nCombined odds: 2.9\n2 units")
    args = dict(ext_id="tg:example:1", source="telegram", posted_at="2026-11-30T19:02:12Z")
    assert _announced_rows({}, text=caption, **args) == []
    assert _announced_rows({}, text=text.replace("@ 1.60", ""), **args) == []
    assert _announced_rows({}, text="\n".join(text.splitlines()[:4]), **args) == []
    row, = _announced_rows({}, text=text, **args)
    assert row["id"] == args["ext_id"]
    assert row["units"] == 2
    assert row["pick"]["odds"] == 2.9
    assert [leg["market"] for leg in row["pick"]["legs"]] == ["match_winner", "match_winner", "first_innings_top_score"]
    assert row["pick"]["legs"][-1]["line"] == 49.5


def test_public_parlay_poll_reads_the_slip_when_preview_photo_fails(monkeypatch):
    from value_bets import tips_ocr, tips_poll, tips_tg_private, tips_tg_public

    caption = "Playing this parley\nThree good event there\nLast one is any player to score 50 in first innings yes"
    image = """Karnataka U23 - Jammu And Kashiii...
@ Karnataka U23
Winner (Incl. Super Over)
Assam U23 - Uttar Pradesh U23
Uttar Pradesh U23
Winner (Incl. Super Over)
South Africa A - England Lions
Yes
¥)
1st Innings - Any Player to Scor...
1.16
1.27
1.22"""
    inline_image = """Karnataka U23 - Jammu And Kashnii... x
Karnataka U23 1.16
Winner (Incl. Super Over)
Assam U23 - Uttar Pradesh U23 x
gi Uttar Pradesh U23 1.27
Winner (Incl. Super Over)
South Africa A - England Lions x
Yes 1.22
eA
1st Innings - Any Player to Scot..."""
    from value_bets.tips_parse import parse_parlay

    for ocr in (image, inline_image):
        assert [leg["odds"] for leg in parse_parlay(caption, image=ocr)["legs"]] == [1.16, 1.27, 1.22]
        assert parse_parlay(caption, image=ocr.replace("1.16", "116")) is None
        assert parse_parlay(caption, image=ocr + "\nTotal odds: 1.81")["odds"] == 1.81
    post = {"id": "1", "text": caption, "photo_url": "https://example.test/ticket.jpg", "posted_at": "2026-11-30T19:02:12Z"}
    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", lambda channel, **kwargs: [post])
    monkeypatch.setattr(tips_ocr, "ocr_public_photo", lambda url, **kwargs: "")

    def photo(channel, message_id):
        assert (channel, message_id) == ("example", 1)
        return inline_image

    monkeypatch.setattr(tips_tg_private, "public_photo_ocr", photo)
    channel = {"tipster_key": "example", "tg_channel": "example"}
    (row,), state = tips_poll.collect([channel], {}, avatars=False, telegram_only=True)
    assert state["tg"]["example"] == 1
    assert row["id"] == "tg:example:1"
    assert row["text"] == caption
    assert row["pick"]["kind"] == "parlay"
    first, second, third = row["pick"]["legs"]
    assert (first["team"], first["market"], first["odds"]) == ("Karnataka U23", "match_winner_super_over", 1.16)
    assert (second["team"], second["match_a"], second["odds"]) == ("Uttar Pradesh U23", "Assam U23", 1.27)
    assert (third["match_a"], third["match_b"], third["line"], third["odds"]) == ("South Africa A", "England Lions", 49.5, 1.22)


def test_own_link_takes_the_shared_tweet_not_the_one_it_replies_to():
    from value_bets.tips_poll import _own_link

    lay = "https://x.com/iamenaam/status/2127730400726491215?a=I_-WhUPqxLsHw_vO5SM&s=19"
    exit_ = "https://x.com/iamenaam/status/2127732296417714682?a=AoBNkhs7YvHnRODa0qw&s=19"
    assert _own_link(f"{lay}\n{exit_}", "iamenaam") == "2127732296417714682"


def test_exit_and_shift_posts_are_updates_even_when_they_share_an_x_link():
    from value_bets.tips_poll import _is_update

    assert _is_update("EXITED AT 1.37 SA A\n\nWill see later.\n\nOne wkt here could fuck us up")
    assert _is_update("GREENING UP AT 1.43 ENG A BOYS")
    assert _is_update("Shifted all profits on ENG A at 2.4")
    assert not _is_update("SA A LAID AT 1.52\n2 STAKES")


def test_a_post_without_a_price_takes_its_sides_price_from_the_attached_board(monkeypatch):
    from value_bets import tips_ocr
    from value_bets.tips_poll import _board_odds

    monkeypatch.setattr(tips_ocr, "board_odds", lambda url, line=None: {"over": 1.90, "under": 1.75} if line == 17.5 else {})
    rows = [{"id": "x", "pick": {"kind": "fancy", "side": "under", "line": 17.5, "action": "back", "odds": 1.85}}]
    assert _board_odds(rows, "Total sixes under 17.5\n\n18 high line there", "https://example.invalid/p.jpg")[0]["pick"]["odds"] == 1.75
    rows = [{"id": "x", "pick": {"kind": "fancy", "side": "under", "line": 17.5, "action": "back", "odds": 1.85}}]
    assert _board_odds(rows, "Total sixes under 17.5 @ 1.80", "https://example.invalid/p.jpg")[0]["pick"]["odds"] == 1.85  # the post's own price wins (read elsewhere)
    assert _board_odds(rows, "Total sixes under 17.5", "")[0]["pick"]["odds"] == 1.85
    lay = [{"id": "y", "pick": {"kind": "fancy", "side": "under", "line": 0.5, "action": "lay", "odds": 1.85}}]
    assert _board_odds(lay, "SA A", "https://example.invalid/p.jpg")[0]["pick"]["odds"] == 1.85


def test_a_telegram_tipster_with_an_x_handle_keeps_the_channel_photo():
    from value_bets.tips_poll import _payload

    pick = {"intent": "tip", "kind": "fancy", "market": "match_winner", "side": "over", "line": 0.5, "team": "Australia", "odds": 2.1}
    both = {"tipster_key": "t", "name": "T", "tg_channel": "-1001", "x_handle": "Example"}
    x_only = {"tipster_key": "x", "name": "X", "x_handle": "Example"}
    post = {"source": "twitter", "ext_id": "x:9", "text": "AUS Backed @ 2.1", "posted_at": "2026-11-29T10:49:00Z", "announced_pick": pick}
    assert "avatar" not in _payload(both, **post)
    assert _payload(x_only, **post)["avatar"]


def _holding_vet(monkeypatch, answers):
    """A reader that holds a post for every False in ``answers`` (in call order) and lets it through on a True."""
    from value_bets import tips_poll, tips_read

    calls: list[str] = []
    monkeypatch.setitem(tips_read._STATE, "held", [])
    monkeypatch.setattr(tips_poll, "HOLD_GAP_S", 0)

    def vet(rows, text, key, ext_id, *args, **kwargs):
        calls.append(ext_id)
        if answers[min(len(calls), len(answers)) - 1]:
            return rows
        tips_read._STATE["held"].append({"id": ext_id, "why": "the models disagree"})
        return []

    monkeypatch.setattr(tips_read, "vet", vet)
    return calls


_SA_POST = dict(ext_id="x:2128819417534648457", text="SA 10 Over Runs\n\n61 Yes ✅️\n\nAvailable at https://example.test",
                source="twitter", posted_at="2026-12-04T11:51:15+00:00", url="https://x.com/TradeCric/status/2128819417534648457")
_TC = {"tipster_key": "tc_edge", "name": "TC Edge"}


def test_a_post_with_an_explicit_team_total_can_still_carry_the_readers_second_play(monkeypatch):
    from value_bets import tips_poll, tips_read

    text = ("SL W v AUS W 2nd ODI\n\n#PreMatch\n\nAUS W Total Fours\n\n36 Yes ✅️\n\nAUS W 50 Over Runs\n\n336 Not 🔻\n\n"
            "5 Units evenly for both. We are atleast winning one if not two\n\nBoth picks valid only if AUS W Bats First")
    answer = {"intent": "entry", "closes": None, "side": "", "plays": [
        {"market": "team_total_fours", "subject": "AUS W", "stat": "fours", "side_word": "yes", "line_text": "36", "price_text": "",
         "action": "back", "number": "", "quote": "AUS W Total Fours\n\n36 Yes"},
        {"market": "team_total_runs", "subject": "AUS W", "stat": "runs", "side_word": "not", "line_text": "336", "price_text": "",
         "action": "back", "number": "", "quote": "AUS W 50 Over Runs\n\n336 Not"}], "note": ""}
    monkeypatch.setattr(tips_read, "enabled", lambda: True)
    monkeypatch.setattr(tips_read, "read", lambda *a, **k: (answer, None))
    tips_read._STATE.update(history={}, entries={}, held=[], unverified=0)
    rows = tips_poll._announced_rows(_TC, ext_id="x:2133601226214519070", source="twitter", posted_at="2026-12-17T16:32:27+00:00", text=text)
    assert [(r["pick"]["market"], r["pick"]["side"], r["pick"]["line"], r["units"]) for r in rows] == [
        ("team_total_fours_bf", "over", 35.5, 2.5), ("team_total_runs_bf", "under", 335.5, 2.5)]


def test_a_held_post_is_kept_and_released_when_the_readers_confirm_it_later(monkeypatch, capsys):
    from value_bets import tips_poll

    calls = _holding_vet(monkeypatch, [False, False, True])
    assert tips_poll._announced_rows(_TC, **_SA_POST) == []  # held on the first read: the cursor moves on, nothing is sent
    tips, state = tips_poll.collect([_TC], {})
    assert tips == [] and [h["id"] for h in state["held"]] == [_SA_POST["ext_id"]] and state["held"][0]["tries"] == 1
    tips, state = tips_poll.collect([_TC], state)  # second read: still held, still kept
    assert tips == [] and state["held"][0]["tries"] == 2
    tips, state = tips_poll.collect([_TC], state)  # third read: confirmed, sent with the post's own time and link
    row, = tips
    assert row["id"] == _SA_POST["ext_id"] and row["pick"]["market"] == "overs_10" and row["pick"]["line"] == 60.5
    assert row["posted_at"] == _SA_POST["posted_at"] and row["url"] == _SA_POST["url"]
    assert "held" not in state and calls == [_SA_POST["ext_id"]] * 3
    err = capsys.readouterr().err
    assert "HELD POST HELD tc_edge" in err and "HELD POST RELEASED tc_edge" in err


def test_a_post_the_readers_keep_holding_is_given_up_loudly_and_remembered(monkeypatch, capsys):
    from value_bets import tips_poll

    _holding_vet(monkeypatch, [False])
    monkeypatch.setattr(tips_poll, "HOLD_TRIES", 3)
    assert tips_poll._announced_rows(_TC, **_SA_POST) == []
    state: dict = {}
    for _ in range(3):  # the hold, then two more reads
        tips, state = tips_poll.collect([_TC], state)
        assert tips == []
    assert "held" not in state
    gone, = state["held_dropped"]
    assert gone["id"] == _SA_POST["ext_id"] and gone["tries"] == 3 and gone["text"].startswith("SA 10 Over Runs")
    assert "HELD POST DROPPED tc_edge x:2128819417534648457" in capsys.readouterr().err


def test_a_held_post_waits_for_its_turn_and_a_backfill_leaves_it_alone(monkeypatch):
    from datetime import datetime, timezone

    from value_bets import tips_poll

    calls = _holding_vet(monkeypatch, [False, True])
    monkeypatch.setattr(tips_poll, "HOLD_GAP_S", 240)
    assert tips_poll._announced_rows(_TC, **_SA_POST) == []
    tips, state = tips_poll.collect([_TC], {})
    tips, state = tips_poll.collect([_TC], state)  # asked four minutes ago: not due yet
    assert tips == [] and state["held"][0]["tries"] == 1 and len(calls) == 1
    tips, again = tips_poll.collect([_TC], state, since=datetime(2026, 12, 1, tzinfo=timezone.utc))  # a replay does not read the saved holds
    assert tips == [] and again["held"] == state["held"] and len(calls) == 1


def test_explain_says_what_the_poller_made_of_each_post(monkeypatch):
    from value_bets import tips_poll

    log: list[dict] = []
    monkeypatch.setattr(tips_poll, "EXPLAIN", log)
    tc = {"tipster_key": "tc_edge", "name": "TC Edge"}
    base = dict(source="twitter", posted_at="2026-12-04T11:51:15+00:00")
    assert tips_poll._announced_rows(tc, ext_id="x:1", text="SA 10 Over Runs\n\n61 Yes ✅️\n\nAvailable at https://example.test", **base)
    assert tips_poll._announced_rows(tc, ext_id="x:2", text="Easy✅", **base) == []
    assert tips_poll._announced_rows(tc, ext_id="x:3", text="Winner From Perth 😍✅🏆\n\nPerth Fall Of 1st 5 Wickets Over 88.5 @ 1.90", **base) == []
    bet, chatter, recap = log
    assert bet["id"] == "x:1" and bet["rules"] == bet["sent"] and "overs_10" in bet["sent"][0] and "60.5" in bet["sent"][0] and not bet["held"]
    assert chatter["rules"] == ["none: no bet in it"] and chatter["sent"] == []
    assert recap["rules"][0].startswith("none: recap")


def test_a_clean_entry_the_models_keep_calling_chatter_is_released_on_the_rules_after_the_retries(monkeypatch, capsys):
    from value_bets import tips_poll, tips_read

    monkeypatch.setenv("TIPS_GATE", "0")  # the old way; with the gate on, see the test below
    monkeypatch.setitem(tips_read._STATE, "held", [])
    monkeypatch.setattr(tips_poll, "HOLD_GAP_S", 0)
    monkeypatch.setattr(tips_poll, "HOLD_TRIES", 3)
    why = {"text": "rules read entry, the models read chatter"}

    def vet(rows, text, key, ext_id, *args, **kwargs):
        tips_read._STATE["held"].append({"id": ext_id, "why": why["text"]})
        return []

    monkeypatch.setattr(tips_read, "vet", vet)
    post = dict(ext_id="tg:-100:574", text="Draw Laid @ 2.32\n\n#SAWvINDW", source="telegram", posted_at="2026-12-09T08:47:39+00:00", url="")
    assert tips_poll._announced_rows(_TC, **post) == []
    state: dict = {}
    tips: list = []
    for _ in range(3):
        tips, state = tips_poll.collect([_TC], state)
    row, = tips  # the last read gives up on the models and sends what the rules read
    assert row["id"] == "tg:-100:574" and row["pick"]["market"] == "match_draw" and row["pick"]["action"] == "lay" and row["pick"]["odds"] == 2.32
    assert "held" not in state and "held_dropped" not in state
    assert "RELEASED (rules, models still disagree)" in capsys.readouterr().err


def test_with_the_gate_a_post_the_readers_never_confirm_is_kept_as_text_and_never_graded(monkeypatch, capsys):
    from value_bets import tips_poll, tips_read

    monkeypatch.delenv("TIPS_GATE", raising=False)
    monkeypatch.setitem(tips_read._STATE, "held", [])
    monkeypatch.setattr(tips_poll, "HOLD_GAP_S", 0)
    monkeypatch.setattr(tips_poll, "HOLD_TRIES", 3)

    def vet(rows, text, key, ext_id, *args, **kwargs):
        tips_read._STATE["held"].append({"id": ext_id, "why": "the models disagree", "rules": "entry", "models": ["entry", "chatter"]})
        return []

    monkeypatch.setattr(tips_read, "vet", vet)
    post = dict(ext_id="tg:-100:574", text="Draw Laid @ 2.32\n\n#SAWvINDW", source="telegram", posted_at="2026-12-09T08:47:39+00:00", url="")
    assert tips_poll._announced_rows(_TC, **post) == []
    state: dict = {}
    tips: list = []
    for _ in range(3):
        tips, state = tips_poll.collect([_TC], state)
    row, = tips
    assert row["id"] == "tg:-100:574" and row["pick"] == {"intent": "tip", "untracked": "held: the models disagree"}  # no market, side or line: the site shows it as text
    assert row["text"].startswith("Draw Laid") and row["posted_at"] == "2026-12-09T08:47:39+00:00"
    assert "KEPT AS TEXT (not tracked)" in capsys.readouterr().err


def test_a_post_held_for_any_other_reason_is_still_dropped(monkeypatch):
    from value_bets import tips_poll

    hold = {"id": "x:1", "tipster_key": "tc_edge", "text": "Draw Laid @ 2.32\n\n#SAWvINDW", "why": "the models disagree", "kwargs": {"source": "telegram", "posted_at": "2026-12-09T08:47:39+00:00"}}
    assert tips_poll._last_resort(_TC, hold) == []
    assert tips_poll._last_resort(_TC, {**hold, "why": "rules read entry, the models read chatter"})


def test_reader_cannot_replace_explicit_player_performance_with_wickets(monkeypatch):
    from value_bets import tips_poll

    seen = []
    def inspect(rows, text, key, ext_id, parent_id, photo_url, fixtures, load_context, rebuild, **_):
        seen.append(rebuild)
        return rows

    monkeypatch.setattr(tips_poll.tips_read, "vet", inspect)
    rows = tips_poll._announced_rows(
        {"tipster_key": "example", "name": "Example"}, ext_id="tg:synthetic:1",
        source="telegram", posted_at="2026-12-04T10:00:00Z",
        text="Ngidi player performance 24 Yes\nHe can reach this with two wickets or a catch",
    )
    assert (rows[0]["pick"]["stat"], rows[0]["pick"]["line"]) == ("points", 23.5)
    assert seen == [None]


def test_low_stake_followup_does_not_make_an_extra_tip():
    from value_bets.tips_poll import _read_rows

    tipster = {"tipster_key": "example"}
    kwargs = {"source": "telegram", "parent_id": "tg:c:1", "posted_at": "2026-12-12T00:00:00Z"}
    text = "ADKR total fours under 11.5 @ 1.96\nTaking low here also"
    (row,) = _read_rows(tipster, ext_id="tg:c:2", text=text, **kwargs)
    assert (row["units"], row["pick"]["line"], row["pick"]["odds"]) == (0.5, 11.5, 1.96)
    assert _read_rows(tipster, ext_id="tg:c:3", text="Take 11.5 low", **kwargs) == []


def test_boss_terse_whole_team_run_line_uses_exchange_convention():
    from value_bets.tips_poll import _read_rows

    def read(text, tipster="the_boss"):
        return _read_rows({"tipster_key": tipster, "name": "Test"}, ext_id="tg:example:99",
                          source="telegram", text=text, posted_at="2026-12-01T09:00:00Z")[0]

    original = "Melbourne over 151 backed with 4 points"
    row = read(original)
    assert row["text"] == original
    pick = row["pick"]
    assert (pick["market"], pick["team"], pick["side"], pick["line"], pick["odds"], row["units"]) == (
        "team_total_runs", "Melbourne", "over", 150.5, 2.0, 4,
    )
    priced = read("Melbourne Renegades over 151 backed with 4 points @ 1.93")["pick"]
    assert (priced["team"], priced["line"], priced["odds"]) == ("Melbourne Renegades", 150.5, 1.93)
    heat = read("Heat over 194 backed with 2 points")["pick"]
    assert (heat["team"], heat["line"], heat["odds"]) == ("Heat", 193.5, 2.0)
    assert read("Melbourne over 151.5 backed with 4 points")["pick"]["line"] == 151.5
    assert read(original, "another_tipster")["pick"]["line"] == 151
    assert read("Melbourne lambi 151 over @ 1.93")["pick"]["line"] == 151
    assert read("Other Club over 151 backed with 4 points", "another_tipster")["pick"]["line"] == 151
    other_boss = read("Other Club over 151 backed with 4 points")["pick"]
    assert (other_boss["team"], other_boss["line"], other_boss["odds"]) == ("Other Club", 150.5, 2.0)


def test_loss_removal_is_only_a_direct_reply_not_an_equal_close_or_new_pick():
    from value_bets import tips_parse
    from value_bets.tips_poll import _announced_rows

    post = dict(ext_id="tg:test:11", text="Loss removed Harbor Hawks 1.65",
                source="telegram", posted_at="2026-12-02T09:00:00Z")
    tipster = {"tipster_key": "test_feed", "name": "Test"}
    assert tips_parse.loss_removal(post["text"]) == ("Harbor Hawks", 1.65)
    assert tips_parse.is_position_update(post["text"])
    assert tips_parse.cashout_odds(post["text"]) is None
    assert tips_parse.loss_removal("Loss removed if Harbor Hawks 1.65") is None
    assert tips_parse.loss_removal("Will remove loss Harbor Hawks 1.65") is None
    assert tips_parse.loss_removal("Loss removed Harbor Hawks 1.65 or 1.70") is None
    assert _announced_rows(tipster, **post) == []
    rows = _announced_rows(tipster, parent_id="tg:test:10", **post)
    assert len(rows) == 1 and "pick" not in rows[0]
    assert rows[0]["parent_id"] == "tg:test:10"


_PRIVATE = {"tipster_key": "tc_edge", "name": "TC Edge", "tg_kind": "private"}


def test_a_private_channels_held_post_is_sealed_in_the_committed_state_and_never_quoted(monkeypatch, capsys, tmp_path):
    from value_bets import tips_poll

    monkeypatch.setenv("TIPS_TG_SESSION", "synthetic-session")
    calls = _holding_vet(monkeypatch, [False, True])
    assert tips_poll._announced_rows(_PRIVATE, **_SA_POST) == []
    state = tips_poll.collect([_PRIVATE], {})[1]  # held on the first read, still waiting
    saved = tmp_path / "state.json"
    tips_poll._HOLDS.clear()
    calls.clear()
    _holding_vet(monkeypatch, [False])
    tips_poll._announced_rows(_PRIVATE, **_SA_POST)
    state = tips_poll.collect([_PRIVATE], {})[1]
    tips_poll.save_state(saved, state)
    written = saved.read_text()
    assert "Over Runs" not in written and '"text"' not in written and '"sealed"' in written
    tips_poll.save_state(saved, tips_poll.load_state(saved))
    assert saved.read_text() == written  # the same words seal to the same text: no commit for nothing
    held, = tips_poll.load_state(saved)["held"]
    assert held["text"] == _SA_POST["text"] and "sealed" not in held
    err = capsys.readouterr().err
    assert "HELD POST HELD tc_edge" in err and "Over Runs" not in err and "not quoted" in err


def test_a_sealed_post_this_run_cannot_open_waits_and_is_then_given_up(monkeypatch, tmp_path):
    from value_bets import tips_poll

    monkeypatch.setenv("TIPS_TG_SESSION", "synthetic-session")
    _holding_vet(monkeypatch, [False])
    tips_poll._announced_rows(_PRIVATE, **_SA_POST)
    saved = tmp_path / "state.json"
    tips_poll.save_state(saved, tips_poll.collect([_PRIVATE], {})[1])
    monkeypatch.setenv("TIPS_TG_SESSION", "another-session")
    state = tips_poll.load_state(saved)
    assert "text" not in state["held"][0]
    tips, state = tips_poll.collect([_PRIVATE], state)
    assert tips == [] and [h["id"] for h in state["held"]] == [_SA_POST["ext_id"]]
    monkeypatch.setattr(tips_poll, "HOLD_MAX_AGE_S", -1)
    tips, state = tips_poll.collect([_PRIVATE], state)
    assert tips == [] and "held" not in state and state["held_dropped"][0]["sealed"]


def test_without_a_session_a_private_posts_words_are_not_written_at_all(monkeypatch, tmp_path):
    from value_bets import tips_poll

    monkeypatch.delenv("TIPS_TG_SESSION", raising=False)
    saved = tmp_path / "state.json"
    old = {"id": "c1:7", "tipster_key": "tc_edge", "text": "private words", "image": "more private words", "kwargs": {}, "tries": 4}
    tips_poll.save_state(saved, {"tg": {}, "x": {}, "held_dropped": [old]})  # an entry written before this rule carries no flag
    assert "private words" not in saved.read_text() and "c1:7" in saved.read_text()


def test_explain_does_not_quote_a_private_channels_post(monkeypatch):
    from value_bets import tips_poll

    _holding_vet(monkeypatch, [True])
    monkeypatch.setattr(tips_poll, "EXPLAIN", [])
    tips_poll._announced_rows(_PRIVATE, **_SA_POST)
    tips_poll._announced_rows(_TC, **_SA_POST)
    private, public = tips_poll.EXPLAIN
    assert private["text"].endswith("characters, not quoted)") and public["text"].startswith("SA / 10 / Over / Runs")



def test_a_post_younger_than_a_minute_waits_for_the_next_run_and_the_cursor_stays_before_it(monkeypatch):
    """A post the tipster deletes within its first minute never counts; one read after that minute is his record even if he deletes it later."""
    from datetime import datetime, timedelta, timezone

    from value_bets import tips_poll, tips_x

    now = datetime.now(timezone.utc)
    posts = [{"id": "5", "text": "Hobart To Score Over 150.5 @ Evens", "posted_at": (now - timedelta(minutes=3)).isoformat()},
             {"id": "6", "text": "Perth To Score Over 160.5 @ Evens", "posted_at": (now - timedelta(seconds=20)).isoformat()}]
    monkeypatch.setattr(tips_x, "fetch_handle_timeline", lambda handle, **kw: list(posts))
    tips, state = tips_poll.collect([{"tipster_key": "x_t", "name": "T", "x_handle": "t"}], {"tg": {}, "x": {}}, avatars=False)
    assert [t["id"] for t in tips] == ["x:5"]
    assert state["x"]["t"] == 5


def test_an_unreplied_green_out_closes_the_only_recent_match_trade(monkeypatch):
    import json as _json

    from value_bets import tips_poll, tips_settle

    seen = {}

    def fake_req(method, url, key, data=None):
        seen["url"] = url
        return 200, _json.dumps(seen.get("rows", []))

    monkeypatch.setattr(tips_settle, "_sb", lambda: ("https://db.example", "k"))
    monkeypatch.setattr(tips_settle, "_req", fake_req)
    at = "2026-12-14T17:30:23+00:00"
    seen["rows"] = [{"id": "tg:-100204:4281", "posted_at": "2026-12-14T15:57:09+00:00", "status": "won"}]
    assert tips_poll._unreplied_exit_parent("the_boss", at, "tg:-100204:4283") == "tg:-100204:4281"
    assert "market=in.%28match_winner%2Cmatch_draw%29" in seen["url"]
    seen["rows"].append({"id": "tg:-100204:4279", "posted_at": "2026-12-14T15:00:00+00:00", "status": "open"})
    assert tips_poll._unreplied_exit_parent("the_boss", at, "tg:-100204:4283") == ""  # two trades: which one is unclear
    seen["rows"] = [{"id": "tg:-999:12", "posted_at": "2026-12-14T15:57:09+00:00", "status": "open"}]
    assert tips_poll._unreplied_exit_parent("the_boss", at, "tg:-100204:4283") == ""  # another channel
    seen["rows"] = []
    assert tips_poll._unreplied_exit_parent("the_boss", at, "tg:-100204:4283") == ""


def test_public_channel_with_an_empty_preview_page_is_read_through_the_session(monkeypatch):
    from value_bets import tips_poll, tips_tg_private, tips_tg_public

    def empty(channel, *, diagnostics, **kwargs):
        diagnostics["status"] = "no_posts_on_page"
        return []

    asked = []

    def session(channels, cursors, **kwargs):
        asked.append([c["tg_channel"] for c in channels])
        return [{"tipster_key": "example", "tipster_name": "Example", "channel": "example", "id": 7, "reply_to": None,
                 "text": "India 20 over runs 180 yes", "has_photo": False, "posted_at": "2026-12-14T10:00:00+00:00", "url": ""}]

    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", empty)
    monkeypatch.setattr(tips_tg_private, "session_ready", lambda: True)
    monkeypatch.setattr(tips_tg_private, "fetch_private_channels", session)
    channel = {"tipster_key": "example", "tg_channel": "example", "tg_kind": "public"}
    rows, state = tips_poll.collect([channel], {}, avatars=False, telegram_only=True)
    assert asked == [["example"]]
    assert [r["id"] for r in rows] == ["tg:example:7"]  # the same id the preview page would have given
    assert state["tg"]["example"] == 7


def test_public_channel_with_an_empty_preview_page_and_no_session_reports_the_failed_read(monkeypatch):
    from value_bets import tips_poll, tips_tg_private, tips_tg_public

    def empty(channel, *, diagnostics, **kwargs):
        diagnostics["status"] = "no_posts_on_page"
        return []

    monkeypatch.setattr(tips_tg_public, "fetch_public_channel", empty)
    monkeypatch.setattr(tips_tg_private, "session_ready", lambda: False)
    diagnostics: dict = {}
    rows, _ = tips_poll.collect([{"tipster_key": "example", "tg_channel": "example"}], {}, avatars=False, telegram_only=True, diagnostics=diagnostics)
    assert rows == []
    assert diagnostics["telegram:example"]["status"] == "no_posts_on_page"


def test_boss_terse_runline_retains_verified_rate_and_scope():
    from value_bets.tips_parse import parse_tip_text, tip_market_text

    cases = [
        ("Melbourne over 147", "the_boss", "Melbourne", 146.5, 2.0),
        ("Melbourne Renegades over 147 @ 1.91", "the_boss", "Melbourne Renegades", 146.5, 1.91),
        ("Melbourne over 147 backed with 0.5 points", "the_boss", "Melbourne", 146.5, 2.0),
        ("Heat over 194 backed with 2 points", "the_boss", "Heat", 193.5, 2.0),
        ("Sydney over 177 backed with 5 points", "the_boss", "Sydney", 176.5, 2.0),
        ("Srilanka women over 190 backed with 2 points", "the_boss", "Srilanka women", 189.5, 2.0),
        ("Melbourne over 147.5", "the_boss", "Melbourne", 147.5, 1.85),
        ("Melbourne over 147", "another", "Melbourne", 147.0, 1.85),
        ("Heat over 194 backed with 2 points", "another", "Heat", 194.0, 1.85),
    ]
    for text, key, team, line, odds in cases:
        pick = parse_tip_text(tip_market_text(text, key))
        assert (pick["market"], pick["team"], pick["line"], pick["odds"]) == ("team_total_runs", team, line, odds)
