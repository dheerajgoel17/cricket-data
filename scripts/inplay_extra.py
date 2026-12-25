"""The in-play lines of the books that list started matches, for the minute snapshot. JSON on stdout ({"matches": [...]}), a count per source on stderr. No host.
Optional argument: the fixture list (data/fixtures/upcoming.csv), whose live matches are read first.
With ``--watch SECONDS --out FILE`` the sources are read again and again for that long and FILE is kept at the latest (``inplay_extra.watch``); nothing is printed."""
import argparse
import json
import sys

from value_bets import inplay_extra
from value_bets.util import now_utc


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("fixtures", nargs="?")
    parser.add_argument("--watch", type=float)
    parser.add_argument("--out")
    args = parser.parse_args()
    if args.watch and args.out:
        schedule = inplay_extra.live_schedule(args.fixtures) if args.fixtures else []
        inplay_extra.watch(args.out, args.watch, [(r["team_a"], r["team_b"]) for r in schedule], schedule=schedule)
        return
    try:
        schedule = inplay_extra.live_schedule(args.fixtures) if args.fixtures else []
        wanted = [(r["team_a"], r["team_b"]) for r in schedule]
        matches, counts = inplay_extra.all_matches(now_utc(), wanted, schedule=schedule)
    except Exception as e:
        print(json.dumps({"matches": []}))
        print(f"inplay extra failed: {type(e).__name__}", file=sys.stderr)
        return
    lines = sum(len(m["lines"]) for m in matches)
    print(json.dumps({"matches": matches}))
    print(f"inplay extra matches={len(matches)} lines={lines} by_source={counts}", file=sys.stderr)


if __name__ == "__main__":
    main()
