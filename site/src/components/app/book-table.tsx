import { useId, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { odds } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BookBadge } from "./book-badge";

type Priced = { source: string; over: number | null; under: number | null };
export type SubLine = { at: string; line: number; over?: number | null; under?: number | null; score?: string | null; outcome: string; state: string };
const clock = (at: string) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The books that are not already shown up front (`shown`: their sources) for one line: a "+N books" toggle that opens a table of each one's over and under price. */
export function BookTable({ books, shown, className }: { books: Priced[]; shown: (string | undefined)[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rest = books.filter((b) => !shown.includes(b.source));
  if (!rest.length) return null;
  return (
    <div className={cn("flex flex-col gap-hair text-footnote tabular-nums text-muted-foreground", className)}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}
        className="inline-flex w-fit items-center gap-hair rounded-full font-label text-foreground/70 hover:bg-hairline">
        {open ? "Hide" : `+${rest.length} book${rest.length > 1 ? "s" : ""}`}<ChevronDownIcon className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <table id={id} className="w-full max-w-sm text-left">
          <thead><tr className="label-cap text-footnote"><th className="py-hair font-label">Book</th><th className="py-hair font-label">Over</th><th className="py-hair font-label">Under</th></tr></thead>
          <tbody>{rest.map((b) => <tr key={b.source}><td className="py-hair"><BookBadge source={b.source} /></td><td>{odds(b.over)}</td><td>{odds(b.under)}</td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
}

/** Every line an in-play market moved through, oldest (the opening line) first: when, the score then, the price and how that number came out. A toggle like `BookTable`; nothing for a line that never moved. */
export function SubLines({ lines, className }: { lines?: SubLine[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!lines || lines.length < 2) return null;
  return (
    <div className={cn("flex flex-col gap-hair text-footnote tabular-nums text-muted-foreground", className)} onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}
        className="inline-flex w-fit items-center gap-hair rounded-full font-label text-foreground/70 hover:bg-hairline">
        {open ? "Hide" : `${lines.length} lines`}<ChevronDownIcon className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <table id={id} className="w-full max-w-md text-left">
          <thead><tr className="label-cap text-footnote">{["Time", "Score", "Line", "Over", "Under", "Result"].map((h) => <th key={h} className="py-hair pr-tight font-label">{h}</th>)}</tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={l.at}>
              <td className="py-hair pr-tight">{clock(l.at)}</td>
              <td className="pr-tight">{l.score || "–"}</td>
              <td className="pr-tight font-emphasis text-foreground">{l.line}</td>
              <td className="pr-tight">{odds(l.over ?? null)}</td>
              <td className="pr-tight">{odds(l.under ?? null)}</td>
              <td className={cn(l.state === "graded" && "font-label text-foreground")}>{l.state === "open" ? "–" : l.outcome}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
