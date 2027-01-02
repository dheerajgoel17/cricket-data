import { describe, expect, it, vi } from "vitest";
import { reloadOnce } from "./error-boundary";

describe("reloadOnce", () => {
  it("reloads again after a later deploy, but never twice within a minute", () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    sessionStorage.clear();
    reloadOnce(100_000);
    reloadOnce(130_000);
    expect(reload).toHaveBeenCalledTimes(1);
    reloadOnce(200_000);
    expect(reload).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
