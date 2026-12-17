import { act, cleanup, render, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE_SCORE_TTL_MS, LIVE_TTL_MS } from "@cricket/engine/live.js";
import { LiveHotPoller, liveHotCount, useLiveHot } from "./live-polling";
import { liveQuery } from "./queries";

function Hot() {
  useLiveHot(true);
  return null;
}

function Cold() {
  useLiveHot(false);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("interest-aware live polling", () => {
  it("keeps the ordinary live query at 15 s; the fast interval is an addition, not a replacement", () => {
    expect(liveQuery.refetchInterval).toBe(LIVE_TTL_MS);
    expect(LIVE_SCORE_TTL_MS).toBe(3_000);
    expect(LIVE_TTL_MS).toBe(15_000);
    expect(liveHotCount()).toBe(0);
  });

  it("counts only active mounts and cleans up on unmount", () => {
    const a = renderHook(() => useLiveHot(true));
    expect(liveHotCount()).toBe(1);
    const b = renderHook(() => useLiveHot(true));
    expect(liveHotCount()).toBe(2);
    const c = renderHook(() => useLiveHot(false));
    expect(liveHotCount()).toBe(2);
    b.unmount();
    expect(liveHotCount()).toBe(1);
    a.unmount();
    c.unmount();
    expect(liveHotCount()).toBe(0);
  });


  it("stops polling while hidden and catches up as soon as the tab is visible again", async () => {
    const qc = new QueryClient();
    const refetch = vi.spyOn(qc, "refetchQueries").mockResolvedValue(undefined);
    let vis = "visible";
    const desc = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => vis });
    const view = render(
      <QueryClientProvider client={qc}>
        <LiveHotPoller />
        <Hot />
      </QueryClientProvider>,
    );
    await act(async () => { await Promise.resolve(); });
    vis = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await act(async () => { vi.advanceTimersByTime(10_000); await Promise.resolve(); });
    expect(refetch).not.toHaveBeenCalled();
    vis = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(refetch).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(3_000); await Promise.resolve(); });
    expect(refetch).toHaveBeenCalledTimes(2);
    view.unmount();
    if (desc) Object.defineProperty(document, "visibilityState", desc);
    qc.clear();
  });

  it("polls once every 3 s while a relevant mount exists, and not without one", async () => {
    const qc = new QueryClient();
    const refetch = vi.spyOn(qc, "refetchQueries").mockResolvedValue(undefined);
    const cold = render(
      <QueryClientProvider client={qc}>
        <LiveHotPoller />
        <Cold />
      </QueryClientProvider>,
    );
    await act(async () => { vi.advanceTimersByTime(10_000); await Promise.resolve(); });
    expect(refetch).not.toHaveBeenCalled();
    cold.unmount();

    const hot = render(
      <QueryClientProvider client={qc}>
        <LiveHotPoller />
        <Hot />
      </QueryClientProvider>,
    );
    await act(async () => { await Promise.resolve(); });
    await act(async () => { vi.advanceTimersByTime(2_999); await Promise.resolve(); });
    expect(refetch).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); await Promise.resolve(); });
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(refetch).toHaveBeenLastCalledWith({ queryKey: ["live-scores"], exact: true });
    await act(async () => { vi.advanceTimersByTime(3_000); await Promise.resolve(); });
    expect(refetch).toHaveBeenCalledTimes(2);
    hot.unmount();
    await act(async () => { vi.advanceTimersByTime(9_000); await Promise.resolve(); });
    expect(refetch).toHaveBeenCalledTimes(2);
    qc.clear();
  });
});
