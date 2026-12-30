"""Alerts: one GitHub issue per condition, opened when the condition starts, kept up to date while it lasts and closed when it clears. GitHub notifies the repository
owner of a new issue and of each comment, so nobody has to watch the status page or the guard's summary to learn that something is stuck.

    python -m cricket_site.alerts --repo OWNER/NAME [--schedule data/fixtures/upcoming.csv] [--tips value_bets/out/tips_alerts.json] [--live URL_OR_FILE] [--dry-run]

Run by ``.github/workflows/alerts.yml`` every 30 minutes with the workflow's own ``GITHUB_TOKEN`` (no other secret). The conditions:

    live-too-long  a match is shown live past the longest its format can last: guard check k (``guard.check_live_too_long``) over the committed schedule, and over the
                   site's live body when ``--live`` is given and readable (a wrapped or unreachable body is left out, the schedule alone is still judged)
    tips-open      a tip is still open more than 6 h after its fixture ended: ``value_bets/out/tips_alerts.json``, written by the tips settle run (``tips_settle.open_after_end``)
                   and committed by the tips loop; not judged when that file is missing or older than ``TIPS_STALE_S`` (the loop has stopped)
    balls-missing  a finished match of the last week that was priced or has an open tip, with no ball-by-ball stored, so its over, session and window
                   markets cannot be graded: the stored matches, ``data/balls`` and why the finished-match job last gave up (``data/balls/_tried.json``). A match
                   whose source page has no feed is left out: nothing here can fix it
    site-failing   the two latest finished runs of the Site workflow on main both failed (the Actions API; a cancelled or skipped run is not counted either way)

Each condition has its own label; the open issue with that label is the one place it is reported. A finding that was not in the issue before adds a comment (the
owner hears of it), a changed wording only edits the body, and the issue is closed with a comment once the condition clears. A condition that could not be judged
(missing file, API error) leaves its issue as it is. Alert text names matches, formats, markets and run numbers only: no hostnames, no secrets, no tip text.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cricket_data.ball_live import priced_slugs
from cricket_data.crex_balls import NO_FEED, TRIED, match_keys
from cricket_data.store import Store

from . import guard

API = "https://api.github.com"
TIPS_STALE_S = 2 * 3600  # the tips loop writes the file every 5 minutes and commits it every 10: older than this, it has stopped and says nothing about now
FAILED = ("failure", "timed_out", "startup_failure")
NOT_COUNTED = ("cancelled", "skipped", "neutral", "action_required", "stale")
BALLS_DAYS = 7  # a match without ball-by-ball is reported for this long after its day
SHOWN = 20  # findings listed in an issue body
KEYS = re.compile(r"<!-- alert-keys (\[.*?\]) -->", re.S)


@dataclass
class Alert:
    key: str
    title: str
    intro: str
    findings: list[tuple[str, str]] | None  # (stable key, text); None: could not be judged this run

    @property
    def label(self) -> str:
        return f"alert-{self.key}"


# ------------------------------------------------------------------ the conditions
def live_too_long(schedule: list[dict] | None, live: dict | None, now: float) -> list[tuple[str, str]] | None:
    if schedule is None:
        return None
    rows = guard.check_live_too_long(guard.schedule_fixtures(schedule), live, now).problems
    return [(p.split(" is still shown live")[0], p) for p in rows]


def tips_open(body: dict | None, now: float) -> list[tuple[str, str]] | None:
    t = guard._ts(str((body or {}).get("generated_at_utc") or ""))
    if t is None or now - t > TIPS_STALE_S:
        return None
    by_match: dict[tuple, list[dict]] = {}
    for tip in body.get("open_after_end") or []:
        by_match.setdefault((str(tip.get("match")), str(tip.get("start_utc") or "")[:16], str(tip.get("format") or "")), []).append(tip)
    out = []
    for (match, start, fmt), tips in sorted(by_match.items(), key=lambda kv: min(str(x.get("ended_utc")) for x in kv[1])):
        ended = min(str(x.get("ended_utc") or "")[:16] for x in tips)
        markets = sorted({str(x.get("market") or x.get("kind") or "?") for x in tips})
        out.append((f"{match} ({start})", f"{match} ({start}{', ' + fmt if fmt else ''}) ended {ended} UTC: {len(tips)} tip{'s' if len(tips) > 1 else ''} still open "
                    f"({', '.join(markets[:6])}{', …' if len(markets) > 6 else ''})"))
    return out


def balls_missing(data: Path, archive: Path, tips: dict | None, now: float) -> list[tuple[str, str]] | None:
    """Priced or tipped matches of the last ``BALLS_DAYS`` (not today's: they may still be on) with no deliveries stored."""
    store = Store(data)
    if not (store.root / "balls").is_dir():
        return None
    today = datetime.fromtimestamp(now, timezone.utc).date()
    since, until = (today - timedelta(days=BALLS_DAYS)).isoformat(), (today - timedelta(days=1)).isoformat()
    tipped = match_keys(*(t.get("match_id") for t in (tips or {}).get("open_after_end") or []))
    priced = match_keys(*priced_slugs(archive))
    tried = _read_json(store.root / "balls" / TRIED) or {}
    have = store.balls_match_ids()
    out = []
    for f in (store.root / "provisional").glob("crex-*.json"):
        d = _read_json(f) or {}
        mid, day = str(d.get("match_id") or ""), str(d.get("date") or "")
        key = match_keys(mid)
        if not (since <= day <= until and d.get("players") and mid not in have and key & (tipped | priced)):
            continue  # no scorecard (abandoned, or not over), older, or nothing rides on it
        row = tried.get(mid)
        why = (row[3] if len(row) > 3 else None) if row else "not read yet"
        if why is None or why == NO_FEED:  # (None: last read by an older parser, due again)
            continue
        out.append((mid, not key & tipped, day, f"{d.get('team_a')} v {d.get('team_b')} ({day}, {d.get('match_type')}{', tips open' if key & tipped else ''}): {why}"))
    return [(mid, text) for mid, _, _, text in sorted(out, key=lambda x: (x[1], x[2], x[0]))]


def site_failing(runs: list[dict] | None) -> list[tuple[str, str]] | None:
    """The Site workflow's runs on main, newest first by start: failing when the latest two that finished with a verdict both failed. The findings list the whole
    streak; its key is the streak's first run, so a longer streak edits the issue but does not comment again."""
    if runs is None:
        return None
    done = [r for r in runs if r.get("status") == "completed" and r.get("head_branch") == "main" and r.get("event") != "pull_request"
            and r.get("conclusion") and r.get("conclusion") not in NOT_COUNTED]
    done.sort(key=lambda r: str(r.get("run_started_at") or r.get("created_at") or ""), reverse=True)
    streak = 0
    while streak < len(done) and done[streak].get("conclusion") in FAILED:
        streak += 1
    if streak < 2:
        return []
    first = done[streak - 1]
    key = f"streak since run {first.get('id')}"
    return [(key, f"Site run #{r.get('run_number')} ({r.get('event')}, started {str(r.get('run_started_at') or r.get('created_at') or '')[:16].replace('T', ' ')} UTC): {r.get('conclusion')}")
            for r in done[:streak]]


# ------------------------------------------------------------------ the issues
class GitHub:
    """The REST calls the sync needs; ``dry`` performs the reads and only prints the writes."""

    def __init__(self, token: str, dry: bool = False):
        self.token, self.dry = token, dry

    def request(self, method: str, path: str, body: dict | None = None):
        if self.dry and method != "GET":
            print(f"dry run: {method} {path.split('?')[0]} {json.dumps(body)[:200] if body else ''}")
            return 200, {}
        req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": f"Bearer {self.token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
                                              "User-Agent": "cricket-data-alerts", **({"Content-Type": "application/json"} if body is not None else {})})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310
                raw = r.read().decode("utf-8")
                return r.status, json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", "replace")
            try:
                return e.code, json.loads(raw)
            except ValueError:
                return e.code, {"message": raw[:200]}


