import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FilterButton } from "./chip";
import { ChipRow, FilterBar } from "./filter-bar";

const src = join(__dirname, "..", "..");
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(n) && !/\.test\./.test(n) ? [p] : []; });
const using = (re: RegExp) => [...files(join(src, "pages")), ...files(join(src, "components", "app"))].filter((f) => re.test(readFileSync(f, "utf8"))).map((f) => f.split("/").pop()).sort();

describe("FilterBar", () => {
  it("shows the chips, the button and each applied filter, and clears them", async () => {
    const remove = vi.fn(), clear = vi.fn();
    render(<FilterBar active={[{ key: "g", label: "Gender", value: "Men", onRemove: remove }]} onClear={clear}><ChipRow end={<FilterButton count={1} onClick={() => undefined} />}>chips</ChipRow></FilterBar>);
    expect(screen.getByText("chips")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters, 1 active" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove Gender filter" }));
    await userEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(remove).toHaveBeenCalledOnce();
    expect(clear).toHaveBeenCalledOnce();
  });

  it("has no applied-filter row when nothing is applied", () => {
    render(<FilterBar active={[]} onClear={() => undefined}><ChipRow>chips</ChipRow></FilterBar>);
    expect(screen.queryByLabelText("Active filters")).not.toBeInTheDocument();
  });

  // Fixtures.tsx: the match page's tab bar also carries the pinned score strip.
  it("is the only place that lays out a filter row", () => {
    expect(using(/<StickyFilterBand/)).toEqual(["DesignSystem.tsx", "Fixtures.tsx", "filter-bar.tsx"]);
    expect(using(/aria-label="Active filters"/)).toEqual(["filter-bar.tsx"]);
    expect(using(/<PillGroup chips[^>]*flex-1/)).toEqual([]);
  });
});
