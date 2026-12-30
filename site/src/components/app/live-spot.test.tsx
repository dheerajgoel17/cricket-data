import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { Store } from "@cricket/engine/store.js";
import { BatterSpot, InPlayBadge, LiveBadge, LiveOpened, LiveTrack, TeamSpot } from "./live-spot";
import { LiveMarketRow } from "./live-markets";

// Alpha (team 0) bats first at a steady c an over: 3 innings at 9 (54 after 6 overs, 180), 4 at 10 (60, 200), 2 at 11 (66, 220), 2 at 7 (42, 140), 1 at 13 (78, 260).
const PACES = [9, 9, 9, 10, 10, 10, 10, 11, 11, 7, 7, 13];
const steady = (c: number) => Array.from({ length: 20 }, (_, i) => c * (i + 1));
const store = (() => {
  const M = { id: PACES.map((_, m) => `m${m}`), f: PACES.map(() => 0), q: PACES.map(() => 1), g: PACES.map(() => 0), d: PACES.map((_, m) => `2026-01-${String(m + 1).padStart(2, "0")}`),
    i: PACES.map(() => 1), e: PACES.map(() => 0), v: PACES.map(() => 0), a: PACES.map(() => 0), b: PACES.map(() => 1), fi: PACES.map(() => 0), pv: PACES.map(() => 0),
    inn: PACES.map((c) => [[0, 20 * c, 6, 120], [1, 100, 5, 120]]), ov: PACES.map((c) => [steady(c), steady(8)]), h: PACES.map(() => -1) };
  const index = { players: { nm: ["Opener"], id: ["pid1"] }, teams: [{ n: "Alpha", g: 0 }, { n: "Beta", g: 0 }], venues: ["Ground, City"], events: [], hosts: [], nshard: 1 };
  const s = new Store({}, index, M, async () => { throw new Error("no shards"); });
  s.n = PACES.length;
  // Opener's own innings: runs after 20 balls then the final score: 30 -> 55, 28 -> 62, 33 -> 41
  (s as any).playerProgression = async () => [[30, 55], [28, 62], [33, 41]].map(([at20, fin], m) => ({ m, i: 1, b: 40, r: fin, x: [Math.round(at20 / 2), at20, Math.round((at20 + fin) / 2), null, null, null, null] }));
  return s;
})();
let match: any = null;
vi.mock("@/lib/data", () => ({ useData: () => ({ store }), loadJson: async () => ({ "T20|0|3|6|3": { over: 7, under: 4, push: 1 } }) }));
vi.mock("@/hooks/useLive", () => ({ useLiveMatch: () => ({ match }) }));

