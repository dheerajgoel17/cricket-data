import { afterEach, describe, expect, it, vi } from "vitest";
import { blogIndexHref, blogSectionHref, blogStoryHref, isBlogHost, productHref } from "./blog-host";

const at = (hostname: string, port = "") => vi.stubGlobal("location", { hostname, protocol: "https:", port });

describe("Journal host", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lives under /blog on the product host", () => {
    at("fancy.example");
    expect(isBlogHost()).toBe(false);
    expect(blogIndexHref()).toBe("/blog");
    expect(blogStoryHref("a-story")).toBe("/blog/a-story");
    expect(blogSectionHref("Field notes")).toBe("/blog?c=Field%20notes");
    expect(productHref("/props")).toBe("/props");
  });

  it("lives at the root of a blog. host and links back to the product host", () => {
    at("blog.fancy.example");
    expect(isBlogHost()).toBe(true);
    expect(blogIndexHref()).toBe("/");
    expect(blogStoryHref("a-story")).toBe("/a-story");
    expect(blogSectionHref("Explainer")).toBe("/?c=Explainer");
    expect(productHref("/props")).toBe("https://fancy.example/props");
  });
});
