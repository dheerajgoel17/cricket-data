// GET /api/gate -> {ok}. Sets a short-lived cookie the Edge middleware checks before serving /data/*.
// The wrap key is an `X-Cd-K` header rather than a JSON field, so it does not show in a response preview. That is all it hides: any client that looks like a browser
// (a User-Agent off the bot list, no Sec-Fetch-Site header) gets the key, and the key is also the cookie's HMAC secret and the XOR seed. A speed bump, not a secret.
import crypto from "node:crypto";
import { ASSISTANT_UA, BOT_UA, fromOurPage } from "../packages/engine/guard.js";

const hits = new Map();

function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 4000) hits.clear();
  return arr.length > 40;
}

export function sign(secret, exp) {
  const nonce = crypto.randomBytes(8).toString("hex");
  const mac = crypto.createHmac("sha256", secret).update(`${exp}.${nonce}`).digest("hex").slice(0, 32);
  return `${exp}.${nonce}.${mac}`;
}

export function verify(secret, token) {
  const [exp, nonce, mac] = String(token || "").split(".");
  if (!exp || !nonce || !mac || Number(exp) < Date.now() / 1000) return false;
  const want = crypto.createHmac("sha256", secret).update(`${exp}.${nonce}`).digest("hex").slice(0, 32);
  try { return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want)); } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex"); // crawlable for Google's renderer (robots.txt), never a search result
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const ua = String(req.headers["user-agent"] || "");
  if (!ua || BOT_UA.test(ua) || ASSISTANT_UA.test(ua) || !fromOurPage((h) => req.headers[h])) return res.status(403).json({ error: "no" }); // refused: a named bot, an assistant, or a modern browser UA with no Sec-Fetch-Site. Not a lock: a script that sends neither is let through
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  if (limited(ip)) return res.status(429).json({ error: "rate limit" });
  const secret = (process.env.DATA_WRAP_KEY || "").trim();
  if (secret) {
    const token = sign(secret, Math.floor(Date.now() / 1000) + 12 * 3600);
    const secure = req.secure || process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", `cdg=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${secure}`);
    res.setHeader("X-Cd-K", secret);
    res.setHeader("Access-Control-Expose-Headers", "X-Cd-K");
  }
  return res.status(200).json({ ok: true });
}
