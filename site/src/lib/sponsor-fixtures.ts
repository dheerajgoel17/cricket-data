/* eslint-disable @typescript-eslint/no-explicit-any */
import { abbr, dayKey, dayLabel, fixtureStart, localTime } from "./format";
import { DEFAULT_RAIL, fixtureScore, type RailConfig } from "./priority";
import type { SponsorCopy } from "./sponsor-copy";

/** The room a line has on the phone strip. */
const ROOM = 25;
const AHEAD_MS = 7 * 864e5;
/** The smallest match worth an ad: a Test nation's, or one of the big leagues' (`fixtureScore` without the viewer's own team). */
const BIG = 45;
const MATCHES = 5, LEAGUES = 2;

const LEAGUE: Record<string, string> = {
  bbl: "Big Bash League", wbbl: "Women's Big Bash League", ipl: "Indian Premier League", wpl: "Women's Premier League", psl: "Pakistan Super League", cpl: "Caribbean Premier League",
  bpl: "Bangladesh Premier League", lpl: "Lanka Premier League", ilt20: "International League T20", sa20: "SA20",
};
/** A competition's name without its season; "" for a tour the schedule writes in codes ("SL vs IND 2026") or a match with none. */
export function leagueName(series: unknown): string {
  const s = String(series || "").replace(/\s*\b20\d\d(?:\s*[-/]\s*\d{2,4})?\b/g, "").trim();
  return !s || /\bvs?\b/i.test(s) ? "" : LEAGUE[s.toLowerCase()] ?? s;
}

const plain = (n: string) => n.replace(/\s*\(?\bWomen\b\)?/i, "").trim();
const tail = (n: string) => /(?:Knight Riders|Super Kings|Super Giants)$/.exec(n)?.[0] ?? n.split(" ").at(-1)!;
/** "India v Sri Lanka", "Renegades v Hurricanes" (a league side by its own name when the full ones do not fit), else the codes; always within `ROOM`. */
export function matchLabel(f: any): string {
  const [a, b] = [plain(f.a), plain(f.b)], w = f.gender === "female" ? " W" : "";
  const said = (x: string, y: string) => `${x}${w} v ${y}${w}`;
  const full = said(a, b), short = leagueName(f.series) && tail(a) !== tail(b) ? said(tail(a), tail(b)) : "";
  return full.length <= ROOM ? full : short && short.length <= ROOM ? short : said(abbr(a), abbr(b));
}

const CLOSERS = ["Got a read on it?", "What’s your call?", "How do you see it?", "Runs? Wickets? You say."];
const closer = (id: string) => CLOSERS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % CLOSERS.length]!;
/** What the sponsor is, never that it lists this match: its own markets are not ours to know. */
const PITCH = "Trade cricket as Yes or No.";

function matchCopy(f: any, now: number): SponsorCopy {
  const name = matchLabel(f), start = fixtureStart(f), timed = f.start.length > 10, ahead = start.getTime() > now;
  const day = dayLabel(dayKey(f)), when = `${day}${timed ? `, ${localTime(start)}` : ""}`;
  const coded = name.startsWith(abbr(plain(f.a))) && plain(f.a).length > 3, league = leagueName(f.series);
  const what = coded ? `${f.a} v ${f.b}` : name; // the headline changes, so this line always says which match
  return {
    id: `match:${f.id}`, match: true, cta: "See markets",
    lines: [`*${name}*`, ahead && when.length <= ROOM ? when : f.fmt ? `${f.fmt} cricket` : "Cricket", league && league.length <= ROOM ? league : closer(String(f.id))],
    sub: ahead ? `${what}, ${/^To/.test(day) ? when.toLowerCase() : when}. ${PITCH}` : `${what}. ${PITCH}`,
  };
}

/**
 * Ad messages about real matches and competitions, from the site's own schedule: the match or side the page is about, then the biggest matches of the next seven days, then the big competitions
 * they belong to. Teams, day, time (the viewer's) and competition only; nothing about the sponsor's prices, and nothing says a match is being played. A match with a result is never named.
 */
export function fixtureCopies(fixtures: any[], pathname: string, { now = Date.now(), home = null as string | null, rail = DEFAULT_RAIL as RailConfig } = {}): SponsorCopy[] {
  const open = (fixtures || []).filter((f) => f?.id && f.a && f.b && f.start && f.status !== "Completed" && !f.result);
  const left = (f: any) => fixtureStart(f).getTime() - now;
  const next = open.filter((f) => left(f) > 0 && left(f) < AHEAD_MS);
  const rank = (f: any) => fixtureScore(f, home, rail) - (left(f) / 864e5) * 15; // tomorrow's match before a slightly bigger one at the end of the week
  const big = next.filter((f) => fixtureScore(f, null, rail) >= BIG).sort((x, y) => rank(y) - rank(x));
  const [, kind, id] = /^\/(fixture|team)\/([^/]+)/.exec(pathname) ?? [];
  const here = kind === "fixture" ? open.find((f) => f.id === id) : kind === "team" ? next.filter((f) => String(f.a_ix) === id || String(f.b_ix) === id).sort((x, y) => left(x) - left(y))[0] : undefined;
  const out = [...new Set([...(here ? [here] : []), ...big.slice(0, MATCHES)])].map((f) => ({ ...matchCopy(f, now), here: f === here }));
  const leagues = new Map<string, any[]>();
  for (const f of big) { const l = leagueName(f.series); if (l && l.length <= ROOM) leagues.set(l, [...(leagues.get(l) ?? []), f]); }
  for (const [name, fs] of [...leagues].slice(0, LEAGUES)) {
    const [first, second] = fs.sort((x, y) => left(x) - left(y));
    out.push({
      id: `league:${name}`, match: true, here: false, cta: "See markets",
      lines: [`*${name}*`, `Next: ${matchLabel(first)}`.length <= ROOM ? `Next: ${matchLabel(first)}` : matchLabel(first), second ? matchLabel(second) : closer(name)],
      sub: `Next up: ${plain(first.a)} v ${plain(first.b)}, ${dayLabel(dayKey(first)).replace(/^To/, "to")}. ${PITCH}`,
    });
  }
  return out;
}
