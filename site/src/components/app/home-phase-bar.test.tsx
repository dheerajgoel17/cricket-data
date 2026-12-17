import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HomePhaseBar } from "./home-phase-bar";

Element.prototype.scrollTo = () => {}; // jsdom has no element scroll; PillGroup centres its active segment

vi.mock("@/lib/analytics", () => ({ track: () => {} }));

describe("HomePhaseBar", () => {
  it("is a segmented radio group, not tabs pointing at missing panels", () => {
    const onChange = vi.fn();
    render(<HomePhaseBar value="pre" counts={{ live: 0, pre: 16, final: 22 }} onChange={onChange} />);
    const tabs = screen.queryAllByRole("tab");
    expect(tabs).toHaveLength(0);
    const pre = screen.getByRole("radio", { name: "Pre-match 16" });
    expect(pre).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Completed 22" }));
    expect(onChange).toHaveBeenCalledWith("final");
  });

  it("omits the counts until they are known", () => {
    render(<HomePhaseBar value="live" counts={null} onChange={() => {}} />);
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.getByRole("radio", { name: "In play" })).toHaveAttribute("aria-checked", "true");
  });
});
