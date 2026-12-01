import type { ReactNode } from "react";
import { StatusLabel } from "@/components/app/status-label";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { tipExitNote, tipPosted, tipStake, tipTitle, tipType } from "@cricket/engine/tip-label.js";
import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SourceMark } from "@/components/app/source-mark";
import { Badge } from "@/components/ui/badge";
import { AnimatedNumber } from "./animated-number";
import { PillGroup } from "./pill-group";
import { ResultStamp } from "./result-stamp";
import { cn } from "@/lib/utils";

export type TipRow = {
  id: string;
  source: "telegram" | "twitter";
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
  exit_how?: "exit" | "green";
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
  exit: "Closed",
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
 * One tipster tip as a bet slip: who and when, the pick with the tipster's own words, a perforated tear line (notched at both edges), then the slip lines — Type (Back / Lay) / Stake / Odds / Result —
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
  const lines: [string, string][] = [["Type", tipType(tip)], ["Stake", tipStake(tip).replace(/^(Back|Lay) /, "")], ["Odds", tip.odds != null ? Number(tip.odds).toFixed(2) : "–"], ["Result", settled && tip.result_value != null ? String(tip.result_value) : "–"]];
  const body = (
    <div className={cn("relative flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-hairline transition-colors", linked && "group-hover:bg-surface-raised")}>
      <header className="flex items-center gap-snug px-inset pt-inset">
        <TipsterFace name={name} avatar={tip.tipster_avatar} source={tip.source} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-callout font-emphasis">{name}</p>
          <p className="truncate text-footnote text-muted-foreground tabular-nums">{when(tip.posted_at)}{tip.match_key ? ` · ${tip.match_key}` : ""}</p>
        </div>
      </header>
      <div className="flex flex-col gap-hair px-inset pb-inset pt-snug">
        {title ? (
          <>
            <p className="line-clamp-2 break-words text-callout font-emphasis leading-snug" title={title}>{title}</p>
            {posted ? <p className="truncate text-footnote text-muted-foreground" title={posted}>“{posted}”</p> : null}
          </>
        ) : (
          <p className="line-clamp-3 break-words text-callout text-muted-foreground">{tip.text}</p>
        )}
      </div>
      {title ? (
        <>
          <div aria-hidden className="relative border-t border-dashed border-hairline">
            <span className="absolute -left-2 -top-2 size-4 rounded-full bg-background ring-1 ring-hairline" />
            <span className="absolute -right-2 -top-2 size-4 rounded-full bg-background ring-1 ring-hairline" />
          </div>
          <dl className="grid grid-cols-4 gap-snug px-inset py-snug">
            {lines.map(([k, v]) => (
              <div key={k} className="flex min-w-0 flex-col gap-hair">
                <dt className="label-cap text-caption font-copy text-muted-foreground">{k}</dt>
                <dd className="num-cond truncate text-body font-emphasis">{v}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {strip ? (
        <div className={cn("flex items-center justify-between border-t border-dashed border-hairline px-inset py-snug text-footnote font-emphasis", strip.tone)}>
          <span className="flex items-center gap-hair">{strip.stamp ? <ResultStamp kind={strip.stamp as "Hit" | "Miss"} className="size-3" /> : null}{strip.label}</span>
          {pnl != null && (settled || closing) ? <span className="num-cond text-callout">{units(pnl)}</span> : null}
        </div>
      ) : null}
    </div>
  );
  const inner = linked ? (
    <Link to={`/player/${encodeURIComponent(tip.player_id as string)}`} onClick={onOpen} className="group block rounded-2xl outline-none transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]">
      {body}
    </Link>
  ) : <div onClick={onOpen}>{body}</div>;
  // Only the first screenful rises in (a short stagger); a slip further down just appears, so a long feed costs no animation work.
  if (calm || index == null || index > 7) return inner;
  return <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.03, duration: 0.28, ease: [0.23, 1, 0.32, 1] }}>{inner}</motion.div>;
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

/** Units curve of the settled tips shown: a line from the first tip to the latest total, with a dashed zero line. Needs two settled tips. */
export function PnlCurve({ series, className }: { series: number[]; className?: string }) {
  const calm = useReducedMotion();
  if (series.length < 2) return null;
  const pts = [0, ...series];
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
  const x = (i: number) => (i / (pts.length - 1)) * 100;
  const y = (v: number) => 36 - ((v - lo) / span) * 32;
  const end = series[series.length - 1];
  const tone = end >= 0 ? "var(--primary)" : "var(--miss)";
  return (
    <motion.svg key={pts.length + ":" + end} viewBox="0 0 100 40" preserveAspectRatio="none" className={cn("h-16 w-full", className)} role="img" initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }} animate={{ clipPath: "inset(0 0% 0 0)" }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} aria-label={`Units over the last ${series.length} settled tips, now ${units(end)}`}>
      <line x1="0" x2="100" y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      <polyline fill="none" stroke={tone} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={pts.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
    </motion.svg>
  );
}

/** The head of the Tips page: whose record this is, the units as the one big figure, the curve under it, then Settled / W–L / Hit rate. */
export function TipsHero({ name, sum, series, periods, period, onPeriod }: { name: string; sum: ReturnType<typeof summarize>; series: number[]; periods?: [string, string][]; period?: string; onPeriod?: (v: string) => void }) {
  const tone = sum.pnl > 0 ? "text-primary" : sum.pnl < 0 ? "text-miss" : "";
  const cells: [string, ReactNode][] = [
    ["Settled", <AnimatedNumber key="s" value={sum.settled} format={(n) => String(Math.round(n))} />],
    ["W–L", <span key="wl"><AnimatedNumber value={sum.won} format={(n) => String(Math.round(n))} />–<AnimatedNumber value={sum.lost} format={(n) => String(Math.round(n))} /></span>],
    ["Hit rate", sum.hit != null ? <AnimatedNumber key="h" value={sum.hit * 100} format={(n) => `${Math.round(n)}%`} /> : "–"],
  ];
  const calm = useReducedMotion();
  return (
    <motion.section aria-label="Record" className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-hairline"
      initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}>
      {periods && periods.length > 0 && onPeriod ? (
        <div className="pt-inset">
          <PillGroup chips className="px-inset" layoutId="tips-period" label="Period" value={period || "all"} onChange={onPeriod} items={periods} />
        </div>
      ) : null}
      <header className="flex flex-col gap-hair px-inset pt-inset">
        <p className="label-cap truncate text-caption font-copy text-muted-foreground">{name} · units</p>
        <AnimatedNumber className={cn("num-cond text-display font-emphasis", tone)} value={sum.pnl} format={units} />
        <p className="text-footnote text-muted-foreground">Flat stakes{series.length > 1 ? ` · last ${series.length} settled` : ""}</p>
      </header>
      {series.length > 1 ? <PnlCurve series={series} className="px-inset pt-snug" /> : null}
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
