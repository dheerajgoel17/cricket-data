// Display units by country: Fahrenheit and mph where the country uses them, Celsius and km/h elsewhere; 12-hour clock throughout. Pure.
const FAHRENHEIT = new Set(["US", "BS", "BZ", "KY", "PW", "LR", "FM", "MH", "PR", "GU", "VI", "AS", "MP"]);
const MPH = new Set(["US", "GB", "LR", "MM", "PR", "GU", "VI", "AS", "MP"]);

export const usesFahrenheit = (country) => FAHRENHEIT.has(String(country || "").toUpperCase());
export const usesMph = (country) => MPH.has(String(country || "").toUpperCase());

/** "28°C" / "82 F" / "28" (source is Celsius) → "82°F" or "28°C" for the country; unparseable text is returned as is. */
export function formatTemp(raw, country) {
  const m = String(raw ?? "").match(/(-?\d+(?:\.\d+)?)\s*°?\s*([CF])?/i);
  if (!m) return String(raw ?? "").trim();
  let c = Number(m[1]);
  if ((m[2] || "C").toUpperCase() === "F") c = (c - 32) * 5 / 9;
  return usesFahrenheit(country) ? `${Math.round(c * 9 / 5 + 32)}°F` : `${Math.round(c)}°C`;
}

/** "10 km/h" (or mph) → "6 mph" or "10 km/h" for the country. */
export function formatWind(raw, country) {
  const m = String(raw ?? "").match(/(\d+(?:\.\d+)?)\s*(km\/h|kph|mph)?/i);
  if (!m) return String(raw ?? "").trim();
  let kmh = Number(m[1]);
  if ((m[2] || "").toLowerCase() === "mph") kmh *= 1.609344;
  return usesMph(country) ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`;
}

/** Match start as "Sat, 12 Dec, 3:20 PM" in the viewer's own time zone, 12-hour clock. */
export function formatKickoff(start, locale) {
  const t = start ? new Date(start) : null;
  if (!t || Number.isNaN(+t)) return "";
  return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(t);
}
