import { fireEvent, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { markAdEmpty } from "@/lib/ad-fill";
import { AdSlot } from "./ad-slot";

const manual = vi.hoisted(() => ({ fetch: vi.fn(), url: vi.fn() }));
vi.mock("@/lib/manual-ads", () => ({
  fetchManualPlacement: (...a: unknown[]) => manual.fetch(...a),
  creativePublicUrl: (...a: unknown[]) => manual.url(...a),
}));
// Catalogue is empty in product; force allowlist so AdSense unit paths still exercise AdSlot.
vi.mock("@/lib/ads", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ads")>();
  return { ...real, adsAllowed: () => true };
});

const wrap = (path: string, slotId = "slot_a", adsenseSlot = "1234567890") => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <AdSlot slotId={slotId} slot={adsenseSlot} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  manual.fetch.mockReset();
  manual.url.mockReset();
  sessionStorage.clear();
  delete (window as unknown as { adsbygoogle?: unknown }).adsbygoogle;
});
afterEach(() => {
  sessionStorage.clear();
  delete (window as unknown as { adsbygoogle?: unknown }).adsbygoogle;
});

test("manual creative overrides AdSense (image link, no ins)", async () => {
  manual.fetch.mockResolvedValue({
    id: "1", slot_id: "fancy_detail_top", name: "Book X", href: "https://example.com/x",
    image_path: "fancy_detail_top/a.gif", alt: "Book X", enabled: true, priority: 1, starts_at: null, ends_at: null,
  });
  manual.url.mockReturnValue("https://cdn.example/a.gif");
  const { container, findByRole } = wrap("/fixture/2026-11-11-a-v-b/fancy");
  const link = await findByRole("link", { name: /Book X/i });
  expect(link).toHaveAttribute("href", "https://example.com/x");
  expect(container.querySelector("ins.adsbygoogle")).toBeNull();
  expect((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle).toBeUndefined();
});

test("a manual creative draws its strip only once the image has loaded (a broken image leaves no line)", async () => {
  manual.fetch.mockResolvedValue({
    id: "1", slot_id: "fancy_detail_top", name: "Book X", href: "https://example.com/x",
    image_path: "fancy_detail_top/a.gif", alt: "Book X", enabled: true, priority: 1, starts_at: null, ends_at: null,
  });
  manual.url.mockReturnValue("https://cdn.example/a.gif");
  const { container, findByAltText } = wrap("/fixture/2026-11-11-a-v-b/fancy");
  const image = await findByAltText("Book X");
  expect(container.querySelector("aside")!.className).not.toMatch(/border-b/);
  fireEvent.load(image);
  await waitFor(() => expect(container.querySelector("aside")!.className).not.toMatch(/border-b/));
});

test("a manual creative whose image fails leaves nothing", async () => {
  manual.fetch.mockResolvedValue({
    id: "1", slot_id: "fancy_detail_top", name: "Book X", href: "https://example.com/x",
    image_path: "fancy_detail_top/a.gif", alt: "Book X", enabled: true, priority: 1, starts_at: null, ends_at: null,
  });
  manual.url.mockReturnValue("https://cdn.example/a.gif");
  const { container, findByAltText } = wrap("/fixture/2026-11-11-a-v-b/fancy");
  fireEvent.error(await findByAltText("Book X"));
  await waitFor(() => expect(container.querySelector("aside")).toBeNull());
});

test("pending AdSense takes no layout chrome (no border strip)", async () => {
  manual.fetch.mockResolvedValue(null);
  const { container } = wrap("/fixture/2026-11-11-a-v-b/fancy");
  await waitFor(() => expect(container.querySelector("ins.adsbygoogle")).toBeTruthy());
  const aside = container.querySelector("aside")!;
  expect(aside.getAttribute("data-ad-fill")).toBe("pending");
  expect(aside.className).toMatch(/opacity-0/);
  expect(aside.className).not.toMatch(/border-b/);
  expect((window as unknown as { adsbygoogle: unknown[] }).adsbygoogle).toHaveLength(1);
});

test("filled AdSense shows the strip chrome", async () => {
  manual.fetch.mockResolvedValue(null);
  const { container } = wrap("/leagues", "stats_top");
  await waitFor(() => expect(container.querySelector("ins.adsbygoogle")).toBeTruthy());
  const ins = container.querySelector("ins.adsbygoogle")!;
  const frame = document.createElement("iframe");
  frame.getBoundingClientRect = () => ({ height: 90 }) as DOMRect; // jsdom has no layout
  ins.appendChild(frame);
  ins.setAttribute("data-ad-status", "filled");
  await waitFor(() => expect(container.querySelector("aside")?.getAttribute("data-ad-fill")).toBe("filled"));
  const aside = container.querySelector("aside")!;
  expect(aside.className).not.toMatch(/border-b/);
  expect(aside.className).not.toMatch(/opacity-0/);
});

test("a fill whose iframe has no size draws nothing (blank fill)", async () => {
  manual.fetch.mockResolvedValue(null);
  const { container } = wrap("/leagues", "stats_top");
  await waitFor(() => expect(container.querySelector("ins.adsbygoogle")).toBeTruthy());
  const ins = container.querySelector("ins.adsbygoogle")!;
  ins.appendChild(document.createElement("iframe")); // zero height, as AdSense leaves it on a blank fill
  ins.setAttribute("data-ad-status", "filled");
  await new Promise((r) => setTimeout(r, 50));
  const aside = container.querySelector("aside")!;
  expect(aside.getAttribute("data-ad-fill")).toBe("pending");
  expect(aside.className).not.toMatch(/border-b/);
});

test("unfilled AdSense collapses to nothing", async () => {
  manual.fetch.mockResolvedValue(null);
  const { container } = wrap("/leagues", "stats_top");
  await waitFor(() => expect(container.querySelector("ins.adsbygoogle")).toBeTruthy());
  const ins = container.querySelector("ins.adsbygoogle")!;
  ins.setAttribute("data-ad-status", "unfilled");
  await waitFor(() => expect(container.querySelector("aside")).toBeNull());
});

test("session-empty short-circuits AdSense remount", async () => {
  markAdEmpty("stats_top", "1234567890");
  manual.fetch.mockResolvedValue(null);
  const { container } = wrap("/leagues", "stats_top");
  await waitFor(() => expect(manual.fetch).toHaveBeenCalled());
  expect(container.querySelector("ins.adsbygoogle")).toBeNull();
  expect(container.querySelector("aside")).toBeNull();
  expect((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle).toBeUndefined();
});

test("empty AdSense slot id draws nothing when no manual", async () => {
  manual.fetch.mockResolvedValue(null);
  const { container } = wrap("/leagues", "stats_top", "");
  await waitFor(() => expect(manual.fetch).toHaveBeenCalled());
  expect(container.querySelector("ins")).toBeNull();
  expect(container.querySelector("aside")).toBeNull();
});

test("the fallback holds the place until a unit fills", async () => {
  const { container, findByText, queryByText } = render(
    <QueryClientProvider client={new QueryClient()}><MemoryRouter><AdSlot slotId="slot_f" slot="1234567890" fallback={<p>house ad</p>} /></MemoryRouter></QueryClientProvider>,
  );
  expect(await findByText("house ad")).toBeTruthy();
  await waitFor(() => expect(container.querySelector("ins.adsbygoogle")).toBeTruthy());
  const ins = container.querySelector("ins.adsbygoogle") as HTMLElement;
  const frame = document.createElement("iframe");
  frame.getBoundingClientRect = () => ({ width: 300, height: 100 }) as DOMRect;
  Object.defineProperty(frame, "offsetHeight", { value: 100 });
  ins.appendChild(frame);
  ins.setAttribute("data-ad-status", "filled");
  await waitFor(() => expect(queryByText("house ad")).toBeNull());
});
