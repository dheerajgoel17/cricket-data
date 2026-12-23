# Fancy.cash Blog

**The blog is its own editorial surface in Fancy.cash colours.** It currently carries weekly and monthly cricket tipster reports; Markdown stories can be published later. It has its own header and footer, with no product Shell or tab bar. A direct visit does not wait for the stats data files.

**Hosts.** On the product host it lives at `/blog` and `/blog/<slug>`. On a `blog.` host (for example `blog.<your domain>`, added to the same Vercel project as a domain) it lives at the root: `/` and `/<slug>`, set by the two host-conditioned rewrites in `site/vercel.json`; `isBlogHost` in `site/src/lib/blog-host.ts` makes the app render the blog routes and build every link for the host it is on (`blogStoryHref`, `blogSectionHref`, `productHref`). `/blog/...` on the blog host redirects to the root form. Static HTML, canonicals and the sitemap are still the `/blog/...` pages on the product host: when the subdomain goes live, decide whether its canonical is the blog host (then `seo.mjs` and `build_sitemap` need a blog base URL) or the product host (nothing to change). Setting up the domain (DNS, adding it in Vercel) is done by hand.

## Design at a glance

The blog uses the product's dark tokens: elevated canvas, card surfaces, white text, muted metadata and a green masthead. The supplied cricket blog reference informs the layout without changing Fancy.cash colors. Existing green cricket-ball covers retain the brand. A two-row header, two current report cards and compact dated story teasers give the listing a news-site hierarchy. There is no sidebar, ad placement, stats Shell, category tab bar or view-all link. `BlogLayout`, `BlogArticleFrame`, `BlogCover`, `BlogSectionHeading`, `BlogKeyPoints` and `BlogDataTable` live in `site/src/components/app/blog-editorial.tsx` and use shared shadcn Card, Button and Table primitives. The blog's page-shaped loading fallback and report skeleton use static token-colored blocks; Markdown and live report tables share one flat table treatment.

- **Home:** a cricket-wide title, the current weekly and monthly reports, then every finished week and month as a compact story teaser in date order. There are no seed articles or extra navigation step to reach older reports.
- **Report article:** category, headline and byline lead; the branded cover, author card and standfirst follow in one 900px desktop column. Related reports sit below the article. The body reads like a period-specific story: key points, the week's or month's context, open calls, up to six settled calls drawn from recent results, largest moves and different tipsters, the busiest markets, every tracked tipster's form and timeline prose with one supporting table. Public post notes are attributed. No record appendix, charts or scroll animations. A skeleton shaped like the article shows while the figures are counted.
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
- `tags` are optional. They choose the related links a crawler sees under each story.
- `updated` (`YYYY-MM-DD`, optional) is the day of a later edit: it becomes the modified date in the structured data and the sitemap.
- `coverLines` (three headline lines) lets `scripts/match_cover.py` draw the cover of a story that is not a match preview.
- Keep `title` to about 60 characters; search results cut off the rest.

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

Put image files under `site/public/blog/…` and reference them with a root path such as `/blog/covers/tipster-week.webp`. Covers use the same dark green, cricket ball and bold type treatment as the tipster report images; only the related headline changes. An inline image may use any sensible aspect ratio. Use descriptive alt text. There is no upload UI: the repository is the CMS.

### Publishing

1. Create or edit `site/content/blog/<slug>.md` (plus an image if needed).
2. `cd site && npm test && npm run build` — the build fails loudly on malformed frontmatter.
3. Open a PR and merge to main. The normal site workflow publishes the static story HTML, the `/blog` index, `/blog/<slug>` metadata and crawler body, Article/Breadcrumb JSON-LD, and adds `/blog` plus each slug to the sitemap.
4. No database, server or CMS is involved. The page reads the posts from the Vite bundle; search and link previews read the pre-rendered HTML.

The story appears at `/blog/<slug>` automatically; no index edit is needed. To preview locally run `cd site && npm run dev` and open `/blog`.

## Tipster reports (weekly and monthly)

`/blog/tipster-report-week` and `/blog/tipster-report-month` are always the running week (Monday to Sunday) and calendar month, India time, rebuilt in the browser every minute from settled tips (`GET /api/tips?record=1&from=&to=`: settled and open tips of the window, plus a cleaned short note when a public post has one). A local preview pointed at an older production API reads bounded date slices from the regular tips feed; it fails rather than publish partial totals if a slice reaches the feed cap. Past windows keep their own permanent articles: `tipster-report-week-2026-12-14` (the Monday), `tipster-report-month-2026-11`. There is no period switcher. All figures are counted in `site/packages/engine/tip-report.js` (hand-computed tests in `site/tests/tip-report.test.mjs`); the sentences only report them. A pick belongs to the window it was posted in. A numeric `result_value` marks a recorded result; a null result on a settled position marks a linked close, whose combined units are counted once. The article names that distinction instead of saying every pick came from a scorecard. Public post notes are attributed to the tipster; private transcripts and raw post text are never sent in the report response. The article asks the existing match news endpoint about one clearly named fixture, then shows up to two source links only when dated near the report window and explicitly mentioning both sides. A missing note or match news is omitted, never filled with guessed context. Form tags: streak (3+ wins in a row to close), cold (3+ losses), off a cold start (opened 0-3 or worse, finished in profit), faded, back in form, too few picks (under 3 decided). Covers are `site/public/blog/covers/tipster-{week,month}.webp`. A story's share image is its own `cover`; crawlers read it from the pre-rendered head (`seo.mjs`).

## Implementation map

| Piece | File |
| --- | --- |
| Markdown/frontmatter parser, reading time | `site/packages/engine/blog.js` |
| Post loader, metadata helpers | `site/src/lib/blog.ts` |
| Index and story UI | `site/src/pages/Blog.tsx`, `site/src/components/app/blog-editorial.tsx` |
| Scoped editorial design | `.journal*` rules in `site/src/index.css` |
| Routes (`/blog`, `/blog/:slug`; `/`, `/:slug` on a `blog.` host) | `site/src/App.tsx` (outside `Shell`), `site/src/lib/blog-host.ts`, `site/vercel.json` |
| Direct-visit data bypass | `site/src/lib/data.tsx`, `site/src/main.tsx` |
| Static HTML, Article JSON-LD | `site/scripts/seo.mjs` |
| Sitemap URLs | `src/cricket_site/build.py` → `build_sitemap` |
| Story content and covers | `site/content/blog/`, `site/public/blog/covers/` |
