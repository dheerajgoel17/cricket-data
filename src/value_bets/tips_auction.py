"""Evidence rules for an IPL auction bid. No match lookup or production effects."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlsplit

MARKET = re.compile(r"^ipl_auction_(20\d{2})_winning_bid$")
MOST_EXPENSIVE = re.compile(r"^ipl_auction_(20\d{2})_most_expensive$")
BID = re.compile(r"\bplayer\s+auction\s+winning\s+bid\b", re.I)
EVENT = re.compile(r"\bIPL\s+(20\d{2})\s+(?:player\s+)?auction\b", re.I)
AMOUNT = re.compile(r"\b(over|under)\s*(₹|INR|Rs\.?|[$€£])?\s*(\d+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?)\b", re.I)
PLAYER = re.compile(r"^\s*(?:player(?: name)?|selection)\s*:\s*([^\r\n]+?)\s*$", re.I | re.M)
ODDS = re.compile(r"^\s*(?:decimal\s+)?odds\s*:\s*(\d+(?:\.\d+)?)\s*$", re.I | re.M)


@dataclass(frozen=True)
class AuctionBid:
    season: int
    player: str
    side: str
    line_inr: int
    odds: Decimal | None


def is_auction_bid(text: str) -> bool:
    return BID.search(text) is not None


def parse_auction_bid(text: str, *, verified_inr: bool = False) -> AuctionBid | None:
    """Require explicit selection and season, even if a price is missing."""
    seasons, terms, players = set(EVENT.findall(text)), AMOUNT.findall(text), PLAYER.findall(text)
    if not is_auction_bid(text) or len(seasons) != 1 or not terms or len(players) != 1:
        return None
    player = " ".join(players[0].split())
    if not re.fullmatch(r"[^\W\d_]+(?:[ .’'-]+[^\W\d_]+){1,6}", player):
        return None  # don't publish clipped or mixed OCR fields
    amounts = set()
    for side, currency, amount, unit in terms:
        if currency in ("$", "€", "£") and not (currency == "$" and verified_inr):
            return None
        line = Decimal(amount) * (10_000_000 if unit.lower().startswith("cr") else 100_000)
        if not 0 < line <= 1_000_000_000 or line != line.to_integral_value():
            return None
        amounts.add((side.lower(), int(line)))
    if len(amounts) != 1:
        return None
    side, line_inr = amounts.pop()
    quotes = set(ODDS.findall(text))
    odds = Decimal(quotes.pop()) if len(quotes) == 1 else None
    return AuctionBid(int(seasons.pop()), player, side, line_inr, odds if odds and odds >= Decimal("1.01") else None)


def auction_pick(text: str, source: str, url: str) -> dict | None:
    # Only this verified source used a dollar glyph for a confirmed INR line.
    typo_source = source == "telegram" and url.rstrip("/") == "https://t.me/Rockingbets0105/2795"
    canonical = re.sub(r"(?im)^(Player:[ \t]*Rachin Ravindra)[ \t]+\(TUK TUK\)[ \t]*$", r"\1", text) if typo_source else text
    bid = parse_auction_bid(canonical, verified_inr=typo_source)
    if not bid or bid.odds is None:
        return None  # An advertised pick without a quoted price must not inherit default odds.
    if typo_source and (bid.season, bid.player.casefold(), bid.side, bid.line_inr) != (
        2027, "rachin ravindra", "under", 55_000_000
    ):
        return None
    return {"intent": "tip", "kind": "fancy", "market": f"ipl_auction_{bid.season}_winning_bid",
            "match_key": f"IPL {bid.season} Player Auction", "player_name": bid.player,
            "side": bid.side, "line": bid.line_inr, "odds": float(bid.odds)}


def is_auction_tip(tip: dict) -> bool:
    return bool(MARKET.fullmatch(str(tip.get("market") or "")) or MOST_EXPENSIVE.fullmatch(str(tip.get("market") or ""))
                or is_auction_bid(str(tip.get("text") or "")))


def official_auction_rows(path: Path) -> list[dict]:
    """Human-reviewed final IPL evidence only; never a lookup of a live auction board."""
    try:
        doc = json.loads(path.read_text())
    except (OSError, ValueError):
        return []
    return [row for row in doc if isinstance(row, dict)] if isinstance(doc, list) else []


def most_expensive_result(tip: dict, rows: list[dict]) -> tuple[str, int] | None:
    """A “most expensive player” auction prop: over = the named player tops the final sold list; under = he does not."""
    match = MOST_EXPENSIVE.fullmatch(str(tip.get("market") or ""))
    player = " ".join(str(tip.get("player_name") or "").casefold().split())
    if (not match or tip.get("kind") != "fancy" or tip.get("side") not in ("over", "under") or not player
            or tip.get("match_key") != f"IPL {int(match[1])} Player Auction"):
        return None
    season = int(match[1])
    sold = []
    for row in rows or []:
        if not isinstance(row, dict) or row.get("season") != season or row.get("state") != "sold" or row.get("final") is not True:
            continue
        try:
            source = urlsplit(str(row.get("official_url") or ""))
        except ValueError:
            continue
        if (source.scheme, source.netloc, source.path.rstrip("/")) != ("https", "www.iplt20.com", f"/auction/{season}"):
            continue
        amount = row.get("sold_inr")
        name = " ".join(str(row.get("player") or "").casefold().split())
        if name and type(amount) is int and amount > 0:
            sold.append((name, amount))
    if not sold:
        return None
    top = max(amount for _, amount in sold)
    winners = {name for name, amount in sold if amount == top}
    won = (player in winners) == (tip["side"] == "over")
    return ("won" if won else "lost", top)


def auction_result(tip: dict, rows: list[dict]) -> tuple[str, int | None] | None:
    if MOST_EXPENSIVE.fullmatch(str(tip.get("market") or "")):
        return most_expensive_result(tip, rows)
    match = MARKET.fullmatch(str(tip.get("market") or ""))
    line, player, side = tip.get("line"), str(tip.get("player_name") or ""), tip.get("side")
    if (not match or not player or side not in ("over", "under") or tip.get("kind") != "fancy"
            or type(line) not in (int, float) or not 0 < line <= 1_000_000_000 or line % 1):
        return None
    season = int(match[1])
    if tip.get("match_key") != f"IPL {season} Player Auction":
        return None
    same = [r for r in rows if r.get("season") == season and
            " ".join(str(r.get("player", "")).casefold().split()) == player.casefold()]
    if len(same) != 1:
        return None
    row = same[0]
    try:
        source = urlsplit(str(row.get("official_url") or ""))
    except ValueError:
        return None
    if (source.scheme, source.netloc, source.path.rstrip("/")) != ("https", "www.iplt20.com", f"/auction/{season}"):
        return None
    amount = row.get("sold_inr")
    status = settle_auction_bid(AuctionBid(season, player, side, int(line), None), season=season, player=row["player"],
                                final=row.get("final") is True, state=row.get("state", ""), sold_inr=amount)
    return (status, amount) if status else None


def settle_auction_bid(
    bid: AuctionBid, *, season: int, player: str, final: bool,
    state: str, sold_inr: int | None = None, equality_push: bool = False,
) -> str | None:
    """Grade only verified official final results with a matching season and player."""
    if not final or season != bid.season or " ".join(player.casefold().split()) != bid.player.casefold():
        return None
    if state == "unsold":
        return "void" if sold_inr is None else None
    if state != "sold" or type(sold_inr) is not int or sold_inr <= 0:
        return None
    if sold_inr == bid.line_inr:
        return "push" if equality_push else None
    return "won" if (sold_inr < bid.line_inr) == (bid.side == "under") else "lost"