def _ok(code: int, what: str, body) -> None:
    if code >= 300:
        raise RuntimeError(f"{what}: HTTP {code} {str((body or {}).get('message') if isinstance(body, dict) else body)[:120]}")


def render(alert: Alert, now: float) -> str:
    rows = alert.findings or []
    lines = [alert.intro, "", *[f"- {text}" for _, text in rows[:SHOWN]]]
    if len(rows) > SHOWN:
        lines.append(f"- … and {len(rows) - SHOWN} more")
    lines += ["", "Opened and kept up to date by the Alerts workflow (docs/OPERATIONS.md, \"Alerts\"); it closes this issue itself once the condition clears.",
              f"<!-- alert-keys {json.dumps(sorted(k for k, _ in rows), ensure_ascii=False)} -->"]
    return "\n".join(lines)


def _keys(body: str | None) -> set[str]:
    m = KEYS.search(body or "")
    try:
        return set(json.loads(m.group(1))) if m else set()
    except ValueError:
        return set()


def _stamp(now: float) -> str:
    return datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def sync(api, repo: str, alert: Alert, now: float) -> str:
    """Bring the condition's issue in line with its findings; returns what was done (skipped, none, opened, updated, unchanged, closed)."""
    if alert.findings is None:
        return "skipped"
    code, issues = api.request("GET", f"/repos/{repo}/issues?labels={urllib.parse.quote(alert.label)}&state=open&per_page=20")
    _ok(code, f"list {alert.label} issues", issues)
    issues = sorted((i for i in issues or [] if "pull_request" not in i), key=lambda i: i.get("number") or 0)
    if not alert.findings:
        for i in issues:
            code, out = api.request("POST", f"/repos/{repo}/issues/{i['number']}/comments", {"body": f"Cleared at {_stamp(now)}: closing."})
            _ok(code, "comment", out)
            code, out = api.request("PATCH", f"/repos/{repo}/issues/{i['number']}", {"state": "closed", "state_reason": "completed"})
            _ok(code, "close issue", out)
        return "closed" if issues else "none"
    body = render(alert, now)
    if not issues:
        api.request("POST", f"/repos/{repo}/labels", {"name": alert.label, "color": "B60205", "description": "Opened and closed by the Alerts workflow"})  # 422 when it exists
        code, out = api.request("POST", f"/repos/{repo}/issues", {"title": alert.title, "body": body, "labels": [alert.label]})
        _ok(code, "open issue", out)
        return "opened"
    keep, *extra = issues
    for i in extra:  # an issue opened twice (two runs at once): keep the oldest
        api.request("POST", f"/repos/{repo}/issues/{i['number']}/comments", {"body": f"Duplicate of #{keep['number']}."})
        api.request("PATCH", f"/repos/{repo}/issues/{i['number']}", {"state": "closed", "state_reason": "not_planned"})
    if (keep.get("body") or "") == body:
        return "unchanged"
    new = [text for k, text in alert.findings if k not in _keys(keep.get("body"))]
    if new:
        code, out = api.request("POST", f"/repos/{repo}/issues/{keep['number']}/comments",
                                {"body": "\n".join([f"New at {_stamp(now)}:", "", *[f"- {t}" for t in new[:SHOWN]]])})
        _ok(code, "comment", out)
    code, out = api.request("PATCH", f"/repos/{repo}/issues/{keep['number']}", {"body": body})
    _ok(code, "update issue", out)
    return "updated"


