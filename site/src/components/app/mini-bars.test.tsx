import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MiniBars, MiniBarsLegend, MINI_BARS_SLOTS } from "./mini-bars";

describe("MiniBars", () => {
  it("pads short histories to a fixed slot count so bar thickness matches a full L10", () => {
    const { container: short } = render(<MiniBars last={[{ v: 30, s: "hit" }, { v: 10, s: "miss" }]} line={24.5} />);
    const { container: full } = render(
      <MiniBars last={Array.from({ length: 10 }, (_, i) => ({ v: 20 + i, s: i % 2 ? "hit" : "miss" }))} line={24.5} />,
    );
    expect(short.firstElementChild!.children).toHaveLength(MINI_BARS_SLOTS + 1); // bars + dashed line
    expect(full.firstElementChild!.children).toHaveLength(MINI_BARS_SLOTS + 1);
    expect(screen.getByRole("img", { name: /Last 2:/ })).toBeInTheDocument();
  });
  it("colours by the pick's result: on an under pick a bar under the line is the win", () => {
    const last = [{ v: 30, s: "hit" }, { v: 10, s: "miss" }];
    const bars = (c: HTMLElement) => Array.from(c.firstElementChild!.children).slice(MINI_BARS_SLOTS - 2, MINI_BARS_SLOTS).map((el) => el.className);
    const { container: over } = render(<MiniBars last={last} line={24.5} />);
    const { container: under } = render(<MiniBars last={last} line={24.5} side="under" />);
    expect(bars(over)[0]).toContain("bg-primary");
    expect(bars(over)[1]).toContain("bg-miss");
    expect(bars(under)[0]).toContain("bg-miss");
    expect(bars(under)[1]).toContain("bg-primary");
  });

  it("has a legend that names every colour and the line", () => {
    render(<MiniBarsLegend />);
    for (const t of ["pick won", "pick lost", "on the line", "did not play", "line"]) expect(screen.getByText(t)).toBeInTheDocument();
  });
});
