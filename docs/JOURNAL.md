# Fancy.cash Journal (the blog)

**The Journal is its own site, the way a bookmaker's news site is separate from its sportsbook.** It is the Fancy.cash blog: tips when there are some, and also tipster news, the tipster competition, tipster track records, explainers and product updates. It has its own header (brand, sections, one button back to the stats), its own footer and no product chrome (no Shell, tab bar, search, filters or stats rail). A direct visit does not wait for the stats data files.

**Hosts.** On the product host it lives at `/blog` and `/blog/<slug>`. On a `blog.` host (for example `blog.<your domain>`, added to the same Vercel project as a domain) it lives at the root: `/` and `/<slug>`, set by the two host-conditioned rewrites in `site/vercel.json`; `isBlogHost` in `site/src/lib/blog-host.ts` makes the app render the Journal routes and build every link for the host it is on (`blogStoryHref`, `blogSectionHref`, `productHref`). `/blog/...` on the blog host redirects to the root form. Static HTML, canonicals and the sitemap are still the `/blog/...` pages on the product host: when the subdomain goes live, decide whether its canonical is the blog host (then `seo.mjs` and `build_sitemap` need a blog base URL) or the product host (nothing to change). Setting up the domain (DNS, adding it in Vercel) is done by hand.

## Design at a glance

**Light page, dark chrome:** the page is white (`#fff`, soft green-grey surfaces, dark ink) with the brand green for fills and a deeper green (`--fj-green`) for text accents; the header and footer stay the product's dark. The dark cover posters sit on it as the contrast. This is the one place the Journal departs from the product's dark canvas, on purpose: it reads like a news site, not the app. The dark theme is one variable block in `blog.css` (`.fj`).

Layout follows a sports news site (slim header, section chips, top stories, image-led grid), drawn in Fancy.cash's own dark canvas, green and Satoshi. No third-party colours, assets or copy.

- **Header:** slim sticky bar with a green top edge: the `BrandMark`, the Fancy.cash wordmark with a green `Journal` label, and a `Fancy.cash` button to the stats app. Under it a row of pill chips for the sections (`Latest` plus one per category, `?c=`; sections are the categories used in the stories' frontmatter).
- **Home:** `Top Stories` (the featured story: large cover left, headline, standfirst and meta right), then a `Latest` two-column grid of flat, image-led tiles (16:9 cover, bold headline, `Category • 3d ago` meta). One column on a phone. A section page is a title and the same grid. Times are by day (`Today`, `3d ago`, then the date).
- **Story:** breadcrumb, category chip, bold headline, byline and reading time, the cover, a **Key points** card (standfirst in bold, green-dot bullets), the Satoshi reading column (`h2` sections divided by hairlines), teal price chips, a market-data notice, share links and a rail of numbered headlines and a Fancy.cash promo; `Keep reading` tiles below.
- **Price chips:** write a decimal price as `[[1.85]]` in Markdown. Decimal only; a chip is market data, never a recommendation (rule 1).
- **Type:** Satoshi, 700 for headlines.
- **Motion:** a thin reading-progress line and a slow image zoom on hover; `prefers-reduced-motion` turns them off.
- **Responsive:** rail and top stories stack under 1100 px; the header, tiles and feed collapse again under 720 px.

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
