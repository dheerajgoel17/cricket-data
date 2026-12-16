import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("can be the heading of a route that has no other h1", () => {
    render(<EmptyState titleAs="h1" title="Page not found" body="This address may have changed." />);
    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  });

  it("stays a paragraph inside a named section by default", () => {
    render(<EmptyState compact title="No results" />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("No results").tagName).toBe("P");
  });
});
