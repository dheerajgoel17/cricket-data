"""One side, two names: a team the books (or another feed) name differently from the schedule is one team key.

Keys are a team name lower-cased with everything but letters and digits removed. Kept equal to ``SAME_SIDE`` in site/packages/engine/util.js (tests/value_bets/test_vb_archive.py).
A key stands for one side only when the other side and the start also agree, so a short name like "central" never joins two different matches.
"""

from __future__ import annotations

import re

WOMEN = re.compile(r"\(\s*(?:w|wom|women)\s*\)|\bwomen(?:['’]?s)?\b|\bladies\b|\bwom$|(?<=\s)w$", re.I)
_WOMEN_COMP = re.compile(r"\b(?:wbbl|female|hallyburton[-\s]+johnstone[-\s]+shield)\b", re.I)

# One team stored under two names (a nickname in one competition, a rename, a spelling): its history is filed under the second.
# Exact stored names, each checked against its competitions. SAME_SIDE below is looser (it also needs the opponent and the start to agree)
# and must not be used here: the "Tuskers" of the South African cups are not Matabeleland's.
ONE_TEAM = {
    "Auckland Aces": "Auckland", "Wellington Firebirds": "Wellington", "Otago Volts": "Otago", "Northern Districts": "Northern Brave",
    "Central Districts": "Central Stags", "Rocks": "Boland", "North West": "North West Dragons", "Keralam": "Kerala",
    "Himachal": "Himachal Pradesh", "Hyderabad (India)": "Hyderabad", "Jammu & Kashmir": "Jammu and Kashmir", "UAE": "United Arab Emirates",
    "Royal Challengers Bangalore": "Royal Challengers Bengaluru", "Kings XI Punjab": "Punjab Kings", "Delhi Daredevils": "Delhi Capitals",
    "Rising Pune Supergiants": "Rising Pune Supergiant", "Manchester Originals": "Manchester Super Giants",
}


def plain_side(name, gender):
    """A women's side as the official archive names it: a scraped match writes "Auckland Women", the archive "Auckland" with ``gender`` female.
    Only ``gender`` female loses the suffix, so compare the gender too: it alone tells the plain name apart from the men's side. Anything else is returned as it is."""
    if gender != "female" or not isinstance(name, str):
        return name
    return re.sub(r"\s+Women$", "", name.strip(), flags=re.I)


def one_team(name: str) -> str:
    """The name a team's history is filed under; any other name is returned as it is."""
    return ONE_TEAM.get(re.sub(r"\s+Women$", "", (name or "").strip()), name)


SAME_SIDE = {"aucklandaces": "auckland", "canterburykings": "canterbury", "wellingtonfirebirds": "wellington", "otagovolts": "otago", "northerndistricts": "northernbrave", "boland": "rocks", "bolandrocks": "rocks", "flexbrandsknights": "knights",
             "southwesterndistricts": "gardenroutebadgers", "easterns": "easternstorm", "centraldistricts": "centralstags", "central": "centralstags", "eagles": "mashonalandeagles",
             "tuskers": "matabelelandtuskers", "uae": "unitedarabemirates", "uaeu19": "unitedarabemiratesu19", "englandlions": "englanda",
             "banglatigers": "unitedtigers", "delhibulls": "uaebulls", "royalchamps": "royaldesertchampions", "keralam": "kerala",
             "westernaustraliawarriors": "westernaustralia", "southaustraliaredbacks": "southaustralia", "tasmaniatigers": "tasmania",
             "tasmaniantigers": "tasmania", "newsouthwalesblues": "newsouthwales", "queenslandbulls": "queensland",
             "northwest": "northwestdragons", "northwestcricket": "northwestdragons", "peshawarwhites": "peshawarregionwhites", "peshawarblues": "peshawarregionblues", "sialkotblues": "sialkotregionblues", "pdc": "puducherry", "pondicherry": "puducherry", "sascorpions": "southaustralia", "southaustraliascorpions": "southaustralia", "africa": "southafrica", "limpopo": "limpopoimpalas",
             "centraldistrictsstags": "centralstags", "northerndistrictsknights": "northernbrave", "centralhinds": "centralstags", "aucklandhearts": "auckland",
             "southaustralianscorpions": "southaustralia", "scorpionssa": "southaustralia", "southaustralian": "southaustralia",
             "nsw": "newsouthwales", "nswbreakers": "newsouthwales", "newsouthwalesbreakers": "newsouthwales", "queenslandfire": "queensland",
             "otagosparks": "otago", "wellingtonblaze": "wellington", "canterburymagicians": "canterbury",
             "peyperknights": "knights", "vkbknights": "knights", "bolandpaarlrocks": "rocks", "dpworldlions": "lions", "fidelitytitans": "titans",
             "hollywoodbetsdolphins": "dolphins", "warriorseasterncape": "warriors"}

