import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MoveChart, OddsGraph, OddsStrip, stepPath } from "./market-panel";

Element.prototype.scrollTo = () => {}; // jsdom has none; the chip row scrolls its active chip into view

describe("market panel", () => {
  it("draws a price as a step: it holds until the next change, then runs on to the last read", () => {
    const d = stepPath([{ t: 0, y: 1.5 }, { t: 10, y: 1.4 }], (t) => t, (v) => v * 10, 20);
    expect(d).toBe("M0.0 15.0H10.0V14.0H20.0");
  });
  it("says what each line did in words for a screen reader, and stays empty without points", () => {
    render(<MoveChart label="Match odds movement" series={[{ id: "back", label: "Back", tone: "back", points: [{ t: 1, y: 1.48 }, { t: 2, y: 1.44 }] }]} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement: Back 1.48 to 1.44");
    const { container } = render(<MoveChart label="x" series={[{ id: "a", label: "A", tone: "back", points: [] }]} />);
    expect(container.innerHTML).toBe("");
  });
  it("shows the favourite's back and lay and the session and run line with their overs, as written", () => {
    render(<OddsStrip markets={{ fav: { abbr: "NAM" }, match: { back: 1.48, lay: 1.5, back_raw: "48", lay_raw: "50" }, session: { a: "52", b: "53" }, session_overs: "6", lambi: { a: "341", b: "343" }, lambi_overs: "50" }} />);
    expect(screen.getByText("NAM back")).toBeTruthy();
    expect(screen.getByText("1.48")).toBeTruthy();
    expect(screen.getByText("1.50")).toBeTruthy();
    expect(screen.getByText("Session · 6 ov")).toBeTruthy();
    expect(screen.getByText("52 – 53")).toBeTruthy();
    expect(screen.getByText("Run line · 50 ov")).toBeTruthy();
    expect(screen.getByText("341 – 343")).toBeTruthy();
  });
  it("is nothing without prices", () => {
    const { container } = render(<OddsStrip markets={null} />);
    expect(container.innerHTML).toBe("");
  });
  it("switches the match odds between each side and both: the other side's back is worked out from the lay", () => {
    const teams = [{ name: "Italy", abbr: "ITA" }, { name: "Namibia", abbr: "NAM" }];
    render(<OddsGraph teams={teams} fallback={["Italy", "Namibia"]} points={[{ t: 1, back: 1.48, lay: 1.5, fav: "ITA" }, { t: 2, back: 1.2, lay: 1.25, fav: "ITA" }]} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, ITA back and lay: ITA back 1.48 to 1.20, ITA lay 1.50 to 1.25");
    fireEvent.click(screen.getByRole("radio", { name: "NAM" }));
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, NAM back and lay: NAM back 3.00 to 5.00, NAM lay 3.08 to 6.00");
    fireEvent.click(screen.getByRole("radio", { name: "Both" }));
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Match odds movement, both sides back: ITA back 1.48 to 1.20, NAM back 3.00 to 5.00");
  });
});
