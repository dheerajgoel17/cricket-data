"""Probe: can a headless browser on a GitHub runner read a sportsbook's cricket odds, with no login?

For books whose prices are only served to a real browser session (the plain-HTTP feeds, Feed H / I / J / K / L, are the
cheaper route and are tried first: docs/VALUE_BETS.md "White-label provider probe"). Read-only, nothing is stored.

Env (never commit hosts): PROBE_BROWSER_URL = the sport's cricket page (https://...). PROBE_MODE = headless | headed
(headed needs a display, the workflow wraps it in xvfb). Output is a redacted summary: path-only URLs, statuses, market
names and counts, never the host.

Verdict PASS needs both: decimal prices on the cricket listing, and at least one player-market name on a match page.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
from collections import Counter
from urllib.parse import urlsplit

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
CHALLENGE = re.compile(r"just a moment|attention required|access denied|verify you are human|are you a robot|captcha|request blocked", re.I)
PRICE = re.compile(r"(?<![\d.])\d{1,3}\.\d{2}(?![\d.])")
PLAYER_MARKET = re.compile(
    r"player performance|batsman runs|batter runs|total runs|to score|top bat|top bowl|player of the match|"
    r"sixes|fours|wickets|player to score",
    re.I,
)
BOT_PATH = re.compile(r"kpsdk|/ips\.js|/tl$|/fp$|cdn-cgi|challenge", re.I)


def path_of(url: str) -> str:
    p = urlsplit(url)
    return (p.path or "/")[:80] + ("?" if p.query else "")


def main() -> int:
    from playwright.sync_api import sync_playwright

    url = os.environ.get("PROBE_BROWSER_URL", "").strip()
    mode = (os.environ.get("PROBE_MODE") or "headless").strip().lower()
    if not url.startswith("https://"):
        print("PROBE_BROWSER_URL is not set (repository secret)")
        return 2
    origin = "{0.scheme}://{0.netloc}".format(urlsplit(url))

    out: list[str] = [f"### Browser probe ({mode})"]
    statuses: Counter = Counter()
    bot_hits: Counter = Counter()
    api_json: list[dict] = []

    def on_response(r):
        try:
            u = r.url
            if not u.startswith(origin):
                return
            p = path_of(u)
            if BOT_PATH.search(p):
                bot_hits[f"{p} {r.status}"] += 1
            if "graphql" in u or "/api/" in u or "/xapi/" in u:
                statuses[f"{p} {r.status}"] += 1
                if r.status == 200 and "json" in (r.headers.get("content-type") or ""):
                    api_json.append(r.json())
        except Exception:
            pass

    verdict, reason = "FAIL", "no prices rendered"
    listing_prices = 0
    market_names: list[str] = []
    match_href = ""
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=(mode != "headed"),
            args=["--disable-blink-features=AutomationControlled", "--no-sandbox"],
        )
        ctx = browser.new_context(
            user_agent=UA,
            locale="en-IN",
            timezone_id="Asia/Kolkata",
            viewport={"width": 1366, "height": 900},
        )
        page = ctx.new_page()
        page.on("response", on_response)
        try:
            resp = page.goto(url, wait_until="domcontentloaded", timeout=60_000)
            out.append(f"- listing: HTTP {resp.status if resp else '?'}; title: {page.title()[:80]!r}")
            deadline = time.monotonic() + 45
            body = ""
            while time.monotonic() < deadline:
                page.wait_for_timeout(2500)
                body = page.inner_text("body")
                if len(PRICE.findall(body)) >= 3 or CHALLENGE.search(page.title() + " " + body[:600]):
                    break
            listing_prices = len(PRICE.findall(body))
            if CHALLENGE.search(page.title() + " " + body[:600]):
                reason = "bot challenge page"
            out.append(f"- listing decimal prices in the page: {listing_prices}")
            hrefs = page.eval_on_selector_all(
                "a[href]", "els => els.map(e => e.getAttribute('href'))"
            )
            cand = [h for h in hrefs if h and re.search(r"/\d{10,}-[a-z0-9-]+/?$", h)]
            if cand and listing_prices:
                match_href = cand[0]
                page.goto(origin + match_href, wait_until="domcontentloaded", timeout=60_000)
                page.wait_for_timeout(8000)
                try:
                    page.get_by_role("radio", name=re.compile("^players$", re.I)).click(timeout=8000)
                except Exception:
                    out.append("- note: Players filter not clickable, reading the default tab")
                page.wait_for_timeout(6000)
                text = page.inner_text("body")
                names = [ln.strip() for ln in text.splitlines() if 3 < len(ln.strip()) < 70]
                market_names = list(dict.fromkeys(n for n in names if PLAYER_MARKET.search(n)))[:30]
                out.append(f"- match page: {path_of(match_href)}; player-market names: {len(market_names)}")
            elif listing_prices:
                reason = "listing has prices but no match link was found"
        except Exception as e:
            reason = f"{type(e).__name__}: {str(e)[:120]}"
            out.append(f"- error: {reason}")
        finally:
            browser.close()

    if listing_prices >= 3 and market_names:
        verdict, reason = "PASS", "prices and player markets rendered"
    out.append(f"- API calls (path, status): {dict(statuses.most_common(8))}")
    out.append(f"- bot-check calls: {dict(bot_hits.most_common(8))}")
    out.append(f"- JSON bodies captured: {len(api_json)}")
    for n in market_names[:20]:
        out.append(f"  - {n}")
    out.append(f"\n**Verdict: {verdict}** ({reason})")
    print("\n".join(out))
    return 0 if verdict == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
