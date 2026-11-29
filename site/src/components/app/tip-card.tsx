import { Link } from "react-router-dom";
import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SourceMark } from "@/components/app/source-mark";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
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
  open: "Open",
  won: "Won",
  lost: "Lost",
  push: "Push",
  void: "Void",
  unsettled: "Unsettled",
  unparseable: "Text only",
};

function when(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

const MATCH_MARKETS: Record<string, string> = {
  match_total_boundaries: "Match boundaries",
  match_total_fours: "Match fours",
  match_total_sixes: "Match sixes",
  match_total_impact_overs: "Match impact overs",
};

function pickLine(t: TipRow) {
  if (t.kind === "prop" && t.line != null && t.side) {
    const who = t.player_name || "Player";
    return `${who} ${t.side} ${t.line}${t.stat ? ` ${t.stat}` : ""}`;
  }
  if (t.kind === "fancy" && t.line != null && t.side) {
    if (t.market === "match_winner") return `${t.team || "Team"} to win`;
    if (t.market === "match_draw") return "Draw";
    const label = (t.market && MATCH_MARKETS[t.market]) || t.team || t.market || "Total";
    return `${label} ${t.side} ${t.line}`;
  }
  return null;
}

function stakeLabel(t: TipRow) {
  const action = t.action === "lay" ? "Lay" : "Back";
  const u = t.units != null && Number.isFinite(Number(t.units)) ? Number(t.units) : 1;
  const bits = [`${action} ${u}u`];
  if (t.odds != null) bits.push(`@ ${Number(t.odds).toFixed(2)}`);
  return bits.join(" ");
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
  if (status === "won") return <Badge className="gap-hair bg-primary/15 text-primary"><ResultStamp kind="Hit" className="size-3" />{label}</Badge>;
  if (status === "lost") return <Badge variant="miss" className="gap-hair"><ResultStamp kind="Miss" className="size-3" />{label}</Badge>;
  if (status === "open") return <Badge variant="outline" className="border-primary/40 text-primary">{label}</Badge>;
  return <Badge variant="secondary" className="text-muted-foreground">{label}</Badge>;
}

/** One tipster tip in the Tips feed: who and when, the pick with its price, and (once settled) the result and units. */
export function TipCard({ tip, onOpen }: { tip: TipRow; onOpen?: () => void }) {
  const line = pickLine(tip);
  const name = tip.tipster_name || tip.tipster_key;
  const settled = SETTLED.includes(tip.status);
  const pnl = tip.pnl_u != null && settled ? Number(tip.pnl_u) : null;
  const linked = Boolean(tip.player_id);
  const body = (
    <Card className={cn("gap-snug rounded-2xl border-0 bg-card p-inset py-inset shadow-none ring-1 ring-hairline transition-colors", linked && "group-hover:bg-surface-raised")}>
      <header className="flex items-center gap-snug">
        <TipsterFace name={name} avatar={tip.tipster_avatar} source={tip.source} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-callout font-emphasis">{name}</p>
          <p className="truncate text-footnote text-muted-foreground tabular-nums">{tip.source === "twitter" ? "X" : "Telegram"} · {when(tip.posted_at)}</p>
        </div>
        <TipStatus status={tip.status} />
      </header>
      {line ? (
        <div className="flex items-end justify-between gap-snug">
          <div className="flex min-w-0 flex-col gap-hair">
            <p className="text-title font-emphasis leading-tight first-letter:uppercase">{line}</p>
            <p className="truncate text-footnote text-muted-foreground">
              <span className="font-label text-foreground">{tip.action === "lay" ? "Lay" : "Back"} {tip.units != null && Number.isFinite(Number(tip.units)) ? Number(tip.units) : 1}u</span>
              {tip.match_key ? <> · {tip.match_key}</> : null}
            </p>
          </div>
          {tip.odds != null ? (
            <div className="flex shrink-0 flex-col items-end">
              <span className="label-cap text-caption text-muted-foreground">Odds</span>
              <span className="font-condensed text-stat font-emphasis leading-none tabular-nums">{Number(tip.odds).toFixed(2)}</span>
            </div>
          ) : null}
        </div>
      ) : tip.text ? (
        <p className="line-clamp-3 rounded-xl bg-secondary/60 px-snug py-snug text-callout text-muted-foreground">{tip.text}</p>
      ) : null}
      {settled && (tip.result_value != null || pnl != null) ? (
        <footer className="flex items-center justify-between border-t border-hairline pt-snug text-callout">
          <span className="text-muted-foreground">{tip.result_value != null ? <>Result <b className="font-label text-foreground tabular-nums">{tip.result_value}</b></> : "Settled"}</span>
          {pnl != null ? <span className={cn("font-emphasis tabular-nums", pnl > 0 ? "text-primary" : pnl < 0 ? "text-miss" : "text-muted-foreground")}>{units(pnl)}</span> : null}
        </footer>
      ) : null}
    </Card>
  );
  if (linked) {
    return (
      <Link to={`/player/${encodeURIComponent(tip.player_id as string)}`} onClick={onOpen} className="group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {body}
      </Link>
    );
  }
  return <div onClick={onOpen}>{body}</div>;
}

/** Tipster record card for the Tips rail: face, name, W–L, hit rate and units. Selecting it filters the feed; the same card with no key is "All tipsters". */
export function TipsterCard({ a, selected, onSelect }: { a: TipsterAgg; selected: boolean; onSelect: () => void }) {
  const name = a.tipster_name || a.tipster_key || "All tipsters";
  const s = summarize([a]);
  return (
    <button type="button" aria-pressed={selected} onClick={onSelect}
      className={cn("flex w-40 shrink-0 flex-col gap-snug rounded-2xl p-snug text-left outline-none ring-1 transition-[transform,colors] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]",
        selected ? "bg-primary/10 ring-primary" : "bg-card ring-hairline hover:bg-surface-raised")}>
      <span className="flex items-center gap-snug">
        {a.tipster_key ? <TipsterFace name={name} avatar={a.avatar} source={a.source} size="sm" /> : null}
        <span className="min-w-0 truncate text-callout font-emphasis">{name}</span>
      </span>
      {s.settled ? (
        <span className="flex items-baseline justify-between gap-tight tabular-nums">
          <span className="text-callout font-label">{s.won}–{s.lost}<span className="ml-tight text-footnote font-copy text-muted-foreground">{s.hit != null ? `${Math.round(s.hit * 100)}%` : ""}</span></span>
          <span className={cn("text-footnote font-label", s.pnl > 0 ? "text-primary" : s.pnl < 0 ? "text-miss" : "text-muted-foreground")}>{units(s.pnl)}</span>
        </span>
      ) : (
        <span className="text-footnote text-muted-foreground">No settled tips yet</span>
      )}
    </button>
  );
}

/** Cumulative units after each settled tip, oldest first (the feed is newest first). Push / void add nothing. */
export function pnlSeries(tips: TipRow[]): number[] {
  let run = 0;
  return tips.filter((t) => SETTLED.includes(t.status) && t.pnl_u != null).reverse().map((t) => (run += Number(t.pnl_u)));
}

/** Units curve of the settled tips shown: a line from the first tip to the latest total, with a dashed zero line. Needs two settled tips. */
export function PnlCurve({ series, className }: { series: number[]; className?: string }) {
  if (series.length < 2) return null;
  const pts = [0, ...series];
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
  const x = (i: number) => (i / (pts.length - 1)) * 100;
  const y = (v: number) => 36 - ((v - lo) / span) * 32;
  const end = series[series.length - 1];
  const tone = end >= 0 ? "var(--primary)" : "var(--miss)";
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className={cn("h-16 w-full", className)} role="img" aria-label={`Units over the last ${series.length} settled tips, now ${units(end)}`}>
      <line x1="0" x2="100" y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      <polyline fill="none" stroke={tone} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={pts.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
    </svg>
  );
}
