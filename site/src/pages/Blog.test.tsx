import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { BlogIndexPage, BlogPostPage } from "./Blog";

function at(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/blog" element={<BlogIndexPage />} />
        <Route path="/blog/:slug" element={<BlogPostPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Fancy.cash Journal pages", () => {
  beforeEach(() => { Object.defineProperty(window, "scrollTo", { value: () => {}, writable: true }); });

  it("renders the editable publication home without the stats chrome", () => {
    at("/blog");
    expect(screen.getByRole("heading", { level: 1, name: /Cricket is a long conversation/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Fresh from the notebook/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Fancy.cash/i })).toHaveAttribute("href", "/");
    expect(screen.queryByText("Player props")).not.toBeInTheDocument();
    expect(document.title).toMatch(/^Fancy\.cash Journal:/);
    expect(document.documentElement).toHaveClass("fj-on");
  });

  it("filters the index by category and renders an article table and figure", () => {
    at("/blog?c=Explainer");
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    expect(screen.getAllByText("The 80% rule, without the small print").length).toBeGreaterThan(0);
    expect(screen.queryByText("What a scorecard still cannot tell you")).not.toBeInTheDocument();

    at("/blog/the-80-percent-rule");
    expect(screen.getByRole("heading", { level: 1, name: "The 80% rule, without the small print" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Key points" })).toHaveTextContent("The 80% rule is a minimum, not a guarantee");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(5);
    expect(document.title).toMatch(/The 80% rule/);
    expect(document.documentElement).toHaveClass("fj-on");
  });

  it("handles a missing story on the Journal route", () => {
    at("/blog/not-a-story");
    expect(screen.getByRole("heading", { level: 1, name: /not in the notebook/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the Journal/ })).toHaveAttribute("href", "/blog");
  });
});
