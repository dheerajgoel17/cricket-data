from decimal import Decimal

from value_bets.tips_auction import is_auction_bid, parse_auction_bid, settle_auction_bid

CARD = "Bet Type: Player Auction Winning Bid - UNDER ₹5.5 Crore\nEvent: IPL 2027 Player Auction\nPlayer: Sample Batter\nOdds: 1.90"


def test_auction_threshold_is_not_the_price_or_a_runs_prop():
    tip = parse_auction_bid(CARD)
    assert tip is not None
    assert (tip.season, tip.player, tip.side, tip.line_inr, tip.odds) == (2027, "Sample Batter", "under", 55_000_000, Decimal("1.90"))
    unclear = CARD.replace("₹", "$")
    assert parse_auction_bid(unclear) is None
    assert parse_auction_bid(unclear, verified_inr=True) == tip
    assert parse_auction_bid(CARD.replace("Odds: 1.90", "")).odds is None
    clipped = CARD.replace("Sample Batter", "Sample…")
    assert is_auction_bid(clipped) and parse_auction_bid(clipped) is None
    assert not is_auction_bid("Batter under 5.5 runs")


def test_sales_unsold_pending_equality_and_identity():
    bid = parse_auction_bid(CARD.replace("₹5.5 Crore", "550 lakh"))
    assert bid is not None
    row = {"season": 2027, "player": "Sample Batter", "final": True, "state": "sold"}
    assert settle_auction_bid(bid, **row, sold_inr=54_000_000) == "won"
    assert settle_auction_bid(bid, **row, sold_inr=56_000_000) == "lost"
    assert settle_auction_bid(bid, **row, sold_inr=55_000_000) is None
    assert settle_auction_bid(bid, **row, sold_inr=55_000_000, equality_push=True) == "push"
    assert settle_auction_bid(bid, **{**row, "state": "unsold"}) == "void"
    assert settle_auction_bid(bid, **{**row, "state": "unsold", "final": False}) is None
    assert settle_auction_bid(bid, **{**row, "season": 2026}, sold_inr=54_000_000) is None
    assert settle_auction_bid(bid, **{**row, "player": "Other Batter"}, sold_inr=54_000_000) is None


def test_2026_ravindra_first_pass_unsold_then_sold_cannot_settle_2027():
    # KKR confirmed the final ₹2 crore purchase; the first pass was not final.
    # https://www.kkr.in/news/kkr-go-big-at-ipl-2026-auction-blend-global-firepower-with-indian-promise
    scenario = CARD.replace("Sample Batter", "Rachin Ravindra").replace("Odds: 1.90", "")
    current = parse_auction_bid(scenario)
    past = parse_auction_bid(scenario.replace("IPL 2027", "IPL 2026"))
    assert current is not None and past is not None
    display = {"season": 2026, "player": "Rachin Ravindra"}
    assert settle_auction_bid(past, **display, final=False, state="unsold") is None
    assert settle_auction_bid(past, **display, final=False, state="sold", sold_inr=20_000_000) is None
    assert settle_auction_bid(past, **display, final=True, state="sold", sold_inr=20_000_000) == "won"
    assert settle_auction_bid(current, **display, final=True, state="sold", sold_inr=20_000_000) is None
    assert current.odds is None



