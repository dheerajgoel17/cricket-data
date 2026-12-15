import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HitRateCurve } from "./hit-rate-curve";

const entries = [
  { date: "2026-05-01", opp: "A", value: 43 },
  { date: "2026-05-05", opp: "B", value: 12 },
  { date: "2026-05-09", opp: "C", value: null },
  { date: "2026-05-13", opp: "D", value: null, void: true },
  { date: "2026-05-17", opp: "E", value: 28.5 },
  { date: "2026-05-21", opp: "F", value: 35 },
];

describe("HitRateCurve", () => {
  it("stays off when nothing was played", () => {
    const { container } = render(<HitRateCurve entries={[{ value: null }, { value: null, void: true }]} line={1.5} side="over" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws the curve and names the selected line", () => {
    render(<HitRateCurve entries={entries} line={28.5} side="over" label="Hit rate by line" />);
    expect(screen.getByLabelText("Hit rate by line")).toBeInTheDocument();
    expect(screen.getByText(/O 28\.5/)).toBeInTheDocument();
    expect(screen.getByText("0.5")).toBeInTheDocument();
  });

  it("picks the hovered line on click", () => {
    const onPick = vi.fn();
    render(<HitRateCurve entries={entries} line={28.5} side="over" onPick={onPick} />);
    screen.getByRole("img").parentElement!.click();
    expect(onPick).toHaveBeenCalled();
  });
});
