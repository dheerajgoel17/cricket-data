/* eslint-disable @typescript-eslint/no-explicit-any */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ M: {} as Record<string, any>, loadColumns: vi.fn() }));
vi.mock("@/lib/data", () => ({ useData: () => ({ store: state }) }));

import { useMatchColumns } from "./useMatchColumns";

describe("useMatchColumns", () => {
  beforeEach(() => {
    state.M = {};
    state.loadColumns = vi.fn(async (...names: string[]) => { for (const n of names) state.M[n] = []; });
  });

  it("asks for exactly the optional columns a view reads and is ready once they are in", async () => {
    const { result } = renderHook(() => useMatchColumns(["ov", "fow"]));
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
    expect(state.loadColumns).toHaveBeenCalledTimes(1);
    expect(state.loadColumns).toHaveBeenCalledWith(["ov", "fow"]);
  });

  it("is ready at once when an older build still carries the column inline", () => {
    state.M = { ov: [] };
    const { result } = renderHook(() => useMatchColumns(["ov"]));
    expect(result.current).toBe(true);
    expect(state.loadColumns).not.toHaveBeenCalled();
  });
});
