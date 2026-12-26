// Optional video transcripts for the match-preview press. Off unless PREVIEW_VIDEO_KEY and PREVIEW_VIDEO_CONFIG are set; any failure leaves the press as it was.
// The config is JSON (hosts and paths stay out of the repository): {"url": run endpoint, "provider", "search", "transcript", "queryField"?, "videoField"?}.
//   node scripts/preview-video.mjs --probe     asks the service for the two request schemas, so the field names can be checked (needs "inspect" in the config)
import { pathToFileURL } from "node:url";

/** Calls one run may make: the free tier allows 200 a day and the job runs hourly. */
export const CALLS_PER_RUN = 8;
export const VIDEOS_PER_MATCH = 2;
/** Marks a credited outlet as a video, so a rewrite reads its transcript again instead of the watch page. */
export const VIDEO_MARK = " (video)";
const TEXT_CAP = 6000;
const PREVIEWISH = /preview|pitch|playing (?:xi|11)|predicted|probable|team news|prediction/i;

export function videoConfig(env = process.env) {
  try {
    const c = JSON.parse(env.PREVIEW_VIDEO_CONFIG || "");
    const key = String(env.PREVIEW_VIDEO_KEY || "").trim();
    return key && c.url && c.provider && c.search && c.transcript ? { queryField: "query", videoField: "url", ...c, key } : null;
  } catch {
    return null;
  }
}

/** The list in a search reply, whatever key it sits under. */
function rows(output) {
  if (Array.isArray(output)) return output;
  const found = Object.values(output || {}).find(Array.isArray);
  return found || (output?.data ? rows(output.data) : []);
}

/** A client that shares one call budget across a run. null when the source is not set up. */
export function videoSource({ env = process.env, fetchImpl = fetch, budget = CALLS_PER_RUN, log = console.error, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const cfg = videoConfig(env);
  if (!cfg) return null;
  let left = budget;
  const headers = { "content-type": "application/json", authorization: `Bearer ${cfg.key}` };

  const stop = (why) => { left = 0; log(`video source off for this run: ${why}`); return null; };

  async function call(endpoint, input) {
    if (left <= 0) return null;
    left--;
    try {
      const r = await fetchImpl(cfg.url, { method: "POST", headers, body: JSON.stringify({ provider: cfg.provider, endpoint, input }), signal: AbortSignal.timeout(60_000) });
      if ([401, 402, 403, 429].includes(r.status)) return stop(`HTTP ${r.status}`);
      if (!r.ok) { log(`video source: HTTP ${r.status}`); return null; }
      let run = await r.json();
      for (let i = 0; r.status === 202 && run.runId && !["COMPLETED", "FAILED", "BLOCKED", "STOPPED", "TIMED_OUT"].includes(run.status) && i < 12; i++) {
        await wait(5000);
        run = await (await fetchImpl(`${cfg.url}s/${run.runId}`, { headers, signal: AbortSignal.timeout(30_000) })).json();
      }
      if (Number(run.price?.amount?.value) > 0) return stop("the call was priced; only free calls are allowed");
      return (run.providerResponse?.httpStatus || 200) < 300 ? run.output || null : null;
    } catch (e) {
      log(`video source: ${e?.message || e}`);
      return null;
    }
  }

  const transcript = async (url) => {
    const out = await call(cfg.transcript, { [cfg.videoField]: url, language: "en" });
    return String(out?.text || out?.data?.text || "").replace(/\s+/g, " ").trim().slice(0, TEXT_CAP);
  };

  /** Search hits for one fixture that are dated inside the window, about a preview, and accepted by `relevant`. Transcripts are not read yet. */
  async function search(fx, { from, to, relevant }) {
    const out = await call(cfg.search, { [cfg.queryField]: `${fx.a} vs ${fx.b} match preview pitch report` });
    return rows(out).map((v) => ({
      url: String(v.url || ""), headline: String(v.title || ""), outlet: `${v.channel?.name || "Video"}${VIDEO_MARK}`, published: String(v.postedAt || ""), views: Number(v.views) || 0,
    })).filter((v) => {
      const t = Date.parse(v.published); // an undated video may be about an earlier meeting of the same sides
      return /^https:\/\//.test(v.url) && t >= from && t <= to && PREVIEWISH.test(v.headline) && relevant(v);
    }).sort((x, y) => y.views - x.views);
  }

  return { search, transcript, left: () => left };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--probe")) {
  const cfg = videoConfig();
  if (!cfg?.inspect) { console.log('set PREVIEW_VIDEO_KEY and PREVIEW_VIDEO_CONFIG (with "inspect")'); process.exit(1); }
  for (const endpoint of [cfg.search, cfg.transcript]) {
    const r = await fetch(cfg.inspect, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${cfg.key}` }, body: JSON.stringify({ provider: cfg.provider, endpoint }) });
    console.log(endpoint, r.status, await r.text());
  }
}
