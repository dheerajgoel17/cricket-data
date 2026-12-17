import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusLabel } from "./status-label";
import { InPlayBadge } from "./live-spot";

const root = (el: HTMLElement) => el.closest(".label-cap") as HTMLElement; // the mark itself (its text sits in an inner truncating span)

describe("StatusLabel: the one status-mark recipe", () => {
  it("has default copy for live, in-play and void", () => {
    const { rerender } = render(<StatusLabel tone="live" surface="soft" />);
    expect(screen.getByText("Live")).toBeInTheDocument();
    rerender(<StatusLabel tone="inPlay" surface="soft" />);
    expect(screen.getByText("In play line")).toBeInTheDocument();
    rerender(<StatusLabel tone="void" surface="outline" />);
    expect(screen.getByText("VOID")).toBeInTheDocument();
  });

  it("row marks are coloured text with no background or border container", () => {
    render(<><StatusLabel tone="void" surface="outline" /><StatusLabel tone="muted" surface="outline">Not in XI</StatusLabel><StatusLabel tone="hit" surface="soft">Won</StatusLabel><StatusLabel tone="miss" surface="soft">Lost</StatusLabel><StatusLabel tone="pending" surface="soft">Open</StatusLabel></>);
    expect(root(screen.getByText("VOID")).className).toContain("text-muted-foreground");
    expect(root(screen.getByText("Not in XI")).className).toContain("text-muted-foreground");
    expect(root(screen.getByText("Won")).className).toContain("text-primary");
    expect(root(screen.getByText("Lost")).className).toContain("text-miss");
    expect(root(screen.getByText("Open")).className).toContain("text-amber");
    for (const t of ["VOID", "Not in XI", "Won", "Lost", "Open"]) expect(root(screen.getByText(t)).className).not.toMatch(/\bbg-|\bborder\b|rounded|\bpx-/);
  });

  it("LIVE and In play line carry the on-air dot and no container (the scoreboard header follows the same rules)", () => {
    const { container } = render(<StatusLabel tone="live" surface="soft">LIVE</StatusLabel>);
    const mark = screen.getByText("LIVE").closest(".label-cap") as HTMLElement;
    expect(mark.className).toContain("text-miss");
    expect(mark.className).not.toMatch(/\bbg-|\bborder\b|rounded|\bpx-/);
    expect(container.querySelector(".animate-ping")).not.toBeNull();
    // The ring follows the mark's ink: red on dark cards, and the selected pill's foreground ink on a green chip.
    expect(container.querySelector(".animate-ping")?.className).toContain("bg-current");
  });

  it("truncates a long label instead of overflowing its slot", () => {
    render(<StatusLabel tone="void" surface="outline" title="long">VOID: in XI, did not bat/bowl</StatusLabel>);
    const mark = screen.getByTitle("long");
    expect(mark.className).toContain("max-w-full");
    expect(screen.getByText("VOID: in XI, did not bat/bowl").className).toContain("truncate");
  });

  it("InPlayBadge is the inPlay soft mark, not a second recipe", () => {
    render(<InPlayBadge />);
    const el = root(screen.getByText("In play line"));
    expect(el.className).toContain("text-miss");
    expect(el.className).not.toMatch(/\bbg-/);
  });
});