# ------------------------------------------------------------------ the run
def build_alerts(schedule: list[dict] | None, live: dict | None, tips: dict | None, runs: list[dict] | None, now: float,
                 balls: list[tuple[str, str]] | None = None) -> list[Alert]:
    return [
        Alert("live-too-long", "Alert: a match is shown live past the longest its format can last",
              "These matches are still shown live although their format cannot last this long (T20 6 h, ODI 12 h, Test 4 days 10 h from the start). "
              "The source has not called them over: check the schedule row and the live feed.", live_too_long(schedule, live, now)),
        Alert("tips-open", "Alert: tips still open 6 h after their match ended",
              "These matches ended more than 6 hours ago (a result, or past the longest the format can last) and still have open tips that settlement did not grade.",
              tips_open(tips, now)),
        Alert("balls-missing", "Alert: finished matches with bets have no ball-by-ball",
              "These matches were priced or have open tips and have no ball-by-ball stored, so over, session and window markets cannot be graded. "
              "Each line says what stopped the last read (Ball-by-ball update workflow; docs/OPERATIONS.md, \"Ball-by-ball\").",
              balls),
        Alert("site-failing", "Alert: the Site workflow failed twice in a row on main",
              "The Site workflow's latest runs on main failed, so the site is not being rebuilt or deployed (the last good deploy stays up). See the Actions tab.",
              site_failing(runs)),
    ]


def _read_csv(path: Path) -> list[dict] | None:
    try:
        with path.open(encoding="utf-8", newline="") as fh:
            return list(csv.DictReader(fh))
    except OSError:
        return None


def _read_json(path: Path) -> dict | None:
    try:
        body = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return body if isinstance(body, dict) else None


def site_runs(api, repo: str) -> list[dict] | None:
    code, body = api.request("GET", f"/repos/{repo}/actions/workflows/site.yml/runs?branch=main&status=completed&per_page=20")
    if code >= 300 or not isinstance(body, dict):
        print(f"::warning title=Alerts::the Site workflow's runs could not be read (HTTP {code}); its alert is left as it is")
        return None
    return body.get("workflow_runs") or []


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""), help="OWNER/NAME")
    ap.add_argument("--schedule", default="data/fixtures/upcoming.csv")
    ap.add_argument("--tips", default="value_bets/out/tips_alerts.json")
    ap.add_argument("--live", default="", help="the site's /api/live, as a URL or file (optional)")
    ap.add_argument("--data", default="data")
    ap.add_argument("--archive", default="value_bets/archive")
    ap.add_argument("--now", default="", help="judge by this ISO time instead of the clock (tests)")
    ap.add_argument("--dry-run", action="store_true", help="read everything, print the issue writes instead of making them")
    a = ap.parse_args(argv)
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not (a.repo and token):
        print("::error title=Alerts::GITHUB_TOKEN and --repo (or GITHUB_REPOSITORY) are needed")
        return 2
    now = guard._ts(a.now) if a.now else datetime.now(timezone.utc).timestamp()
    api = GitHub(token, dry=a.dry_run)
    live = guard.load_live(a.live) if a.live else None
    tips = _read_json(Path(a.tips))
    alerts = build_alerts(_read_csv(Path(a.schedule)), live, tips, site_runs(api, a.repo), now,
                          balls_missing(Path(a.data), Path(a.archive), tips, now))
    for alert in alerts:
        done = sync(api, a.repo, alert, now)
        n = "not judged" if alert.findings is None else f"{len(alert.findings)} finding{'s' if len(alert.findings) != 1 else ''}"
        print(f"{alert.key}: {n}, issue {done}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
