import { TOAST_MS, getToast, hideToast, showToast, subscribeToast } from "@/lib/toast-store";

beforeEach(() => { jest.useFakeTimers(); hideToast(); });
afterEach(() => { hideToast(); jest.useRealTimers(); });

describe("toast store", () => {
  it("shows a message and clears it after the delay", () => {
    showToast("Saved");
    expect(getToast()?.text).toBe("Saved");
    jest.advanceTimersByTime(TOAST_MS - 1);
    expect(getToast()?.text).toBe("Saved");
    jest.advanceTimersByTime(2);
    expect(getToast()).toBeNull();
  });
  it("a newer message replaces the older one and restarts the clock", () => {
    showToast("Saved");
    const first = getToast()!.id;
    jest.advanceTimersByTime(TOAST_MS - 100);
    showToast("Removed");
    expect(getToast()).toMatchObject({ text: "Removed" });
    expect(getToast()!.id).toBeGreaterThan(first);
    jest.advanceTimersByTime(200);
    expect(getToast()?.text).toBe("Removed");
    jest.advanceTimersByTime(TOAST_MS);
    expect(getToast()).toBeNull();
  });
  it("tells subscribers on show and hide, and stops after unsubscribe", () => {
    const seen = jest.fn();
    const off = subscribeToast(seen);
    showToast("Saved");
    hideToast();
    expect(seen).toHaveBeenCalledTimes(2);
    off();
    showToast("Again");
    expect(seen).toHaveBeenCalledTimes(2);
  });
  it("hiding when nothing is shown does nothing", () => {
    const seen = jest.fn();
    const off = subscribeToast(seen);
    hideToast();
    expect(seen).not.toHaveBeenCalled();
    off();
  });
});
