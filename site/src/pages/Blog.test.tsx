import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { BlogIndexPage, BlogPostPage } from "./Blog";
import { BlogDataTable } from "@/components/app/blog-editorial";
import { BlogPageSkeleton } from "@/components/app/skeletons";
import { currentKey, reportWindow } from "@cricket/engine/tip-report.js";

function at(path: string, first?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (first) client.setQueryData(["tip-report", "week", currentKey("week")], { first, report: { standfirst: "Calls from this week." } });
  return render(
    <QueryClientProvider client={client}>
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

  it("shows the report index without seed stories or a view-all link", () => {
    at("/blog");
    expect(screen.getByRole("heading", { level: 1, name: "Cricket stories & analysis" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Weekly tipster report" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Monthly tipster report" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Latest stories/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Sections" })).not.toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent("Open fancy.cash");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("never betting advice");
    expect(screen.getByRole("heading", { name: /Tipster reports/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /All tipster reports/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Reading a cricket chase beyond the required rate")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Weekly tipster records" })).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Blog navigation" })).not.toBeInTheDocument();
    expect(screen.queryByText("Cricket / Tipster intelligence / Field notes")).not.toBeInTheDocument();
    expect(screen.queryByText("Journal")).not.toBeInTheDocument();
    expect(document.title).toMatch(/^Blog:/);
  });

  it("shows earlier weeks and months directly on the Blog home", () => {
    const week = reportWindow("week", currentKey("week"))!;
    const month = reportWindow("month", currentKey("month"))!;
    const priorWeek = reportWindow("week", week.prevKey)!;
    const priorMonth = reportWindow("month", month.prevKey)!;
    at("/blog", new Date(Date.now() - 70 * 86_400_000).toISOString());
    expect(screen.getByRole("link", { name: `Weekly tipster report: ${priorWeek.label}` })).toHaveAttribute("href", `/blog/tipster-report-week-${priorWeek.key}`);
    expect(screen.getByRole("link", { name: `Monthly tipster report: ${priorMonth.label}` })).toHaveAttribute("href", `/blog/tipster-report-month-${priorMonth.key}`);
    expect(screen.queryByText(/archive/i)).not.toBeInTheDocument();
  });

  it("opens a report with its cover as the share image", () => {
    at("/blog/tipster-report-month");
    expect(screen.getByRole("heading", { level: 1, name: /Monthly tipster report/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "More from the Blog" })).toHaveTextContent("Weekly tipster report");
    expect(screen.getByText("Published by The Fancy Desk", { exact: false })).toBeInTheDocument();
    expect(og()).toMatch(/\/blog\/covers\/tipster-month\.webp$/);
    at("/blog/tipster-report-week-2026-11-02");
    expect(screen.getByRole("heading", { level: 1, name: /Weekly tipster report: 2–8 Nov 2026/ })).toBeInTheDocument();
  });

  it("does not serve the removed seed stories", () => {
    at("/blog/reading-a-cricket-chase");
    expect(screen.getByText("That story does not exist")).toBeInTheDocument();
  });

  it("says so for a story that does not exist", () => {
    at("/blog/not-a-story");
    expect(screen.getByText("That story does not exist")).toBeInTheDocument();
  });

  it("uses shared blog tables and a blog-shaped loading state", () => {
    render(<BlogDataTable head={["Section", "Focus"]} rows={[["Chase", "Wickets"]]} />);
    expect(screen.getByRole("table")).toHaveAttribute("data-slot", "table");
    expect(screen.getByRole("cell", { name: "Wickets" })).toBeInTheDocument();
    render(<BlogPageSkeleton />);
    expect(screen.getByRole("status", { name: "Loading Blog" })).toHaveTextContent("fancy.cash");
    render(<BlogPageSkeleton article />);
    expect(document.querySelector(".journal-loading-article")).toBeInTheDocument();
  });
});
