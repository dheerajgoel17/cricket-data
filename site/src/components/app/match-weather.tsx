/**
 * Match Preview weather: what it is at the ground (the live source's match sheet first, the free forecast where the sheet says nothing) and the hours
 * from the start of play. Shown only for what is known; a missing figure is left out, never filled in.
 */
import { useQuery } from "@tanstack/react-query";
import { BoltIcon, CloudIcon, SunIcon } from "@heroicons/react/24/outline";
import { formatTemp, formatWind } from "@cricket/engine/units.js";
import { fetchVenueForecast, hoursFrom, wxLabel } from "@/lib/venue-wx";
import { useCountry } from "@/lib/useCountry";
import { useNow } from "@/lib/clock";
import { cn } from "@/lib/utils";
import { GroupCard, Section } from "./page";

export type SheetWeather = { temp?: string; summary?: string; wind?: string; rain?: string; humidity?: string; low?: string; high?: string } | null | undefined;

function WxIcon({ text, className }: { text: string; className?: string }) {
  const Icon = /thunder|storm/i.test(text) ? BoltIcon : /rain|shower|drizzle|snow|cloud|overcast|fog|mist/i.test(text) ? CloudIcon : SunIcon;
  return <Icon className={cn("shrink-0", className)} aria-hidden />;
}

const degrees = (raw: string) => raw.replace(/[CF]$/, "");

export function MatchWeather({ venue, start, sheet }: { venue?: string; start?: string; sheet?: SheetWeather }) {
  const country = useCountry();
  const now = useNow(60_000);
  const q = useQuery({ queryKey: ["venue-forecast", venue], queryFn: () => fetchVenueForecast(venue || ""), staleTime: 30 * 60_000, enabled: !!venue, retry: false });
  const fc = q.data;
  const cur = fc?.now;
  const rawTemp = sheet?.temp || (cur ? String(cur.temp) : "");
  const temp = rawTemp ? formatTemp(rawTemp, country) : "";
  const summary = sheet?.summary || (cur ? wxLabel(cur.code) : "");
  const startMs = Date.parse(start || "");
  const hours = fc ? hoursFrom(fc.hours, startMs, now) : [];
  if (!temp && !hours.length) return null;

  const hi = sheet?.high ? degrees(formatTemp(sheet.high, country)) : "";
  const lo = sheet?.low ? degrees(formatTemp(sheet.low, country)) : "";
  const wind = sheet?.wind || (cur?.wind != null ? `${cur.wind} km/h` : "");
  const humidity = sheet?.humidity || (cur?.humidity != null ? String(cur.humidity) : "");
  const stats: [string, string][] = [
    ...(sheet?.rain ? [["Rain chance", sheet.rain.replace(/\s+%/, "%")] as [string, string]] : []),
    ...(humidity ? [["Humidity", `${parseInt(humidity, 10)}%`] as [string, string]] : []),
    ...(wind ? [["Wind", formatWind(wind, country)] as [string, string]] : []),
  ];
  const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", hour12: true, timeZone: fc?.timeZone });

  return (
    <Section title="Weather" aside={fc?.city ? <span className="text-footnote text-muted-foreground">{fc.city}</span> : null}>
      <GroupCard className="divide-y divide-hairline">
        {temp ? (
          <div className="flex items-center gap-inset px-gutter py-inset">
            <WxIcon text={summary} className="size-10 text-amber" />
            <span className="num-cond text-display font-emphasis leading-none tabular-nums">{temp}</span>
            <span className="min-w-0 flex-1 text-right">
              <span className="block truncate text-callout font-label">{summary}</span>
              {hi || lo ? <span className="block text-footnote tabular-nums text-muted-foreground">{[hi && `High ${hi}`, lo && `Low ${lo}`].filter(Boolean).join(" · ")}</span> : null}
            </span>
          </div>
        ) : null}
        {stats.length ? (
          <dl className="grid divide-x divide-hairline py-snug" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
            {stats.map(([k, v]) => (
              <div key={k} className="min-w-0 px-gutter">
                <dt className="label-cap truncate text-caption text-muted-foreground">{k}</dt>
                <dd className="truncate text-body font-label tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {hours.length ? (
          <div className="px-gutter py-snug">
            <p className="label-cap pb-tight text-caption text-muted-foreground">{startMs > now ? "From the start of play" : "Next hours"} · ground time</p>
            <ul aria-label="Hourly forecast" tabIndex={0} className="-mx-gutter flex overflow-x-auto px-gutter [scrollbar-width:none]">
              {hours.map((h) => (
                <li key={h.time} className="flex min-w-14 flex-1 flex-col items-center gap-tight py-tight" aria-label={`${clock(h.time)}: ${wxLabel(h.code)}, ${formatTemp(String(h.temp), country)}${h.rain != null ? `, rain ${h.rain}%` : ""}`}>
                  <span className="whitespace-nowrap text-footnote text-muted-foreground">{clock(h.time)}</span>
                  <WxIcon text={wxLabel(h.code)} className="size-5" />
                  <span className="text-callout font-label tabular-nums">{degrees(formatTemp(String(h.temp), country))}</span>
                  <span className={cn("text-caption tabular-nums", (h.rain ?? 0) >= 40 ? "font-emphasis text-amber" : "text-muted-foreground")}>{h.rain != null ? `${h.rain}%` : "–"}</span>
                </li>
              ))}
            </ul>
            <p className="text-caption text-muted-foreground">Percentages are the chance of rain in that hour.</p>
          </div>
        ) : null}
      </GroupCard>
    </Section>
  );
}
