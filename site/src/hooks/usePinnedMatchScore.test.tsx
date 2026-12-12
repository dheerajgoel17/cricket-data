import { createElement, useRef } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePinnedMatchScore, type PinScore } from "./usePinnedMatchScore";

afterEach(() => vi.unstubAllGlobals());

it("keeps the compact score pinned across clock ticks and updates it in place when the score changes", () => {
  let report!: (visible: boolean) => void;
  const observe = vi.fn();
  const disconnect = vi.fn();
  const create = vi.fn(function (callback: IntersectionObserverCallback) {
    report = (visible) => callback([{ isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver);
    return { observe, disconnect };
  });
  vi.stubGlobal("IntersectionObserver", create);
  const onPin = vi.fn<(score: PinScore | null) => void>();
  function Match({ score }: { score: string }) {
    const ref = useRef<HTMLDivElement>(null);
    usePinnedMatchScore(ref, onPin, { a: "Melbourne Renegades", b: "Perth Scorchers", aScore: "163/6", bScore: score, badge: "LIVE", livePulse: true, session: false });
    return createElement("div", { ref });
  }

  const view = render(createElement(Match, { score: "17/1" }));
  expect(observe).toHaveBeenCalledOnce();
  act(() => report(false));
  expect(onPin.mock.lastCall?.[0]).toMatchObject({ bScore: "17/1" });
  onPin.mockClear();
  view.rerender(createElement(Match, { score: "17/1" }));
  expect(onPin).not.toHaveBeenCalled();

  view.rerender(createElement(Match, { score: "21/1" }));
  expect(onPin).toHaveBeenCalledOnce();
  expect(onPin.mock.lastCall?.[0]).toMatchObject({ bScore: "21/1" });
  expect(create).toHaveBeenCalledOnce();
  expect(disconnect).not.toHaveBeenCalled();

  act(() => report(true));
  expect(onPin.mock.lastCall?.[0]).toBeNull();
  view.unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});
