import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { openSearch, useSearchDialog } from "./GlobalSearch";

describe("openSearch", () => {
  it("opens the header search dialog from anywhere", () => {
    const { result } = renderHook(() => useSearchDialog());
    expect(result.current.open).toBe(false);
    act(() => openSearch());
    expect(result.current.open).toBe(true);
  });
});
