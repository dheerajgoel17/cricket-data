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
