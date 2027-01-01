"""Team / player name matching between odds sources and the cricket-data history (Base names)."""
import csv
import re
import unicodedata
from collections import defaultdict
from typing import NamedTuple

from rapidfuzz import fuzz, process

from cricket_site.sides import (
    UNSCOPED_GEOGRAPHY,
    WOMEN,
    compatible_sides,
    normalize_age,
    side_key,
    women_only,
)

from . import config

SUFFIX = re.compile(r"\b(t20i?|odi|cricket|cc|xi|men)\b", re.I)
# These two legacy aliases name separate documented women's and men's sides.
_SHARED_TEAM_ALIASES = {"mpumalanga rhinos", "northern brave"}


def strip_accents(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))


def norm_team(s):
    """-> (normalized base name, gender or None)."""
    if not s:
        return "", None
    g = "female" if WOMEN.search(s) or women_only(s) else None
    t = normalize_age(WOMEN.sub(" ", s))
    t = SUFFIX.sub(" ", t)
    t = strip_accents(t).lower().replace("&", " and ")
    t = re.sub(r"[^a-z0-9 ]", " ", t)
    return re.sub(r"\s+", " ", t).strip(), g


def _load_map(fname, ncols):
    p = config.MAPPINGS / fname
    out = {}
    if p.exists():
        with open(p) as f:
            for r in csv.reader(f):
                if not r or r[0].startswith("#") or len(r) < ncols:
                    continue
                out[r[0].strip().lower()] = [x.strip() for x in r[1:]]
    return out


class ScopedPlayer(NamedTuple):
    pid: str
    team: str
    date: str
    opponent: str
    match_wide: bool = False
    verified_name: str = ""
    gender: str = ""


def _load_scoped_map(fname="players_scoped.csv"):
    p = config.MAPPINGS / fname
    out = defaultdict(list)
    if p.exists():
        with open(p, encoding="utf-8") as f:
            lines = (line for line in f if line.strip() and not line.lstrip().startswith("#"))
            for r in csv.DictReader(lines):
                raw = (r.get("raw_name") or "").strip().lower()
                pid = (r.get("player_id") or "").strip()
                if raw and pid:
                    out[raw].append(ScopedPlayer(
                        pid, (r.get("team") or "").strip(), (r.get("date") or "").strip(),
                        (r.get("opponent") or "").strip(),
                        (r.get("market_scope") or "").strip() == "fixture",
                        (r.get("verified_name") or "").strip(),
                        (r.get("gender") or "").strip().lower(),
                    ))
    return dict(out)


class TeamResolver:
    def __init__(self, teams_by_gender):
        """teams_by_gender: {'male': {name: recent_count}, 'female': {...}}"""
        self.teams = teams_by_gender
        self.norm = {}
        for g, teams in teams_by_gender.items():
            by_name = defaultdict(list)
            for name in teams:
                by_name[norm_team(name)[0]].append(name)
            self.norm[g] = by_name
        self.map = _load_map("teams.csv", 2)  # raw_name, canonical_name
        self.cache = {}

    def resolve(self, raw, gender="male"):
        if not raw:
            return None
        key = (raw, gender)
        if key in self.cache:
            return self.cache[key]
        res = self._resolve(raw, gender)
        self.cache[key] = res
        return res

    def _resolve(self, raw, gender):
        base, marker = norm_team(raw)
        if not base or marker and marker != gender:
            return None
        teams = self.teams.get(gender, {})
        m = self.map.get(raw.lower()) or (self.map.get(base) if base in _SHARED_TEAM_ALIASES else None)
        # Legacy CSV aliases describe men's teams unless a women's alias is explicit.
        # A hard-coded alias is not evidence that the side exists in this gender's history.
        if m and m[0] in teams and (gender == "male" or base in _SHARED_TEAM_ALIASES or marker == "female" and norm_team(m[0])[1] == "female"):
            return m[0]
        cands = self.norm.get(gender, {})
        direct = cands.get(base, [])
        if direct:
            if len(direct) == 1:
                return direct[0]
            if gender == "female":
                folded = [team for team in direct if marker and team.casefold() == raw.strip().casefold()]
                marked = [team for team in direct if norm_team(team)[1] == "female"]
                return (folded or marked or direct)[-1]
            return direct[-1]
        # These archive compatibility keys are not sufficient as identities outside their verified fixture.
        if base in UNSCOPED_GEOGRAPHY:
            return None
        key = side_key(base)
        legacy = {normalized: names[-1] for normalized, names in cands.items()}
        if key != base.replace(" ", ""):
            shared = [(normalized, team) for normalized, team in legacy.items() if side_key(normalized) == key]
            return shared[0][1] if len(shared) == 1 and compatible_sides(base, shared[0][0]) else None
        toks = set(base.split())
        sub = [(n, t) for n, t in legacy.items() if n and (set(n.split()) <= toks or toks <= set(n.split()))]
        if len(sub) == 1:
            return sub[0][1] if compatible_sides(base, sub[0][0]) else None
        if len(sub) > 1:
            sub.sort(key=lambda x: -teams.get(x[1], 0))
            return sub[0][1] if teams.get(sub[0][1], 0) >= 3 * max(1, teams.get(sub[1][1], 0)) and compatible_sides(base, sub[0][0]) else None
        best = process.extract(base, list(legacy), scorer=fuzz.token_set_ratio, limit=2)
        if best and best[0][1] >= 92 and (len(best) < 2 or best[1][1] < best[0][1] - 4) and compatible_sides(base, best[0][0]):
            return legacy[best[0][0]]
        return None