const live = (o = {}) => ({ status: "live", teams: [{ name: "Alpha" }, { name: "Beta" }], innings: [{ n: 1, team: "Alpha", runs: 60, wkts: 1, overs: 6 }], ...o });
const fx = { a: "Alpha", b: "Beta", fmt: "T20", gender: "male" };
const sides: [string, number][] = [["Alpha", 0], ["Beta", 1]];
const wrap = (ui: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>;
const row = (o = {}) => ({ live: true, key: "team_total_runs", team: "Alpha", inn: 1, line: 190.5, ...o });

describe("TeamSpot", () => {
  it("counts the past innings in the same spot against the row's line: 60 after 6 overs, 6 of the 9 within 54-66 went over 190.5", () => {
    match = live();
    render(<TeamSpot r={row()} fx={fx} teams={sides} />);
    expect(screen.getByText("6 over · 3 under")).toBeInTheDocument();
    expect(screen.getByText(/Similar team innings:/)).toHaveAttribute("title", "60/1 after 6.0 ov, 54–66 runs in 9 past T20 innings · median finish 200"); // the nine finished 180 x3, 200 x4, 220 x2: the detail is in the title, not on the row
    expect(screen.queryByText(/small sample/)).not.toBeInTheDocument();
  });

  it("shows nothing for a row that is not live, not the side batting, or not this innings, nor when no innings was in that spot", () => {
    match = live();
    for (const r of [row({ live: false }), row({ team: "Beta" }), row({ inn: 2 }), row({ key: "match_runs" })]) {
      const { container, unmount } = render(<TeamSpot r={r} fx={fx} teams={sides} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
    match = live({ innings: [{ n: 1, team: "Alpha", runs: 150, wkts: 0, overs: 6 }] });
    const { container } = render(<TeamSpot r={row()} fx={fx} teams={sides} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("BatterSpot", () => {
  it("labels comparable live lines and shows results that finished exactly on the line", async () => {
    match = live({ players: [{ name: "Opener", team: "Alpha", runs: 30, balls: 20, out: false }] });
    render(wrap(<BatterSpot r={{ pid: "pid1", name: "Opener", team: "Alpha", opp: "Beta", fmt: "T20", gender: 0, stat: "runs", line: 49.5 }} />));
    expect(await screen.findByText("7 over · 4 under · 1 on the line")).toBeInTheDocument();
    expect(screen.getByText(/Similar in-play lines:/)).toBeInTheDocument();
  });

  it("counts the batter's own past innings in the same spot: 30 off 20, 3 innings in the band, 2 over 49.5 and 1 under", async () => {
    match = live({ players: [{ name: "Opener", team: "Alpha", runs: 30, balls: 20, out: false, strike: true }] });
    render(wrap(<BatterSpot r={{ pid: "pid1", name: "Opener", team: "Alpha", opp: "Beta", fmt: "T20", start: "2026-11-09T10:00:00Z", stat: "runs", line: 49.5 }} />));
    expect(await screen.findByText("2 over · 1 under")).toBeInTheDocument();
    expect(screen.getByText(/Batter’s own history:/)).toHaveAttribute("title", "30 off 20, 3 of his innings · median finish 55"); // 41, 55, 62
    expect(screen.getByText(/small sample/)).toBeInTheDocument(); // 3 < 6
  });

  it("shows nothing under a line that is not runs: the runs history says nothing about sixes, boundaries or balls faced", () => {
    match = live({ players: [{ name: "Opener", team: "Alpha", runs: 30, balls: 20, out: false, strike: true }] });
    for (const stat of ["sixes", "boundaries", "balls"]) {
      const { container, unmount } = render(wrap(<BatterSpot r={{ pid: "pid1", name: "Opener", team: "Alpha", opp: "Beta", fmt: "T20", stat, line: 0.5 }} />));
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("shows nothing before he has faced ten balls", () => {
    match = live({ players: [{ name: "Opener", team: "Alpha", runs: 8, balls: 6, out: false, strike: true }] });
    const { container } = render(wrap(<BatterSpot r={{ pid: "pid1", name: "Opener", team: "Alpha", opp: "Beta", fmt: "T20", stat: "runs", line: 49.5 }} />));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("LiveBadge, InPlayBadge and LiveOpened", () => {
  it("Live is match-level copy; In play line is a live-priced line; where the line stood is two words and a number, only when it has moved", () => {
    const { rerender } = render(<><LiveBadge /><InPlayBadge /></>);
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByText("In play line")).toBeInTheDocument();
    expect(screen.queryByText(/was/)).not.toBeInTheDocument();
    rerender(<LiveOpened opened={25.5} line={33.5} />);
    expect(screen.getByText("was 25.5")).toBeInTheDocument();
    rerender(<LiveOpened opened={33.5} line={33.5} />);
    expect(screen.queryByText(/was/)).not.toBeInTheDocument();
    rerender(<LiveOpened />);
    expect(screen.queryByText(/was/)).not.toBeInTheDocument();
  });
});

describe("live rows", () => {
  it("the tag, an over / under market with both prices and a pick with its outcomes", () => {
    render(<><InPlayBadge /><LiveMarketRow m={{ kind: "ou", market: "Runs at Fall of 3rd Wicket", line: 81.5, over: 1.9, under: 1.8, book: "BookK" }} /><LiveMarketRow m={{ kind: "pick", market: "To Score Most Runs", outcomes: [{ label: "A", price: 2.5 }, { label: "B", price: 3, sub: "Pakistan" }] }} /></>);
    // CompactFancyItem + In play line; no book logo; scored rows fill the hit rate, edge and L10 via scoreLiveOuRow at the Match Fancy call site
    expect(screen.getAllByText("In play line").length).toBe(3);
    expect(screen.getByText("Runs at fall of 3rd wicket")).toBeInTheDocument();
    expect(screen.getByText("81.5")).toBeInTheDocument();
    expect(screen.queryAllByText("Hit")).toHaveLength(2); // the same columns as a pre-match row, with dashes when nothing is scored
    expect(document.querySelector("[data-book]")).toBeNull();
    expect(screen.getByText("1.80")).toBeInTheDocument();
    expect(screen.getByText(/B \(Pakistan\)/)).toBeInTheDocument();
  });

  it("names the session as the title, the book's own market name under it, and the row opens that market", () => {
    const onOpen = vi.fn();
    render(<LiveMarketRow m={{ kind: "ou", market: "England Lions 6 Over Runs", line: 45.5, over: 1.83, under: 1.91, book: "bet365" }} sides={["South Africa A", "England A"]} teams={[["South Africa A", 1], ["England A", 0]]} onOpen={onOpen} />);
    expect(screen.getByText(/· 6 overs$/)).toBeInTheDocument();
    expect(screen.queryByText(/England Lions 6 Over Runs/)).not.toBeInTheDocument(); // laid out as a pre-match row: no book line
    screen.getByRole("button", { name: /Open .*6 overs$/ }).click();
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: "overs_6", scope: 0, line: 45.5, team: "England A" }));
  });

  it("uses a scored row (Edge + L10) when Match Fancy passes scoreLiveOuRow", () => {
    const scored = {
      label: "BAN · 50 overs", live: true, line: 181.5, over: 1.83, under: 1.83, side: "over",
      edge: 0.12, last: [{ v: 190, s: "hit" }, { v: 160, s: "miss" }],
    };
    render(<LiveMarketRow m={{ kind: "ou", market: "Runs in First 50 Overs", line: 181.5, over: 1.83, under: 1.83 }} scored={scored} />);
    expect(screen.getByText("BAN · 50 overs")).toBeInTheDocument();
    expect(screen.getByText("In play line")).toBeInTheDocument();
    expect(screen.getByText("+12 edge")).toBeInTheDocument();
    expect(document.querySelector("[data-book]")).toBeNull();
  });
});

describe("LiveTrack", () => {
  const bar = (c: HTMLElement) => c.querySelector('[role="img"]') as HTMLElement;
  it("fills to the score against the line, with a notch where the line stood before the match", () => {
    const { container } = render(<LiveTrack value={57} line={95.5} was={31.5} />);
    expect(bar(container)).toHaveAttribute("aria-label", "57 of 95.5, was 31.5");
    expect((bar(container).firstElementChild as HTMLElement).style.width).toBe("59.7%");
    expect((container.querySelector('[data-notch="was"]') as HTMLElement).style.left).toBe("33%");
    expect(bar(container).firstElementChild).toHaveClass("bg-primary"); // 57 is past the 31.5 it opened at: green though the live 95.5 is still to come
  });

  it("is neutral while the score is short of both lines, and red once it is a miss", () => {
    const { container, rerender } = render(<LiveTrack value={20} line={95.5} was={31.5} />);
    expect(bar(container).firstElementChild).toHaveClass("bg-foreground/70");
    rerender(<LiveTrack value={20} line={95.5} verdict="missed" />);
    expect(bar(container).firstElementChild).toHaveClass("bg-miss");
  });

  it("has no notch when the line stood higher or has not moved, and runs on past the line once it is cleared", () => {
    const { container, rerender } = render(<LiveTrack value={281} line={292.5} was={345.5} />);
    expect(container.querySelector('[data-notch="was"]')).toBeNull(); // was above the end of the bar
    rerender(<LiveTrack value={40} line={95.5} was={95.5} />);
    expect(container.querySelector('[data-notch="was"]')).toBeNull();
    rerender(<LiveTrack value={120} line={95.5} verdict="cleared" />);
    expect((bar(container).firstElementChild as HTMLElement).style.width).toBe("100%");
    expect(bar(container).firstElementChild).toHaveClass("bg-primary");
  });

  it("shows nothing without a score or a line", () => {
    for (const p of [{ value: null, line: 95.5 }, { value: 10, line: null }, { value: 10, line: 0 }]) {
      const { container, unmount } = render(<LiveTrack {...p} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});

it("does not show batter estimates for a surname/initial shared by two current batters", () => {
  match = live({ players: [
    { name: "Alex Smith", team: "Alpha", runs: 30, balls: 20, out: false, strike: true },
    { name: "Adam Smith", team: "Alpha", runs: 24, balls: 18, out: false },
  ] });
  const { container } = render(wrap(<BatterSpot r={{ pid: "pid1", name: "A Smith", team: "Alpha", opp: "Beta", fmt: "T20", stat: "runs", line: 49.5 }} />));
  expect(container).toBeEmptyDOMElement();
});
