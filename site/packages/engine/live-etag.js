// A stable content version for /api/live: a SHA-256 over the body without its per-response clock (`asOf`) and read counters (`reads`),
// so two snapshots with the same matches, scores and settled lines share an ETag however often they are rebuilt. A schema change to
// the live body must bump VERSION: a deploy then hands every client a new version and a full 200 as before.
const VERSION = 1;

/** The fields that change without the live content changing; `reads` is diagnostic only and no client reads it. */
const VOLATILE = new Set(["asOf", "reads"]);

function canonical(v) {
  if (v === undefined) return "null";
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).filter((k) => !VOLATILE.has(k) && v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

/** The string the ETag hashes: object keys in a fixed order, without the volatile top-level fields. */
export function liveContentText(body) {
  return canonical(body && typeof body === "object" ? body : {});
}

/** `"live-<schema>-<hex>"`: the same content always gives the same value; any change of content gives a new one. */
export async function liveEtag(body) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(liveContentText(body)));
  const hex = [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `"live-${VERSION}-${hex}"`;
}

/** Whether an `If-None-Match` header (a list, `*`, or a weak tag) names this ETag. */
export function etagMatches(header, etag) {
  const want = String(etag || "").replace(/^W\//, "");
  if (!want) return false;
  return String(header || "").split(",").some((part) => {
    const tag = part.trim();
    return tag === "*" || tag.replace(/^W\//, "") === want;
  });
}