# Nicknames only a women's side goes by, as keys of the name as written (no alias applied). The name itself then says the match is a women's match, for the books
# that never write "Women". A name a men's side shares (Northern Brave, Tasmanian Tigers, the Hundred's sides) is not one of these. Kept equal to ``WOMEN_ONLY`` in
# site/packages/engine/util.js (tests/value_bets/test_vb_women_sides.py).
WOMEN_ONLY = frozenset({"aucklandhearts", "canterburymagicians", "wellingtonblaze", "otagosparks", "centralhinds",
                        "actmeteors", "nswbreakers", "newsouthwalesbreakers", "queenslandfire", "sascorpions", "southaustraliascorpions", "southaustralianscorpions", "scorpionssa",
                        "theblaze", "centralsparks"})


def women_only(name) -> bool:
    """Is a side of ``name`` (one side, or "A vs B") one that only a women's team goes by?"""
    return any(re.sub(r"[^a-z0-9]", "", s.lower()) in WOMEN_ONLY for s in re.split(r"\s+vs?\.?\s+", str(name or ""), flags=re.I))


_YOUTH_COMP = re.compile(r"\b(?:u|under)[\s-]?(1[2-9]|2[0-3])s?\b", re.I)

_ONE_DAY = re.compile(r"\bodi\b|\bone.day\b|\blist.a\b|\b50[ -]overs?\b|hallyburton.johnstone", re.I)  # "list.a": a slug writes it "list-a"; the Hallyburton Johnstone Shield is one-day cricket
_ASHES_OR_TEST = re.compile(r"\btests?\b|ashes", re.I)


def one_day(*texts) -> bool:
    """Does this competition name say 50-over cricket outright? Such a match is never a Test, whatever else it is called ("Shield", "Trophy") or whatever a book offers on it."""
    t = " ".join(str(x or "") for x in texts)
    return bool(_ONE_DAY.search(t)) and not _ASHES_OR_TEST.search(t)


def series_fmt(competition: str | None) -> str:
    """The format a competition's name settles on its own, or "". New Zealand's Super Smash (men and women) is T20 and says so nowhere in its name."""
    return "T20" if re.search(r"\bsuper[\s-]?smash\b", competition or "", re.I) else ""


# The six New Zealand domestic sides under the names their history is filed under (``ONE_TEAM``), by side key.
_NZ_SIDES = {"auckland": "Auckland", "wellington": "Wellington", "otago": "Otago", "canterbury": "Canterbury",
             "centralstags": "Central Stags", "northernbrave": "Northern Brave"}


# South Africa's provincial sides, the same way.
_SA_SIDES = {"knights": "Knights", "titans": "Titans", "lions": "Lions", "warriors": "Warriors", "dolphins": "Dolphins", "rocks": "Boland",
             "westernprovince": "Western Province", "northwestdragons": "North West Dragons"}


def base_sides(a: str, b: str, fmt: str) -> tuple[str, str]:
    """A New Zealand (T20) or South African (any format) domestic pairing under the Base team names, whichever nickname a book used; any other pairing is returned as it is."""
    for names in (_NZ_SIDES, _SA_SIDES) if fmt == "T20" else (_SA_SIDES,):
        na, nb = names.get(side_key(a)), names.get(side_key(b))
        if na and nb:
            return na, nb
    return a, b


def match_gender(a: str | None, b: str | None, competition: str | None = None, hint: str | None = None) -> str:
    """A women's side or competition is evidence; a provider's default male is not."""
    if hint == "female" or any(WOMEN.search(n or "") for n in (a, b, competition)) or _WOMEN_COMP.search(competition or "") or women_only(a) or women_only(b):
        return "female"
    return "male"


def normalize_age(name: str) -> str:
    return _YOUTH_COMP.sub(lambda m: f"U{m[1]}", name)


def youth_sides(a: str, b: str, competition: str | None) -> tuple[str, str]:
    """A book that names a youth match by its competition alone ("India" v "United Arab Emirates" in "U19 Asia Cup") is naming the U19 sides: the schedule has "India U19", so without the tag
    the match is a second, unmatched fixture (a senior T20 that never has a score). A side that already carries an age tag is left as it is."""
    m = _YOUTH_COMP.search(competition or "")
    def tagged(n: str) -> str:
        if not n or not m or _YOUTH_COMP.search(n):
            return normalize_age(n) if n else n
        return f"{n.strip()} U{m[1]}"
    return tagged(a), tagged(b)


