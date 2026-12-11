// Who shows a match, and where. The source names the channel as free text ("Star Sports"); this table says which
// known rights-holder it is, in which countries it can be watched (ISO 3166 alpha-2, as /api/geo returns them),
// where its own page is (the click-through) and nothing about the logo. Pure: no DOM, tested with node:test.
// Never feeds prices, settlement or stats.

/** The logo is not here: it is a verified external URL in the `broadcaster_logos` table (broadcaster-logos.js resolves it). */
export const BROADCASTERS = [
  { id: "star-sports", name: "Star Sports", aliases: ["star sports", "star sports 1", "star sports select", "star cricket"], regions: ["IN"], url: "https://www.hotstar.com/in/sports" },
  { id: "jiohotstar", name: "JioHotstar", aliases: ["jiohotstar", "jio hotstar", "hotstar", "disney+ hotstar", "disney hotstar"], regions: ["IN"], url: "https://www.hotstar.com" },
  { id: "sony-sports", name: "Sony Sports", aliases: ["sony sports", "sony ten", "sony liv", "sonyliv"], regions: ["IN"], url: "https://www.sonyliv.com" },
  { id: "fancode", name: "FanCode", aliases: ["fancode"], regions: ["IN"], url: "https://www.fancode.com" },
  { id: "willow", name: "Willow", aliases: ["willow", "willow tv", "willow by cricbuzz"], regions: ["US", "CA"], url: "https://www.willow.tv" },
  { id: "sky-sports", name: "Sky Sports", aliases: ["sky sports", "sky sports cricket"], regions: ["GB", "IE"], url: "https://www.skysports.com/cricket" },
  { id: "tnt-sports", name: "TNT Sports", aliases: ["tnt sports", "bt sport"], regions: ["GB", "IE"], url: "https://www.tntsports.co.uk" },
  { id: "fox-cricket", name: "Fox Cricket", aliases: ["fox cricket", "fox sports"], regions: ["AU"], url: "https://www.foxsports.com.au/cricket" },
  { id: "kayo-sports", name: "Kayo Sports", aliases: ["kayo", "kayo sports"], regions: ["AU"], url: "https://kayosports.com.au" },
  { id: "9now", name: "9Now", aliases: ["9now", "channel 9", "channel nine", "nine network", "nine"], regions: ["AU"], url: "https://www.9now.com.au" },
  { id: "prime-video", name: "Prime Video", aliases: ["prime video", "amazon prime", "amazon prime video"], regions: ["AU", "NZ", "GB", "IN", "US", "CA"], url: "https://www.primevideo.com" },
  { id: "sky-sport-nz", name: "Sky Sport NZ", aliases: ["sky sport nz", "sky sport", "sky tv nz", "spark sport"], regions: ["NZ"], url: "https://www.sky.co.nz" },
  { id: "supersport", name: "SuperSport", aliases: ["supersport", "super sport"], regions: ["ZA", "NA", "BW", "ZW", "KE", "NG", "ZM", "GH", "UG", "TZ"], url: "https://supersport.com" },
  { id: "ptv-sports", name: "PTV Sports", aliases: ["ptv sports", "ptv"], regions: ["PK"], url: "https://ptv.com.pk" },
  { id: "t-sports", name: "T Sports", aliases: ["t sports", "tsports"], regions: ["BD"], url: "https://tsports.com" },
];

const norm = (s) => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9+]+/g, " ").trim();

/** "Star Sports 1, JioHotstar" -> one channel name each (the source joins with commas, slashes, ";" or "and"). */
export function channelNames(raw) {
  return [...new Set(String(raw || "").split(/\s*(?:,|\/|;|\band\b|&)\s*/i).map((s) => s.trim()).filter(Boolean))];
}

/** The registry entry a source name is, or null. Whole-name match against the aliases, longest alias first. */
export function findBroadcaster(name, extra = []) {
  const n = norm(name);
  if (!n) return null;
  let best = null, len = 0;
  for (const b of [...BROADCASTERS, ...extra]) for (const a of [b.name, ...(b.aliases || [])]) {
    const k = norm(a);
    if (k.length > len && (n === k || n.startsWith(k + " "))) { best = b; len = k.length; }
  }
  return best;
}

/**
 * What to show this viewer for the source's channel text: the known broadcasters it names that can be watched in
 * `country`. With no country (the edge sent none, local dev) every known one shows; with a country only the ones
 * available there (`extra`: rows the resolver found for names the table does not list), and a name we do not know is dropped (its region is unknown, so it is not shown to anyone).
 */
export function broadcastersFor(raw, country, extra = []) {
  const cc = String(country || "").toUpperCase();
  const seen = new Set(), out = [];
  for (const name of channelNames(raw)) {
    const b = findBroadcaster(name, extra);
    if (!b || seen.has(b.id)) continue;
    if (cc && b.regions.length && !b.regions.includes(cc)) continue;
    seen.add(b.id); out.push(b);
  }
  return out;
}

/** The id a broadcaster's row is stored under. */
export const broadcasterId = (name) => norm(name).replace(/\+/g, " plus ").trim().replace(/\s+/g, "-");
