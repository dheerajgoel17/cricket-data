// The two pages, rendered on the server with no framework and nothing loaded from the site, so they open when the site does not. Colours are the site's tokens.
// The public page says which part and how bad, in fixed words: no feed names, counts, ids or error text ever reach it.
import tokens from "../site/packages/tokens/tokens.json" with { type: "json" };
import { COMPONENTS, MIN } from "./checks.js";

const c = tokens.color;
const FIRST = { down: 0, delayed: 1, nodata: 2, ok: 3, off: 4 }; // the admin lists what needs attention first
const STOPPED_MS = 15 * MIN; // checks run every 5 minutes
const WORD = { ok: "Working", delayed: "Delayed", down: "Down", nodata: "Unknown", off: "Off" };
const TONE = { ok: c.hit, delayed: c.amber, down: c.miss, nodata: c["muted-foreground"], off: c["muted-foreground"] };

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const stamp = (t) => {
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? "" : `<time datetime="${d.toISOString()}">${d.toISOString().slice(5, 16).replace("T", " ")} UTC</time>`;
};
const badge = (level) => `<span class="badge" style="color:${TONE[level] || TONE.nodata}">${WORD[level] || WORD.nodata}</span>`;
const row = (title, level, lines = []) => `<li><div class="head"><span>${title}</span>${level ? badge(level) : ""}</div>${lines.filter(Boolean).map((l) => `<p>${l}</p>`).join("")}</li>`;
const list = (rows, empty) => (rows.length ? `<ul>${rows.join("")}</ul>` : `<p>${empty}</p>`);
const section = (title, body) => `<section><h2>${title}</h2>${body}</section>`;

const shell = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="dark"><meta http-equiv="refresh" content="60"><title>${title}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:${c.background};color:${c.foreground};font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px 14px}
main{max-width:40rem;margin:0 auto;display:flex;flex-direction:column;gap:24px}
h1{font-size:1.5rem;line-height:1.15;letter-spacing:-.025em}
h2{font-size:1.125rem;margin-bottom:8px}
p{color:${c["muted-foreground"]};font-size:13px;overflow-wrap:anywhere}
ul{list-style:none;background:${c.surface};border:1px solid ${c.hairline};border-radius:1rem}
li{padding:12px 14px}
li+li{border-top:1px solid ${c.hairline}}
.head{display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:600;overflow-wrap:anywhere}
.badge{flex:none;font-size:12px;font-weight:700;border:1px solid currentColor;border-radius:999px;padding:1px 8px}
a{color:${c.primary}}
</style></head><body><main>${body}</main>
<script>for(const t of document.querySelectorAll("time"))t.textContent=new Date(t.dateTime).toLocaleString(undefined,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})</script>
</body></html>`;

function summary(state, now) {
  if (!state) return { title: "Waiting for the first check", levels: {}, note: "" };
  if (now - state.checkedAt > STOPPED_MS) return { title: "Checks have stopped", levels: {}, note: `Last checked ${stamp(state.checkedAt)}. What the parts are doing now is not known.` };
  const got = Object.values(state.components);
  const title = got.includes("down") ? "Something is down" : got.includes("delayed") ? "Some parts are delayed" : got.every((l) => l === "ok") ? "Everything is working" : "Some parts are not checked yet";
  return { title, levels: state.components, note: `Last checked ${stamp(state.checkedAt)}.` };
}

const header = (heading, state, now) => {
  const s = summary(state, now);
  return `<header><h1>${s.title}</h1><p>${heading}. ${s.note}</p></header>
<ul>${COMPONENTS.map(([k, label]) => row(label, s.levels[k] || "nodata")).join("")}</ul>`;
};
const when = (i) => (i.ended_at ? `${stamp(i.started_at)} to ${stamp(i.ended_at)}` : `Since ${stamp(i.started_at)}, not over`);

export function publicPage({ state, incidents }, now) {
  const names = Object.fromEntries(COMPONENTS.map(([k, label]) => [`c:${k}`, label]));
  const rows = incidents.filter((i) => names[i.key]).map((i) => row(`${names[i.key]} ${i.level === "down" ? "down" : "delayed"}`, "", [when(i)]));
  return shell("Fancy.cash status", `${header("Fancy.cash status", state, now)}${section("Incidents, last 30 days", list(rows, "None."))}`);
}

export function adminPage({ state, incidents }, now) {
  const checks = state?.checks || [], of = (prefix) => checks.filter((x) => x.key.startsWith(prefix)).sort((a, b) => FIRST[a.level] - FIRST[b.level]);
  const failing = checks.filter((x) => x.level === "down" || x.level === "delayed").length + (state?.cards?.length || 0);
  const feeds = of("feed:").map((f) => row(esc(f.name), f.level, [
    [f.name !== f.id && esc(f.id), f.listed != null && `${f.listed} listed`, f.readMatches != null && `${f.readMatches} read`, f.prices != null && `${f.prices} prices`, f.lastOk && `last priced ${stamp(f.lastOk)}`].filter(Boolean).join(" · "),
    esc(f.why),
  ]));
  const jobs = [...of("run:"), ...of("site:"), ...of("live:")].map((x) => row(esc(x.name), x.level, [esc(x.why), x.at && stamp(x.at)]));
  const manifestRows = (state?.manifests || []).map((m) => row(esc(m.name), m.level, [
    esc(m.why),
    `last success ${m.lastSuccessAt ? stamp(m.lastSuccessAt) : "not recorded"} · latest slot ${m.expectedAt ? stamp(m.expectedAt) : "unknown"}${m.missed ? ` · ${m.missed} missed` : ""}`,
    m.at && `last attempt ${esc(m.status || "unknown")} ${stamp(m.at)}${m.failureClass ? `: ${esc(m.failureClass)}` : ""}`,
    m.runId && `run ${esc(m.runId)}${m.attempt != null ? ` · attempt ${esc(m.attempt)}` : ""}`,
    [m.inputHash && `input ${esc(m.inputHash.slice(0, 12))}`, m.outputHash && `output ${esc(m.outputHash.slice(0, 12))}`].filter(Boolean).join(" · "),
    m.via && `freshness from ${esc(m.via)}`,
  ]));
  const cards = (state?.cards || []).map((x) => row(esc(x.id), "", [[x.priced ? "priced" : "not priced", x.stale ? "old read" : `unchanged ${x.still} min`, x.scored ? "" : "no score shown"].filter(Boolean).join(" · ")]));
  const tips = of("tips:").map((t) => row(esc(t.name), t.level, [esc(t.why), t.okAt && `last good read ${stamp(t.okAt)}`]));
  const past = incidents.map((i) => row(esc(i.detail || i.key), i.level, [when(i)]));
  return shell("Status: admin", [
    header(`Admin view${state ? `, ${failing ? `${failing} to look at` : "nothing to look at"}` : ""}`, state, now),
    section("Price feeds", list(feeds, "No feed has been read yet.")),
    section("Jobs", list(jobs, "Nothing checked yet.")),
    section("Job run manifests", list(manifestRows, "No run manifest has been received yet.")),
    section("Cards in play that are not updating", list(cards, "None.")),
    section("Tip sources", list(tips, "The tips poll has not sent a read yet.")),
    section("Incidents, last 30 days", list(past, "None.")),
  ].join(""));
}
