import type { ComponentProps, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * The one status-mark recipe — every LIVE / In play line / session / VOID / Not in XI / Hit / Miss mark is this component.
 * Pick a `tone` (what it means) and a `surface` (how it is drawn); never hand-write a coloured span or a one-off Badge.
 *
 * Tones: live · inPlay (red) · session · pending (amber) · void (grey, "did not play") · hit (primary) · miss (red) · muted (grey: Final, Started, Not in XI).
 * Surfaces: plain (caption text) · soft (caption beside a name / in a header) · outline (caption in a table / graph slot) · dot (pulse + text). No surface draws a background or border container.
 *
 * - live → red caption + on-air dot (scoreboard header, fixture card, rail)
 * - inPlay + soft → "In play line" beside a player / market name (`InPlayBadge`); inPlay + plain → the same as a caption
 * - session → Stumps / Lunch / Rain delay / Drinks / Innings break; void + outline → VOID in a graph slot; muted + outline → Not in XI / DNP
 * - hit / miss / pending + soft → settled and open marks (tips status, Hit / Miss)
 * - a text label truncates with an ellipsis when its slot is too narrow (the mark never overflows its parent)
 * - live and inPlay carry a pulsing on-air dot on every surface; reduced motion keeps the dot, still
 */
export const statusLabelVariants = cva("label-cap inline-flex max-w-full min-w-0 shrink-0 items-center font-emphasis", {
  variants: {
    tone: {
      live: "",
      inPlay: "",
      session: "",
      pending: "",
      void: "",
      hit: "",
      miss: "",
      muted: "",
    },
    surface: {
      plain: "text-caption",
      soft: "inline-flex items-center gap-tight text-caption",
      outline: "inline-flex items-center gap-tight text-caption",
      dot: "inline-flex items-center gap-tight text-footnote",
    },
  },
  compoundVariants: [
    // plain / dot captions
    { tone: "live", surface: ["plain", "dot"], class: "text-miss" },
    { tone: "inPlay", surface: "plain", class: "text-miss" },
    { tone: ["session", "pending"], surface: "plain", class: "text-footnote text-amber" },
    { tone: "void", surface: "plain", class: "text-footnote text-muted-foreground" },
    { tone: "hit", surface: "plain", class: "text-primary" },
    { tone: "miss", surface: "plain", class: "text-miss" },
    { tone: "muted", surface: "plain", class: "text-footnote text-muted-foreground" },
    // soft / outline: caption text only — no fill, border or padding (the colour carries the meaning)
    { tone: ["live", "inPlay", "miss"], surface: ["soft", "outline"], class: "text-miss" },
    { tone: ["session", "pending"], surface: ["soft", "outline"], class: "text-amber" },
    { tone: "hit", surface: ["soft", "outline"], class: "text-primary" },
    { tone: ["muted", "void"], surface: ["soft", "outline"], class: "text-muted-foreground" },
  ],
  defaultVariants: { tone: "muted", surface: "plain" },
});

/** The "on air" light: a steady dot with a ring that spreads and fades (ping). Still under reduced motion. */
function PulseDot() {
  return (
    <span aria-hidden className="relative grid size-1.5 shrink-0 place-items-center">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60 motion-reduce:animate-none" />
      <span className="relative size-1.5 rounded-full bg-current" />
    </span>
  );
}

export type StatusLabelProps = ComponentProps<"span"> &
  VariantProps<typeof statusLabelVariants> & {
    /** Override the default copy for the tone (live → "Live", inPlay → "In play line", void → "VOID"). */
    children?: ReactNode;
  };

function defaultCopy(tone: StatusLabelProps["tone"], surface: StatusLabelProps["surface"]) {
  if (tone === "live") return "Live";
  if (tone === "inPlay") return "In play line";
  if (tone === "void") return "VOID";
  return null;
}

export function StatusLabel({ tone = "muted", surface = "plain", className, children, ...props }: StatusLabelProps) {
  const label = children ?? defaultCopy(tone, surface);
  const pulse = tone === "live" || tone === "inPlay"; // LIVE and In play line stand out with the on-air dot on every surface
  return (
    <span
      role={tone === "live" || tone === "session" ? "status" : undefined}
      className={cn(statusLabelVariants({ tone, surface }), pulse && "gap-tight", className)}
      {...props}
    >
      {pulse ? <PulseDot /> : null}
      {typeof label === "string" ? <span className="min-w-0 truncate">{label}</span> : label}
    </span>
  );
}
