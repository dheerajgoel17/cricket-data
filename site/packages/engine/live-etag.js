/**
 * A live snapshot's content version. `asOf` changes on every build even when nothing a client shows moved, so it is
 * left out; a match, line, reading or list-read warning change produces a different tag. A stale fallback has no
 * validator: the next poll must ask for a full body rather than let 304 keep yesterday's picture. An `unread`
 * warning is ordinary content and is hashed, so a recovered list changes the tag and gets a full 200.
 */
export async function liveEtag(body) {
  if (!body || typeof body !== "object" || body.stale) return null;
  const { asOf: _asOf, ...content } = body;
  if (!globalThis.crypto?.subtle) return null;
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(content))));
  return `"live-${Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")}"`;
}

/** If-None-Match's weak comparison (RFC 9110): list members and a weak prefix are allowed; `*` matches any current tag. */
export function etagMatches(header, etag) {
  if (!header || !etag) return false;
  const opaque = (v) => String(v).trim().replace(/^W\//, "");
  const want = opaque(etag);
  return String(header).split(",").some((part) => part.trim() === "*" || opaque(part) === want);
}
