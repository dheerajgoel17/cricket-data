import { describe, expect, it } from "vitest";
import { BLOG_POSTS, splitStory } from "./blog";

describe("splitStory", () => {
  it("cuts at the heading nearest the middle and loses nothing", () => {
    const html = "<p>intro</p><h2>One</h2><p>aaaa</p><h2>Two</h2><p>bbbb</p><h2>Three</h2><p>cccc</p>";
    const [top, rest] = splitStory(html);
    expect(rest.startsWith("<h2>Two")).toBe(true);
    expect(top + rest).toBe(html);
  });
  it("leaves a short story whole", () => { const html = "<h2>One</h2><p>a</p><h2>Two</h2><p>b</p>"; expect(splitStory(html)).toEqual([html, ""]); });
  it("keeps every published story complete", () => { for (const p of BLOG_POSTS) expect(splitStory(p.html).join("")).toBe(p.html); });
});
