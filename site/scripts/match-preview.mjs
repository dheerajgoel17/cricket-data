// Writes (or refreshes) the blog's match-preview article for every major match about to start: reads the fixtures and the stats store from the built data, collects the press the
// news search finds, has the model write one synthesis (figures come from the engine, press claims are attributed), checks the draft and writes site/content/blog/<slug>.md.
// Nothing here touches the props tables, the archive or settlement. docs/SITE.md "Match preview articles", docs/OPERATIONS.md "Match preview articles".
//   node scripts/match-preview.mjs [--data DIR | SITE_URL in the env] [--out ../site/content/blog] [--now ISO] [--max 6] [--only FIXTURE_ID] [--dry-run]
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadMatchNews } from "../api/match-news.js";
import { articleSlug, articleText, checkDraft, creditedSources, inputsHash, isWeaker, matchFacts, needsWrite, parseDraft, relevantSource, renderStory, selectMajor, splitTitle, SYSTEM_PROMPT, userPrompt } from "../packages/engine/match-article.js";
import { matchPicks, picksKey, picksSection } from "../packages/engine/match-picks.js";
import { createStore } from "../packages/engine/store.js";
import { unwrap } from "../packages/engine/wrap.js";
import { hostFilter } from "./forbidden-hosts.mjs";
import { VIDEO_MARK, VIDEOS_PER_MATCH, videoSource } from "./preview-video.mjs";

const UA = "Mozilla/5.0 (compatible; cricket-props-hub/0.2; +https://github.com/dheerajgoel17/cricket-data)";
const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX_SOURCES = 10;
const PREVIEWISH = /preview|pitch|playing (?:xi|11)|predicted|probable|team news|prediction/i;
const FRESH_MS = 5 * 864e5; // press older than this before the match is not about this match
const FILTER = hostFilter();

// ---- the built data ---------------------------------------------------------------------------------------------------------------------------------