def test_poll_ingests_auction_separately_and_skips_generic_parse(monkeypatch):
    from value_bets import tips_poll
    from value_bets.tips_parse import parse_tip_text

    monkeypatch.setattr(tips_poll.tips_read, "vet", lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not use model")))
    # Formatting and auction fields from the verified public source, omitting commentary.
    post = ("Bet Type: Player Auction Winning \n\nBid - UNDER $5.5 Crore\n\nEvent: IPL 2027 Player Auction\n\n"
            "Player: Rachin Ravindra (TUK TUK) \n\nMarket: Bid UNDER 5.5 Crore\nOdds: 1.90")
    tipster = {"tipster_key": "rocking_bets", "name": "Rocking Bets"}
    kwargs = {"source": "telegram", "ext_id": "tg:test:2795", "posted_at": "2026-12-12T06:12:00Z",
              "url": "https://t.me/Rockingbets0105/2795"}
    [row] = tips_poll._announced_rows(tipster, text=post, **kwargs)
    assert row["match_key"] == "IPL 2027 Player Auction"
    assert row["pick"] == {"intent": "tip", "kind": "fancy", "market": "ipl_auction_2027_winning_bid",
                           "match_key": "IPL 2027 Player Auction", "player_name": "Rachin Ravindra",
                           "side": "under", "line": 55_000_000, "odds": 1.9}
    assert parse_tip_text(post) is None
    assert tips_poll._announced_rows(tipster, text=post, parent_id="tg:test:2794", **kwargs) == []
    assert tips_poll._announced_rows(tipster, text=post.replace("Odds: 1.90", ""), **kwargs) == []
    assert tips_poll._announced_rows(tipster, text=post, **{**kwargs, "url": ""}) == []


def test_auction_patch_reads_only_official_final_rows(tmp_path):
    import json

    from value_bets.tips_settle import live_patches, reread, settle_one, settlement_patches

    tip = {"id": "auction", "market": "ipl_auction_2027_winning_bid", "match_key": "IPL 2027 Player Auction",
           "player_name": "Rachin Ravindra", "line": 55_000_000, "kind": "fancy", "side": "under",
           "odds": 1.90, "units": 1, "status": "open", "text": CARD}
    (tmp_path / "fixtures").mkdir()
    path = tmp_path / "fixtures" / "verified_ipl_auction_results.json"
    evidence = {"season": 2027, "player": "Rachin Ravindra", "state": "sold", "sold_inr": 50_000_000,
                "official_url": "https://www.iplt20.com/auction/2027", "final": True}

    assert list(settlement_patches([tip], tmp_path, tmp_path)) == []
    assert settle_one(tip, []) is None and reread(tip) is None
    assert list(live_patches([tip], {}, tmp_path)) == []
    legacy = {**tip, "kind": "prop", "market": "", "line": 5.5, "stat": "runs"}
    assert settle_one(legacy, []) is None and reread(legacy) is None
    assert list(settlement_patches([legacy], tmp_path, tmp_path)) == []
    for records in ([dict(evidence, final=False)], [dict(evidence, season=2026)],
                    [dict(evidence, official_url="https://not-official.test/auction/2027")], [evidence, evidence]):
        path.write_text(json.dumps(records))
        assert list(settlement_patches([tip], tmp_path, tmp_path)) == []
    path.write_text(json.dumps([evidence]))
    [(tid, patch)] = settlement_patches([tip], tmp_path, tmp_path)
    assert (tid, patch["status"], patch["result_value"], patch["pnl_u"]) == ("auction", "won", 50_000_000, 0.9)
    path.write_text(json.dumps([dict(evidence, state="unsold", sold_inr=None)]))
    [(_, patch)] = settlement_patches([tip], tmp_path, tmp_path)
    assert (patch["status"], patch["result_value"], patch["pnl_u"]) == ("void", None, 0)


def test_most_expensive_auction_grades_against_the_top_sold_player():
    from value_bets.tips_auction import MOST_EXPENSIVE, auction_result, is_auction_tip

    rows = [
        {"season": 2027, "player": "Matheesha Pathirana", "state": "sold", "sold_inr": 280_000_000,
         "official_url": "https://www.iplt20.com/auction/2027", "final": True},
        {"season": 2027, "player": "Ben Stokes", "state": "sold", "sold_inr": 140_000_000,
         "official_url": "https://www.iplt20.com/auction/2027", "final": True},
        {"season": 2027, "player": "Shai Hope", "state": "sold", "sold_inr": 38_000_000,
         "official_url": "https://www.iplt20.com/auction/2027", "final": True},
    ]
    tip = {"market": "ipl_auction_2027_most_expensive", "kind": "fancy", "match_key": "IPL 2027 Player Auction",
           "player_name": "Ben Stokes", "side": "over", "line": 0.5, "odds": 2.5, "units": 0.8, "status": "open"}
    assert MOST_EXPENSIVE.fullmatch(tip["market"]) and is_auction_tip(tip)
    assert auction_result(tip, rows) == ("lost", 280_000_000)
    top = {**tip, "player_name": "Matheesha Pathirana"}
    assert auction_result(top, rows) == ("won", 280_000_000)
    assert auction_result({**tip, "match_key": "IPL 2026 Player Auction"}, rows) is None
    assert auction_result({**tip, "side": "under", "player_name": "Ben Stokes"}, rows) == ("won", 280_000_000)
