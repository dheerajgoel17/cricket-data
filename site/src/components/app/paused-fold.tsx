import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Rows no book is offering, folded under the open ones: the count, and the rows on request. Nothing when there are none. */
export function PausedFold({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!count) return null;
  return (
    <div className="flex flex-col gap-snug">
      <Button variant="secondary" className="h-control self-center rounded-full px-inset text-callout" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide" : "Show"} {count} paused {count === 1 ? "line" : "lines"}
      </Button>
      {open ? children : null}
    </div>
  );
}