def _raw_key(n: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", normalize_age(WOMEN.sub(" ", str(n or ""))).lower())


# Dated provider aliases: exact pair AND original start, never just shared
# country/zone names or nearest kickoff. PCB 36975 confirms the women's match
# at 09:15 UTC; the archive's 08:45 batch matches its labelled copy. The men's
# U19 semi-final was at 05:00 (PCB 36974). BCCI Inter-Zonal Women's matches 9
# and 7 likewise corroborate the dated labelled and unlabelled archive copies.
_VERIFIED_EVENT_SERIES = {
    # Cricket West Indies first T20I at Windsor Park, plus the dated archive's
    # player prices. Do not infer the gender from the countries at other starts.
    (frozenset({"west indies", "pakistan"}), "2026-12-08T22:30:00Z"): "Pakistan Women tour of West Indies 2026",
    (frozenset({"pakistan", "bangladesh"}), "2026-11-12T08:45:00Z"): "Women's Emerging Nations Trophy T20 2026",
    (frozenset({"pakistan", "bangladesh"}), "2026-11-12T09:15:00Z"): "Women's Emerging Nations Trophy T20 2026",
    (frozenset({"central zone", "west zone"}), "2026-11-28T02:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"central zone", "west zone"}), "2026-11-28T03:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"east zone", "south zone"}), "2026-11-28T06:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"east zone", "south zone"}), "2026-11-28T07:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"north zone", "north east zone"}), "2026-11-28T03:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"north zone", "north east zone"}), "2026-11-28T03:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    # Measured book starts for these confirmed BCCI women’s fixtures.
    (frozenset({"karnataka", "vidarbha"}), "2026-11-16T03:00:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"maharashtra", "railways"}), "2026-11-16T05:00:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"baroda", "delhi"}), "2026-11-16T07:30:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"andhra", "mumbai"}), "2026-11-16T10:30:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"andhra", "railways"}), "2026-11-18T03:00:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"andhra", "railways"}), "2026-11-18T03:30:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"delhi", "karnataka"}), "2026-11-18T05:00:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"delhi", "karnataka"}), "2026-11-18T05:30:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"maharashtra", "mumbai"}), "2026-11-18T07:30:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"maharashtra", "mumbai"}), "2026-11-18T08:00:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"baroda", "vidarbha"}), "2026-11-18T10:30:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"baroda", "vidarbha"}), "2026-11-18T11:00:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"karnataka", "railways"}), "2026-11-20T10:30:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"karnataka", "railways"}), "2026-11-20T11:00:00Z"): "Senior Women's T20 Trophy Elite",
    (frozenset({"central zone", "north east zone"}), "2026-11-26T02:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"central zone", "north east zone"}), "2026-11-26T03:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"south zone", "west zone"}), "2026-11-26T03:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"south zone", "west zone"}), "2026-11-26T03:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"east zone", "north zone"}), "2026-11-26T06:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"east zone", "north zone"}), "2026-11-26T08:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"north zone", "west zone"}), "2026-11-30T03:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"central zone", "south zone"}), "2026-11-30T07:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"north zone", "south zone"}), "2026-12-02T02:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"central zone", "east zone"}), "2026-12-02T03:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"north zone", "south zone"}), "2026-12-02T03:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"central zone", "east zone"}), "2026-12-02T03:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"north east zone", "west zone"}), "2026-12-02T07:00:00Z"): "Senior Women's Inter Zonal T20 Trophy",
    (frozenset({"north zone", "west zone"}), "2026-12-04T05:30:00Z"): "Senior Women's Inter Zonal T20 Trophy",
}

_HBJ = "Hallyburton Johnstone Shield 2026/27"
# NZC scorecards wa12608/wa12613 and wa12616/wa12621 are four
# distinct matches, not two multi-day listings. Starts below are UTC.
_NZ_HBJ_DATED = {
    # NZC, "Maiden centuries, bags among HBJ highlights", round five at 10:30 NZDT.
    ("2026-12-11T21:30:00Z", frozenset({"central hinds", "canterbury magicians"})),
    ("2026-12-11T21:30:00Z", frozenset({"northern brave", "wellington blaze"})),
    ("2026-12-11T21:30:00Z", frozenset({"northern districts", "wellington blaze"})),
    ("2026-12-11T21:30:00Z", frozenset({"otago sparks", "auckland hearts"})),
    ("2026-11-13T21:30:00Z", frozenset({"central hinds", "northern districts"})),
    ("2026-11-14T21:30:00Z", frozenset({"central hinds", "northern districts"})),
    ("2026-11-27T21:00:00Z", frozenset({"central hinds", "otago sparks"})),
    ("2026-11-27T21:30:00Z", frozenset({"central hinds", "otago sparks"})),
    ("2026-11-28T21:30:00Z", frozenset({"central hinds", "otago sparks"})),
    # November 14–15 and 28–29 NZ local dates (wa12606/07/11/12/17/18/22/23).
    ("2026-11-13T21:30:00Z", frozenset({"auckland hearts", "wellington blaze"})),
    ("2026-11-14T21:00:00Z", frozenset({"auckland hearts", "wellington blaze"})),
    ("2026-11-13T21:30:00Z", frozenset({"canterbury magicians", "otago sparks"})),
    ("2026-11-14T21:00:00Z", frozenset({"canterbury magicians", "otago sparks"})),
    ("2026-11-27T21:00:00Z", frozenset({"northern districts", "auckland hearts"})),
    ("2026-11-27T21:30:00Z", frozenset({"northern districts", "auckland hearts"})),
    ("2026-11-27T21:30:00Z", frozenset({"northern brave", "auckland hearts"})),
    ("2026-11-28T21:30:00Z", frozenset({"northern districts", "auckland hearts"})),
    ("2026-11-28T21:30:00Z", frozenset({"northern brave", "auckland hearts"})),
    ("2026-11-27T21:00:00Z", frozenset({"wellington blaze", "canterbury magicians"})),
    ("2026-11-27T21:30:00Z", frozenset({"wellington blaze", "canterbury magicians"})),
    ("2026-11-28T21:30:00Z", frozenset({"wellington blaze", "canterbury magicians"})),
}

