import { appPathFor, pathOf, webUrlFor } from "@/lib/web-links";

describe("links to the site", () => {
  it("keeps the path part of a full link", () => {
    expect(pathOf("https://example.test/players?q=ab")).toBe("/players?q=ab");
    expect(pathOf("fancycash://player/3")).toBe("/player/3");
    expect(pathOf("/props")).toBe("/props");
  });

  it("sends the site's pages with another name in the app to that screen", () => {
    expect(appPathFor("https://example.test/players")).toBe("/search");
    expect(appPathFor("/teams")).toBe("/search");
    expect(appPathFor("/stats")).toBe("/leagues");
    expect(appPathFor("/fixtures")).toBe("/");
    expect(appPathFor("/venue/12/preview")).toBe("/venue/12");
  });

  it("leaves every other link as it came, so the app's own screens and the not-found screen get it", () => {
    for (const url of ["/player/3", "/fixture/a-b-1/fancy", "/odds", "/glossary", "https://example.test/about"]) expect(appPathFor(url)).toBe(url);
  });

  it("builds the web address only for a secure site address", () => {
    expect(webUrlFor("https://example.test/", "/odds")).toBe("https://example.test/odds");
    expect(webUrlFor("", "/odds")).toBe("");
    expect(webUrlFor("/__site", "/odds")).toBe("");
  });
});
