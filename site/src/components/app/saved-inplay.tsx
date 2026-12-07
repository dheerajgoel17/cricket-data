/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { liveRows, savedRows } from "@cricket/engine/inplay-lines.js";
import { Button } from "@/components/ui/button";
import { loadSavedInplay } from "@/lib/feeds";
import { SubLines } from "./book-table";
import { CompactFancyItem } from "./fancy-lines";

const SHOWN = 20;

export function useSavedInplay(id: string | undefined) {
  return useQuery({ queryKey: ["saved-inplay", id], enabled: !!id, queryFn: () => loadSavedInplay(id!), staleTime: 10 * 60e3 }).data ?? null;
}

/** A saved in-play row as a fancy scan row: no model edge or history, the file's verdict where the bars would be. */
export function savedItem(r: any) {
  return { label: r.label, team: r.team, pick: true, line: r.line ?? 0, edge: null, last: [], outcome: { text: r.outcome, tone: r.state === "graded" ? "hit" : r.state === "void" ? "void" : "muted" } };
}

/** The match's kept in-play lines and how each came out. Nothing while the file has none. */
export function SavedInplay({ doc, sides, book }: { doc: any; sides: string[]; book?: any }) {
  const [all, setAll] = useState(false);
  const rows: any[] = savedRows(doc, sides, "fancy");
  // `book` is the book doc the tables read: while the match has live lines those are the list
  if (!rows.length || (book && liveRows(book, { a: sides[0], b: sides[1] }).length)) return null;
  return (
    <section aria-label="In-play results" className="flex min-w-0 flex-col gap-snug">
      <h2 className="label-cap text-footnote font-label text-muted-foreground">In-play results</h2>
      <ul className="-mx-gutter">
        {(all ? rows : rows.slice(0, SHOWN)).map((r) => (
          <li key={r.key} className="border-t border-hairline first:border-t-0">
            <CompactFancyItem r={savedItem(r)} sub={r.sub} />
            <SubLines lines={r.subLines} className="px-gutter pb-snug" />
          </li>
        ))}
      </ul>
      {rows.length > SHOWN ? <Button variant="secondary" className="w-fit rounded-full" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</Button> : null}
    </section>
  );
}