/** A reader for the built data: a local directory, else the site's /data (browser-like headers and the gate key, as the app does). */
export async function dataReader({ dir, site, wrapKey = process.env.DATA_WRAP_KEY, fetchImpl = fetch }) {
  if (dir) return async (p) => JSON.parse(await readFile(join(dir, p), "utf8"));
  const base = String(site || "").replace(/\/+$/, "");
  if (!base) throw new Error("set SITE_URL or pass --data DIR");
  const headers = { "user-agent": BROWSER_UA, "sec-fetch-site": "same-origin", accept: "application/json" };
  const gate = await fetchImpl(`${base}/api/gate`, { headers });
  const key = gate.headers.get("x-cd-k") || wrapKey || "";
  const cookie = (gate.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  return async (p) => {
    const r = await fetchImpl(`${base}/data/${p}`, { headers: { ...headers, ...(cookie ? { cookie } : {}) }, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
    return unwrap(await r.json(), key);
  };
}

// ---- the press --------------------------------------------------------------------------------------------------------------------------------------

/** Best effort: the publisher's own address behind a news-search redirect link (the search host's own two-step lookup). "" when it will not say. The host is the link's own. */
export async function resolveRedirect(url, fetchImpl = fetch) {
  try {
    const u = new URL(url), id = u.pathname.split("/").pop();
    if (!/\/rss\/articles\//.test(u.pathname) || !id) return "";
    const page = await (await fetchImpl(`${u.origin}/rss/articles/${id}?hl=en-US&gl=US&ceid=US:en`, { headers: { "user-agent": BROWSER_UA }, signal: AbortSignal.timeout(15_000) })).text();
    const sg = /data-n-a-sg="([^"]+)"/.exec(page)?.[1], ts = /data-n-a-ts="([^"]+)"/.exec(page)?.[1];
    if (!sg || !ts) return "";
    const inner = JSON.stringify(["garturlreq", [["X", "X", ["X", "X"], null, null, 1, 1, "US:en", null, 1, null, null, null, null, null, 0, 1], "X", "X", 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0], id, Number(ts), sg]);
    const body = `f.req=${encodeURIComponent(JSON.stringify([[["Fbv4je", inner, null, "generic"]]]))}`;
    const r = await fetchImpl(`${u.origin}/_/DotsSplashUi/data/batchexecute`, { method: "POST", headers: { "user-agent": BROWSER_UA, "content-type": "application/x-www-form-urlencoded;charset=UTF-8" }, body, signal: AbortSignal.timeout(15_000) });
    const text = await r.text();
    const row = JSON.parse(text.split("\n\n")[1])[0][2];
    const out = JSON.parse(row)[1];
    return /^https?:\/\//.test(out) && new URL(out).origin !== u.origin ? out : "";
  } catch {
    return "";
  }
}

async function pageText(url, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    if (!r.ok || !/html/i.test(r.headers.get("content-type") || "html")) return "";
    return articleText(await r.text());
  } catch {
    return "";
  }
}

/**
 * The press for one fixture: the news search's items for the sides (with extra words for pitch, XI and prediction), fresh only, the redirect resolved and the page read where it can be.
 * A source whose page cannot be read stays as a headline (the writer is told so). `keep` (what the stored story credits) is read
 * again and goes first. At most MAX_SOURCES, then readable ones, previews and team news before other stories.
 * A source on the refused list (forbidden-hosts.mjs) is left out, stored credit or not, and its page is never read.
 * With `video` (preview-video.mjs) up to VIDEOS_PER_MATCH transcripts take places at the end, only beside at least two press sources.
 */
export async function gatherSources(fx, { news = loadMatchNews, fetchImpl = fetch, now = Date.now(), keep = [], video = null, filter = FILTER } = {}) {
  const got = await news({ a: fx.a, b: fx.b, series: fx.series, terms: "pitch report playing XI prediction preview" });
  const start = Date.parse(fx.start);
  const fresh = (got.items || []).filter((i) => { const t = Date.parse(i.published || ""); return !Number.isFinite(t) || (t >= start - FRESH_MS && t <= now + 36e5); });
  const out = [];
  const isVideo = (s) => String(s.outlet || "").endsWith(VIDEO_MARK);
  keep = keep.filter((k) => !filter.source(k));
  for (const k of keep.filter((k) => !isVideo(k))) {
    const text = await pageText(k.url, fetchImpl);
    if (text) out.push({ ...k, published: "", text, kept: true });
  }
  for (const it of fresh) {
    if (out.length >= MAX_SOURCES * 2) break;
    const { headline, outlet } = splitTitle(it.title, it.url);
    if (!relevantSource(fx, { headline }) || filter.source({ url: it.url, outlet, headline })) continue; // a cheap look before any page is fetched
    const real = (await resolveRedirect(it.url, fetchImpl)) || "";
    if (filter.host(real)) continue;
    const text = real ? await pageText(real, fetchImpl) : (/news\.google\./.test(it.url) ? "" : await pageText(it.url, fetchImpl));
    const src = { url: real || it.url, headline, outlet, published: it.published || "", text, kind: it.kind };
    if (!out.some((s) => s.url === src.url) && relevantSource(fx, src, { both: true })) out.push(src);
  }
  const rank = (s) => (s.kept ? -2 : 0) + (s.text ? 0 : 1) + (PREVIEWISH.test(s.headline) ? 0 : 0.5);
  const press = out.sort((a, b) => rank(a) - rank(b));
  const videos = video && press.length >= 2 ? await gatherVideos(fx, { video, now, keep: keep.filter(isVideo), filter }) : [];
  return [...press.slice(0, MAX_SOURCES - videos.length), ...videos];
}

/** Transcripts: the credited videos first, then this hour's search. A video without a transcript is left out. */
async function gatherVideos(fx, { video, now, keep, filter }) {
  const out = [];
  const add = async (s) => {
    if (out.length >= VIDEOS_PER_MATCH || filter.source(s) || out.some((o) => o.url === s.url)) return;
    const text = await video.transcript(s.url);
    if (text) out.push({ ...s, text });
  };
  for (const k of keep) await add({ ...k, published: "", kept: true });
  if (out.length < VIDEOS_PER_MATCH) {
    const start = Date.parse(fx.start);
    const hits = await video.search(fx, { from: start - FRESH_MS, to: now + 36e5, relevant: (v) => relevantSource(fx, v, { both: true }) });
    for (const { views, ...hit } of hits.slice(0, VIDEOS_PER_MATCH + 1)) await add(hit);
  }
  return out;
}

// ---- the model --------------------------------------------------------------------------------------------------------------------------------------

// The repo's one model: DeepSeek through Deploy, the same endpoint, key and model as the tip reader (src/value_bets/tips_read.py).
const DEPLOY_ENDPOINT = "https://api-cdn.deploy.com/api/v1/chat/completions";
const DEPLOY_MODEL = "deepseek-ai/deepseek-v4.1-flash-1214";

/** The chat endpoints that have a key set: just Deploy (`DEPLOY_API_KEY`; the model can be changed with `PREVIEW_DEPLOY_MODEL`). */
export function providers(env = process.env) {
  const key = String(env.DEPLOY_API_KEY || "").trim();
  return key ? [{ name: "deploy", url: DEPLOY_ENDPOINT, key, model: env.PREVIEW_DEPLOY_MODEL || DEPLOY_MODEL }] : [];
}

/** One JSON reply from the model (OpenAI-style chat completions, no reasoning). `fetchImpl` is injectable for tests. Throws when it does not answer. */
export async function chat(messages, { env = process.env, fetchImpl = fetch } = {}) {
  const errors = [];
  for (const p of providers(env)) {
    try {
      const r = await fetchImpl(p.url, {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` }, signal: AbortSignal.timeout(120_000),
        body: JSON.stringify({ model: p.model, messages, temperature: 0.3, reasoning_effort: "none", response_format: { type: "json_object" } }),
      });
      if (!r.ok) { errors.push(`${p.name}: HTTP ${r.status}`); continue; }
      const text = (await r.json())?.choices?.[0]?.message?.content;
      if (text) return text;
      errors.push(`${p.name}: empty reply`);
    } catch (e) {
      errors.push(`${p.name}: ${e?.message || e}`);
    }
  }
  throw new Error(errors.length ? errors.join("; ") : "no model key is set (DEPLOY_API_KEY)");
}

/** The draft for one fixture: asks, checks, and asks once more with the reasons when the first draft fails the checks. */
export async function writeArticle(facts, sources, { ask = chat, filter = FILTER } = {}) {
  const messages = [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userPrompt(facts, sources) }];
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await ask(messages);
    last = checkDraft(parseDraft(reply), { facts, sources, banned: filter.named });
    if (last.ok) return last;
    messages.push({ role: "assistant", content: reply }, { role: "user", content: `Rejected: ${last.reasons.join("; ")}. Write it again as JSON, keeping to the rules.` });
  }
  return last;
}

// ---- the run ----------------------------------------------------------------------------------------------------------------------------------------

/** The stored story, "" when there is none. */
async function storedStory(dir, slug) {
  try { return await readFile(join(dir, `${slug}.md`), "utf8"); } catch { return ""; }
}

export async function run({ dataDir, site, out, now = Date.now(), max = 6, only = "", dryRun = false, deps = {} } = {}) {
  const read = deps.read || (await dataReader({ dir: dataDir, site }));
  const store = await createStore({ fetchJson: read });
  const fixtures = await store.loadFixtures();
  const picks = selectMajor(fixtures, now, { max }).filter((f) => !only || f.id === only);
  await mkdir(out, { recursive: true });
  const lines = picks.length ? await read("lines.json").catch(() => null) : null;
  const report = [];
  const video = deps.video !== undefined ? deps.video : videoSource(); // one call budget for the whole run
  const filter = deps.filter || FILTER;
  for (const fx of picks) {
    const slug = articleSlug(fx);
    try {
      const stored = await storedStory(out, slug);
      const found = await (deps.gather || gatherSources)(fx, { now, keep: creditedSources(stored), video, filter });
      const sources = found.filter((s) => !filter.source(s));
      if (sources.length < 2) { report.push({ slug, status: "skipped", why: `only ${sources.length} source(s)` }); continue; }
      // our own lines are best effort: without them the story is still written
      const ours = lines ? await matchPicks(store, fx, lines, now).catch((e) => { console.error(`${slug}: lines not scored: ${e?.message || e}`); return null; }) : null;
      const hash = inputsHash([...sources, { url: "our-lines", headline: "", text: picksKey(ours) }]);
      if (!needsWrite(/^previewInputs:\s*"([^"]*)"/m.exec(stored)?.[1] || "", hash, Date.parse(fx.start), now)) { report.push({ slug, status: "unchanged" }); continue; }
      const facts = matchFacts(store, fx);
      const res = await writeArticle(facts, sources, { ask: deps.ask, filter });
      if (!res.ok) { report.push({ slug, status: "rejected", why: res.reasons.join("; ") }); continue; }
      const md = renderStory({ fx, article: res.article, sources, hash, now, picks: picksSection(ours, { fixtureId: fx.id, now }) });
      // the last word, over the whole file (our lines and the series name too): a story that would fail CI is not written
      if (filter.host(md)) { report.push({ slug, status: "rejected", why: "the story holds a refused host" }); continue; }
      // a stored story that holds one is replaced however thin the new one is
      if (!filter.host(stored) && isWeaker(md, stored)) { report.push({ slug, status: "kept", why: "the new draft is thinner than the published story" }); continue; }
      if (!dryRun) await writeFile(join(out, `${slug}.md`), md, "utf8");
      report.push({ slug, status: dryRun ? "dry-run" : "written", sources: sources.length, dropped: res.dropped.length });
    } catch (e) {
      report.push({ slug, status: "failed", why: String(e?.message || e) });
    }
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name, d = "") => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : d; };
  if (!providers().length) { console.log("no model key is set (DEPLOY_API_KEY): nothing to do"); process.exit(0); }
  const report = await run({
    dataDir: arg("data"), site: process.env.SITE_URL, out: arg("out", join(import.meta.dirname, "..", "content", "blog")),
    now: arg("now") ? Date.parse(arg("now")) : Date.now(), max: Number(arg("max", "6")), only: arg("only"), dryRun: process.argv.includes("--dry-run"),
  });
  for (const r of report) console.log(JSON.stringify(r));
  if (!report.length) console.log("no major match is about to start");
  // a failed or rejected article is reported, not fatal: the next hourly run tries again, and the previous version of a story stays published
  if (report.some((r) => r.status === "failed")) process.exitCode = 1;
}
