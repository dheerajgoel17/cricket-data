import { afterEach, describe, expect, it } from "vitest";
import { audienceParams, initGa, looksAutomated, resetGaForTest, resolveGaId } from "./ga";

describe("GA", () => {
  afterEach(() => { document.getElementById("ga4")?.remove(); resetGaForTest(); });

  it("accepts only a G- measurement id", () => {
    expect(resolveGaId("")).toBe("");
    expect(resolveGaId("  ")).toBe("");
    expect(resolveGaId("UA-123")).toBe("");
    expect(resolveGaId("G-TEST")).toBe("G-TEST");
  });

  it("does not inject a tag without an id", () => {
    initGa("");
    expect(document.getElementById("ga4")).toBeNull();
  });

  it("holds the Google script until a person touches the page, with no consent prompt", () => {
    initGa("G-TEST");
    expect(document.getElementById("ga4")).toBeNull(); // a bot that only loads the page sends nothing
    expect((window.dataLayer as unknown[]).length).toBeGreaterThan(0); // events queue meanwhile
    window.dispatchEvent(new Event("pointerdown"));
    const s = document.getElementById("ga4") as HTMLScriptElement;
    expect(s).toBeTruthy();
    expect(s.src).toContain("G-TEST");
    expect(s.async).toBe(true);
  });

  it("asks for no analytics cookie in the EEA, the UK and Switzerland, and allows it elsewhere", () => {
    window.dataLayer = [];
    initGa("G-TEST");
    const calls = (window.dataLayer as ArrayLike<unknown>[]).map((a) => Array.from(a));
    const defaults = calls.filter((c) => c[0] === "consent" && c[1] === "default").map((c) => c[2] as { analytics_storage: string; ad_storage: string; region?: string[] });
    const regional = defaults.find((d) => d.region)!;
    const general = defaults.find((d) => !d.region)!;
    expect(regional.analytics_storage).toBe("denied");
    expect(general.analytics_storage).toBe("granted");
    expect(defaults.map((d) => d.ad_storage)).toEqual(["denied", "denied"]);
    expect(regional.region).toHaveLength(32); // 27 EU + Iceland, Liechtenstein, Norway + UK + Switzerland
    expect(new Set(regional.region).size).toBe(32);
    expect(regional.region).toEqual(expect.arrayContaining(["DE", "FR", "IE", "NO", "GB", "CH"]));
    expect(regional.region).not.toContain("IN");
    expect(calls.findIndex((c) => c[0] === "config")).toBeGreaterThan(calls.map((c) => c[0]).lastIndexOf("consent")); // defaults come before the tag is configured
    window.dispatchEvent(new Event("pointerdown")); // uses up this tag's listeners, so they cannot fire in a later test
  });

  it("never loads the script for an automated browser, even after a touch", () => {
    expect(looksAutomated({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120" })).toBe(true);
    expect(looksAutomated({ userAgent: "Mozilla/5.0 Chrome/120", webdriver: true })).toBe(true);
    expect(looksAutomated({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" })).toBe(true);
    expect(looksAutomated({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17 Safari/605.1.15" })).toBe(false);
    Object.defineProperty(navigator, "webdriver", { value: true, configurable: true });
    initGa("G-TEST");
    window.dispatchEvent(new Event("pointerdown"));
    expect(document.getElementById("ga4")).toBeNull();
    Object.defineProperty(navigator, "webdriver", { value: false, configurable: true });
  });

  it("tags a Linux headless UA as a bot and keeps a search query as the source", () => {
    const bot = audienceParams(
      { userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120", language: "en", platform: "Linux x86_64", webdriver: true },
      { href: "https://x.test/player/1?utm_source=twitter", search: "?utm_source=twitter" },
      { referrer: "", title: "x" },
    );
    expect(bot.is_bot).toBe(1);
    expect(bot.traffic_source).toBe("twitter");
    expect(bot.device_category).toBe("desktop");
    const person = audienceParams(
      { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", language: "en-GB", platform: "iPhone" },
      { href: "https://x.test/", search: "" },
      { referrer: "https://www.google.com/search?q=x", title: "x" },
    );
    expect(person.is_bot).toBe(0);
    expect(person.device_category).toBe("mobile");
    expect(person.traffic_source).toBe("www.google.com");
    expect(person.traffic_medium).toBe("referral");
  });
});