def _tokens(name):
    t = strip_accents(name).replace(".", " ").replace("-", " ")
    return [x for x in re.split(r"\s+", t.strip()) if x]


def _is_initials(tok):
    return tok.isupper() and len(tok) <= 4 and tok.isalpha()


# Forms of one given name that neither contain nor closely spell each other.
_GIVEN_FORMS = (("muhammad", "mohammad", "mohammed", "muhammed", "mohamed", "mohamad", "mohd", "md"),
                ("thomas", "tom"), ("michael", "mike"), ("nicholas", "nick"), ("andrew", "andy"),
                ("james", "jim", "jimmy"), ("william", "bill", "billy"), ("robert", "bob", "bobby"),
                ("anthony", "tony"), ("harold", "harry"), ("oliver", "ollie"), ("charles", "charlie"),
                ("joseph", "joe"), ("jonathan", "jonny"), ("frederick", "freddie"), ("edward", "eddie", "ed"))
_GIVEN = {form: forms[0] for forms in _GIVEN_FORMS for form in forms}


def _same_given(a, b):
    """True when two written-out given names can be one person's: a shortened or near spelling, or a known short form.

    A shared first letter is not enough: Abhirath and Aniketh Reddy, or Avishka and Asitha Fernando, are two people.
    """
    a, b = (strip_accents(x).lower() for x in (a, b))
    a, b = _GIVEN.get(a, a), _GIVEN.get(b, b)
    short, long = sorted((a, b), key=len)
    return a == b or len(short) >= 3 and long.startswith(short) or fuzz.ratio(a, b) >= 80


def _house_name_first(a, b):
    """True when one side prints a house or family name ahead of the given name the other uses (Morawakage Maheesh Theekshana)."""
    return any(y[0].lower() in {t.lower() for t in x[1:-1]} for x, y in ((a, b), (b, a)))


