import { cn } from "@/lib/utils";
import { Grow } from "./motion-bits";
import { TABLE_BLEED, TABLE_HEAD } from "./page";

/*
 * Bars for comparing like with like. A bar is only ever measured against its own row (one measure) or its own unit (runs),
 * and the fills are shades of the page's ink: size says more or less, colour never says good or bad.
 */
const SHADES = ["bg-foreground/85", "bg-foreground/55", "bg-foreground/30"];
/** Ordered parts (powerplay, middle, death): the brand hue from light to full. */
const STEPS = ["bg-primary/35", "bg-primary/65", "bg-primary"];

const size = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };

/** `stack`: under its figure on a phone, where a flex-1 track in a column would collapse to nothing. */
function Bar({ value, max, shade, end, stack }: { value: number; max: number; shade: string; end?: boolean; stack?: boolean }) {
  return (
    <span aria-hidden className={cn("flex h-2 min-w-0 flex-1", end && "justify-end", stack && "max-sm:w-full max-sm:flex-none")}>
      <Grow to={max ? (value / max) * 100 : 0} className={cn("h-full rounded-sm", shade)} />
    </span>
  );
}

/**
 * One measure per row, one column per thing compared. `rows` are `[measure, value, value, …]` as text; "-" draws no bar.
 * Two columns face each other with the measure between them; three or more stand side by side after it.
 */
export function CompareBars({ columns, rows }: { columns: string[]; rows: string[][] }) {
  const [measure, ...names] = columns;
  const facing = names.length === 2;
  const head = cn(TABLE_HEAD, "px-tight py-tight");
  const cell = (r: string[], i: number) => {
    const max = Math.max(...r.slice(1).map(size));
    const end = facing && i === 0;
    return (
      <td key={names[i]} className="px-tight py-snug align-middle">
        <span className={cn("flex items-center gap-snug", end && "flex-row-reverse", !facing && "max-sm:flex-col max-sm:items-stretch max-sm:gap-hair")}>
          <span className={cn("num-cond shrink-0 text-callout font-label", facing ? "min-w-12" : "min-w-10", end ? "text-left" : facing ? "text-right" : "text-left")}>{r[i + 1]}</span>
          <Bar value={size(r[i + 1])} max={max} shade={SHADES[i % SHADES.length]} end={end} stack={!facing} />
        </span>
      </td>
    );
  };
  const label = (r: string[]) => <th scope="row" className={cn("px-snug py-snug text-footnote font-label text-muted-foreground", facing ? "text-center" : "text-left")}>{r[0]}</th>;
  return (
    <div className={TABLE_BLEED}>
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            {facing ? (
              <>
                <th scope="col" className={cn(head, "text-right")}>{names[0]}</th>
                <th scope="col" className={cn(head, "w-28 text-center sm:w-36")}>{measure}</th>
                <th scope="col" className={cn(head, "text-left")}>{names[1]}</th>
              </>
            ) : (
              <>
                <th scope="col" className={cn(head, "w-28 px-snug text-left sm:w-40")}>{measure}</th>
                {names.map((c) => <th key={c} scope="col" className={cn(head, "text-left")}>{c}</th>)}
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-t border-hairline">
              {facing ? <>{cell(r, 0)}{label(r)}{cell(r, 1)}</> : <>{label(r)}{names.map((_, i) => cell(r, i))}</>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One bar per row split into its parts (an innings by phase), each row's total at its end. All rows share one scale. */
export function StackedBars({ title, series, rows }: {
  title: string;
  series: string[];
  rows: { label: string; note?: string; values: (number | null)[] }[];
}) {
  if (!rows.length) return null;
  const totals = rows.map((r) => (r.values.every((v) => v == null) ? null : r.values.reduce<number>((n, v) => n + (v ?? 0), 0)));
  const max = Math.max(1, ...totals.map((t) => t ?? 0));
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={title}>
      <ul className="flex flex-wrap gap-snug" aria-label="Key">
        {series.map((s, i) => (
          <li key={s} className="flex items-center gap-tight text-footnote text-muted-foreground"><span aria-hidden className={cn("size-2.5 rounded-sm", SHADES[i])} />{s}</li>
        ))}
      </ul>
      <ul className={cn(TABLE_BLEED, "divide-y divide-hairline")}>
        {rows.map((r, ri) => (
          <li key={`${r.label}-${ri}`} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.5rem] items-center gap-snug px-snug py-snug">
            <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-tight">
              <span className="truncate text-callout font-label">{r.label}</span>
              {r.note ? <span className="shrink-0 text-footnote text-muted-foreground">{r.note}</span> : null}
            </span>
            <span className="flex h-5 min-w-0 gap-px">
              {r.values.map((v, i) => (v ? (
                <span key={series[i]} title={`${series[i]} ${v}`} className={cn("grid h-full place-items-center overflow-hidden rounded-sm text-caption font-label tabular-nums", SHADES[i], i < 2 ? "text-background" : "text-foreground")} style={{ width: `${(v / max) * 100}%` }}>
                  {v / max >= 0.12 ? v : ""}
                </span>
              ) : null))}
              <span className="sr-only">{r.values.map((v, i) => `${series[i]} ${v ?? "did not bat"}`).join(", ")}</span>
            </span>
            <b className="num-cond text-right text-body font-emphasis">{totals[ri] ?? "–"}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One column per innings, split into its parts from the bottom up, oldest on the left; all on one scale. */
export function StackedColumns({ title, series, rows }: {
  title: string;
  series: string[];
  rows: { label: string; note?: string; values: (number | null)[] }[];
}) {
  if (!rows.length) return null;
  const totals = rows.map((r) => (r.values.every((v) => v == null) ? null : r.values.reduce<number>((n, v) => n + (v ?? 0), 0)));
  const max = Math.max(1, ...totals.map((t) => t ?? 0));
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={title}>
      <ul className="flex flex-wrap gap-snug" aria-label="Key">
        {series.map((s, i) => (
          <li key={s} className="flex items-center gap-tight text-footnote text-muted-foreground"><span aria-hidden className={cn("size-2.5 rounded-full", STEPS[i])} />{s}</li>
        ))}
      </ul>
      <ul className="flex items-end gap-tight">
        {rows.map((r, ri) => (
          <li key={`${r.label}-${ri}`} className="flex min-w-0 flex-1 flex-col items-center gap-tight">
            <b className="num-cond text-footnote font-emphasis">{totals[ri] ?? "–"}</b>
            <span className="flex h-40 w-full max-w-9 flex-col justify-end">
              <Grow axis="height" order={ri} to={((totals[ri] ?? 0) / max) * 100} className="flex w-full flex-col-reverse gap-px overflow-hidden rounded-t-md">
                {r.values.map((v, i) => (v ? <span key={series[i]} title={`${series[i]} ${v}`} className={cn("block w-full", STEPS[i])} style={{ flexGrow: v }} /> : null))}
              </Grow>
            </span>
            <span className="w-full truncate text-center text-caption text-muted-foreground">{r.label}</span>
            {r.note ? <span className="text-caption text-muted-foreground">{r.note}</span> : null}
            <span className="sr-only">{r.values.map((v, i) => `${series[i]} ${v ?? "did not bat"}`).join(", ")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