_STAGS_DATED = {
    "2026-10-31": (frozenset({"otago", "otagovolts"}), "Otago", "The Ford Trophy 2026/27"),
    "2026-11-03": (frozenset({"auckland", "aucklandaces"}), "Auckland", "The Ford Trophy 2026/27"),
    "2026-11-07": (frozenset({"canterbury", "canterburykings"}), "Canterbury", "The Ford Trophy 2026/27"),
    "2026-11-11": (frozenset({"wellington", "wellingtonfirebirds"}), "Wellington", "The Ford Trophy 2026/27"),
    "2026-11-18": (frozenset({"wellington", "wellingtonfirebirds"}), "Wellington Firebirds", "Plunket Shield 2026/27"),
    "2026-11-26": (frozenset({"northerndistricts", "northernbrave", "northerndistrictsknights"}), "Northern Districts", "Plunket Shield 2026/27"),
}
_STAGS = frozenset({"central", "centraldistricts", "centralstags", "centraldistrictsstags"})


def _canon_start(start: str | None) -> str:
    return start[:-1] + ":00Z" if start and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\dZ", start) else start or ""


def _verified_stags(a: str, b: str, competition: str | None, start: str | None) -> tuple[str, str, str] | None:
    """NZC Ford a32703/08/17/27 and Plunket f63938/f63978; same-match provider relists matched by explicit pair/start."""
    st = _canon_start(start)
    rule = _STAGS_DATED.get(st[:10])
    if not rule or st[10:] not in ({"T21:30:00Z"} if st[:10] == "2026-11-26" else {"T21:00:00Z", "T21:30:00Z"}):
        return None
    if match_gender(a, b, competition) != "male" or _YOUTH_COMP.search(competition or ""):
        return None
    opponents, opponent, series = rule
    comp = re.sub(r"[^a-z0-9]+", " ", (competition or "").lower()).strip()
    if comp and ("ford trophy" if "Ford" in series else "plunket shield") not in comp:
        return None
    keys = {_raw_key(a), _raw_key(b)}
    if not (keys & _STAGS and keys & opponents):
        return None
    return ("Central Stags", opponent, series) if _raw_key(a) in _STAGS else (opponent, "Central Stags", series)


# the source 2OG and published Pro50 dated scorecards. These are the observed book
# starts (some 30 minutes early), not an open calendar-window match.
_PRO50_DATED = {
    "2026-11-01": ({frozenset({"mid west rhinos", "mountaineers"}), frozenset({"mashonaland eagles", "matabeleland tuskers"})}, {"07:00", "07:30"}),
    "2026-11-15": ({frozenset({"mashonaland eagles", "mountaineers"}), frozenset({"southern rocks", "mid west rhinos"})}, {"07:00", "07:30"}),
    "2026-11-17": ({frozenset({"mashonaland eagles", "mountaineers"})}, {"07:00", "07:30"}),
    "2026-11-24": ({frozenset({"mid west rhinos", "mashonaland eagles"})}, {"07:30"}),
    "2026-11-26": ({frozenset({"matabeleland tuskers", "southern rocks"})}, {"07:00", "07:30"}),
    "2026-12-05": ({frozenset({"matabeleland tuskers", "mid west rhinos"})}, {"07:30"}),
}
_PRO50_NAMES = {"eagles": "Mashonaland Eagles", "mashonaland eagles": "Mashonaland Eagles",
                "mid west rhinos": "Mid West Rhinos", "midwest rhinos": "Mid West Rhinos", "mountaineers": "Mountaineers",
                "matabeleland tuskers": "Matabeleland Tuskers", "southern rocks": "Southern Rocks"}


def _verified_pro50(a: str, b: str, competition: str | None, st: str, gender_hint: str | None) -> tuple[str, str, str] | None:
    rule = _PRO50_DATED.get(st[:10])
    if not rule or st[11:16] not in rule[1] or st[16:] != ":00Z" or match_gender(a, b, competition, gender_hint) != "male":
        return None
    comp = re.sub(r"[^a-z0-9]+", " ", (competition or "").lower()).strip()
    if comp and not re.search(r"\bpro ?50\b", comp):
        return None
    ca, cb = (_PRO50_NAMES.get(n.strip().casefold()) for n in (a, b))
    if ca and cb and frozenset({ca.casefold(), cb.casefold()}) in rule[0]:
        return ca, cb, "Pro50 Championship 2026"
    return None


