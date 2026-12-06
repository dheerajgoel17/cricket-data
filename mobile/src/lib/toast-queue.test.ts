import { dropToast, dueToasts, nextExpiry, pushToast, TOAST_MAX, TOAST_MS, type ToastItem } from "./toast-queue";

describe("toast queue", () => {
  it("puts the newest in front with its own expiry", () => {
    const a = pushToast([], { title: "Saved" }, 1000, 1);
    const b = pushToast(a, { title: "Removed", ms: 1000 }, 1500, 2);
    expect(b.map((t) => t.title)).toEqual(["Removed", "Saved"]);
    expect(b[0].expires).toBe(2500);
    expect(b[1].expires).toBe(1000 + TOAST_MS);
  });

  it("dedupes by key (title by default): same toast replaces, refreshes the timer, moves to front", () => {
    let q: ToastItem[] = pushToast([], { title: "Saved" }, 0, 1);
    q = pushToast(q, { title: "Removed" }, 100, 2);
    q = pushToast(q, { title: "Saved" }, 200, 3);
    expect(q.map((t) => [t.title, t.id])).toEqual([["Saved", 3], ["Removed", 2]]);
    expect(q[0].expires).toBe(200 + TOAST_MS);
    q = pushToast(q, { title: "Same", key: "a" }, 300, 4);
    q = pushToast(q, { title: "Other text", key: "a" }, 310, 5);
    expect(q.filter((t) => t.key === "a")).toHaveLength(1);
  });

  it("keeps at most TOAST_MAX, dropping the oldest", () => {
    let q: ToastItem[] = [];
    for (let i = 0; i < TOAST_MAX + 2; i++) q = pushToast(q, { title: `t${i}` }, i, i);
    expect(q).toHaveLength(TOAST_MAX);
    expect(q[0].title).toBe(`t${TOAST_MAX + 1}`);
    expect(q.some((t) => t.title === "t0")).toBe(false);
  });

  it("reports what is due and when to look next", () => {
    const q = pushToast(pushToast([], { title: "a", ms: 1000 }, 0, 1), { title: "b", ms: 3000 }, 0, 2);
    expect(nextExpiry(q)).toBe(1000);
    expect(dueToasts(q, 999)).toEqual([]);
    expect(dueToasts(q, 1000)).toEqual([1]);
    expect(dueToasts(q, 3000).sort()).toEqual([1, 2]);
    expect(nextExpiry([])).toBeNull();
  });

  it("drops by id", () => {
    const q = pushToast(pushToast([], { title: "a" }, 0, 1), { title: "b" }, 0, 2);
    expect(dropToast(q, 2).map((t) => t.id)).toEqual([1]);
  });
});
