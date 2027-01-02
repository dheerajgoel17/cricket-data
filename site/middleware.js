import { ASSISTANT_UA, BOT_UA, GOOGLE_UA, fromOurPage } from "./packages/engine/guard.js";
// Edge: block known scrapers on /data and /api (AI assistants too: they only get the share pages), require the gate cookie for /data JSON (except meta.json),
// and send link-preview crawlers the share HTML (so WhatsApp/Twitter see the card without running the app).
// Link-preview fetchers (not search indexers): they get the share HTML so they never have to run the app.
const PREVIEW = /twitterbot|facebookexternalhit|facebot|whatsapp|telegrambot|slackbot|linkedinbot|discordbot|pinterest|skypeuripreview|embedly|quora link preview|redditbot|vkshare|tumblr|bitlybot|flipboard|iframely|opengraph|microsoftpreview|cardyb|bridgy|mastodon|summaly|viber|line\//i;
export const CRAWLER = new RegExp(`${PREVIEW.source}|${ASSISTANT_UA.source}`, "i");

export const config = { matcher: ["/data/:path*", "/api/:path*", "/player/:path*", "/fixture/:path*", "/venue/:path*"] };

/** `/player/ab12cd34?stat=runs&line=24.5[&side=under]` -> `player/ab12cd34/runs/24.5[/under]` so a copied player-page URL still draws the prop, not an empty name card. */
export function crawlerSharePath(url) {
  const path = url.pathname.replace(/^\//, "");
  const stat = url.searchParams.get("stat");
  const line = url.searchParams.get("line");
  if (/^player\/(\d{1,6}|[0-9a-f]{8})$/.test(path) && stat && Number.isFinite(Number(line))) {
    const side = url.searchParams.get("side") === "under" ? "/under" : "";
    return `${path}/${stat}/${line}${side}`;
  }
  const fm = url.searchParams.get("fm");
  if (/^fixture\/[^/]+\/fancy$/.test(path) && /^[\w-]{1,100}(?::[12])?$/.test(fm || "")) return `${path}/${fm}/${/^-?\d{1,6}$/.test(url.searchParams.get("sc") || "") ? Number(url.searchParams.get("sc")) : -1}`;
  return path;
}

const keys = new Map(); // the imported HMAC key per secret: every /data request checks the cookie, and importing the key each time was the bulk of its CPU
function hmacKey(secret) {
  if (!keys.has(secret)) keys.set(secret, crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]));
  return keys.get(secret);
}

async function hmacHex(secret, msg) {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

/** The same bytes in the same order without an early exit: `===` on a MAC leaks its prefix through timing. */
export function sameMac(a, b) {
  const x = new TextEncoder().encode(String(a || "")), y = new TextEncoder().encode(String(b || ""));
  if (!x.length || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function cookieOk(secret, cookie) {
  const m = /(?:^|;\s*)cdg=([^;]+)/.exec(cookie || "");
  if (!m) return false;
  const [exp, nonce, mac] = m[1].split(".");
  if (!exp || !nonce || !mac || Number(exp) < Date.now() / 1000) return false;
  return sameMac(await hmacHex(secret, `${exp}.${nonce}`), mac);
}

export default async function middleware(req) {
  const url = new URL(req.url);
  const path = url.pathname;
  const ua = req.headers.get("user-agent") || "";
  if (CRAWLER.test(ua) && /^(?:\/player\/|\/fixture\/|\/venue\/)/.test(path)) {
    const dest = new URL("/api/share", url.origin);
    dest.searchParams.set("path", crawlerSharePath(url));
    return fetch(dest, { headers: req.headers });
  }
  if (path === "/api/card") return; // the bot route: it checks its own key (api/card.js), so an assistant user agent is the point
  if (path === "/api/tips-ingest") return; // poller route: checks TIPS_INGEST_TOKEN itself
  if (ASSISTANT_UA.test(ua) && path !== "/api/share") return new Response("no", { status: 403, headers: { "Cache-Control": "private, no-store" } }); // an assistant reads the share pages above (the forward below is itself a request to /api/share, with the assistant's User-Agent), never the data or the gate
  if (path === "/api/gate") return;
  if (!ua || BOT_UA.test(ua)) return new Response("no", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  if (!path.startsWith("/data/") || path === "/data/meta.json") return;
  const secret = (process.env.DATA_WRAP_KEY || "").trim();
  // api/og fetches matches.json + one player shard with this header (shards stay out of the function bundle).
  if (secret && req.headers.get("x-cd-k") === secret) return;
  if (!fromOurPage((h) => req.headers.get(h))) return new Response("no", { status: 403, headers: { "Cache-Control": "private, no-store" } }); // a script with a browser's User-Agent but not a page's request
  if (!secret) return;
  if (GOOGLE_UA.test(ua)) return; // Google's renderer may not carry the cookie to its next request; anyone faking the name gets no more than a script that asks /api/gate for one
  if (await cookieOk(secret, req.headers.get("cookie"))) return;
  return new Response("no", { status: 403, headers: { "Cache-Control": "private, no-store" } });
}
