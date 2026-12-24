import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildKind, compareVersions, isDue, parseRelease, RECHECK_MS, RETRY_MS, shouldPrompt } from "@/lib/update-version";

const URL = "https://example.invalid/app.apk";
const file = (latest: unknown, min: unknown = "0.0.0", url: unknown = URL) => ({ android: { latest, min, url } });

describe("compareVersions", () => {
  it("compares place by place, as numbers", () => {
    expect(compareVersions("0.3.0", "0.3.0")).toBe(0);
    expect(compareVersions("0.3", "0.3.0")).toBe(0);
    expect(compareVersions("v0.9.0", "0.10.0")).toBe(-1);
    expect(compareVersions("1.0.0", "0.99.99")).toBe(1);
  });
  it("is null for what is not a version", () => {
    for (const bad of ["", "latest", "0.3.0-beta", "1..2", undefined, 3]) expect(compareVersions(bad, "1.0.0")).toBeNull();
  });
});

describe("build update", () => {
  const kind = (installed: string, doc: unknown) => buildKind(installed, parseRelease(doc, "android"));
  it("is required below the minimum, optional below the latest, else nothing", () => {
    expect(kind("0.2.0", file("0.4.0", "0.3.0"))).toBe("required");
    expect(kind("0.3.0", file("0.4.0", "0.3.0"))).toBe("optional");
    expect(kind("0.4.0", file("0.4.0", "0.3.0"))).toBe("none");
    expect(kind("0.5.0", file("0.4.0", "0.3.0"))).toBe("none");
  });
  it("fails open", () => {
    for (const doc of [null, "<html>", {}, { android: null }, { ios: file("9.0.0").android }, file("soon"), file("9.0.0", "9.0.0", ""), file("9.0.0", "9.0.0", "http://example.invalid/a")]) expect(kind("0.3.0", doc)).toBe("none");
    expect(kind("", file("9.0.0", "9.0.0"))).toBe("none"); // the installed version is unknown
  });
  it("ignores a minimum that is above the latest or not a version", () => {
    expect(kind("0.3.0", file("0.4.0", "4.0.0"))).toBe("optional");
    expect(kind("0.3.0", file("0.4.0", "soon"))).toBe("optional");
  });
  it("offers an optional update once per published version", () => {
    const r = parseRelease(file("0.4.0"), "android");
    expect(shouldPrompt("optional", r, undefined)).toBe(true);
    expect(shouldPrompt("optional", r, "0.4.0")).toBe(false);
    expect(shouldPrompt("optional", r, "0.3.5")).toBe(true);
    expect(shouldPrompt("none", r, undefined)).toBe(false);
  });
});

it("asks again after half an hour, or a minute after a failure", () => {
  expect(isDue(null, 0)).toBe(true);
  expect(isDue({ at: 0, ok: true }, RECHECK_MS - 1)).toBe(false);
  expect(isDue({ at: 0, ok: true }, RECHECK_MS)).toBe(true);
  expect(isDue({ at: 0, ok: false }, RETRY_MS)).toBe(true);
  expect(isDue({ at: 10_000, ok: true }, 0)).toBe(true); // the clock was set back
});

it("the published file locks nobody out of the app as it is", () => {
  const doc = JSON.parse(readFileSync(join(__dirname, "../../../config/app_release.json"), "utf8"));
  const version = JSON.parse(readFileSync(join(__dirname, "../../app.json"), "utf8")).expo.version;
  const r = parseRelease(doc, "android")!;
  expect(r).not.toBeNull();
  expect(compareVersions(r.latest, version)).not.toBe(1);
  expect(buildKind(version, r)).not.toBe("required");
  expect(doc.android.min === "" || compareVersions(doc.android.min, doc.android.latest) !== 1).toBe(true);
});
