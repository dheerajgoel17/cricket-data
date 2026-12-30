import { useState, type ReactNode } from "react";
import { StatusLabel } from "@/components/app/status-label";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { tipExitNote, tipMatch, tipPayoffs, tipPosted, tipSteps, tipTitle } from "@cricket/engine/tip-label.js";
import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SourceMark } from "@/components/app/source-mark";
import { Badge } from "@/components/ui/badge";
import { AnimatedNumber } from "./animated-number";
import { PillGroup } from "./pill-group";
import { LinePlot } from "./line-plot";
import { ResultStamp } from "./result-stamp";
import { cn } from "@/lib/utils";
import { EASE, T_ENTER } from "@/lib/motion";

export type TipRow = {
  id: string;
  source: "telegram" | "twitter" | "sheet";
  tipster_key: string;
  tipster_name?: string;
  tipster_avatar?: string;
  posted_at: string;
  text?: string;
  url?: string;
  match_key?: string;
  kind?: string;
  side?: string;
  line?: number | null;
  player_id?: string | null;
  player_name?: string;
  stat?: string;
  team?: string;
  market?: string;
  odds?: number | null;
  action?: string;
  units?: number | null;
  liability_u?: number | null;
  status: string;
  result_value?: number | null;
  pnl_u?: number | null;
  /** Set on the entry for an exit or green-up (the pick it closed), and on the closed pick (the price it closed at). */
  exit_of?: string;
  exit_odds?: number | null;
  exit_price_estimated?: boolean;
  exit_how?: "exit" | "green";
  loss_removed_team?: string;
  loss_removed_odds?: number;
};

export type TipsterAgg = {
  tipster_key: string;
  tipster_name: string;
  avatar?: string;
  source?: "telegram" | "twitter" | string;
  won: number;
  lost: number;
  push: number;
  void: number;
  settled: number;
  pnl_u: number;
};

const STATUS: Record<string, string> = {
  position_entry: "Added to position",
  open: "Open",
  won: "Won",
  lost: "Lost",
  push: "Push",
  void: "Void",
  unsettled: "Unsettled",
  unparseable: "Text only",
  exit: "Exited · P&L unknown",
};

