"""The alerts workflow (src/cricket_site/alerts.py): each condition, and the one-issue-per-condition sync against a fake GitHub API."""
import json
from datetime import datetime, timezone

from cricket_data.crex_balls import PARSER
from cricket_data.store import Store
from cricket_site import alerts as A

NOW = datetime(2026, 12, 16, 12, 0, tzinfo=timezone.utc).timestamp()


def sched(**kw):
    return {"start_utc": "2026-12-16T04:00Z", "match_id": "x", "format": "T20", "gender": "male", "team_a": "Eagles", "team_b": "Tuskers", "status": "Live", "result": "", **kw}


def run(n, conclusion, event="schedule", branch="main", status="completed"):
    return {"id": 1000 + n, "run_number": n, "event": event, "head_branch": branch, "status": status, "conclusion": conclusion,
            "run_started_at": f"2026-12-16T{n:02d}:50:00Z"}


# ------------------------------------------------------------------ conditions
def test_live_too_long_reads_the_schedule_by_format():
    rows = [sched(), sched(team_a="Lions", team_b="Rhinos", start_utc="2026-12-16T07:00Z"),          # T20 8 h on: stuck / 5 h on: still on
            sched(team_a="Kings", team_b="Royals", format="ODI", start_utc="2026-12-16T01:00Z"),     # ODI 11 h: still on
            sched(team_a="Hawks", team_b="Owls", format="Test", start_utc="2026-12-11T04:00Z"),     # Test 5 days 8 h: stuck
            sched(team_a="Done", team_b="Side", status="Completed", start_utc="2026-12-15T04:00Z")]
    got = A.live_too_long(rows, None, NOW)
    assert [k for k, _ in got] == ["Eagles v Tuskers (2026-12-16T04:00, T20)", "Hawks v Owls (2026-12-11T04:00, Test)"]
    assert A.live_too_long(None, None, NOW) is None  # no schedule: not judged


def test_tips_open_groups_by_match_and_is_not_judged_from_a_stale_file():
    body = {"generated_at_utc": "2026-12-16T11:50:00Z", "open_after_end": [
        {"match": "Eagles v Tuskers", "start_utc": "2026-12-15T08:00Z", "format": "T20", "ended_utc": "2026-12-15T14:00:00Z", "market": "player_runs"},
        {"match": "Eagles v Tuskers", "start_utc": "2026-12-15T08:00Z", "format": "T20", "ended_utc": "2026-12-15T14:00:00Z", "market": "team_total_runs"}]}
    (key, text), = A.tips_open(body, NOW)
    assert key == "Eagles v Tuskers (2026-12-15T08:00)" and "2 tips still open" in text and "player_runs, team_total_runs" in text
    assert A.tips_open({**body, "open_after_end": []}, NOW) == []
    assert A.tips_open({**body, "generated_at_utc": "2026-12-16T09:00:00Z"}, NOW) is None  # the loop has stopped: says nothing about now
    assert A.tips_open(None, NOW) is None


def test_the_site_workflow_alerts_on_two_failures_in_a_row_not_one():
    assert A.site_failing([run(11, "failure"), run(10, "success")]) == []
    two = A.site_failing([run(11, "failure"), run(10, "timed_out"), run(9, "success")])
    assert len(two) == 2 and two[0][0] == "streak since run 1010" and "Site run #11" in two[0][1]
    # a cancelled run between them, or a pull request's run, does not break or count
    assert len(A.site_failing([run(12, "failure"), run(11, "cancelled"), run(10, "failure"), run(9, "failure", event="pull_request", branch="x"), run(8, "success")])) == 2
    assert A.site_failing([run(12, "success"), run(11, "failure"), run(10, "failure")]) == []  # recovered
    assert A.site_failing([run(11, "failure"), run(10, "failure", event="pull_request", branch="feat")]) == []
    assert A.site_failing(None) is None


# ------------------------------------------------------------------ the issue sync
class FakeGitHub:
    def __init__(self, issues=()):
        self.issues = {i["number"]: dict(i) for i in issues}
        self.calls = []

    def request(self, method, path, body=None):
        self.calls.append((method, path.split("?")[0], body))
        if method == "GET":
            label = path.split("labels=")[1].split("&")[0]
            return 200, [i for i in self.issues.values() if i["state"] == "open" and label in i["labels"]]
        if path.endswith("/labels"):
            return 422, {"message": "already_exists"}
        if method == "POST" and path.endswith("/issues"):
            n = max(self.issues, default=0) + 1
            self.issues[n] = {"number": n, "state": "open", "labels": body["labels"], "body": body["body"], "title": body["title"]}
            return 201, self.issues[n]
        if method == "POST":
            return 201, {}
        n = int(path.rsplit("/", 1)[1])
        self.issues[n].update(body)
        return 200, self.issues[n]

    def writes(self):
        return [(m, p) for m, p, _ in self.calls if m != "GET"]