# Dated scorecards disambiguate rebrands and fixture classes; these keys deliberately
# do not teach the global matcher that similarly named senior/reserve teams agree.
_DATED_LOCAL_CONTEXT = (
    ({"2026-11-22T07:30:00Z", "2026-11-22T08:00:00Z"},
     ({"limpopo", "limpopoimpalas"}, {"kwazulunatalinland", "tuskers"}),
     ("Limpopo Impalas", "Tuskers"), "CSA Provincial One-Day Challenge Division Two", ("list a shield", "csa one day", "csa div 2")),
    ({"2026-11-22T08:00:00Z"},
     ({"swdistricts", "southwesterndistricts", "gardenroutebadgers"}, {"easterncapeiinyathi", "border"}),
     ("Garden Route Badgers", "Eastern Cape Iinyathi"), "CSA Provincial One-Day Challenge Division Two", ("list a shield", "csa one day", "csa div 2")),
    ({"2026-11-20T11:00:00Z"}, ({"himachalpradesh"}, {"pondicherry", "puducherry"}),
     ("Himachal Pradesh", "Puducherry"), "Syed Mushtaq Ali Trophy T20", ("syed mushtaq ali trophy",)),
    ({"2026-11-16T08:00:00Z"}, ({"tripura"}, {"pondicherry", "puducherry"}),
     ("Tripura", "Puducherry"), "Syed Mushtaq Ali Trophy T20", ("syed mushtaq ali trophy",)),
    ({"2026-10-30T21:30:00Z", "2026-10-30T22:00:00Z", "2026-11-06T21:30:00Z", "2026-11-06T22:00:00Z"},
     ({"newzealanda"}, {"indiaa"}), ("New Zealand A", "India A"), "India A in New Zealand First Class",
     ("india a tour", "india a in new zealand", "unofficial test", "first class")),
    ({"2026-11-05T07:30:00Z", "2026-11-05T08:00:00Z"}, ({"zimbabwexi", "zimbabwea"}, {"irelanda", "irelandwolves"}),
     ("Zimbabwe A", "Ireland A"), "Ireland Wolves in Zimbabwe First Class 2026",
     ("ireland a tour", "ireland wolves", "first class", "four day")),
)


def _verified_local(a: str, b: str, competition: str | None, st: str, hint: str | None) -> tuple[str, str, str] | None:
    comp = re.sub(r"[^a-z0-9]+", " ", (competition or "").lower()).strip()
    ka, kb = _raw_key(a), _raw_key(b)
    pair = frozenset({ka, kb})
    # CSA official results show these two women's games began separately from
    # the men's Kingsmead first-class match. Early bare book batches were
    # audited against the explicitly women-labelled siblings; no day-wide rule.
    early_women = pair == {"westernprovince", "hollywoodbetsdolphins"} and not comp
    tagged_women = pair <= {"westernprovince", "dolphins", "hollywoodbetsdolphins"} and match_gender(a, b, competition, hint) == "female"
    if len(pair) == 2 and (early_women or tagged_women):
        name = ("Western Province Women", "Dolphins Women")
        canon_a, canon_b = name if ka == "westernprovince" else (name[1], name[0])
        if st in {"2026-11-21T07:30:00Z", "2026-11-21T08:00:00Z"} and (early_women or "pro50" in comp or "pro 50" in comp):
            return canon_a, canon_b, "CSA Women’s Pro50 List A"
        if st == "2026-11-22T08:00:00Z" and (early_women or "pro20" in comp or "pro 20" in comp):
            return canon_a, canon_b, "CSA Women’s Pro20 T20"
    if match_gender(a, b, competition, hint) != "male" or _YOUTH_COMP.search(competition or ""):
        return None
    for times, (left, right), (ca, cb), series, labels in _DATED_LOCAL_CONTEXT:
        if st in times and (not comp or any(label in comp for label in labels)):
            if ka in left and kb in right:
                return ca, cb, series
            if kb in left and ka in right:
                return cb, ca, series
    return None


def verified_event_context(a: str, b: str, competition: str | None, start: str | None, gender_hint: str | None = None) -> tuple[str, str, str] | None:
    """Return fixture-side labels and a series only for independently checked source context."""
    base_a, base_b = (" ".join(WOMEN.sub(" ", n).split()) for n in (a, b))
    pair = frozenset({base_a.casefold(), base_b.casefold()})
    st = _canon_start(start)
    # PCB matches 36984 and 37013. Both timestamps are mid-match relists.
    gold_relists = {
        "2026-11-16T09:30:00Z": "lahore region whites",
        "2026-11-28T04:30:00Z": "multan region",
    }
    region = gold_relists.get(st)
    if (region and pair == {region, "peshawar blues"}
            and match_gender(a, b, competition, gender_hint) == "male"
            and {part.strip().casefold() for part in (competition or "").split("/") if part.strip()} == {"pakistan. quaid e-azam trophy"}):
        sides = {region: region.title(), "peshawar blues": "Peshawar Region Blue"}
        return sides[base_a.casefold()], sides[base_b.casefold()], "Quaid-e-Azam Trophy Gold"
    # BCCI match centre 2026-12-05 matches 38 (03:00 UTC) and 37 (07:10 UTC).
    # Preserve the age group even before scorecard history gives these sides a key.
    u23 = {
        ("2026-12-05T03:00:00Z", frozenset({"saurashtra u23", "hyderabad u23"})),
        ("2026-12-05T07:10:00Z", frozenset({"assam u23", "jharkhand u23"})),
    }
    if (st, pair) in u23 and match_gender(a, b, competition, gender_hint) == "male":
        if not re.sub(r"[/\s]+", "", competition or "") or re.search(r"\bstate[ -]a trophy\b", competition or "", re.I):
            return base_a, base_b, "Men's U23 State A Trophy Elite T20"
    if local := _verified_local(a, b, competition, st, gender_hint):
        return local
    if pro50 := _verified_pro50(a, b, competition, st, gender_hint):
        return pro50
    if gender_hint != "female" and (stags := _verified_stags(a, b, competition, st)):
        return stags
    if (st, pair) in _NZ_HBJ_DATED:
        comp = re.sub(r"[^a-z0-9]+", " ", (competition or "").lower()).strip()
        if not _YOUTH_COMP.search(competition or "") and not re.search(r"\bmen(?:'s)?\b", competition or "", re.I) and (
            not comp or comp == "one day competition women" or "hallyburton johnstone shield" in comp
        ):
            return f"{base_a} Women", f"{base_b} Women", _HBJ
        return None
    series = _VERIFIED_EVENT_SERIES.get((pair, st))
    if not series or re.sub(r"[/\s]+", "", competition or "") and not WOMEN.search(competition or ""):
        return None
    if _YOUTH_COMP.search(competition or "") or re.search(r"\bmen(?:'s)?\b", competition or "", re.I):
        return None
    return f"{base_a} Women", f"{base_b} Women", series


