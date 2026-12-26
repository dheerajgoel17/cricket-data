import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { LiveBoard, ScorecardBody } from "./live-board";

Element.prototype.scrollTo = () => {}; // jsdom has none; segmented PillGroup scrolls the active tab into view

vi.mock("@/lib/data", () => ({ useData: () => ({ rz: { players: () => [] }, store: { P: { id: [], nm: [], tm: [] } } }) }));

const inn = { n: 1, team: "Pakistan", runs: 281, wkts: 5, overs: 67.2, extras: { total: 13 }, fow: [], yetToBat: [],
  batters: [
    { id: "a", name: "Azan Awais", runs: 30, balls: 50, fours: 7, sixes: 0, out: true, dismissal: "c Mendis b Rathnayake" },
    { id: "b", name: "Saud Shakeel", runs: 57, balls: 112, fours: 7, sixes: 0, out: false, dismissal: "not out" },
    { id: "c", name: "Babar Azam", runs: 50, balls: 58, fours: 7, sixes: 0, out: true, dismissal: "c Mendis b Madushanka" },
  ],
  bowlers: [
    { id: "d", name: "Asitha Fernando", overs: 15.2, maidens: 1, conceded: 64, wickets: 2, econ: 4.17 },
    { id: "e", name: "Milan Rathnayake", overs: 12, maidens: 0, conceded: 40, wickets: 1, econ: 3.33 },
  ] };
const match = { card: [inn], teams: [], players: [] };

