import { cn } from "@/lib/utils";
import { rateClass, type HeatRow } from "@/lib/heat";
import { TABLE_HEAD } from "./page";

/**
 * Two-dimensional heat: row labels × column headers, each cell `{text, p}` coloured with `rateClass`
 * (the RateHeatStrip recipe). Tokens only — no unnamed variants.
 */
export function HeatGrid({ title, cols, rows, caption }: {
  title: string;
  cols: string[];
  rows: HeatRow[];
  caption?: string;
}) {
  if (!rows.length) return null;
  return (
    <div className="flex min-w-0 flex-col gap-snug" aria-label={title}>
      <div className="-mx-gutter overflow-x-auto border-y border-hairline lg:mx-0">
        <table className="w-full min-w-0 border-collapse text-callout">
          <thead>
            <tr>
              <th className={cn(TABLE_HEAD, "px-gutter py-tight text-left lg:px-snug")} scope="col"> </th>
              {cols.map((c) => (
                <th key={c} className={cn(TABLE_HEAD, "px-tight py-tight text-center")} scope="col">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={`${r.label}-${ri}`} className="border-t border-hairline">
                <th className="max-w-28 truncate px-gutter py-tight text-left text-callout font-label lg:px-snug" scope="row">{r.label}</th>
                {r.cells.map((cell, i) => (
                  <td key={cols[i] || i} className="px-tight py-tight">
                    <span
                      title={`${r.label} ${cols[i] || ""} ${cell.text}`}
                      className={cn("grid h-10 min-w-12 place-items-center rounded-md font-condensed text-caption font-label tabular-nums", rateClass(cell.p))}
                    >
                      {cell.text}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption ? <p className="text-footnote text-muted-foreground">{caption}</p> : null}
    </div>
  );
}
