// Reviewed official rules. News may surface a proposed change; it never activates a rule.
const NOTICES = {
  bbl16: {
    id: "bbl16-designated-players",
    title: "BBL: designated batter and fielder",
    text: "Before the bat flip, teams can name a pair. The designated batter bats only. The designated fielder fields or keeps wicket, but cannot bat or bowl. If no pair is named, the usual XI applies.",
    source: "https://www.cricket.com.au/news/4588261",
  },
  iplImpact: {
    id: "ipl-impact-player",
    title: "IPL: Impact Player",
    text: "A team can bring in one nominated substitute as its Impact Player. Being named as an option does not mean the player entered the match.",
    source: "https://www.iplt20.com/news/article/ipl-governing-council-announces-tata-ipl-player-regulations-2025-27",
  },
};

const league = (match) => String(match?.series || match?.league || "").replace(/[_-]/g, " ");
const day = (match) => /^\d{4}-\d{2}-\d{2}/.test(String(match?.start || "")) ? String(match.start).slice(0, 10) : "";

export function bblMayNameTwelve(match) {
  const s = league(match);
  return day(match) >= "2026-12-12" && match?.gender !== "female" && !/women|\bw\s*bbl\b/i.test(s)
    && /\bbig bash league\b|\bbbl\b/i.test(s);
}

export function iplMayUseImpactPlayer(match) {
  const s = league(match), d = day(match);
  return d >= "2025-01-01" && d < "2028-01-01" && match?.gender !== "female" && !/women|\bwpl\b|auction/i.test(s)
    && /\bindian premier league\b|\bipl\b/i.test(s);
}

export function lineupRuleNotice(match) {
  const d = day(match);
  // Publishing a notice is bounded to the verified season. The BBL exclusion guard stays conservative.
  if (bblMayNameTwelve(match) && d < "2027-03-01") return NOTICES.bbl16;
  if (iplMayUseImpactPlayer(match)) return NOTICES.iplImpact;
  return null;
}
