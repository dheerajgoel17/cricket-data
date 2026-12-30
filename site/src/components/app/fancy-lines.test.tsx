import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { FancyLines, OverviewRow } from "./fancy-lines";

vi.mock("@/lib/books", () => ({ bookLogo: () => undefined }));
vi.mock("./badges", () => ({ PlayerBadge: () => <span>pic</span>, PlayerPhoto: () => <span>face</span>, TeamFlag: () => null, TeamBadge: () => null }));

const row: any = {
  id: "t:team_total_runs:1",
  key: "team_total_runs",
  label: "BAN · Runs",
  innScope: "1st INN",
  inn: 1,
  team: "Bangladesh",
  line: 250.5,
  overLine: 250.5,
  underLine: 250.5,
  over: 1.9,
  under: 1.8,
  overBook: "bet365",
  underBook: "bet365",
  edge: 0.04,
  side: "over",
  hits: 6,
  played: 10,
  books: [{ source: "bet365" }],
  live: false,
  last: [{ v: 280, s: "hit" }, { v: 200, s: "miss" }],
  max: 400,
  at: { n: 5, over: 2, under: 3, side: "under" },
};

describe("FancyLines", () => {
  it("density=auto mounts compact list and dense table", () => {
    const { container } = render(
      <MemoryRouter>
        <FancyLines rows={[row]} density="auto" onOpen={() => {}} />
      </MemoryRouter>,
    );
    expect(container.querySelector(".lg\\:hidden")).toBeTruthy();
    expect(container.querySelector(".hidden.lg\\:block")).toBeTruthy();
    expect(screen.getAllByText("BAN · Runs").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("1st INN").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Lines")).toBeInTheDocument();
    expect(screen.getByText("+4 edge")).toBeInTheDocument();
  });

  it("CardGrid cards: compact + bleed=false (no page-edge pull, no dense table)", () => {
    const { container } = render(
      <MemoryRouter>
        <FancyLines rows={[row]} density="compact" bleed={false} onOpen={() => {}} />
      </MemoryRouter>,
    );
    expect(container.querySelector(".-mx-gutter")).toBeNull();
    expect(screen.queryByText("Lines")).toBeNull();
    expect(screen.getByText("BAN · Runs")).toBeInTheDocument();
    expect(screen.getByText("1st INN")).toBeInTheDocument();
  });

  it("phone full-bleed section: bleed=false inset=false keeps row gutter (hairline meets edge on the parent)", () => {
    const { container } = render(
      <MemoryRouter>
        <FancyLines rows={[row]} density="compact" bleed={false} inset={false} onOpen={() => {}} />
      </MemoryRouter>,
    );
    expect(container.querySelector(".-mx-gutter")).toBeNull();
    const btn = screen.getByRole("button", { name: /Open BAN/ });
    expect(btn.className).toMatch(/px-gutter/);
    expect(btn.className).not.toMatch(/px-0/);
  });

  it("dense table shows scan meta, Over/Under, hit rate, ground note and model edge", () => {
    render(
      <MemoryRouter>
        <FancyLines rows={[row]} density="dense" onOpen={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Over / under")).toBeInTheDocument();
    expect(screen.getByText("Hit rate")).toBeInTheDocument();
    expect(screen.queryByText(/^Over 250\.5$/)).toBeNull();
    expect(screen.getByText("250.5")).toBeInTheDocument();
    expect(screen.getByText("1st INN")).toBeInTheDocument();
    expect(screen.getAllByText("1.90").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/60%/)).toBeInTheDocument();
    expect(screen.getByText(/Ground · Under/)).toBeInTheDocument();
    expect(screen.getByText("+4.0")).toBeInTheDocument();
  });

  it("compact and dense keep Hit/Miss stamp; dense skips Cleared so-far copy", () => {
    const settled = { ...row, standing: { v: 280, state: "final" as const, verdict: "cleared" as const } };
    const { rerender } = render(
      <MemoryRouter>
        <FancyLines rows={[settled]} density="compact" onOpen={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("img", { name: "Hit" })).toBeInTheDocument();
    expect(screen.getByText("+4 edge")).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <FancyLines rows={[settled]} density="dense" onOpen={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("img", { name: "Hit" })).toBeInTheDocument();
    expect(screen.queryByText(/so far|Cleared|Missed/)).toBeNull();
  });
});

describe("OverviewRow wrapper", () => {
  it("still renders compact scan chrome", () => {
    render(<MemoryRouter><OverviewRow r={row} onOpen={() => undefined} /></MemoryRouter>);
    expect(screen.getByText("BAN · Runs")).toBeInTheDocument();
    expect(screen.getByText("1st INN")).toBeInTheDocument();
    expect(screen.getByText("+4 edge")).toBeInTheDocument();
  });

  it("shows no lean side when the edge is not positive", () => {
    render(<MemoryRouter><FancyLines rows={[{ ...row, edge: -0.04, side: "under" }]} density="compact" onOpen={() => undefined} /></MemoryRouter>);
    expect(screen.getAllByText("No edge").length).toBeGreaterThan(0);
    expect(screen.queryByText("U")).toBeNull();
    expect(screen.queryByText("O")).toBeNull();
  });

  it("marks Hit or Miss only on a row that shows its side", () => {
    const settled = { state: "final", verdict: "cleared" } as any;
    const shown = render(<MemoryRouter><FancyLines rows={[{ ...row, edge: 0.1, side: "over" }]} density="compact" standingOf={() => settled} onOpen={() => undefined} /></MemoryRouter>);
    expect(screen.getAllByRole("img", { name: "Hit" }).length).toBeGreaterThan(0);
    shown.unmount();
    render(<MemoryRouter><FancyLines rows={[{ ...row, edge: -0.04, side: "over" }]} density="compact" standingOf={() => settled} onOpen={() => undefined} /></MemoryRouter>);
    expect(screen.queryByRole("img", { name: "Hit" })).toBeNull();
  });

  it("Home OverviewRow + fixture FancyLines: In play line, never per-row Live", () => {
    const live = { ...row, live: true, opened: 240.5 };
    // Home: interleaved OverviewRow; fixture Match Fancy: FancyLines.
    render(
      <MemoryRouter>
        <OverviewRow r={live} onOpen={() => undefined} />
        <FancyLines rows={[live]} density="dense" onOpen={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("In play line").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("Live")).toBeNull();
  });
});

describe("toss rows", () => {
  const toss: any = {
    id: "toss_winner:Australia", key: "toss_winner", scope: -1, inn: 0, label: "Toss winner", team: "Australia", kind: "toss", static: true, line: null, side: "over",
    over: 1.95, under: null, overBook: null, default: true, edge: null, last: [], form: ["W", "L", "W", "W", "L", "W"], hits: 4, played: 6,
    vsOpp: { n: 5, won: 3, opp: "England" }, atGround: { n: 3, won: 2 },
  };

  it("draws the W / L form instead of bars, the opponent and ground records, no edge, and opens nothing", () => {
    const onOpen = vi.fn();
    const { container } = render(
      <MemoryRouter>
        <FancyLines rows={[toss]} density="compact" onOpen={onOpen} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Toss winner")).toBeTruthy();
    expect(screen.getByText("vs England 3 of 5 · At ground 2 of 3")).toBeTruthy();
    expect(screen.getByText("Default price")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Recent results, oldest first: Lost, Won, Won, Lost, Won/ })).toBeTruthy(); // the last five of six
    expect(container.textContent).not.toMatch(/edge/i);
    expect(container.querySelector("button")).toBeNull();
  });

  it("the dense table shows all the tosses, the toss wins as the hit rate, and an empty edge cell", () => {
    render(
      <MemoryRouter>
        <FancyLines rows={[toss]} density="dense" onOpen={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("img", { name: /Recent results, oldest first: Won, Lost, Won, Won, Lost, Won/ })).toBeTruthy();
    expect(screen.getByText("67%")).toBeTruthy();
    expect(screen.getByText("Ground · 2 of 3")).toBeTruthy();
  });
});

describe("toss rows: cut-off text", () => {
  it("a clipped record line is wrapped in a tooltip trigger carrying the full text", () => {
    const toss: any = { id: "toss_winner:A", key: "toss_winner", scope: -1, inn: 0, label: "Toss winner", team: "Australia", kind: "toss", static: true, line: null, side: "over", over: 1.95, under: null, overBook: null, default: true, edge: null, last: [], form: ["W"], hits: 1, played: 1, vsOpp: { n: 5, won: 3, opp: "England" }, atGround: null };
    const { container } = render(<MemoryRouter><FancyLines rows={[toss]} density="compact" onOpen={() => {}} /></MemoryRouter>);
    const line = screen.getByText("vs England 3 of 5");
    expect(line.getAttribute("data-slot")).toBe("tooltip-trigger");
    expect(line.className).toContain("truncate");
    expect(container.querySelector("button")).toBeNull();
  });
});

describe("live markets share the one table", () => {
  it("lists a bare live row and a scored row under one column header, the bare row without score cells", () => {
    const bare: any = { id: "live:0:x", label: "AND · Over 2 · Odd / Even", team: "Bangladesh", live: true, pick: true, bare: true, static: true, sub: "Odd 1.83 · Even 1.83", line: 0, over: null, under: null, edge: null, last: [] };
    render(<MemoryRouter><FancyLines rows={[bare, row]} density="dense" onOpen={() => {}} subOf={(r) => r.sub} /></MemoryRouter>);
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(screen.getAllByText("Lines")).toHaveLength(1);
    expect(screen.getByText("Odd 1.83 · Even 1.83")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3); // header + the two rows
    expect(screen.queryAllByText("–")).toHaveLength(0);
  });
});

describe("FancyLines: what a row claims", () => {
  const rows = [
    { ...row, id: "pick", label: "Sixes", edge: 0.2 },
    { ...row, id: "alt", label: "If bats first · Sixes", edge: 0.1, alt: true },
    { ...row, id: "thin", label: "Fours", edge: null, played: 4 },
  ];
  it("folds rows with no side, and names why each has none once opened", () => {
    render(<MemoryRouter><FancyLines rows={rows} density="compact" onOpen={() => {}} /></MemoryRouter>);
    expect(screen.getByText("Sixes")).toBeInTheDocument();
    expect(screen.queryByText("Fours")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "2 more lines" }));
    expect(screen.getByText("Other line")).toBeInTheDocument();
    expect(screen.getByText("Limited data")).toBeInTheDocument();
    expect(screen.queryByText("No edge")).toBeNull();
    expect(screen.getByRole("button", { name: "Show fewer" })).toBeInTheDocument();
  });
});
