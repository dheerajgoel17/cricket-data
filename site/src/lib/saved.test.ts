import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { savedKeys, seedSaved } from "@/test/auth-harness";
import { propKey, useSaved } from "./saved";

describe("saved lines stored by permanent id", () => {
  it("finds a line by its id key and unsaving removes that line only; an old position key is left on the account", async () => {
    const key = propKey("0bb22222", "runs", 24.5, 0);
    seedSaved([key, "prop:1:runs:24.5:0", "team:3"]);
    const { result } = renderHook(() => useSaved());
    await waitFor(() => expect(result.current.has(key)).toBe(true));

    act(() => { result.current.toggle(key); });
    expect(result.current.has(key)).toBe(false);
    await waitFor(() => expect(savedKeys()).toEqual(["prop:1:runs:24.5:0", "team:3"]));
  });
});
