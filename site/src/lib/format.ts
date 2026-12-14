/** Number and time formatting shared by every page. Times are shown in the viewer's own time zone. */
export const odds = (x: number | null | undefined) => (x == null ? "–" : x.toFixed(2));
export const pc = (x: number | null | undefined) => (x == null ? "–" : `${(x * 100).toFixed(1)}%`);
/** Model edge as signed percentage points ("+46%", "-3.2%"); "–" when there is none. One format on every props and fancy surface. */
export const edgeText = (e: number | null | undefined, digits = 0) => (e == null ? "–" : `${e > 0 ? "+" : ""}${(e * 100).toFixed(digits)}%`);
/** Edge colour: green only for a positive edge. No edge (zero or below) stays neutral, never red next to "No edge". */
export const edgeClass = (e: number | null | undefined, out?: boolean) => (out || e == null || e <= 0 ? "text-muted-foreground" : "text-primary");
export const num = (x: number | null | undefined) => (x == null ? "–" : Number.isInteger(x) ? String(x) : String(Math.round(x * 100) / 100));

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
/** 12-hour clock for Indian viewers (IST zone or an -IN locale); everyone else gets their locale default. */
export const H12: { hour12?: boolean } = /^Asia\/(Kolkata|Calcutta)$/.test(TZ) || /-IN$/.test(navigator.language || "") ? { hour12: true } : {};
export const tzName = () => TZ;
/** Short name of the viewer's time zone for a label after a time: "IST" in India, else the browser's short name ("GMT", "EST", "GMT+4"). */
export function zoneAbbr(d: Date = new Date()) {
  if (/^Asia\/(Kolkata|Calcutta)$/.test(TZ)) return "IST";
  try {
    return new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(d).find((x) => x.type === "timeZoneName")?.value || "";
  } catch { return ""; }
}

const DEFAULT_WHEN: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
export const localWhen = (d?: string | number | Date | null, opts: Intl.DateTimeFormatOptions = DEFAULT_WHEN) => (d ? new Date(d).toLocaleString(undefined, { ...opts, ...H12 }) : "");
export const localTime = (d?: string | number | Date | null) => (d ? new Date(d).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", ...H12 }) : "");
/** A time with the viewer's zone after it ("7:30 pm IST"), for any time shown on its own. */
export const localTimeZ = (d?: string | number | Date | null) => (d ? `${localTime(d)} ${zoneAbbr(new Date(d))}`.trim() : "");
/** localWhen with the zone after it when the format includes a time. */
export const localWhenZ = (d?: string | number | Date | null, opts: Intl.DateTimeFormatOptions = DEFAULT_WHEN) => (d ? `${localWhen(d, opts)}${opts.hour ? ` ${zoneAbbr(new Date(d))}` : ""}`.trim() : "");

/** "2026-10-23 17:00 IST" (the value-bets feed) -> a Date. */
export function fromIst(str?: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) IST$/.exec(str || "");
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - 330 * 60000) : null;
}

/** A team name without any bracketed tag a book adds ("(W)", "(w)", "(Women)", an unclosed "(W"): none of them is part of the abbreviation. */
const bare = (n: string) => String(n).replace(/\s*\([^)]*\)?/g, "").trim();
export const initials = (n: string) => bare(n).split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
export const abbr = (n: string) => { const w = bare(n).split(/\s+/); return (w.length > 1 ? w.map((x) => x[0]).join("") : w[0]).slice(0, 3).toUpperCase(); };

/** Famous grounds people already shorten; matched against the stadium + city blob. */
const VENUE_SHORT: [RegExp, string][] = [
  [/western australia cricket association|\bwaca\b/, "WACA"],
  [/melbourne cricket ground|\bmcg\b/, "MCG"],
  [/sydney cricket ground|\bscg\b/, "SCG"],
  [/\bgabba\b|brisbane cricket ground/, "Gabba"],
  [/lord'?s/, "Lord's"],
  [/kennington oval/, "The Oval"],
  [/wanderers/, "Wanderers"],
  [/sher-e-bangla/, "Sher-e-Bangla"],
  [/old trafford/, "Old Trafford"],
  [/himachal pradesh cricket association/, "HPCA"],
  [/vidarbha cricket association/, "VCA"],
];
const VENUE_REGION = /^(South Australia|Eastern Cape|St Vincent|St Kitts|Hong Kong|Kenya|Kent|Assam|New Chandigarh)$/i;

/**
 * Tight label for a ground on a prop row: WACA / MCG / Gabba when those are the ground,
 * else the stadium with "Cricket Association Stadium" tails dropped, else the city.
 */
export function shortVenue(v?: string | null) {
  const raw = String(v || "").replace(/\(.*?\)/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  const ground = parts[0] || "", city = parts[1] || "";
  const blob = `${ground} ${city}`.toLowerCase();
  for (const [re, name] of VENUE_SHORT) if (re.test(blob)) return name;
  let s = ground
    .replace(/\s+International Cricket (Stadium|Ground)$/i, "")
    .replace(/\s+Cricket Association(?: Cricket)? (Stadium|Ground)$/i, "")
    .replace(/\s+(?:International )?(?:National )?(?:Cricket )?(Stadium|Ground)$/i, "")
    .replace(/^The\s+/i, "")
    .trim();
  if (s.length > 18) {
    const place = city && !VENUE_REGION.test(city) ? city : "";
    s = place || s.split(/\s+/).slice(0, 2).join(" ");
  }
  return s;
}
export const shortDate = (d: string) => d.slice(5).split("-").reverse().join("/");
export const pretty = (s: string) => (s || "").replace(/-/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
export const fixtureStart = (f: { start: string }) => (f.start.length > 10 ? new Date(f.start) : new Date(`${f.start}T12:00:00`));
export const dayKey = (f: { start: string }) => fixtureStart(f).toLocaleDateString("en-CA");
export function dayLabel(k: string) {
  const d = new Date(`${k}T12:00:00`), t = new Date();
  const diff = Math.round((d.getTime() - new Date(`${t.toLocaleDateString("en-CA")}T12:00:00`).getTime()) / 864e5);
  return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Card date: "11 Sep" when the year matches today (or `refYear`); "11 Sep 2024" otherwise. */
export function matchDateLabel(start: string, refYear = new Date().getFullYear()) {
  const d = fixtureStart({ start });
  const day = `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
  return d.getFullYear() === refYear ? day : `${day} ${d.getFullYear()}`;
}

/** Kick-off in the viewer's time zone; a fixture that only has a date (no time yet) shows the date alone, never an invented time. */
export const fixtureWhen = (f: { start: string }, opts: Intl.DateTimeFormatOptions = DEFAULT_WHEN) =>
  f.start.length > 10 ? localWhenZ(f.start, opts) : new Date(`${f.start}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + " · time TBC";
