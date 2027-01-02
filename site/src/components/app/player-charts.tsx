/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { barState } from "@cricket/engine/windows.js";
import { Button } from "@/components/ui/button";
import { num, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TeamBadge } from "./badges";
import { Grow } from "./motion-bits";
import { PillGroup } from "./pill-group";

const TITLE = "label-cap text-footnote text-muted-foreground";
const BREAKS = 6;

type SplitRow = { label: string; n: number; mean: number | null; pOver: number | null };

/** The average in each group of a split, one split at a time, against the line on show. `at` is the line the over share was worked out on. */
export function SplitBars({ splits, line, at }: { splits: Record<string, SplitRow[]>; line: number; at: number }) {
  const kinds = Object.entries(splits).filter(([, rows]) => rows.length);
  const [kind, setKind] = useState("");
  const [all, setAll] = useState(false);
  if (!kinds.length) return null;
  const [key, rows] = kinds.find(([k]) => k === kind) ?? kinds[0];
  const sorted = [...rows].sort((a, b) => b.n - a.n);
  const max = Math.max(line, ...rows.map((r) => r.mean ?? 0)) * 1.08 || 1;
  const name = (k: string) => k.replace("_", " ").replace("venue type", "home / away");
  return (
    <section aria-label="Splits" className="flex min-w-0 flex-col gap-snug">
      <h2 className={TITLE}>Average by…</h2>
      <PillGroup sub layoutId="pl-split" label="Split by" value={key} onChange={(k) => { setKind(k); setAll(false); }} items={kinds.map(([k]) => [k, name(k)])} />
      <ul className="flex flex-col gap-snug">
        {(all ? sorted : sorted.slice(0, BREAKS)).map((r, i) => (
          <li key={`${key}-${r.label}`} className="grid gap-hair">
            <span className="flex items-baseline justify-between gap-snug text-footnote">
              <span className="min-w-0 truncate">{r.label} <span className="text-muted-foreground">· {r.n}</span></span>
              <span className="shrink-0 tabular-nums text-muted-foreground"><b className="num-cond text-body font-emphasis text-foreground">{num(r.mean)}</b>{r.pOver == null ? "" : ` · over ${at} ${Math.round(r.pOver * 100)}%`}</span>
            </span>
            <span className="relative block h-2.5 rounded-full bg-hairline">
              <Grow to={((r.mean ?? 0) / max) * 100} order={i} className={cn("h-full rounded-full", (r.mean ?? 0) > line ? "bg-hit" : "bg-miss")} />
              <span aria-hidden className="absolute -inset-y-0.5 w-0.5 bg-foreground" style={{ left: `${(line / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
      {sorted.length > BREAKS ? <Button variant="link" className="h-auto self-start p-0 text-footnote" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Fewer" : `All ${sorted.length}`}</Button> : null}
    </section>
  );
}

type Lift = { label: string; line: number; base: number; cond: number; lift: number };

/** His other props in the games where this one cleared: a hollow dot for the usual rate, a solid one for those games. */
export function LiftChart({ title, note, rows }: { title: string; note: string; rows: Lift[] }) {
  if (!rows.length) return null;
  const at = (v: number) => `${Math.max(0, Math.min(1, v)) * 100}%`;
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-snug">
      <h2 className={TITLE}>{title}</h2>
      <p className="text-footnote text-muted-foreground">{note}</p>
      <ul className="flex flex-col gap-snug">
        {rows.map((r) => (
          <li key={`${r.label}-${r.line}`} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_3rem] items-center gap-snug text-footnote">
            <span className="min-w-0 truncate">{r.label} over {r.line}</span>
            <span className="relative mx-1.5 block h-3">
              <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-hairline" />
              <span aria-hidden className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-foreground/50" style={{ left: at(Math.min(r.base, r.cond)), width: at(Math.abs(r.cond - r.base)) }} />
              <span title={`Usually ${Math.round(r.base * 100)}%`} className="absolute top-0 size-3 -translate-x-1/2 rounded-full border-2 border-muted-foreground bg-card" style={{ left: at(r.base) }} />
              <span title={`In those games ${Math.round(r.cond * 100)}%`} className={cn("absolute top-0 size-3 -translate-x-1/2 rounded-full", r.lift >= 0 ? "bg-hit" : "bg-miss")} style={{ left: at(r.cond) }} />
            </span>
            <b className={cn("num-cond text-right text-body font-emphasis", r.lift >= 0 ? "text-primary" : "text-miss")}>{Math.round(r.cond * 100)}%</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FIRST_GAMES = 8;

/** The games, newest first, each drawn as a bar against the line. A row opens the game. */
export function GameLog({ entries, line, side, onOpen }: { entries: any[]; line: number; side: string; onOpen: (e: any, state: string) => void }) {
  const [shown, setShown] = useState(FIRST_GAMES);
  const games = [...entries].reverse();
  if (!games.length) return null;
  const max = Math.max(line, 1, ...games.map((e) => e.value ?? 0)) * 1.05;
  return (
    <section aria-label="Game log" className="flex min-w-0 flex-col gap-snug">
      <h2 className={TITLE}>Game log</h2>
      <ul className="flex flex-col">
        {games.slice(0, shown).map((e, i) => {
          const s = barState(e, line, side) as string;
          const value = e.value == null ? (s === "void" ? "VOID" : s === "na" ? "N/A" : "DNP") : e.value;
          return (
            <li key={i} className="border-t border-hairline first:border-t-0">
              <button type="button" onClick={() => onOpen(e, s)} className="grid min-h-row w-full grid-cols-[auto_minmax(0,2fr)_minmax(0,3fr)_2.5rem] items-center gap-snug py-tight text-left outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-accent">
                <TeamBadge name={e.opp} size="sm" />
                <span className="grid min-w-0"><span className="truncate text-footnote font-label">{e.opp}</span><span className="text-caption text-muted-foreground">{shortDate(e.date)}</span></span>
                <span className="relative block h-2.5 rounded-full bg-hairline">
                  <Grow to={e.value == null ? 0 : Math.max(2, (e.value / max) * 100)} order={i} className={cn("h-full rounded-full", s === "hit" ? "bg-hit" : s === "push" ? "bg-amber" : "bg-miss")} />
                  <span aria-hidden className="absolute -inset-y-0.5 w-0.5 bg-foreground/80" style={{ left: `${(line / max) * 100}%` }} />
                </span>
                <b className="num-cond text-right text-body font-emphasis">{value}</b>
              </button>
            </li>
          );
        })}
      </ul>
      {games.length > shown ? <Button variant="secondary" className="h-control self-center rounded-full" onClick={() => setShown(shown + 20)}>Show more ({games.length - shown} left)</Button> : null}
    </section>
  );
}