def alert(findings):
    return A.Alert("live-too-long", "Alert: stuck", "Intro.", findings)


def test_one_issue_per_condition_is_opened_then_left_alone_while_nothing_changes():
    gh = FakeGitHub()
    assert A.sync(gh, "o/r", alert([("a", "Eagles v Tuskers is still shown live")]), NOW) == "opened"
    (issue,) = gh.issues.values()
    assert issue["labels"] == ["alert-live-too-long"] and "- Eagles v Tuskers is still shown live" in issue["body"]
    gh.calls.clear()
    assert A.sync(gh, "o/r", alert([("a", "Eagles v Tuskers is still shown live")]), NOW) == "unchanged"
    assert gh.writes() == [] and len(gh.issues) == 1


def test_a_new_finding_comments_and_a_reworded_one_only_edits_the_body():
    gh = FakeGitHub()
    A.sync(gh, "o/r", alert([("a", "first")]), NOW)
    gh.calls.clear()
    assert A.sync(gh, "o/r", alert([("a", "first, reworded")]), NOW) == "updated"
    assert gh.writes() == [("PATCH", "/repos/o/r/issues/1")]
    gh.calls.clear()
    assert A.sync(gh, "o/r", alert([("a", "first, reworded"), ("b", "second")]), NOW) == "updated"
    comment = [b for m, p, b in gh.calls if p.endswith("/comments")]
    assert len(comment) == 1 and "- second" in comment[0]["body"] and "first" not in comment[0]["body"]
    assert len(gh.issues) == 1 and "- second" in gh.issues[1]["body"]


def test_the_issue_closes_itself_when_the_condition_clears_and_is_left_alone_when_it_cannot_be_judged():
    gh = FakeGitHub()
    A.sync(gh, "o/r", alert([("a", "first")]), NOW)
    gh.calls.clear()
    assert A.sync(gh, "o/r", alert(None), NOW) == "skipped" and gh.calls == []
    assert A.sync(gh, "o/r", alert([]), NOW) == "closed"
    assert gh.issues[1]["state"] == "closed" and gh.issues[1]["state_reason"] == "completed"
    assert any(p.endswith("/issues/1/comments") and "Cleared" in b["body"] for m, p, b in gh.calls if b)
    gh.calls.clear()
    assert A.sync(gh, "o/r", alert([]), NOW) == "none" and gh.writes() == []
    assert A.sync(gh, "o/r", alert([("a", "back")]), NOW) == "opened" and len(gh.issues) == 2  # a new episode is a new issue


def test_a_second_open_issue_for_the_same_condition_is_closed_as_a_duplicate():
    body = A.render(alert([("a", "first")]), NOW)
    gh = FakeGitHub([{"number": 3, "state": "open", "labels": ["alert-live-too-long"], "body": body},
                     {"number": 5, "state": "open", "labels": ["alert-live-too-long"], "body": body},
                     {"number": 4, "state": "open", "labels": ["alert-tips-open"], "body": "other"}])
    assert A.sync(gh, "o/r", alert([("a", "first")]), NOW) == "unchanged"
    assert gh.issues[5]["state"] == "closed" and gh.issues[3]["state"] == "open" and gh.issues[4]["state"] == "open"


def test_a_pull_request_with_the_label_is_never_taken_for_the_issue():
    gh = FakeGitHub([{"number": 2, "state": "open", "labels": ["alert-live-too-long"], "body": "", "pull_request": {}}])
    assert A.sync(gh, "o/r", alert([("a", "first")]), NOW) == "opened"
    assert gh.issues[2]["state"] == "open" and gh.issues[3]["labels"] == ["alert-live-too-long"]


def test_an_api_error_on_a_write_fails_the_run():
    class Broken(FakeGitHub):
        def request(self, method, path, body=None):
            return (403, {"message": "Resource not accessible"}) if method != "GET" else super().request(method, path, body)

    try:
        A.sync(Broken(), "o/r", alert([("a", "first")]), NOW)
    except RuntimeError as e:
        assert "403" in str(e)
    else:
        raise AssertionError("expected a RuntimeError")


