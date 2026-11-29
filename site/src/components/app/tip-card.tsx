import { Link } from "react-router-dom";
import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SourceMark } from "@/components/app/source-mark";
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

function pickLine(t: TipRow) {
  if (t.kind === "prop" && t.line != null && t.side) {
    const who = t.player_name || "Player";
    return `${who} ${t.side} ${t.line}${t.stat ? ` ${t.stat}` : ""}`;
  }
  if (t.kind === "fancy" && t.line != null && t.side) {
    return `${t.team || t.market || "Total"} ${t.side} ${t.line}`;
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

/** Tipster face + source badge (X / Telegram) for TipCard and TipsterChip. */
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

/** One tipster tip in the Tips feed. */
export function TipCard({ tip, onOpen }: { tip: TipRow; onOpen?: () => void }) {
  const line = pickLine(tip);
  const status = STATUS[tip.status] || tip.status;
  const tone =
    tip.status === "won" ? "text-primary" :
    tip.status === "lost" ? "text-miss" :
    tip.status === "open" ? "text-foreground" :
    "text-muted-foreground";
  const name = tip.tipster_name || tip.tipster_key;
  const inner = (
    <article className="flex gap-snug border-b border-border/60 py-stack last:border-0">
      <TipsterFace name={name} avatar={tip.tipster_avatar} source={tip.source} size="default" />
      <div className="min-w-0 flex-1 flex flex-col gap-tight">
        <header className="flex items-baseline justify-between gap-snug">
          <p className="min-w-0 truncate text-callout font-emphasis">{name}</p>
          <p className="shrink-0 text-footnote text-muted-foreground tabular-nums">{when(tip.posted_at)}</p>
        </header>
        {line ? (
          <p className="text-body font-emphasis">
            <span className="capitalize">{line}</span>
            <span className="ml-tight text-callout text-muted-foreground tabular-nums">· {stakeLabel(tip)}</span>
          </p>
        ) : tip.text ? (
          <p className="text-callout text-muted-foreground line-clamp-3">{tip.text}</p>
        ) : null}
        <footer className="flex flex-wrap items-center gap-tight text-footnote text-muted-foreground">
          <span className="inline-flex items-center gap-hair font-label">
            <SourceMark source={tip.source} className="size-3 opacity-80" />
            <span className="uppercase tracking-wide">{tip.source === "twitter" ? "X" : "Telegram"}</span>
          </span>
          <span aria-hidden>·</span>
          <span className={cn("font-label", tone)}>{status}</span>
          {tip.pnl_u != null && (tip.status === "won" || tip.status === "lost" || tip.status === "push") ? (
            <><span aria-hidden>·</span><span className="tabular-nums">{tip.pnl_u > 0 ? "+" : ""}{Number(tip.pnl_u).toFixed(2)}u</span></>
          ) : null}
          {tip.status === "won" || tip.status === "lost" || tip.status === "push" ? (
            tip.result_value != null ? <><span aria-hidden>·</span><span className="tabular-nums">Result {tip.result_value}</span></> : null
          ) : null}
          {tip.match_key ? <><span aria-hidden>·</span><span className="truncate">{tip.match_key}</span></> : null}
        </footer>
      </div>
    </article>
  );
  if (tip.player_id) {
    return (
      <Link to={`/player/${encodeURIComponent(tip.player_id)}`} onClick={onOpen} className="block outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {inner}
      </Link>
    );
  }
  return <div onClick={onOpen}>{inner}</div>;
}

/** Compact tipster record chip for the Tips strip. */
export function TipsterChip({ a, selected, onSelect }: { a: TipsterAgg; selected: boolean; onSelect: () => void }) {
  const record = a.settled ? `${a.won}-${a.lost}` : "—";
  const name = a.tipster_name || a.tipster_key || "All";
  const showFace = Boolean(a.tipster_key);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "inline-flex shrink-0 items-center gap-tight rounded-full border py-hair text-callout transition-colors",
        showFace ? "pl-hair pr-snug" : "px-snug",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground",
      )}
    >
      {showFace ? <TipsterFace name={name} avatar={a.avatar} size="sm" /> : null}
      <span className="font-emphasis">{name}</span>
      <span className={cn("tabular-nums font-label", selected ? "text-primary-foreground/80" : "text-muted-foreground")}>{record}</span>
    </button>
  );
}
