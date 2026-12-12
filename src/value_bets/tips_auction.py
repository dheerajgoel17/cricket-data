"""Evidence rules for an IPL auction bid. No match lookup or production effects."""
from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal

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
    if not is_auction_bid(text) or len(seasons) != 1 or len(terms) != 1 or len(players) != 1:
        return None
    player = " ".join(players[0].split())
    if not re.fullmatch(r"[^\W\d_]+(?:[ .’'-]+[^\W\d_]+){1,6}", player):
        return None  # don't publish clipped or mixed OCR fields
    side, currency, amount, unit = terms[0]
    if currency in ("$", "€", "£") and not verified_inr:
        return None
    line = Decimal(amount) * (10_000_000 if unit.lower().startswith("cr") else 100_000)
    if line <= 0 or line != line.to_integral_value():
        return None
    quotes = set(ODDS.findall(text))
    odds = Decimal(quotes.pop()) if len(quotes) == 1 else None
    return AuctionBid(int(seasons.pop()), player, side.lower(), int(line), odds if odds and odds > 1 else None)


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