_HBJ_AUCKLAND = frozenset({"auckland", "aucklandhearts"})
_HBJ_NORTHERN = frozenset({"northerndistricts", "northernbrave"})
_HBJ_CENTRAL = frozenset({"centraldistricts", "centralhinds"})
_HBJ_OTAGO = frozenset({"otago", "otagosparks"})
_HBJ_WELLINGTON = frozenset({"wellington", "wellingtonblaze"})
_HBJ_CANTERBURY = frozenset({"canterbury", "canterburymagicians"})
_HBJ_PAIRS = (
    (_HBJ_CENTRAL, _HBJ_CANTERBURY), (_HBJ_NORTHERN, _HBJ_WELLINGTON), (_HBJ_OTAGO, _HBJ_AUCKLAND),
    (_HBJ_AUCKLAND, _HBJ_NORTHERN), (_HBJ_CENTRAL, _HBJ_OTAGO), (_HBJ_CENTRAL, _HBJ_NORTHERN),
    (_HBJ_AUCKLAND, _HBJ_WELLINGTON), (_HBJ_CANTERBURY, _HBJ_OTAGO), (_HBJ_WELLINGTON, _HBJ_CANTERBURY),
)
_HBJ_BRANDED = {"aucklandhearts", "centralhinds", "otagosparks", "wellingtonblaze", "canterburymagicians"}
_HBJ_DISPLAY = {
    **dict.fromkeys(_HBJ_AUCKLAND, "Auckland Hearts Women"), **dict.fromkeys(_HBJ_NORTHERN, "Northern Districts Women"),
    **dict.fromkeys(_HBJ_CENTRAL, "Central Hinds Women"), **dict.fromkeys(_HBJ_OTAGO, "Otago Sparks Women"),
    **dict.fromkeys(_HBJ_WELLINGTON, "Wellington Blaze Women"),
    **dict.fromkeys(_HBJ_CANTERBURY, "Canterbury Magicians Women"),
}
_HBJ_HISTORY = {
    **dict.fromkeys(_HBJ_AUCKLAND, "Auckland"), **dict.fromkeys(_HBJ_NORTHERN, "Northern Districts"),
    **dict.fromkeys(_HBJ_CENTRAL, "Central Districts"), **dict.fromkeys(_HBJ_OTAGO, "Otago"),
    **dict.fromkeys(_HBJ_WELLINGTON, "Wellington"), **dict.fromkeys(_HBJ_CANTERBURY, "Canterbury"),
}


def hallyburton_pair(a: str, b: str, competition: str | None, gender: str) -> bool:
    """Independently checked NZ women's domestic one-day pairings."""
    keys = {_raw_key(a), _raw_key(b)}
    comp = re.sub(r"[^a-z0-9]+", " ", (competition or "").lower()).strip()
    series = "hallyburton johnstone shield" in comp
    labelled = comp == "one day competition women" and bool(keys & _HBJ_BRANDED)
    return gender == "female" and (series or labelled) and any(keys & x and keys & y for x, y in _HBJ_PAIRS)


def hallyburton_history_sides(a: str, b: str, competition: str | None, gender: str) -> tuple[str, str]:
    if hallyburton_pair(a, b, competition, gender):
        return _HBJ_HISTORY[_raw_key(a)], _HBJ_HISTORY[_raw_key(b)]
    return a, b


