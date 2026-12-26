const PARTICLE = /^(de|den|der|van|von|el|al|la|le|da|di|du|bin|ibn|ul|ur)$/i;

/** Initial + surname for a scorecard row ("Najmul Hossain Shanto" → "N Shanto"); particles stay with the surname ("Quinton de Kock" → "Q de Kock"). */
export function shortName(n: string): string {
  const p = String(n || "").trim().split(/\s+/);
  if (p.length < 2) return p[0] || "";
  const last = p[p.length - 1], particle = p[p.length - 2];
  const head = p[0][0]?.toUpperCase() || "";
  return PARTICLE.test(particle) && p.length > 2 ? `${head} ${particle} ${last}` : `${head} ${last}`;
}

/** Surname only, as dismissals write it ("Dewald Brevis" → "Brevis", "Quinton de Kock" → "de Kock"). */
export function surname(n: string): string {
  const p = String(n || "").trim().split(/\s+/);
  if (p.length < 2) return p[0] || "";
  return PARTICLE.test(p[p.length - 2]) ? `${p[p.length - 2]} ${p[p.length - 1]}` : p[p.length - 1];
}

/**
 * A dismissal on one line: fielders and bowlers by surname ("c Dewald Brevis b Lungi Ngidi" → "c Brevis b Ngidi", "lbw b Duan Jansen" → "lbw b Jansen",
 * "run out (Tristan Stubbs)" → "run out (Stubbs)", "st Q de Kock b K Maharaj" → "st de Kock b Maharaj"). Anything else is returned as it came.
 */
export function shortDismissal(d: string | null | undefined): string {
  const s = String(d || "").trim();
  if (!s) return "";
  let m = s.match(/^(c|st)\s+(.+?)\s+b\s+(.+)$/i);
  if (m) return `${m[1].toLowerCase()} ${surname(m[2])} b ${surname(m[3])}`;
  m = s.match(/^(lbw b|c & b|c b|st b|hit wicket b|b)\s+(.+)$/i);
  if (m) return `${m[1].toLowerCase()} ${surname(m[2])}`;
  m = s.match(/^(run out|obstructing the field|handled the ball)\s*\((.+)\)$/i);
  if (m) return `${m[1].toLowerCase()} (${m[2].split("/").map((x) => surname(x.trim())).join("/")})`;
  return s;
}

/** Balls in a limited-overs innings by format, for the fall-of-wickets track (a Test or an unknown format has no fixed length). */
export const INNINGS_BALLS: Record<string, number> = { T20: 120, ODI: 300, T10: 60, Hundred: 100, O60: 360 };
