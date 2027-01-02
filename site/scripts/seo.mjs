// After `vite build`: gives the pages search engines should find their own HTML (title, description, canonical link, share tags, structured data and a short
// text body that the app replaces on load), so a crawler or a link preview sees the page without running the app. Static pages, the upcoming fixtures and the
// biggest players, teams and competitions of the sitemap. Every other path still gets the app's shell (dist/index.html), which sets its tags in the browser.
import { logoSvg } from "../packages/engine/logo.js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { markdownToHtml, parseBlogDocument } from "../packages/engine/blog.js";
import { BRAND, DEFAULT_DESC, ROUTES, TAGLINE, UNLISTED, clipDesc, fullTitle, pageMeta, shareMetas } from "../src/lib/seo.js";
import { bodyHtml, wrapBody } from "../src/lib/seo-body.js";
import { bookFixtures, fixtureInBooks } from "@cricket/engine/live.js";
import { isFixtureId, keepMsFor } from "@cricket/engine/lines.js";
import { cardPath } from "@cricket/engine/card-path.js";
import { reportWindow } from "@cricket/engine/tip-report.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const LIMITS = { player: 300, team: 150, league: 100, venue: 150 };

/** The head tags of one page. `url` is absolute when SITE_URL is known; without it there is no canonical link or absolute image. */
export function headTags({ title, description, url = "", image = "", type = "website", noindex = false, jsonld = [], ogUrl = "", imageSize = null, extra = [] }) {
  const t = fullTitle(title);
  const share = shareMetas({ title: t, description, url: ogUrl || url, image, alt: t });
  if (type && type !== "website") share[0] = ["property", "og:type", type];
  if (imageSize) for (const s of share) {
    if (s[1] === "og:image:width") s[2] = String(imageSize[0]);
    if (s[1] === "og:image:height") s[2] = String(imageSize[1]);
  }
  return [
    `<title>${esc(t)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large"}" />`,
    url ? `<link rel="canonical" href="${esc(url)}" />` : "",
    ...[...share, ...extra].map(([attr, key, value]) => `<meta ${attr}="${key}" content="${esc(value)}" />`),
    image ? `<link rel="image_src" href="${esc(image)}" />` : "",
    ...jsonld.map(ld),
  ].filter(Boolean).join("\n    ");
}

export const JOURNAL_DIR = join(import.meta.dirname, "..", "content", "blog");
/** Every blog story, from the same Markdown files the app imports. */
export function journalPosts() {
  if (!existsSync(JOURNAL_DIR)) return [];
  return readdirSync(JOURNAL_DIR).filter((f) => f.endsWith(".md")).map((file) => {
    const post = parseBlogDocument(readFileSync(join(JOURNAL_DIR, file), "utf8"), file.replace(/\.md$/, ""));
    return { ...post, html: markdownToHtml(post.body) };
  }).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(a.slug).localeCompare(String(b.slug)));
}

/** Story covers are drawn at this size (scripts/match_cover.py), not the share cards' 1200×630. */
const COVER_SIZE = [1672, 941];

/** Up to four other stories, those sharing the most tags first: the links a crawler follows from one story to the next. */
export function relatedPosts(post, posts, n = 4) {
  const tags = new Set(post.tags || []);
  const shared = (p) => (p.tags || []).filter((t) => tags.has(t)).length;
  return posts.filter((p) => p.slug !== post.slug).sort((a, b) => shared(b) - shared(a)).slice(0, n);
}

export function render(template, page) {
  if (!template.includes("<!--seo-head-->") || !template.includes("<!--seo-body-->")) throw new Error("index.html lost its seo markers");
  return template.replace("<!--seo-head-->", headTags(page)).replace("<!--seo-body-->", () => wrapBody(page.body || bodyHtml(page.h1 || page.title, page.description)));
}

/** A first paint older than this is dropped in the browser (the app's own loading cards show instead), so a page built hours ago never shows old matches as live. */
export const SNAPSHOT_MAX_AGE_MS = 90 * 60e3;

/**
 * Only display information already public on Home. The live rail replaces this snapshot.
 * It carries no scores (they would be the build's, not now's), says "In play" for a live match, and its script drops it when it is older than
 * SNAPSHOT_MAX_AGE_MS and writes each start time in the reader's own time zone.
 */
