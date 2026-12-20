import test from "node:test";
import assert from "node:assert/strict";
import { markdownToHtml, parseBlogDocument, readingMinutes, headingSlug } from "@cricket/engine/blog.js";

test("blog frontmatter and Markdown tables, images, links and lists", () => {
  const doc = parseBlogDocument(`---
title: "A story"
slug: "a-story"
date: "2026-12-19"
category: "Guide"
tags: ["cricket", "markets"]
keyPoints: ["First point", "Second point"]
draft: false
---
# ignored title line

## The 80% rule

Odds are **not** a promise. See [the glossary](/glossary) and \`80%\`.

![A scorebook](/blog/covers/scorebook.svg "A caption")

| Overs | 80% | Stands? |
| ---: | ---: | :--- |
| 50 | 40 | Yes |
| 20 | 16 | At 16 |

- One
- Two

> A pull quote with *emphasis*.

\`\`\`txt
raw <tag>
\`\`\`
`, "fallback");
  assert.equal(doc.title, "A story");
  assert.equal(doc.slug, "a-story");
  assert.deepEqual(doc.tags, ["cricket", "markets"]);
  assert.deepEqual(doc.keyPoints, ["First point", "Second point"]);
  assert.equal(doc.draft, false);
  const html = markdownToHtml(doc.body);
  assert.match(html, /<h2 id="the-80-rule">The 80% rule<\/h2>/);
  assert.match(html, /<strong>not<\/strong>/);
  assert.match(html, /<a href="\/glossary">the glossary<\/a>/);
  assert.match(html, /<code>80%<\/code>/);
  assert.match(html, /<figure class="fj-figure"><img src="\/blog\/covers\/scorebook.svg" alt="A scorebook" loading="lazy" \/><figcaption>A caption<\/figcaption><\/figure>/);
  assert.match(html, /<div class="fj-table-wrap"[^>]*><table class="fj-table">/);
  assert.match(html, /<th scope="col">Overs<\/th>/);
  assert.match(html, /<td>50<\/td><td>40<\/td><td>Yes<\/td>/);
  assert.match(html, /<ul><li>One<\/li><li>Two<\/li><\/ul>/);
  assert.match(html, /<blockquote><p>A pull quote with <em>emphasis<\/em>\.<\/p><\/blockquote>/);
  assert.match(html, /<pre><code class="language-txt">raw &lt;tag&gt;<\/code><\/pre>/);
});

test("a price in double brackets becomes a price chip, not inside code", () => {
  assert.match(markdownToHtml("At [[1.85]] it needs 54%."), /<span class="fj-price">1\.85<\/span>/);
  assert.doesNotMatch(markdownToHtml("`[[1.85]]`"), /fj-price/);
});

test("unknown HTML is escaped and bare image markdown becomes a figure; reading time is at least one", () => {
  assert.equal(markdownToHtml("<script>x</script>"), "<p>&lt;script&gt;x&lt;/script&gt;</p>");
  assert.match(markdownToHtml("![Alt](/x.png)"), /<figure class="fj-figure"><img src="\/x.png"/);
  assert.equal(readingMinutes("word ".repeat(300)), 1);
  assert.equal(headingSlug("What’s the 80% rule?"), "whats-the-80-rule");
  assert.throws(() => parseBlogDocument("no frontmatter"), /frontmatter/);
});
