import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarketPanel, MovementPanel, MoveChart, OddsGraph, OddsStrip } from "./market-panel";

Element.prototype.scrollTo = () => {}; // jsdom has none; the chip row scrolls its active chip into view

describe("market panel", () => {
  it("says what each line did in words for a screen reader, and stays empty without points", () => {
    render(<MoveChart label="Match odds movement" series={[{ id: "back", label: "Back", tone: "back", points: [{ t: 1, y: 1.48 }, { t: 2, y: 1.44 }] }]} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement: Back 1.48 to 1.44");
    const { container } = render(<MoveChart label="x" series={[{ id: "a", label: "A", tone: "back", points: [] }]} />);
    expect(container.innerHTML).toBe("");
  });
  it("shows the favourite's back and lay and the session and run line with their overs, as written", () => {
    render(<OddsStrip markets={{ fav: { abbr: "NAM" }, match: { back: 1.48, lay: 1.5, back_raw: "48", lay_raw: "50" }, session: { a: "52", b: "53" }, session_overs: "6", lambi: { a: "341", b: "343" }, lambi_overs: "50" }} />);
    expect(screen.getByText("NAM")).toBeTruthy();
    expect(screen.getByText("1.48")).toBeTruthy();
    expect(screen.getByText("1.50")).toBeTruthy();
    expect(screen.getByText("Session · 6 ov")).toBeTruthy();
    expect(screen.getByText("52")).toBeTruthy();
    expect(screen.getByText("53")).toBeTruthy();
    expect(screen.getByText("Run line · 50 ov")).toBeTruthy();
    expect(screen.getByText("341")).toBeTruthy();
    expect(screen.getByText("343")).toBeTruthy();
  });
  it("says Suspended when a session or run line is 0 / 0", () => {
    render(<OddsStrip markets={{ fav: { abbr: "SW" }, match: { back: 1.5, lay: 1.51 }, session: { a: "0", b: "0" }, session_overs: "15", lambi: { a: "0", b: "0" }, lambi_overs: "20" }} />);
    expect(screen.getAllByText("Suspended")).toHaveLength(2);
    expect(screen.getByText("Session · 15 ov")).toBeTruthy();
    expect(screen.getByText("Run line · 20 ov")).toBeTruthy();
  });
  it("is nothing without prices", () => {
    const { container } = render(<OddsStrip markets={null} />);
    expect(container.innerHTML).toBe("");
  });
  it("switches the match odds between each side and both: the other side's back is worked out from the lay", () => {
    const teams = [{ name: "Italy", abbr: "ITA" }, { name: "Namibia", abbr: "NAM" }];
    render(<OddsGraph teams={teams} fallback={["Italy", "Namibia"]} points={[{ t: 1, back: 1.48, lay: 1.5, fav: "ITA" }, { t: 2, back: 1.2, lay: 1.25, fav: "ITA" }]} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, ITA back: ITA 1.48 to 1.20");
    fireEvent.click(screen.getByRole("radio", { name: "NAM" }));
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, NAM back: NAM 3.00 to 5.00");
    fireEvent.click(screen.getByRole("radio", { name: "Both" }));
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, both sides back: ITA 1.48 to 1.20, NAM 3.00 to 5.00");
  });
  it("never works a second side out for a match that can be drawn: the current favourite alone", () => {
    const teams = [{ name: "Australia", abbr: "AUS" }, { name: "New Zealand", abbr: "NZ" }];
    render(<OddsGraph fmt="Test" teams={teams} fallback={["Australia", "New Zealand"]} points={[{ t: 1, back: 2.4, lay: 2.5, fav: "NZ" }, { t: 2, back: 1.8, lay: 1.82, fav: "AUS" }, { t: 3, back: 1.75, lay: 1.76, fav: "AUS" }]} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, AUS back: AUS 1.80 to 1.75");
    expect(screen.queryByRole("radio")).toBeNull();
  });
  it("shows recorded draw movement on a finished fixture without a current odds board", () => {
    const teams = [{ name: "Australia", abbr: "AUS" }, { name: "New Zealand", abbr: "NZ" }];
    const board = (back: number) => [{ id: "home", ...teams[0], back: 1.8, lay: 1.9 }, { id: "draw", name: "Draw", abbr: "DRAW", back, lay: back + .05 }, { id: "away", ...teams[1], back: 6, lay: 6.2 }];
    render(<OddsGraph fmt="Test" teams={[]} fallback={["Australia", "New Zealand"]}
      points={[{ t: 1, back: 1.8, lay: 1.9, fav: "Australia", match3: board(2.62) }, { t: 2, back: 1.8, lay: 1.9, fav: "Australia", match3: board(2.73) }]} />);
    fireEvent.click(screen.getByRole("radio", { name: "DRAW" }));
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, DRAW back: DRAW 2.62 to 2.73");
  });
  it("shows the latest as the big figure and the touched moment's price while pointing", () => {
    const { container } = render(<MoveChart title="NAM · back odds" label="x" series={[{ id: "b", label: "NAM", tone: "back", points: [{ t: 0, y: 1.5 }, { t: 100, y: 1.4 }] }]} />);
    const big = () => container.querySelector(".text-display") as HTMLElement;
    expect(big().textContent).toBe("1.40");
    const area = container.querySelector(".touch-pan-y") as HTMLElement;
    area.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 10, right: 100, bottom: 10, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerMove(area, { clientX: 20 });
    expect(big().textContent).toBe("1.50");
    fireEvent.pointerLeave(area);
    expect(big().textContent).toBe("1.40");
  });
});

function Tabbed() {
  const [open, setOpen] = useState(false);
  const fx = { a: "Indonesia", b: "Cambodia", start: "2026-12-11T06:35:00.000Z", fmt: "T20" };
  const m = { id: "B", status: "live", start: fx.start, fmt: "T20", teams: [{ name: "Indonesia", abbr: "INA" }, { name: "Cambodia", abbr: "CAM" }], markets: { fav: { name: "Indonesia" }, match: { back: 1.48, lay: 1.5 } } };
  return (<><MarketPanel fx={fx} match={m} /><button onClick={() => setOpen(!open)}>graph tab</button>{open ? <MovementPanel fx={fx} match={m} /> : null}</>);
}

describe("a closed movement graph makes no requests", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("reads once while closed, polls while open, and stops when closed again", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { asked.push(String(url)); return new Response(JSON.stringify({ match: [{ t: 1, back: 1.48, lay: 1.5, fav: "Indonesia" }], session: [], lambi: [] })); }));
    vi.useFakeTimers();
    const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    render(<QueryClientProvider client={new QueryClient()}><Tabbed /></QueryClientProvider>);
    await pass(120_000);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("id=B");
    fireEvent.click(screen.getByRole("button", { name: "graph tab" }));
    await pass(46_000);
    expect(asked.length).toBeGreaterThanOrEqual(4);
    fireEvent.click(screen.getByRole("button", { name: "graph tab" }));
    const closedAt = asked.length;
    await pass(120_000);
    expect(asked).toHaveLength(closedAt);
  });
});