def scoped_sides(a: str, b: str, competition: str | None, gender: str, start_utc: str | None = None) -> tuple[str, str]:
    """Verified league aliases. Bare region names need a checked opponent as well as authoritative competition metadata."""
    comp = re.sub(r"[^a-z0-9]+", " ", (competition or "").lower())
    if gender != "male":
        if hallyburton_pair(a, b, competition, gender):
            return _HBJ_DISPLAY[_raw_key(a)], _HBJ_DISPLAY[_raw_key(b)]
        return a, b
    if stags := _verified_stags(a, b, competition, start_utc):
        return stags[0], stags[1]
    aliases: dict[str, str] = {}
    keys = {_raw_key(a), _raw_key(b)}
    # Date and opponent are required because both Peshawar colours were active.
    # PCB: https://www.pcb.com.pk/match_detail.php?match_id=36984
    if (start_utc or "")[:10] == "2026-11-15" and keys == {"lahoreregionwhites", "peshawarregion"}:
        canonical = ("Lahore Region Whites", "Peshawar Region Blue")
        return canonical if _raw_key(a) == "lahoreregionwhites" else (canonical[1], canonical[0])
    # Cricket Ireland identifies the visitors as its Wolves/A side, not senior Ireland.
    # https://cricketireland.ie/news/wolves-win-again/
    if (start_utc or "")[:10] == "2026-11-18" and keys == {"zimbabwea", "republicofirelanda"}:
        canonical = ("Zimbabwe A", "Ireland A")
        return canonical if _raw_key(a) == "zimbabwea" else (canonical[1], canonical[0])
    if re.search(r"\bsuper smash\b", comp):
        aliases = {"central": "Central Stags"}
    elif re.search(r"\bford trophy\b", comp) and keys & {"otago", "otagovolts"}:
        aliases = {"central": "Central Stags"}
    elif re.search(r"\bplunket shield\b", comp):
        aliases = {"centraldistrictsstags": "Central Stags", "northerndistrictsknights": "Northern Districts"}
    elif re.search(r"\bquaid e azam trophy gold\b", comp):
        aliases = {"peshawarblues": "Peshawar Region Blue", "peshawarregionblues": "Peshawar Region Blue",
                   "sialkotblues": "Sialkot Region Blue", "sialkotregionblues": "Sialkot Region Blue"}
    elif re.search(r"\bquaid e azam trophy silver\b", comp):
        aliases = {"peshawarwhites": "Peshawar Region Whites", "karachiwhites": "Karachi Region Whites",
                   "karachiwhitesregion": "Karachi Region Whites"}
        if keys & {"karachiwhites", "karachiregionwhites", "karachiwhitesregion"}:
            aliases["sialkotregion"] = "Sialkot Region Whites"
    elif re.search(r"\bitalia t10\b", comp):
        aliases = {"romagladiatori": "Rome Gladiators", "romagladiatoricc": "Rome Gladiators"}
    elif re.search(r"\b(?:bangladesh (?:.* )?national (?:cricket )?league|national cricket league .*bangladesh)\b", comp):
        aliases = {"chattogram": "Chattogram Division", "chittogramdivision": "Chattogram Division",
                   "dhaka": "Dhaka Division", "rajshahi": "Rajshahi Division"}
    return aliases.get(_raw_key(a), a), aliases.get(_raw_key(b), b)


_AGE_TAG = re.compile(r"u\d{2}$")
_RESERVE_TAG = re.compile(r"\b(?:a|emerging|second xi)$", re.I)
_REGION_COLOUR = re.compile(r"\b(?:blue|white)s?$", re.I)
UNSCOPED_GEOGRAPHY = frozenset({"central", "sydney", "melbourne", "dhaka", "chattogram", "rajshahi"})


def _age_key(k: str) -> str:
    m = _AGE_TAG.search(k)
    return m[0] if m else ""


def same_side_key(x: str, y: str) -> bool:
    """Two team keys (``_side`` / ``team_key``) that name one side: equal, or equal once an age tag is dropped from the one that has it ("india" / "indiau19").
    A book that leaves the tag off still means the side the schedule lists; the other side and the start must agree too (``same_pair``)."""
    if x == y:
        return True
    bx, by = _AGE_TAG.sub("", x), _AGE_TAG.sub("", y)
    return bool(bx) and bx == by and (bx != x or by != y)


def same_pair(p: frozenset, q: frozenset) -> bool:
    """One match by its two side keys. The single check every "is this a match we already have?" decision goes through: a priced match is mapped onto the fixture that exists,
    never filed as a new one because the book spelled a side differently (U19 tag, alias)."""
    if p == q:
        return True
    pa, qa = sorted(p), sorted(q)
    if len(pa) != 2 or len(qa) != 2:
        return False
    return (same_side_key(pa[0], qa[0]) and same_side_key(pa[1], qa[1])) or (same_side_key(pa[0], qa[1]) and same_side_key(pa[1], qa[0]))


# ---------------------------------------------------------------- the same match under other names
WEAK_WINDOW_S = 90 * 60  # the start a book gives is the schedule's own to the minute for a match both list; a wider window would join two different matches of one league
_GENERIC = {"cricket", "club", "team", "women", "womens", "men", "the", "and", "cc", "fc", "sc", "region", "division"}


def side_key(name: str | None) -> str:
    k = _raw_key(name)
    return SAME_SIDE.get(k, k)


def _tokens(name: str | None, common: frozenset = frozenset()) -> set:
    return {w for w in re.findall(r"[a-z0-9]+", str(name or "").lower()) if len(w) >= 3 and w not in _GENERIC and w not in common}