function when(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Tipster face + source badge (X / Telegram) for TipCard and TipsterCard. */
export function TipsterFace({
  name,
  avatar,
  source,
  size = "default",
}: {
  name: string;
  avatar?: string;
  source?: "telegram" | "twitter" | string;
  size?: "sm" | "default" | "lg";
}) {
  return (
    <Avatar size={size} className="bg-muted ring-1 ring-border/60" title={name}>
      {avatar ? <AvatarImage src={avatar} alt="" className="object-cover" /> : null}
      <AvatarFallback className="bg-primary/15 text-caption font-emphasis text-foreground">
        {initials(name)}
      </AvatarFallback>
      {source ? (
        <AvatarBadge className="bg-card text-foreground ring-background">
          <SourceMark source={source} className="size-2.5" />
        </AvatarBadge>
      ) : null}
    </Avatar>
  );
}

const SETTLED = ["won", "lost", "push"];
export const units = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}u`;

/** Record of one tipster, or of all of them: W–L, hit rate (won ÷ won + lost) and units. */
export function summarize(rows: TipsterAgg[]) {
  const t = rows.reduce((a, r) => ({ won: a.won + r.won, lost: a.lost + r.lost, settled: a.settled + r.settled, pnl: a.pnl + r.pnl_u }), { won: 0, lost: 0, settled: 0, pnl: 0 });
  return { ...t, hit: t.won + t.lost ? t.won / (t.won + t.lost) : null };
}

/** Status mark for a tip: Open, Won (tick), Lost (cross), Push / Void / Text only (muted). */
export function TipStatus({ status }: { status: string }) {
  const label = STATUS[status] || status;
  if (status === "won") return <StatusLabel tone="hit" surface="soft" className="normal-case"><ResultStamp kind="Hit" className="size-3" />{label}</StatusLabel>;
  if (status === "lost") return <StatusLabel tone="miss" surface="soft" className="normal-case"><ResultStamp kind="Miss" className="size-3" />{label}</StatusLabel>;
  if (status === "open") return <StatusLabel tone="pending" surface="soft" className="normal-case">{label}</StatusLabel>;
  return <Badge variant="secondary">{label}</Badge>;
}

/**
 * One tipster tip as a bet slip: who and when, the pick with the tipster's own words, what an open tip makes on each result, its history newest first (entry, loss removed or exit, result),
 * and a status strip at the foot (Open amber, Won / Lost with the units green / red, Push / Void neutral). `index` staggers the first slips in.
 */
export function TipCard({ tip, onOpen, index }: { tip: TipRow; onOpen?: () => void; index?: number }) {
  const calm = useReducedMotion();
  const title = tipTitle(tip);
  const posted = tipPosted(tip);
  const name = tip.tipster_name || tip.tipster_key;
  const settled = SETTLED.includes(tip.status);
  const closing = tip.status === "exit";
  const pnl = tip.pnl_u != null && (settled || closing) ? Number(tip.pnl_u) : null;
  const decided = pnl != null && (tip.status === "won" || tip.status === "lost");
  const note = tipExitNote(tip);
  const linked = Boolean(tip.player_id);
  const strip = tip.status === "unparseable" ? null
    : closing && pnl != null ? { tone: pnl > 0 ? "bg-primary/15 text-primary" : "bg-miss/15 text-miss", label: "Closed the position", stamp: "" }
    : decided ? { tone: pnl > 0 ? "bg-primary/15 text-primary" : "bg-miss/15 text-miss", label: `${pnl > 0 ? "Won" : "Lost"}${note ? ` · ${note}` : ""}`, stamp: pnl > 0 ? "Hit" : "Miss" }
    : tip.status === "open" ? { tone: "bg-amber/15 text-amber", label: "Open", stamp: "" }
    : { tone: "bg-secondary text-muted-foreground", label: STATUS[tip.status] || tip.status, stamp: "" };
  const stands = tipPayoffs(tip) as [string, number][];
  const body = (
    <div className={cn("relative flex flex-1 flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-hairline transition-colors", linked && "group-hover:bg-surface-raised")}>
      <header className="flex items-center gap-snug px-inset pt-inset">
        <TipsterFace name={name} avatar={tip.tipster_avatar} source={tip.source} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-callout font-emphasis">{name}</p>
          <p className="truncate text-footnote text-muted-foreground tabular-nums">{when(tip.posted_at)}{tip.match_key ? ` · ${tipMatch(tip)}` : ""}</p>
        </div>
      </header>
      <div className="flex flex-1 flex-col gap-hair px-inset pb-inset pt-snug">
        {title ? (
          <>
            <p className="line-clamp-2 break-words text-callout font-emphasis leading-snug" title={title}>{title}</p>
            {posted ? <p className="truncate text-footnote text-muted-foreground" title={posted}>“{posted}”</p> : null}
          </>
        ) : (
          <p className="line-clamp-3 break-words text-callout text-muted-foreground">{tip.text}</p>
        )}
      </div>
      {stands.length ? (
        <dl className="grid grid-cols-2 gap-snug px-inset pb-snug">
          {stands.map(([k, v]) => (
            <div key={k} className="flex min-w-0 flex-col gap-hair rounded-xl bg-secondary px-snug py-snug">
              <dt className="label-cap truncate text-caption font-copy text-muted-foreground">{k}</dt>
              <dd className={cn("num-cond text-metric font-emphasis", v > 0 ? "text-primary" : v < 0 ? "text-miss" : "")}>{units(v)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {title ? (
        <ol className="flex flex-col border-t border-hairline px-inset py-snug">
          {(tipSteps(tip, when(tip.posted_at)) as { name: string; detail: string }[]).map((step, i, all) => (
            <li key={step.name} className="flex gap-snug">
              <span aria-hidden className="flex w-2 flex-col items-center pt-1">
                <span className={cn("size-2 shrink-0 rounded-full", i === 0 ? "bg-primary" : "bg-muted-foreground/50")} />
                {i < all.length - 1 ? <span className="w-px flex-1 bg-hairline" /> : null}
              </span>
              <div className={cn("flex min-w-0 flex-1 flex-col", i < all.length - 1 && "pb-snug")}>
                <p className="text-footnote font-emphasis">{step.name}</p>
                <p className="text-footnote text-muted-foreground tabular-nums">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {strip ? (
        <div className={cn("mt-auto flex items-center justify-between border-t border-hairline px-inset py-snug text-footnote font-emphasis", strip.tone)}>
          <span className="flex items-center gap-hair">{strip.stamp ? <ResultStamp kind={strip.stamp as "Hit" | "Miss"} className="size-3" /> : null}{strip.label}</span>
          {pnl != null && (settled || closing) ? <span className="num-cond text-callout">{units(pnl)}</span> : null}
        </div>
      ) : null}
    </div>
  );
  const inner = linked ? (
    <Link to={`/player/${encodeURIComponent(tip.player_id as string)}`} onClick={onOpen} className="group flex h-full flex-col rounded-2xl outline-none transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]">
      {body}
    </Link>
  ) : <div className="flex h-full flex-col" onClick={onOpen}>{body}</div>;
  // Only the first screenful rises in (a short stagger); a slip further down just appears, so a long feed costs no animation work.
  if (calm || index == null || index > 7) return inner;
  return <motion.div className="flex flex-col" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.03, duration: T_ENTER, ease: EASE }}>{inner}</motion.div>;
}

/** Chip label for the tipster rail (`PillGroup` chips): the face and the name. */
export function TipsterLabel({ a }: { a: TipsterAgg }) {
  const name = a.tipster_name || a.tipster_key;
  return (
    <span className="flex items-center gap-tight">
      {a.tipster_key ? <TipsterFace name={name} avatar={a.avatar} source={a.source} size="sm" /> : null}
      {name}
    </span>
  );
}

/** Cumulative units after each settled tip, oldest first (the feed is newest first). Push / void add nothing. */
export function pnlSeries(tips: TipRow[]): number[] {
  let run = 0;
  return tips.filter((t) => SETTLED.includes(t.status) && t.pnl_u != null).reverse().map((t) => (run += Number(t.pnl_u)));
}

/** Units curve of the settled tips shown, on the one line chart (`LinePlot`). Needs two settled tips. `at` is the settled tip read (0 = before the first); `from` the units already made before the first tip drawn. */
export function PnlCurve({ series, from = 0, at = null, onAt = () => {}, className }: { series: number[]; from?: number; at?: number | null; onAt?: (i: number | null) => void; className?: string }) {
  if (series.length < 2) return null;
  const moved = series[series.length - 1];
  const points = [0, ...series].map((y, t) => ({ t, y: from + y }));
  // zero is drawn only when the curve reaches it (else it would flatten the line against a far rail); otherwise an uncaptioned rail marks where the curve starts
  const zero = points.some((p) => p.y <= 0) && points.some((p) => p.y >= 0);
  return <LinePlot className={className} series={[{ id: "units", className: moved >= 0 ? "text-primary" : "text-miss", points }]}
    rails={zero ? [{ v: 0, label: "0" }] : [from]} at={at} onAt={onAt} label={`Units over the last ${series.length} settled tips, ${units(moved)}`} />;
}

/** The head of the Tips page: whose record this is, the units as the one big figure, the curve under it, then Settled / W–L / Hit rate. */
export function TipsHero({ name, sum, series, periods, period, onPeriod }: { name: string; sum: ReturnType<typeof summarize>; series: number[]; periods?: [string, string][]; period?: string; onPeriod?: (v: string) => void }) {
  const [at, setAt] = useState<number | null>(null);
  const read = at != null && at <= series.length ? at : null;
  // the figure is the whole record but the curve is only its latest tips (the feed sends 100): the curve starts where the record stood before them, so it ends on the figure (the app does the same)
  const moved = series[series.length - 1] ?? 0;
  const partial = series.length > 1 && sum.settled > series.length;
  const from = partial ? sum.pnl - moved : 0;
  const figure = read == null ? sum.pnl : read === 0 ? from : from + series[read - 1];
  const tone = figure > 0 ? "text-primary" : figure < 0 ? "text-miss" : "";
  const cells: [string, ReactNode][] = [
    ["Settled", <AnimatedNumber key="s" value={sum.settled} format={(n) => String(Math.round(n))} />],
    ["W–L", <span key="wl"><AnimatedNumber value={sum.won} format={(n) => String(Math.round(n))} />–<AnimatedNumber value={sum.lost} format={(n) => String(Math.round(n))} /></span>],
    ["Hit rate", sum.hit != null ? <AnimatedNumber key="h" value={sum.hit * 100} format={(n) => `${Math.round(n)}%`} /> : "–"],
  ];
  const calm = useReducedMotion();
  return (
    <motion.section aria-label="Record" className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-hairline"
      initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: T_ENTER, ease: EASE }}>
      {periods && periods.length > 0 && onPeriod ? (
        <div className="pt-inset">
          <PillGroup chips className="px-inset" layoutId="tips-period" label="Period" value={period || "all"} onChange={onPeriod} items={periods} />
        </div>
      ) : null}
      <header className="flex flex-col gap-hair px-inset pt-inset">
        <p className="label-cap truncate text-caption font-copy text-muted-foreground">{name} · units</p>
        {read == null ? <AnimatedNumber className={cn("num-cond text-display font-emphasis", tone)} value={sum.pnl} format={units} />
          : <span className={cn("num-cond text-display font-emphasis", tone)}>{units(figure)}</span>}
        <p className="text-footnote text-muted-foreground">{read != null ? `After ${read} of ${series.length} settled` : partial ? `Flat stakes · ${units(moved)} over the last ${series.length} settled` : "Flat stakes"}</p>
      </header>
      {series.length > 1 ? <PnlCurve series={series} from={from} at={read} onAt={setAt} className="px-inset pt-snug" /> : null}
      <dl className="mt-snug grid grid-cols-3 divide-x divide-hairline border-t border-hairline py-snug">
        {cells.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-hair px-inset">
            <dt className="label-cap truncate text-caption font-copy text-muted-foreground">{k}</dt>
            <dd className="num-cond text-metric font-emphasis">{v}</dd>
          </div>
        ))}
      </dl>
    </motion.section>
  );
}
