import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SavedInplay } from "./saved-inplay";

const over = { kind: "ou", market: "Kuwait Runs in Over 2", line: 6.5, over: 1.8, book: "A" };

describe("SavedInplay", () => {
  it("shows each kept line with how it came out, and no in-play mark", () => {
    render(<SavedInplay sides={[]} doc={{ lines: [{ ...over, result: 11, verdict: "over" }, { ...over, market: "Kuwait Runs in Over 3" }] }} />);
    expect(screen.getByText("11 · Over")).toBeTruthy();
    expect(screen.getByText("No result")).toBeTruthy();
    expect(screen.queryByText("In play line")).toBeNull();
  });
  it("stays out of the way while the match has live lines", () => {
    const book = { live: [{ home: "Kuwait", away: "Canada", markets: [{ market: "x" }] }] };
    const { container } = render(<SavedInplay sides={["Kuwait", "Canada"]} book={book} doc={{ lines: [over] }} />);
    expect(container.innerHTML).toBe("");
  });
  it("is nothing without lines", () => {
    const { container } = render(<SavedInplay sides={[]} doc={null} />);
    expect(container.innerHTML).toBe("");
  });
});
