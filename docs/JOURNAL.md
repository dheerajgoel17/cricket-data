# Fancy.cash Journal (the blog)

**The Journal is its own site in Fancy.cash colours, the way a bookmaker's news site sits beside its sportsbook.** It is the Fancy.cash blog: tips when there are some, and also tipster news, the tipster competition, tipster track records, explainers and product updates. It has its own header (brand, sections, one button back to the stats), its own footer and no product chrome (no Shell, tab bar, search, filters or stats rail). A direct visit does not wait for the stats data files.

**Hosts.** On the product host it lives at `/blog` and `/blog/<slug>`. On a `blog.` host (for example `blog.<your domain>`, added to the same Vercel project as a domain) it lives at the root: `/` and `/<slug>`, set by the two host-conditioned rewrites in `site/vercel.json`; `isBlogHost` in `site/src/lib/blog-host.ts` makes the app render the Journal routes and build every link for the host it is on (`blogStoryHref`, `blogSectionHref`, `productHref`). `/blog/...` on the blog host redirects to the root form. Static HTML, canonicals and the sitemap are still the `/blog/...` pages on the product host: when the subdomain goes live, decide whether its canonical is the blog host (then `seo.mjs` and `build_sitemap` need a blog base URL) or the product host (nothing to change). Setting up the domain (DNS, adding it in Vercel) is done by hand.

## Design at a glance

The Journal uses the app's own tokens, fonts, dark canvas, cards, tables, skeletons and motion (`site/src/index.css`, `components/ui`, `components/app/page.tsx`, `lib/motion.ts`); it has no stylesheet of its own except `.journal-prose` in `index.css` for Markdown stories. It is a separate site only in its frame: a slim sticky header (brand, This week / This month, an `Open fancy.cash` button) and a footer (records, product links, disclaimer), no sidebar or tab bar (`JournalLayout` in `site/src/pages/Blog.tsx`).

- **Home:** a general blog feed under section chips (Latest, Tipster reports, then each story category). The live weekly and monthly records are two cards among the stories (the cover carries its date range, the headline numbers load under it); the weekly and monthly archive lists sit below. Tips, news and explainers are Markdown stories in the same feed.
- **Report article:** plain blog text: headline, cover with its date, a Key points box, paragraphs, then simple tables (leaderboard, day by day or week by week, markets, price bands, picks) and a short written note on each tipster's form (streak, cold run, off a cold start). No charts, tiles or scroll animations. A skeleton shaped like the article shows while the figures are counted.
- **Separate articles:** every week and every month is its own page; there is no week or month switcher.
- **Price chips:** write a decimal price as `[[1.85]]` in Markdown. Decimal only; a chip is market data, never a recommendation (rule 1).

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
- price chips: `[[1.85]]`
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

## Tipster reports (weekly and monthly)

`/blog/tipster-report-week` and `/blog/tipster-report-month` are always the running week (Monday to Sunday) and calendar month, India time, rebuilt in the browser every minute from settled tips (`GET /api/tips?record=1&from=&to=`: settled and open tips of the window, no post text). Past windows keep a permanent page: `tipster-report-week-2026-12-14` (the Monday), `tipster-report-month-2026-11`. All figures are counted in `site/packages/engine/tip-report.js` (hand-computed tests in `site/tests/tip-report.test.mjs`); the sentences only report them. A pick belongs to the window it was posted in. Form tags: streak (3+ wins in a row to close), cold (3+ losses), off a cold start (opened 0-3 or worse, finished in profit), faded, back in form, too few picks (under 3 decided). Covers are `site/public/blog/covers/tipster-{week,month}.webp`. A story's share image is its own `cover` (fallback `notebook.svg`); crawlers read it from the pre-rendered head (`seo.mjs`). Social networks do not render SVG, so give a story a PNG, JPG or WebP cover if it should preview.

## Implementation map

| Piece | File |
| --- | --- |
| Markdown/frontmatter parser, reading time | `site/packages/engine/blog.js` |
| Post loader, metadata helpers | `site/src/lib/blog.ts` |
| Index and story UI | `site/src/pages/Blog.tsx` |
| Scoped editorial design | `site/src/pages/blog.css` |
| Routes (`/blog`, `/blog/:slug`; `/`, `/:slug` on a `blog.` host) | `site/src/App.tsx` (outside `Shell`), `site/src/lib/blog-host.ts`, `site/vercel.json` |
| Direct-visit data bypass | `site/src/lib/data.tsx`, `site/src/main.tsx` |
| Static HTML, Article JSON-LD | `site/scripts/seo.mjs` |
| Sitemap URLs | `src/cricket_site/build.py` → `build_sitemap` |
| Seed content and covers | `site/content/blog/`, `site/public/blog/covers/` |