export function homeSnapshot(fixtures, lines, now = Date.now()) {
  const books = bookFixtures(lines);
  const priced = fixtures.filter((f) => isFixtureId(f.id) && !f.noProps && fixtureInBooks(books, f));
  const live = priced.filter((f) => f.status === "Live" && Date.parse(f.start) > now - keepMsFor(f.fmt));
  const upcoming = priced.filter((f) => !["Live", "Started", "Completed"].includes(f.status) && Date.parse(f.start) > now)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const rows = live.length ? live : upcoming.slice(0, 4);
  if (!rows.length) return "";
  const cards = rows.map((f) => {
    const teams = [f.a, f.b].map((name) => `<div class="flex min-w-0 items-center gap-snug"><span aria-hidden="true" class="inline-grid size-9 shrink-0 place-items-center text-caption text-muted-foreground">${esc(String(name).split(/\s+/).slice(0, 3).map((word) => word[0]).join(""))}</span><span class="min-w-0 flex-1 truncate text-body font-emphasis">${esc(name)}</span></div>`).join("");
    const status = f.status === "Live" ? "Live" : "Upcoming";
    const start = new Date(f.start);
    const detail = status === "Live" ? "In play" : `<time datetime="${esc(f.start)}">${esc(start.toUTCString().replace(/:00 GMT$/, " UTC"))}</time>`;
    return `<div role="listitem" class="w-(--fixture-card) shrink-0 snap-start"><a href="/fixture/${esc(f.id)}" class="flex min-h-48 flex-col gap-snug rounded-2xl bg-card p-inset ring-1 ring-inset ring-hairline"><span class="text-footnote font-label text-muted-foreground">${status} · ${esc(f.fmt)}${f.gender === "female" ? " · W" : ""}</span>${teams}<div class="mt-auto flex min-w-0 items-center justify-between gap-snug pt-tight"><div class="grid min-w-0"><span class="truncate text-footnote font-label">${detail}</span><span class="truncate text-caption text-muted-foreground">${esc(f.venue)}</span></div><span class="text-footnote font-label text-primary">Props</span></div></a></div>`;
  }).join("");
  const label = live.length ? "In play" : "Pre-match";
  return `<div id="home-start" data-at="${now}"><div class="hidden h-svh place-items-center lg:grid"><span class="brand-loader" role="progressbar" aria-label="Loading"><i></i><i></i><i></i><i></i></span></div><div class="lg:hidden"><header class="flex h-(--header-h) items-center border-b border-hairline px-gutter"><a href="/" aria-label="Fancy.cash">${logoSvg("full", { accent: "var(--primary)", dot: "var(--primary)", attrs: 'style="display:block;height:2.25rem" aria-hidden="true"' })}</a></header><main class="mx-auto w-full max-w-(--content-max) px-gutter pb-section"><h1 class="sr-only">Cricket fixtures</h1><div class="flex h-12 items-center border-b border-hairline text-callout font-label">${label}</div><section id="home-start-rail" aria-label="Matches" class="pt-stack"><div role="list" aria-label="Match cards" class="-mx-gutter flex snap-x snap-mandatory gap-snug overflow-x-auto px-gutter [scrollbar-width:none]">${cards}</div></section></main></div></div><script>(function(){var s=document.getElementById("home-start");if(location.pathname!=="/"||new URLSearchParams(location.search).has("view")||location.hash.startsWith("#/")||!(Date.now()-Number(s.dataset.at)<${SNAPSHOT_MAX_AGE_MS})){s.remove();return}s.querySelectorAll("time[datetime]").forEach(function(t){try{t.textContent=new Date(t.getAttribute("datetime")).toLocaleString([],{weekday:"short",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",timeZoneName:"short"})}catch(e){}})})()</script>`;
}