class PlayerResolver:
    def __init__(self, rosters, scoped_map=None):
        """rosters: {team: [(name, player_id, last_date_str, n_apps)]} (recent players for each canonical team)."""
        self.rosters = rosters
        self.map = _load_map("players.csv", 2)  # raw_name, player_id, optional team
        self.scoped = _load_scoped_map() if scoped_map is None else scoped_map
        self.cache = {}

    def resolve(self, raw, teams, match_date="", fixture_teams=(), scope_team=None, gender=None):
        """-> dict(player_id, name, team, score) or None. teams: candidate canonical teams."""
        if not raw:
            return None
        ft = tuple(fixture_teams) if fixture_teams else ()
        key = (raw, tuple(teams), match_date, ft, scope_team, gender)
        if key not in self.cache:
            self.cache[key] = self._resolve(raw, [t for t in teams if t], match_date, ft, scope_team, gender)
        return self.cache[key]

    def _resolve_scoped(self, raw, teams, match_date, fixture_teams, scope_team, gender):
        """Override only on the checked fixture; never let fuzzy matching break a known tie."""
        pair = set(fixture_teams)
        if len(pair) != 2:
            return False, None

        def labels(value):
            # A single split women's history may have both bare and suffixed team
            # labels. This is not a team alias or a way to infer fixture gender.
            key = re.sub(r"\s+(?:\(w(?:om(?:en)?)?\)|women|w)$", "", value, flags=re.I)
            return " ".join(key.casefold().split())

        rows = []
        for row in self.scoped.get(raw.lower(), ()):
            if not row.date or row.date != match_date or not row.team or not row.opponent:
                continue
            if row.gender and row.gender != gender:
                continue
            if pair == {row.team, row.opponent}:
                rows.append((row, row.team))
            elif row.gender == "female":
                matched = [t for t in pair if labels(t) == labels(row.team)]
                opposing = [t for t in pair if labels(t) == labels(row.opponent)]
                if len(matched) == len(opposing) == 1 and matched != opposing:
                    rows.append((row, matched[0]))
        if not rows:
            return False, None
        def same_label(row, actual, candidate):
            return actual == candidate or (row.gender == "female" and candidate is not None and
                                           labels(actual) == labels(candidate))

        eligible = [(row, team) for row, team in rows if any(same_label(row, team, t) for t in teams) and
                    (same_label(row, team, scope_team) or (scope_team is None and row.match_wide))]
        if not eligible or len({(row.pid, team) for row, team in eligible}) != 1:
            return True, None
        row, team = eligible[0]
        result = self._moved(row.pid, [team])
        if result is None and row.verified_name:
            # Identity evidence is not innings history. It does not create model samples.
            result = dict(player_id=row.pid, name=row.verified_name, team=team, score=100)
        return True, result

    def _resolve(self, raw, teams, match_date="", fixture_teams=(), scope_team=None, gender=None):
        scoped, match = self._resolve_scoped(raw, teams, match_date, fixture_teams, scope_team, gender)
        if scoped:
            return match
        best = self._resolve1(raw, teams)
        if best:
            return best
        rt = _tokens(raw)
        if len(rt) >= 3:  # 'Tanzid Hasan Tamin' -> 'Tanzid Hasan', 'Nurul Hasan Sohan' -> 'Nurul Hasan'
            return self._resolve1(" ".join(rt[:-1]), teams)
        return None

    @staticmethod
    def _full_name(raw):
        t = _tokens(raw)
        return len(t) >= 2 and len(t[0]) >= 3

    def _moved(self, pid, teams):
        """The checked player's registry row under whatever side he last played for. team: the book's side when it names one; with both sides open it stays None (the line gets his id and history, the model does not price it)."""
        for ps in self.rosters.values():
            for name, p, last, n in ps:
                if p == pid:
                    return dict(player_id=pid, name=name, team=teams[0] if len(teams) == 1 else None, score=100)
        return None

    def _resolve1(self, raw, teams):
        m = self.map.get(raw.lower())
        if m and len(m) > 1 and m[1]:
            if m[1] in teams and (match := self._moved(m[0], [m[1]])):
                return match
            m = None
        res = self._resolve1_core(raw, teams, m)
        if res is None and m and teams and not self._full_name(raw):  # "C Wilson", "L Shaw": the roster decides first, the checked id only when it finds nobody
            return self._moved(m[0], teams)
        return res

    def _resolve1_core(self, raw, teams, m):
        cands = [(t, *p) for t in teams for p in self.rosters.get(t, [])]
        if not cands and not (teams and m):
            return None
        if m:
            for t, name, pid, last, n in cands:
                if pid == m[0]:
                    return dict(player_id=pid, name=name, team=t, score=100)
            if self._full_name(raw):  # a checked player who has moved: the registry has him under another side (Dunkley: England / Welsh Fire, now Sixers)
                return self._moved(m[0], teams)
        rt = _tokens(raw)
        if not rt:
            return None
        rsur = rt[-1].lower()
        scored = []
        for t, name, pid, last, n in cands:
            ct = _tokens(name)
            if not ct:
                continue
            s = 0
            sur_ok = ct[-1].lower() == rsur or (len(rsur) >= 5 and fuzz.ratio(ct[-1].lower(), rsur) >= 88)
            if sur_ok:
                s = 50 if ct[-1].lower() == rsur else 45
                rf, cf = rt[0], ct[0]
                if len(rt) == 1 or len(ct) == 1:
                    s += 0  # surname only: below the accept bar unless mapped in players.csv
                elif rf.lower() == cf.lower():
                    s += 45
                elif _is_initials(rf) and _is_initials(cf):
                    s += 40 if rf == cf else (25 if rf[0] == cf[0] else -30)
                elif _is_initials(rf) or _is_initials(cf):
                    s += 30 if rf[0].upper() == cf[0].upper() else -30
                elif rf[0].lower() == cf[0].lower() and (_same_given(rf, cf) or _house_name_first(rt, ct)):
                    s += 15
                else:
                    s -= 30
                if len(rt) > 2 or len(ct) > 2:  # middle names: small fuzzy bonus
                    s += fuzz.token_set_ratio(raw.lower(), name.lower()) / 20
            else:
                f = fuzz.token_sort_ratio(strip_accents(raw).lower(), strip_accents(name).lower())
                if f >= 88:
                    s = f - 30
            if s > 0:
                scored.append((s, n, t, name, pid))
        if not scored:
            return None
        scored.sort(key=lambda x: (-x[0], -x[1]))
        top = scored[0]
        if top[0] < 55:
            return None
        rt0 = rt[0]
        if _is_initials(rt0) and len(rt) >= 2:
            # 'S Verma': an initial + surname is ambiguous if any other roster player shares surname and initial
            same = {pid for t, name, pid, last, n in cands
                    if _tokens(name) and _tokens(name)[-1].lower() == rsur and _tokens(name)[0][0].upper() == rt0[0].upper()}
            if len(same) > 1:
                return None
        if len(scored) > 1 and scored[1][0] >= top[0] - 5 and scored[1][4] != top[4]:
            # same name, two registry ids: accept only a clearly dominant, active one
            if not (scored[1][0] <= top[0] and top[1] >= 5 * max(1, scored[1][1])):
                return None  # ambiguous
        return dict(player_id=top[4], name=top[3], team=top[2], score=round(top[0], 1))