describe("Fixture scorecard", () => {
  it("shows partnerships and the match facts, and the facts alone before there is a card", () => {
    const partnerships = [{ a: { name: "Azan Awais", runs: 18, balls: 18 }, b: { name: "Saud Shakeel", runs: 4, balls: 17 }, runs: 27, balls: 35 }];
    const info: [string, string][] = [["Toss", "Sri Lanka won the toss and chose to field"]];
    const { rerender } = render(<MemoryRouter><ScorecardBody match={{ ...match, card: [{ ...inn, partnerships }] }} info={info} /></MemoryRouter>);
    expect(screen.getByText("Partnerships")).toBeInTheDocument();
    expect(screen.getByText("27")).toBeInTheDocument();
    expect(screen.getByText("18 (18)")).toBeInTheDocument();
    expect(screen.getByText("Sri Lanka won the toss and chose to field")).toBeInTheDocument();
    rerender(<MemoryRouter><ScorecardBody match={{}} info={info} /></MemoryRouter>);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Toss")).toBeInTheDocument();
  });

  it("keeps batting and bowling on the full innings page", () => {
    render(<MemoryRouter><ScorecardBody match={match} /></MemoryRouter>);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(expect.arrayContaining(["Batter", "R", "B", "4s", "6s", "SR", "Bowler", "O", "M", "W", "Econ"]));
    expect(screen.getByText("Batting")).toBeInTheDocument();
    expect(screen.getByText("Bowling")).toBeInTheDocument();
    expect(screen.getByText("c Mendis b Rathnayake")).toBeInTheDocument();
    // one aligned row per batter: the number columns line up under their headers; the not-out batter is marked and 50+ is highlighted
    expect(screen.getByText("112")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Not out" })).toBeInTheDocument();
    expect(screen.getByText("57").className).toContain("text-primary");
    expect(screen.getByText("30").className).not.toContain("text-primary");
  });

  it("shows bowler + batters in the strip; full scorecard has no partnership / CRR strip", () => {
    const live = { ...match, teams: [{ name: "Pakistan", batting: true }], crr: 4.17, overs: [{ n: 1, balls: ["W", "0", "4"] }], players: [
      { name: "Saud Shakeel", team: "Pakistan", runs: 57, balls: 112, strike: true },
      { name: "Ghori", team: "Pakistan", runs: 7, balls: 10 },
      { name: "Asitha Fernando", team: "Sri Lanka", wickets: 2, conceded: 64, ballsBowled: 92, current: true },
    ] };
    render(<MemoryRouter><LiveBoard match={live} /><ScorecardBody match={live} /></MemoryRouter>);
    expect(screen.getAllByText("S Shakeel").length).toBeGreaterThan(0);
    const faces = [...screen.getByRole("region", { name: "Live scoreboard" }).querySelectorAll('[data-slot="avatar"]')];
    expect(faces).toHaveLength(3);
    for (const face of faces) {
      expect(face.parentElement).toHaveClass("hidden", "lg:inline-flex");
      expect(face.parentElement).toHaveAttribute("aria-hidden", "true");
    }
    expect(screen.getByText("15.2-64-2")).toBeInTheDocument();
    expect(screen.getByLabelText(/This over/)).toBeInTheDocument();
    expect(screen.queryByText("CRR")).toBeNull();
    expect(screen.queryByText(/P.?ship/i)).toBeNull();
    expect(screen.getAllByRole("table")).toHaveLength(2);
  });

  it("marks the next ball while the over has balls left, and not once it is complete or the innings is over", () => {
    const base = { ...match, teams: [{ name: "Pakistan", batting: true }], players: [
      { name: "Saud Shakeel", team: "Pakistan", runs: 57, balls: 112, strike: true },
      { name: "Asitha Fernando", team: "Sri Lanka", wickets: 2, conceded: 64, ballsBowled: 92, current: true },
    ] };
    const { rerender } = render(<MemoryRouter><LiveBoard match={{ ...base, overs: [{ n: 1, balls: ["W", "0", "4"] }] }} /></MemoryRouter>);
    expect(screen.getByRole("img", { name: "Next ball" })).toBeInTheDocument();
    // a wide does not use up a delivery: 5 legal + a wide still waits for the sixth
    rerender(<MemoryRouter><LiveBoard match={{ ...base, overs: [{ n: 1, balls: ["1", "0", "4", "2", "0", "wd"] }] }} /></MemoryRouter>);
    expect(screen.getByRole("img", { name: "Next ball" })).toBeInTheDocument();
    // drinks is a short pause — still await the next ball
    rerender(<MemoryRouter><LiveBoard match={{ ...base, session: "Drinks", summary: "Drinks", overs: [{ n: 1, balls: ["1", "0", "4"] }] }} /></MemoryRouter>);
    expect(screen.getByRole("img", { name: "Next ball" })).toBeInTheDocument();
    // innings break / all out: no pulsing slot
    rerender(<MemoryRouter><LiveBoard match={{ ...base, session: "Innings break", summary: "Innings break", overs: [{ n: 1, balls: ["1", "0", "4", "2", "W"] }] }} /></MemoryRouter>);
    expect(screen.queryByRole("img", { name: "Next ball" })).toBeNull();
    rerender(<MemoryRouter><LiveBoard match={{ ...base, overs: [{ n: 1, balls: ["1", "0", "4", "2", "0", "6"] }] }} /></MemoryRouter>);
    expect(screen.queryByRole("img", { name: "Next ball" })).toBeNull();
  });

  it("colour-codes every kind of delivery and says it in words", () => {
    const over = ["0", "1", "4", "6", "W", "WD", "5NB", "2LB", "4B", "5PEN"];
    const live = { ...match, teams: [{ name: "Pakistan", batting: true }], overs: [{ n: 1, balls: over }], players: [
      { name: "Saud Shakeel", team: "Pakistan", runs: 57, balls: 112, strike: true },
      { name: "Asitha Fernando", team: "Sri Lanka", wickets: 2, conceded: 64, ballsBowled: 92, current: true },
    ] };
    render(<MemoryRouter><LiveBoard match={live} /></MemoryRouter>);
    const chip = (name: string) => screen.getByRole("img", { name });
    expect(chip("dot ball").className).toContain("ring-hairline");
    expect(chip("dot ball")).toHaveTextContent("•");
    expect(chip("1 run").className).toContain("bg-secondary");
    expect(chip("four").className).toContain("bg-primary/20");
    expect(chip("six").className).toContain("bg-primary ");
    expect(chip("wicket").className).toContain("bg-miss");
    expect(chip("wide").className).toContain("bg-amber/20");
    expect(chip("no ball and 4 runs").className).toContain("bg-amber/20");
    expect(chip("2 leg byes").className).toContain("bg-muted");
    expect(chip("4 byes").className).toContain("bg-muted");
    expect(chip("5 penalty runs").className).toContain("ring-amber/60");
    expect(screen.getByRole("group", { name: /This over: dot ball, 1 run, four, six, wicket, wide, no ball and 4 runs, 2 leg byes, 4 byes, 5 penalty runs/ })).toBeInTheDocument();
    // the over already holds 7 legal deliveries (a test over, not a real one), so there is no "next ball" slot
    expect(screen.queryByRole("img", { name: "Next ball" })).toBeNull();
  });

  it("fall of wickets is a track with a marker per wicket plus slim rows: wicket, batter out, score, over and the stand that ended", () => {
    const fow = [{ wkts: 1, runs: 8, name: "Najmul Hossain Shanto", balls: 2 }, { wkts: 2, runs: 22, name: "Tanzid Hasan", balls: 20 }, { wkts: 3, runs: 41, name: "Litton Das", balls: 32 }];
    render(<MemoryRouter><ScorecardBody match={{ ...match, card: [{ ...inn, fow }] }} limitBalls={300} /></MemoryRouter>);
    expect(screen.getByText("Fall of wickets")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Wickets fell at 0.2 overs, 3.2 overs, 5.2 overs" })).toBeInTheDocument();
    expect(screen.getByText("50.0 ov")).toBeInTheDocument(); // the track runs to the innings length
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(expect.arrayContaining(["Batter out", "Score", "Over", "Stand"]));
    const row = screen.getByText("T Hasan").closest("tr") as HTMLElement;
    expect(row.textContent).toContain("22/2");
    expect(row.textContent).toContain("3.2"); // ball 20
    expect(row.textContent).toContain("14"); // 22 - 8: the second-wicket stand
    expect(screen.getByLabelText("Wicket 2")).toHaveTextContent("2");
    expect((screen.getByText("L Das").closest("tr") as HTMLElement).textContent).toContain("19"); // 41 - 22
  });

  it("switches innings with segmented team categories like the market tape", () => {
    const second = { ...inn, n: 2, team: "Sri Lanka", runs: 120, wkts: 3, overs: 30,
      batters: [{ id: "f", name: "Kusal Mendis", runs: 40, balls: 55, fours: 4, sixes: 0, out: false, dismissal: "not out" }],
      bowlers: [{ id: "g", name: "Shaheen Afridi", overs: 8, maidens: 1, conceded: 28, wickets: 1, econ: 3.5 }],
    };
    render(<MemoryRouter><ScorecardBody match={{ ...match, card: [inn, second] }} /></MemoryRouter>);
    expect(screen.getByRole("radio", { name: /PAK · 281/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /SL · 120/ })).toBeInTheDocument();
    // Defaults to the latest innings (tape-style category).
    expect(screen.getByText("K Mendis")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /PAK · 281/ }));
    expect(screen.getByText("S Shakeel")).toBeInTheDocument();
  });

  it("renders no live strip when live details are unavailable", () => {
    const { container } = render(<MemoryRouter><LiveBoard match={{}} /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });
});
