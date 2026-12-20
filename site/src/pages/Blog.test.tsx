import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { BlogIndexPage, BlogPostPage } from "./Blog";

function at(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/blog" element={<BlogIndexPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const og = () => document.head.querySelector('meta[property="og:image"]')?.getAttribute("content") || "";

describe("Fancy.cash Blog pages", () => {
  beforeEach(() => { Object.defineProperty(window, "scrollTo", { value: () => {}, writable: true }); Element.prototype.scrollTo = () => {}; });

  it("renders the blog home with its own header and footer; the tipster reports are two posts among the rest", () => {
    at("/blog");
    expect(screen.getByRole("heading", { level: 1, name: "Cricket tips & tipster reports" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Featured reports/ })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Sections" }).querySelector('[aria-current="page"]')).toHaveTextContent("Latest");
    expect(screen.getByRole("banner")).toHaveTextContent("Open fancy.cash");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("never betting advice");
    expect(screen.getAllByRole("link", { name: /Weekly tipster record/ })[0]).toHaveAttribute("href", "/blog/tipster-report-week");
    expect(screen.getAllByRole("link", { name: /Monthly tipster record/ })[0]).toHaveAttribute("href", "/blog/tipster-report-month");
    expect(screen.getByRole("heading", { name: "Weekly tipster records" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Blog navigation" })).toHaveTextContent("Weekly record");
    expect(screen.queryByText("Journal")).not.toBeInTheDocument();
    expect(document.title).toMatch(/^Blog:/);
  });

  it("opens a report with its cover as the share image", () => {
    at("/blog/tipster-report-month");
    expect(screen.getByRole("heading", { level: 1, name: /Monthly tipster record/ })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "More from the Blog" })).toHaveTextContent("Weekly tipster record");
    expect(og()).toMatch(/\/blog\/covers\/tipster-month\.webp$/);
    at("/blog/tipster-report-week-2026-11-02");
    expect(screen.getByRole("heading", { level: 1, name: /Weekly tipster record: 2–8 Nov 2026/ })).toBeInTheDocument();
  });

  it("says so for a story that does not exist", () => {
    at("/blog/not-a-story");
    expect(screen.getByText("That story does not exist")).toBeInTheDocument();
  });
});
