# Fancy Journal (the blog)

**URL: `/blog` on fancy.cash.** It is deliberately a different publication from the stats site: warm paper, ink rules, a separate Fancy *Journal* masthead, editorial serif copy, numbered dispatches, and square black buttons. It does not render the app Shell (sidebar, tab bar, header, search or filters) and a direct visit does not wait for the stats data files.

`blog.fancy.cash` is not configured here. If it is wanted later, map that host to the same site and redirect its root to `/blog`; the canonical URL and `og:url` are built from the current path, so change those to the subdomain before treating it as the canonical address.

## Design at a glance

![Fancy Journal index](readme/journal.jpg)

![Fancy Journal story](readme/journal-story.jpg)

- **Type:** Barlow Condensed is the display face (masthead, headlines, kickers, tables); Georgia is the reading face. The design tokens/type scale of the product remain untouched.
- **Palette:** cream `#f3eedf`, ink `#111813`, vermilion `#df3f20`, deep green `#173f31`. Brand green is deliberately only a note in the artwork — the Journal is not a dark app theme.
- **Index (`/blog`):** top strap, masthead, one large cover story, a `Fresh from the notebook` grid with category filters (`.fj-topics`), a manifesto band and a dark footer.
- **Story (`/blog/<slug>`):** breadcrumb, centred display headline, standfirst and byline, a 1200 × 630 cover, a 690 px Georgia reading column with a drop cap, styled blockquotes, image figures with captions, responsive data tables, ordered/unordered lists, code and links, then next-story cards.
- **Motion:** a short rise-in for the lead copy; a thin reading-progress line on stories. `prefers-reduced-motion` turns all motion off.
- **Responsive:** sport is read on a phone first. The cover story, cards, table wrapper and manifesto collapse to one column at 700 px; there is horizontal scroll only inside the table wrapper.

The blog styling lives in [`site/src/pages/blog.css`](../site/src/pages/blog.css) and is scoped under `.fj` (plus `html.fj-on` only while a blog route is mounted). `useJournalMeta` adds that class and resets `theme-color` to the paper colour; leaving the route removes it. The design-system changelog has an entry for this sub-brand.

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
coverAlt: "A huge 80% on a dark green scoreboard"
featured: true
tags: ["rules", "explained"]
---
```

- `title`, `slug`, `excerpt`, `category`, `date`, `author`, `cover` and `coverAlt` are the publication fields. Only one story should have `featured: true` (the newest featured story is the cover story).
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
