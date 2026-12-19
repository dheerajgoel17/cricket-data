# Fancy.cash Journal (the blog)

**URL: `/blog` on fancy.cash.** The Journal is Fancy.cash's editorial surface: same brand mark, dark canvas, brand green, Satoshi and Barlow Condensed as the product, with a more magazine-like layout and without the stats Shell (sidebar, tab bar, header, search or filters). A direct visit does not wait for the stats data files.

`blog.fancy.cash` is not configured here. If it is wanted later, map that host to the same site and redirect its root to `/blog`; the canonical URL and `og:url` are built from the current path, so change those to the subdomain before treating it as the canonical address.

## Design at a glance

![Fancy.cash Journal index](readme/journal.jpg)

![Fancy.cash Journal story](readme/journal-story.jpg)

- **Brand:** the real Fancy.cash mark (`BrandMark`) plus a Fancy.cash wordmark and a green `Journal` label. The top strap says Fancy.cash Journal; there is no separate publication name.
- **Palette:** the product's own `--background` (#0C0C0E), `--card` (#1C1C1E), `--primary` (#27DA8E), `--muted-foreground` and border tokens. White display type, green kickers/links, a subtle green radial wash at the top; no warm paper or second palette.
- **Type:** Satoshi is the reading face; Barlow Condensed is the display face (headlines, kickers, table headers, buttons). This is the same pairing as the product.
- **Index (`/blog`):** green brand strap, a masthead with the Fancy.cash mark, one large cover story, a `Fresh from the notebook` grid with pill category filters, a manifesto band and a product-toned footer.
- **Story (`/blog/<slug>`):** breadcrumb, centred display headline, standfirst and byline, optional **Key points** summary, 1200 × 630 cover, a 690 px Satoshi reading column with a green drop cap, styled blockquotes, image figures with captions, responsive data tables, ordered/unordered lists, code and links, then next-story cards.
- **Reference structure:** the supplied match-tips article (headline → deck → short key-points summary → byline/date → scannable subheads and quick verdict) informed the story header: `keyPoints` is the four-bullet at-a-glance summary. The visual identity and all components remain Fancy.cash's.
- **Motion:** a short rise-in for lead copy and a thin green reading-progress line. `prefers-reduced-motion` turns motion off.
- **Responsive:** sport is read on a phone first. The cover story, cards, takeaway panel, table wrapper and manifesto collapse to one column at 700 px; only the table wrapper scrolls horizontally.

The blog styling lives in [`site/src/pages/blog.css`](../site/src/pages/blog.css) and is scoped under `.fj` (plus `html.fj-on` only while a blog route is mounted). `useJournalMeta` adds that class, switches `theme-color` to the product canvas and restores it when leaving. The design-system changelog has entries for this surface.

## Writing a story

Add a Markdown file to `site/content/blog/`. The filename is the fallback slug. Use this frontmatter:

```md
---
slug: "the-80-percent-rule"
title: "The 80% rule, without the small print"
excerpt: "One-sentence standfirst used on cards, in search and in link previews."
category: "Explainer"
date: "2026-12-18"
author: "The Fancy Desk"
cover: "/blog/covers/eighty.svg"
coverAlt: "A huge green 80% on a black scoreboard"
featured: true
tags: ["rules", "explained"]
keyPoints: ["The 80% rule is a minimum, not a guarantee", "It is about a match cut short from outside, not a side bowled out early", "Check the scheduled overs and the balls actually bowled before reading the result"]
---
```

- `title`, `slug`, `excerpt`, `category`, `date`, `author`, `cover` and `coverAlt` are the publication fields. Only one story should have `featured: true` (the newest featured story is the cover story).
- `keyPoints` is an optional array of 2–4 short bullets. It renders as the green-accented Key points box under the standfirst (the at-a-glance layer of the supplied match-tips reference).
- `readingMinutes` is computed from the body (220 words a minute, minimum 1) unless you put a number in frontmatter.
- `tags` are optional.

### Supported Markdown

The parser in [`site/packages/engine/blog.js`](../site/packages/engine/blog.js) is intentionally small. It supports:

- `##`, `###`, `####` headings (with anchor ids)
- paragraphs, **bold**, *italic*, inline code and links
- ordered, unordered and nested-by-indent lists
- blockquotes and horizontal rules
- fenced code blocks
- pipe tables (they get a tabindex wrapper for horizontal scrolling): use a separator row such as `| --- | ---: |`
- image figures: `![Alt text](/blog/covers/scorebook.svg "Caption")` on their own line
- bare URLs are not linkified; write `[label](url)`. Unknown HTML is escaped as text.

Video embeds are not part of this pass. The article schema leaves room for a future video block without changing the index or the story template.

### Images

Put image files under `site/public/blog/…` and reference them with a root path such as `/blog/covers/notebook.svg`. The seed covers are 1200 × 630 SVGs (also usable as `og:image`); an inline image may use any sensible aspect ratio. Use descriptive alt text. There is no upload UI: the repository is the CMS.

### Publishing

1. Create or edit `site/content/blog/<slug>.md` (plus an image if needed).
2. `cd site && npm test && npm run build` — the build fails loudly on malformed frontmatter.
3. Open a PR and merge to main. The normal site workflow publishes the static story HTML, the `/blog` index, `/blog/<slug>` metadata and crawler body, Article/Breadcrumb JSON-LD, and adds `/blog` plus each slug to the sitemap.
4. No database, server or CMS is involved. The page reads the posts from the Vite bundle; search and link previews read the pre-rendered HTML.

The story appears at `/blog/<slug>` automatically; no index edit is needed. To preview locally run `cd site && npm run dev` and open `/blog`.

## Implementation map

| Piece | File |
| --- | --- |
| Markdown/frontmatter parser, reading time | `site/packages/engine/blog.js` |
| Post loader, metadata helpers | `site/src/lib/blog.ts` |
| Index and story UI | `site/src/pages/Blog.tsx` |
| Scoped editorial design | `site/src/pages/blog.css` |
| Routes (`/blog`, `/blog/:slug`) | `site/src/App.tsx` (outside `Shell`) |
| Direct-visit data bypass | `site/src/lib/data.tsx`, `site/src/main.tsx` |
| Static HTML, Article JSON-LD | `site/scripts/seo.mjs` |
| Sitemap URLs | `src/cricket_site/build.py` → `build_sitemap` |
| Seed content and covers | `site/content/blog/`, `site/public/blog/covers/` |
