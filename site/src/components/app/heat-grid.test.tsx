import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HeatGrid } from "./heat-grid";

describe("HeatGrid", () => {
  it("stays off with no rows", () => {
    const { container } = render(<HeatGrid title="Phase runs" cols={["PP", "Middle", "Death"]} rows={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a 2-D token heat of labelled cells", () => {
    render(
      <HeatGrid
        title="Phase runs"
        cols={["PP", "Middle", "Death"]}
        rows={[
          { label: "Alpha", cells: [{ text: "36", p: 1 }, { text: "24", p: 0.5 }, { text: "–", p: null }] },
          { label: "1st inns avg", cells: [{ text: "40", p: 0.8 }, { text: "30", p: 0.4 }, { text: "20", p: 0 }] },
        ]}
        caption="No over tape in this sample — not shown as zero."
      />,
    );
    expect(screen.getByLabelText("Phase runs")).toBeInTheDocument();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("36")).toBeInTheDocument();
    expect(screen.getByText("–")).toBeInTheDocument();
    expect(screen.getByText("No over tape in this sample — not shown as zero.")).toBeInTheDocument();
  });
});