def test_the_run_judges_all_three_and_writes_only_what_changed(tmp_path, monkeypatch, capsys):
    (tmp_path / "upcoming.csv").write_text("start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
                                           "2026-12-16T03:00Z,x,s,T20,male,Eagles,Tuskers,v,Live,,\n")
    (tmp_path / "tips.json").write_text(json.dumps({"generated_at_utc": "2026-12-16T11:55:00Z", "open_after_end": []}))
    gh = FakeGitHub()
    real = gh.request

    def request(method, path, body=None):
        if "/actions/workflows/site.yml/runs" in path:
            gh.calls.append((method, path.split("?")[0], body))
            return 200, {"workflow_runs": [run(11, "failure"), run(10, "failure")]}
        return real(method, path, body)

    gh.request = request
    monkeypatch.setattr(A, "GitHub", lambda token, dry=False: gh)
    monkeypatch.setenv("GITHUB_TOKEN", "t")
    assert A.main(["--repo", "o/r", "--schedule", str(tmp_path / "upcoming.csv"), "--tips", str(tmp_path / "tips.json"), "--now", "2026-12-16T12:00Z",
                   "--data", str(tmp_path / "data"), "--archive", str(tmp_path / "archive")]) == 0  # not the repository's own, which change daily
    out = capsys.readouterr().out
    assert "live-too-long: 1 finding, issue opened" in out and "tips-open: 0 findings, issue none" in out and "site-failing: 2 findings, issue opened" in out
    assert sorted(i["labels"][0] for i in gh.issues.values()) == ["alert-live-too-long", "alert-site-failing"]
    for i in gh.issues.values():  # no hostname, no link in what the owner is sent
        assert "://" not in i["body"] and ".com" not in i["body"]


def _stored(tmp_path, matches, tried=None, with_balls=()):
    """A data folder with scraped matches ``[(slug, day, players)]`` and a priced archive file for each."""
    data, archive = tmp_path / "data", tmp_path / "archive" / "2026-12"
    (data / "provisional").mkdir(parents=True)
    (data / "balls").mkdir()
    archive.mkdir(parents=True)
    for slug, day, players in matches:
        (data / "provisional" / f"crex-{slug}.json").write_text(json.dumps(
            {"match_id": f"crex-{slug}", "date": day, "team_a": slug.split("-")[0].upper(), "team_b": "B", "match_type": "T20", "players": players}))
        (archive / f"{slug}.json").write_text(json.dumps({"fixture": {"url": f"/cricket-live-score/{slug}"}}))
    (data / "balls" / "_tried.json").write_text(json.dumps(tried or {}))
    for slug in with_balls:
        Store(data).upsert_balls(f"crex-{slug}", "2026-12-28", [{"match_id": f"crex-{slug}", "date": "2026-12-28", "innings": 1, "seq": 1}])
    return data, archive.parent


def test_a_bet_match_without_ball_by_ball_is_reported_with_what_stopped_it(tmp_path):
    now = datetime(2026, 12, 30, 12, tzinfo=timezone.utc).timestamp()
    matches = [("rej-v-b-AAA", "2026-12-28", [1]), ("new-v-b-BBB", "2026-12-27", [1]), ("done-v-b-CCC", "2026-12-28", [1]),
               ("nofeed-v-b-DDD", "2026-12-28", [1]), ("old-v-b-EEE", "2026-12-01", [1]), ("today-v-b-FFF", "2026-12-30", [1]),
               ("called-v-b-GGG", "2026-12-28", [])]
    tried = {"crex-rej-v-b-AAA": [1, "2026-12-28T00:00:00", PARSER, "bat: innings 1 X"],
             "crex-nofeed-v-b-DDD": [3, "2026-12-28T00:00:00", PARSER, "no feed"]}
    data, archive = _stored(tmp_path, matches, tried, with_balls=("done-v-b-CCC",))
    tips = {"open_after_end": [{"match_id": "new-v-b-first-t20-BBB"}]}  # the schedule's id for it: the key at the end is what agrees
    rows = A.balls_missing(data, archive, tips, now)
    assert [k for k, _ in rows] == ["crex-new-v-b-BBB", "crex-rej-v-b-AAA"]  # open tips first
    assert rows[0][1] == "NEW v B (2026-12-27, T20, tips open): not read yet" and rows[1][1].endswith("bat: innings 1 X")


def test_a_failure_an_older_parser_recorded_waits_for_the_new_read(tmp_path):
    now = datetime(2026, 12, 30, 12, tzinfo=timezone.utc).timestamp()
    data, archive = _stored(tmp_path, [("a-v-b-AAA", "2026-12-28", [1])], {"crex-a-v-b-AAA": [2, "2026-12-28T00:00:00"]})
    assert A.balls_missing(data, archive, None, now) == []
    assert A.balls_missing(tmp_path / "nothing", archive, None, now) is None  # not judged, so the issue is left alone