const crumbs = (site, items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${site}${path}` })) });

/**
 * The day a match is scheduled to end, as a date: the fixtures carry no end time and a clock time would be a guess. Limited overs end on the day they start (a
 * late one just after midnight UTC), a men's Test on its fifth day, a women's on its fourth. A first-class game may be three or four days, so it gets none.
 */
export function scheduledEnd(f) {
  const start = Date.parse(f.start);
  if (Number.isNaN(start) || f.fmt === "FC") return undefined;
  const ms = f.fmt === "Test" ? (f.gender === "female" ? 3 : 4) * 864e5 : (f.fmt === "ODI" || f.fmt === "O60" ? 8 : 4) * 3600e3;
  return new Date(start + ms).toISOString().slice(0, 10);
}

/** Every page to write: [path (no leading slash), page options]. */
export function pages({ site, index, fixtures, sitemap }) {
  const abs = (p) => (site ? `${site}${p}` : "");
  const image = site ? `${site}/og.png` : "";
  const out = [];
  out.push(["", { title: ROUTES[""].title, description: ROUTES[""].description, url: "", image, // the app shell also serves unknown paths: no canonical here, the app sets it per path
     h1: `${BRAND}: ${TAGLINE}`,
    jsonld: [{ "@context": "https://schema.org", "@type": "WebSite", name: BRAND, url: abs("/") || undefined, description: DEFAULT_DESC, inLanguage: "en" },
      { "@context": "https://schema.org", "@type": "Organization", name: BRAND, url: abs("/") || undefined, logo: site ? `${site}/icon-512.png` : undefined }] }]);
  for (const [seg, r] of Object.entries(ROUTES)) {
    if (!seg) continue;
    out.push([seg, { title: r.title, description: r.description, url: abs(`/${seg}`), image, noindex: !!r.noindex, jsonld: site ? [crumbs(site, [[BRAND, "/"], [r.title, `/${seg}`]])] : [] }]);
  }
  // the legal and contact pages: their own title and text, but still out of the sitemap, the crawler nav and search (as `pageMeta` says in the app)
  for (const seg of ["privacy-policy", "terms-of-use", "contact"]) {
    const r = UNLISTED[seg];
    out.push([seg, { title: r.title, description: r.description, url: abs(`/${seg}`), image, noindex: true }]);
  }
  const posts = journalPosts();
  const blogIndex = out.find(([path]) => path === "blog");
  if (blogIndex) {
    blogIndex[1].body = `<main><p><a href="/">Fancy.cash</a> / Blog</p><h1>Cricket stories &amp; analysis</h1><p>Weekly and monthly cricket reports with published calls, match context and tipster form.</p>${posts.map((p) => `<article><h2><a href="/blog/${esc(p.slug)}">${esc(p.title)}</a></h2><p>${esc(p.excerpt)}</p><p>${esc(p.category)} · ${esc(String(p.date))}</p></article>`).join("")}<article><h2><a href="/blog/tipster-report-week">Weekly tipster report</a></h2></article><article><h2><a href="/blog/tipster-report-month">Monthly tipster report</a></h2></article></main>`;
  }
  for (const p of posts) {
    const path = `/blog/${p.slug}`;
    const title = `${p.title} | ${BRAND}`;
    const description = clipDesc(p.excerpt || pageMeta(path, title).description, 160);
    const modified = p.updated || p.previewUpdated || p.date;
    const related = relatedPosts(p, posts).map((r) => `<li><a href="/blog/${esc(r.slug)}">${esc(r.title)}</a></li>`).join("");
    const cover = p.cover ? `<img src="${esc(p.cover)}" alt="${esc(p.coverAlt || p.title)}" width="${COVER_SIZE[0]}" height="${COVER_SIZE[1]}" />` : "";
    out.push([`blog/${p.slug}`, {
      title, description, url: abs(path), ogUrl: abs(path), image: site ? `${site}${p.cover || "/og.png"}` : "",
      type: "article", h1: p.title, imageSize: p.cover ? COVER_SIZE : null,
      extra: [["property", "article:published_time", p.date], ["property", "article:modified_time", modified], ["property", "article:section", p.category]],
      body: `<main><p><a href="/blog">Fancy.cash Blog</a> / ${esc(p.category)}</p><article><h1>${esc(p.title)}</h1><p><time datetime="${esc(p.date)}">${esc(p.date)}</time> · ${esc(p.author)}</p>${cover}<p>${esc(p.excerpt)}</p>${Array.isArray(p.keyPoints) && p.keyPoints.length ? `<aside aria-label="Key points"><p>Key points</p><ul>${p.keyPoints.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></aside>` : ""}${p.html}</article>${related ? `<nav aria-label="Related stories"><h2>Related stories</h2><ul>${related}</ul></nav>` : ""}</main>`,
      jsonld: [
        { "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.excerpt, datePublished: p.date,
          dateModified: modified, articleSection: p.category, inLanguage: "en", keywords: (p.tags || []).join(", ") || undefined,
          author: { "@type": "Organization", name: p.author },
          publisher: { "@type": "Organization", name: BRAND, url: site || undefined, logo: site ? { "@type": "ImageObject", url: `${site}/icon-512.png` } : undefined },
          mainEntityOfPage: site ? `${site}${path}` : undefined, image: site ? `${site}${p.cover || "/og.png"}` : undefined },
        ...(site ? [crumbs(site, [[BRAND, "/"], ["Fancy.cash Blog", "/blog"], [p.title, path]])] : []),
      ],
    }]);
  }
  // the two tipster reports that are always live: the page is filled in by the browser from settled tips, the head and share image are fixed here for crawlers
  for (const [kind, h1, text] of [["week", "Weekly tipster report", "The week's published calls, cricket context and tipster form, counted from settled tips."], ["month", "Monthly tipster report", "The month's published calls, cricket context and tipster form, counted from settled tips."]]) {
    const path = `/blog/tipster-report-${kind}`;
    out.push([`blog/tipster-report-${kind}`, { title: `${h1} | ${BRAND}`, description: text, url: abs(path), ogUrl: abs(path), image: site ? `${site}/blog/covers/tipster-${kind}.webp` : "", type: "article", h1,
      body: `<main><p><a href="/blog">Fancy.cash Blog</a> / Tipster reports</p><article><h1>${esc(h1)}</h1><p>${esc(text)}</p></article></main>`,
      jsonld: site ? [crumbs(site, [[BRAND, "/"], ["Fancy.cash Blog", "/blog"], [h1, path]])] : [] }]);
  }
  // Past weeks/months get the same static shell as the live reports. The app fills in the counts; without this the sitemap
  // and the blog index link to slugs that have no HTML and direct requests fall through to a 404.
  for (const raw of sitemap) {
    // build()'s loc regex can leave a protocol-relative host (//fancy.cash/blog/...); normalize before matching.
    const p = raw.replace(/^(?:https?:)?\/\/[^/]+/, "");
    const m = /^\/blog\/(tipster-report-(week|month))-(\d{4}-\d{2}(?:-\d{2})?)\/?$/.exec(p);
    if (!m) continue;
    const kind = m[2], key = m[3], w = reportWindow(kind, key);
    if (!w) continue;
    const slug = `${m[1]}-${key}`, path = `/blog/${slug}`;
    const h1 = `${kind === "week" ? "Weekly" : "Monthly"} tipster report: ${w.label}`;
    const text = kind === "week" ? "The week's published calls, cricket context and tipster form, counted from settled tips." : "The month's published calls, cricket context and tipster form, counted from settled tips.";
    out.push([`blog/${slug}`, { title: `${h1} | ${BRAND}`, description: text, url: abs(path), ogUrl: abs(path), image: site ? `${site}/blog/covers/tipster-${kind}.webp` : "", type: "article", h1,
      body: `<main><p><a href="/blog">Fancy.cash Blog</a> / Tipster reports</p><article><h1>${esc(h1)}</h1><p>${esc(text)}</p></article></main>`,
      jsonld: site ? [crumbs(site, [[BRAND, "/"], ["Fancy.cash Blog", "/blog"], [h1, path]])] : [] }]);
  }
  for (const f of Array.isArray(fixtures) ? fixtures : []) {
    const name = `${f.a} v ${f.b}`, path = `/fixture/${f.id}`;
    const title = `${name}: stats, props and listed lines`;
    const when = f.start ? new Date(f.start).toUTCString().replace(/ GMT$/, " UTC") : "";
    const { description } = pageMeta(path, title);
    const summary = `${description}${f.venue ? ` ${f.venue}.` : ""}${when ? ` ${when}.` : ""}`;
    const image = site ? `${site}${cardPath({ f: f.id })}` : "";
    const teams = [{ "@type": "SportsTeam", name: f.a }, { "@type": "SportsTeam", name: f.b }];
    // no `offers`: the site sells no tickets, and Google counts one only for a way into the match
    out.push([`fixture/${f.id}`, { title, description: summary, url: abs(path), ogUrl: abs(`/share/fixture/${f.id}`), image, h1: title,
      jsonld: [{ "@context": "https://schema.org", "@type": "SportsEvent", name, description: summary, image: image || undefined, sport: "Cricket", startDate: f.start || undefined,
        endDate: scheduledEnd(f), url: abs(path) || undefined, location: f.venue ? { "@type": "Place", name: f.venue, address: f.venue } : undefined,
        homeTeam: teams[0], awayTeam: teams[1], performer: teams,
        eventStatus: f.status === "Completed" ? "https://schema.org/EventCompleted" : "https://schema.org/EventScheduled" }, ...(site ? [crumbs(site, [[BRAND, "/"], [name, path]])] : [])] }]);
  }
  const names = { player: index?.players?.nm || [], team: (index?.teams || []).map((t) => (t.g ? `${t.n} Women` : t.n)), league: index?.events || [], venue: index?.venues || [] };
  const seen = { player: 0, team: 0, league: 0, venue: 0 };
  const playerAt = new Map((index?.players?.id || []).map((id, i) => [id, i]));
  for (const p of sitemap) {
    const m = /^\/(player)\/([0-9a-f]{8})$/.exec(p) || /^\/(team|league|venue)\/(\d+)$/.exec(p); // players by permanent id
    if (!m || seen[m[1]] >= LIMITS[m[1]]) continue;
    const name = names[m[1]][m[1] === "player" ? playerAt.get(m[2]) : Number(m[2])];
    if (!name) continue;
    seen[m[1]]++;
    const title = { player: `${name}: stats, hit rates and form`, team: `${name}: stats and player grid`, league: `${name}: stats, top run-scorers, wicket-takers and totals`, venue: `${name}: ground stats` }[m[1]];
    const ldType = { player: { "@type": "Person", jobTitle: "Cricketer" }, team: { "@type": "SportsTeam", sport: "Cricket" }, league: { "@type": "SportsOrganization", sport: "Cricket" }, venue: { "@type": "Place" } }[m[1]];
    const card = m[1] === "player" ? { pid: m[2] } : m[1] === "venue" ? { v: m[2] } : null;
    out.push([`${m[1]}/${m[2]}`, { title, description: pageMeta(p, title).description, url: abs(p), ogUrl: (m[1] === "player" || m[1] === "venue") ? abs(`/share/${m[1]}/${m[2]}`) : "", image: card && site ? `${site}${cardPath(card)}` : image, h1: title,
      jsonld: [{ "@context": "https://schema.org", ...ldType, name, url: abs(p) || undefined }, ...(site ? [crumbs(site, [[BRAND, "/"], [name, p]])] : [])] }]);
  }
  return out;
}

/** The site's address: SITE_URL when it is set in the build, else the one the data build wrote into the sitemap (it is built with SITE_URL), else none. */
export function siteOf(dist, env = process.env.SITE_URL) {
  const given = String(env || "").replace(/\/+$/, "");
  if (given) return given;
  const f = join(dist, "sitemap.xml");
  return existsSync(f) ? /<loc>(https?:\/\/[^/<]+)/.exec(readFileSync(f, "utf8"))?.[1] ?? "" : "";
}

/** Same XOR-SHA256 wrap as src/cricket_site/wrap.py / site/packages/engine/wrap.js, sync so the Vite build can read wrapped fixtures.json. */
export function unwrapJson(doc, secret) {
  if (!doc || doc.v !== 1 || !doc.ct || !doc.iv || !secret) return doc;
  const key = createHash("sha256").update(secret, "utf8").digest();
  const iv = Buffer.from(doc.iv, "base64"), ct = Buffer.from(doc.ct, "base64");
  const ks = Buffer.alloc(ct.length);
  for (let i = 0, off = 0; off < ct.length; i++) {
    const ctr = Buffer.alloc(4); ctr.writeUInt32BE(i);
    const block = createHash("sha256").update(Buffer.concat([key, iv, ctr])).digest();
    const n = Math.min(32, ct.length - off);
    block.copy(ks, off, 0, n); off += n;
  }
  const raw = Buffer.alloc(ct.length);
  for (let i = 0; i < ct.length; i++) raw[i] = ct[i] ^ ks[i];
  return JSON.parse(raw.toString("utf8"));
}

export function build(dist, site = siteOf(dist), secret = process.env.DATA_WRAP_KEY) {
  const tpl = readFileSync(join(dist, "index.html"), "utf8");
  const read = (f, d) => {
    try {
      const doc = JSON.parse(readFileSync(join(dist, f), "utf8"));
      const out = unwrapJson(doc, secret);
      return (out && out.v === 1 && out.ct) ? d : out; // still wrapped (no key): skip rather than crash the deploy
    } catch { return d; }
  };
  const sm = existsSync(join(dist, "sitemap.xml")) ? [...readFileSync(join(dist, "sitemap.xml"), "utf8").matchAll(/<loc>[^<]*?(\/[^<]*)<\/loc>/g)].map((x) => x[1]) : [];
  const list = pages({ site, index: read("data/index.json", {}), fixtures: read("data/fixtures.json", []), sitemap: sm.map((p) => p.replace(/^https?:\/\/[^/]+/, "")) });
  if (process.env.VITE_SITE_HOST === "cloudflare") {
    list[0][1].body = homeSnapshot(read("data/fixtures.json", []), read("data/lines.json", null));
  }
  for (const [path, page] of list) {
    const file = path ? join(dist, `${path}.html`) : join(dist, "index.html");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, render(tpl, page), "utf8");
  }
  return list.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = fileURLToPath(new URL("../dist", import.meta.url));
  console.log(`seo: ${build(dist)} pages`);
}
