import { createElement } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixturePageTitle, setTitle } from "./title";

const fx = { a: "India", b: "Australia" };
const teams = (a: string, b: string) => [{ name: "India", display: a }, { name: "Australia", display: b }];

describe("fixturePageTitle", () => {
  it("leads with the live score while the match is on", () => {
    const match = { status: "live", teams: teams("120/3 (17.3 ov)", "45/1 (6.0 ov)") };
    expect(fixturePageTitle(fx, match)).toBe("India 120/3 v Australia 45/1: live score, stats, props and listed lines");
    expect(fixturePageTitle(fx, match, "scorecard")).toBe("India 120/3 v Australia 45/1 live scorecard");
  });

  it("shows a finished total without calling it live", () => {
    const done = { status: "final", teams: teams("250/8 (50.0 ov)", "120/10 (35.2 ov)") };
    expect(fixturePageTitle(fx, done)).toBe("India 250/8 v Australia 120/10: stats, props and listed lines");
    expect(fixturePageTitle(fx, done, "scorecard")).toBe("India 250/8 v Australia 120/10 scorecard");
  });

  it("keeps the team-name title before a side has a total", () => {
    expect(fixturePageTitle(fx, { status: "live", teams: teams("", "") })).toBe("India v Australia: stats, props and listed lines");
    expect(fixturePageTitle(fx, null)).toBe("India v Australia: stats, props and listed lines");
    expect(fixturePageTitle(fx, null, "scorecard")).toBe("India v Australia scorecard");
  });

  it("adds the brand when it is the document title", () => {
    setTitle(fixturePageTitle(fx, { status: "live", teams: teams("120/3", "45/1") }));
    expect(document.title).toBe("India 120/3 v Australia 45/1: live score, stats, props and listed lines | Fancy.cash");
  });

  it("follows a live score change as the page re-renders", () => {
    const Probe = ({ match }: { match: { status?: string; teams: unknown[] } }) => { setTitle(fixturePageTitle(fx, match)); return null; };
    const { rerender } = render(createElement(Probe, { match: { status: "live", teams: teams("120/3", "45/1") } }));
    expect(document.title).toBe("India 120/3 v Australia 45/1: live score, stats, props and listed lines | Fancy.cash");
    rerender(createElement(Probe, { match: { status: "live", teams: teams("124/3", "48/2") } }));
    expect(document.title).toBe("India 124/3 v Australia 48/2: live score, stats, props and listed lines | Fancy.cash");
    rerender(createElement(Probe, { match: { status: "final", teams: teams("124/3", "48/2") } }));
    expect(document.title).toBe("India 124/3 v Australia 48/2: stats, props and listed lines | Fancy.cash");
  });
});
