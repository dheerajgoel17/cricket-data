// GET /share/player/<player id>[/<stat>/<line>[/under]]  or  /share/fixture/<id>  or  /share/venue/<idx>
// (vercel.json rewrites to /api/share?path=...) -> a tiny page link previews read:
// the title, description and the dynamic card. The JPEG is in the body too (tap it for the real page).
// No meta-refresh and no location.replace: crawlers that run scripts would follow those and then read the app shell.
// A person opening the link in a browser gets a server-side 302 to the real page instead (decided on the request headers,
// so the response is never cached at the edge); preview bots and anything that is not a browser get the tags page, with an Open button.
import { cardFields, cardPath, cardText } from "@cricket/engine/card.js";
import { isPid } from "@cricket/engine/player-ref.js";
import { shareMetas } from "../src/lib/seo.js";
import { loadData } from "./load-data.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "player/12/runs/24.5" or "…/24.5/under" -> { query for the card, path of the real page }; null for anything else. */
export function parseShare(path) {
  let raw = String(path || "");
  try { raw = decodeURIComponent(raw); } catch { /* keep raw */ }
  const seg = raw.split("/").filter(Boolean);
  if (seg[0] === "player" && (isPid(seg[1]) || /^\d{1,6}$/.test(seg[1] || ""))) { // a position is still drawn for links already sent; its page says it is an old link
    const who = isPid(seg[1]) ? { pid: seg[1] } : { p: seg[1] };
    const withLine = seg[2] && seg[3] && Number.isFinite(Number(seg[3]));
    const side = seg[4] === "under" || seg[4] === "over" ? seg[4] : null;
    const card = withLine ? { ...who, stat: seg[2], line: seg[3], ...(side ? { side } : {}) } : who;
    const q = withLine ? `?stat=${encodeURIComponent(seg[2])}&line=${encodeURIComponent(seg[3])}${side === "under" ? "&side=under" : ""}` : "";
    return { card, page: `/player/${seg[1]}${q}` };
  }
  if (seg[0] === "fixture" && seg[1] && seg[2] === "fancy" && seg[3]) {
    const sc = Number.isFinite(Number(seg[4])) ? Number(seg[4]) : -1;
    return { card: { f: seg[1], fm: seg[3], sc: String(sc) }, page: `/fixture/${encodeURIComponent(seg[1])}/fancy?fm=${encodeURIComponent(seg[3])}${sc >= 0 ? `&sc=${sc}` : ""}` };
  }
  if (seg[0] === "fixture" && seg[1]) return { card: { f: seg[1] }, page: `/fixture/${encodeURIComponent(seg[1])}` };
  if (seg[0] === "venue" && /^\d+$/.test(seg[1] || "")) return { card: { v: seg[1] }, page: `/venue/${seg[1]}` };
  return null;
}

const BOT = /bot|crawl|spider|preview|facebookexternalhit|facebot|slurp|whatsapp|telegram|discord|slack|skype|teams|embedly|iframely|vkshare|pinterest|mastodon|signal|viber|kakaotalk|line\/|linkedin|google|applebot|imessage|bitly|tumblr|flipboard|headless|lighthouse|curl|wget|python|node|go-http|java/i;
/**
 * True for a person opening the link in a browser, false for a link-preview fetcher (WhatsApp, Telegram, Slack, Discord, Facebook, LinkedIn, X, iMessage, Teams...).
 * A browser says it is navigating to a page (Sec-Fetch-Mode: navigate + Sec-Fetch-Dest: document); a fetcher sends neither. A browser without those headers (old Safari) is not redirected:
 * it gets the card page with an Open button, which is always safe. A bot name in the User-Agent wins over everything.
 */
export function isPerson(headers = {}) {
  const ua = String(headers["user-agent"] || "");
  if (!/^Mozilla\//.test(ua) || BOT.test(ua)) return false;
  return headers["sec-fetch-mode"] === "navigate" && headers["sec-fetch-dest"] === "document";
}

export function handleShare(req, res, data, requestOrigin) {
  const parsed = parseShare(req.query?.path);
  const fields = parsed && cardFields(parsed.card, data);
  const text = cardText(fields);
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  const origin = requestOrigin || (host ? `https://${String(host).split(",")[0]}` : "");
  // a person goes to the page even with no card words: a past match is in the app's history, which this function does not load
  if (parsed && isPerson(req.headers)) {
    res.statusCode = 302;
    res.setHeader("Location", parsed.page);
    res.setHeader("Cache-Control", "no-store");
    return res.end();
  }
  if (!parsed || !text || !origin) { res.statusCode = 302; res.setHeader("Location", "/"); return res.end(); }
  const page = `${origin}${parsed.page}`;
  const share = `${origin}/share/${String(req.query.path || "").replace(/^\/+/, "")}`;
  const image = `${origin}${cardPath(parsed.card)}`;
  const title = `${text.title} | Fancy.cash`;
  const tags = shareMetas({ title, description: text.description, url: share, image, alt: text.title })
    .map(([attr, key, value]) => `<meta ${attr}="${key}" content="${esc(value)}" />`).join("");
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${esc(title)}</title>
<meta name="description" content="${esc(text.description)}" /><meta name="robots" content="noindex, follow, max-image-preview:large" /><link rel="canonical" href="${esc(share)}" />
${tags}<link rel="image_src" href="${esc(image)}" />
</head><body style="margin:0;background:#0f0f0f">
<a href="${esc(page)}"><img src="${esc(image)}" width="1200" height="630" alt="${esc(text.title)}" style="width:100%;max-width:1200px;height:auto;display:block" /></a>
<p style="margin:16px"><a href="${esc(page)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#27da8e;color:#0f0f0f;font:600 16px system-ui,sans-serif;text-decoration:none">Open on Fancy.cash</a></p>
</body></html>`);
}

export default function handler(req, res) {
  return handleShare(req, res, loadData());
}