_COUNTRY = frozenset({"australia", "england", "india", "ireland", "wales"})
_COMPASS = frozenset({"new", "north", "northern", "south", "southern", "east", "eastern", "west", "western", "central"})


def _region_of_a_country(x: str, y: str) -> bool:
    """"South Australia" is not "Australia", nor "New South Wales" "Wales": a state carrying its country's name is another side."""
    short, long = sorted((set(re.findall(r"[a-z]+", x.lower())), set(re.findall(r"[a-z]+", y.lower()))), key=len)
    return len(short) == 1 and short <= _COUNTRY and short < long and long - short <= _COMPASS


def compatible_sides(x: str | None, y: str | None) -> bool:
    """Hard scope exclusions before using a weak name match."""
    ax, ay = _raw_key(x), _raw_key(y)
    kx, ky = SAME_SIDE.get(ax, ax), SAME_SIDE.get(ay, ay)
    # The broad archive keys historically allow an absent youth tag. Weak token
    # matching lacks that fixture evidence and cannot cross an age or A-team boundary.
    if _age_key(kx) != _age_key(ky):
        return False
    if ax != ay and ({ax, ay} & UNSCOPED_GEOGRAPHY):
        return False
    bx, by = (WOMEN.sub(" ", str(n or "")).strip() for n in (x, y))
    if _region_of_a_country(bx, by):
        return False
    tx, ty = _tokens(bx), _tokens(by)
    if kx != ky and tx != ty and (tx & ty & UNSCOPED_GEOGRAPHY):
        return False
    reserve_x, reserve_y = (_RESERVE_TAG.search(n) for n in (bx, by))
    if kx != ky and (reserve_x[0].lower() if reserve_x else "") != (reserve_y[0].lower() if reserve_y else ""):
        return False
    if kx != ky and re.search(r"\bregion\b", f"{bx} {by}", re.I):
        colours = [m[0].lower().rstrip("s") if (m := _REGION_COLOUR.search(n)) else "" for n in (bx, by)]
        if colours[0] != colours[1]:
            return False
    return True


def alike(x: str | None, y: str | None, common: frozenset = frozenset()) -> bool:
    """Two names that may be one side: the same key, a distinctive word in common
    ("Royal Champs" / "Royal Desert Champions"), or one an acronym of the other."""
    kx, ky = side_key(x), side_key(y)
    if not kx or not ky or not compatible_sides(x, y):
        return False
    if same_side_key(kx, ky) or _tokens(x, common) & _tokens(y, common):
        return True
    ix = "".join(w[0] for w in re.findall(r"[a-z]+", str(x or "").lower()))
    iy = "".join(w[0] for w in re.findall(r"[a-z]+", str(y or "").lower()))
    return (len(kx) >= 3 and kx == iy) or (len(ky) >= 3 and ky == ix)


def find_scheduled(a: str, b: str, start_s: float, female: bool, candidates: list[tuple], competition: str | None = None,
                   *, warn_untagged_youth: bool = False) -> object | None:
    """The one scheduled match a book's ``a`` v ``b`` at ``start_s`` (epoch seconds) is, or None.

    ``candidates``: ``(item, team_a, team_b, start_s, female)`` for every scheduled match. A candidate qualifies when the start is within ``WEAK_WINDOW_S``, the gender agrees and both
    sides are ``alike`` (either way round). Exactly one qualifying candidate is the match; none, or several (a day of first-class games on one start), is None: an unsure match
    stays what it was, a visible stop-gap, never a wrong join. This is the check every "is this a match we already have?" decision goes through once the exact side keys have failed
    (``same_pair``); a book's spelling is mapped onto the schedule's, never filed as a new fixture."""
    from collections import Counter

    seen = {n for _, x, y, _, _ in candidates for n in (x, y)}
    freq = Counter(w for n in seen for w in _tokens(n))
    common = frozenset(w for w, c in freq.items() if c >= 4)
    hits = []
    a, b = youth_sides(a, b, competition)
    a, b = scoped_sides(a, b, competition, "female" if female else "male")
    sides = frozenset((side_key(a), side_key(b)))
    for item, x, y, t, f in candidates:
        if bool(f) != bool(female) or abs(t - start_s) >= WEAK_WINDOW_S:
            continue
        source_comp = (item.get("series") or item.get("competition")) if isinstance(item, dict) else None
        xx, yy = scoped_sides(x, y, source_comp, "female" if female else "male")
        wanted = frozenset((side_key(xx), side_key(yy)))
        # The build guard may warn about an old unlabeled youth duplicate. It
        # is not enough evidence to assign an incoming market to that youth team.
        youth_warning = warn_untagged_youth and not any(_age_key(k) for k in sides) and all(_age_key(k) for k in wanted) and same_pair(sides, wanted)
        if youth_warning or (alike(a, xx, common) and alike(b, yy, common)) or (alike(a, yy, common) and alike(b, xx, common)):
            hits.append((item, x, y))
    return hits[0][0] if len(hits) == 1 else None
