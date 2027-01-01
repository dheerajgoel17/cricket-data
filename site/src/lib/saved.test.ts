import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { savedKeys, seedSaved } from "@/test/auth-harness";
import { propKey, useSaved } from "./saved";

const data = vi.hoisted(() => ({ store: { P: { id: ["0aa11111", "0bb22222"] } } }));
vi.mock("@/lib/data", () => ({ useDataMaybe: () => data }));

describe("saved lines stored by permanent id", () => {
  it("reads both forms as one saved line, and unsaving removes every copy", async () => {
    seedSaved(["prop:@0bb22222:runs:24.5:0", "prop:1:runs:24.5:0", "team:3", "player:@0cc33333"]);
    const { result } = renderHook(() => useSaved());
    const key = propKey(1, "runs", 24.5, 0);
    await waitFor(() => expect(result.current.has(key)).toBe(true));
    expect(result.current.list).toEqual([key, "team:3"]); // a player this data does not know is left out, never shown as someone else

    act(() => { result.current.toggle(key); });
    expect(result.current.has(key)).toBe(false);
    await waitFor(() => expect(savedKeys()).toEqual(["team:3", "player:@0cc33333"]));
  });
});
