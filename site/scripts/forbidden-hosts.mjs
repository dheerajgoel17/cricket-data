// What the match-preview writer may never put in a story: the hosts the public-safety check refuses (scripts/check_public_safe.py), read from its hashed list, and the
// provider's name those hosts carry ("Name" for name.tld, as a news search names an outlet).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const LIST = JSON.parse(readFileSync(new URL("../../scripts/forbidden_hosts.json", import.meta.url), "utf8"));
const HOST = /(?<![A-Za-z0-9@_-])((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})/g; // the check's own pattern
const TLDS = ["com", "in", "net", "org", "live", "co", "io", "tv", "co.in", "co.uk"];

export function hostFilter(hashes = LIST) {
  const set = new Set(hashes), seen = new Map();
  const listed = (h) => {
    if (!seen.has(h)) seen.set(h, set.has(createHash("sha256").update(h).digest("hex")));
    return seen.get(h);
  };
  /** A refused host anywhere in the text: exactly what fails CI. */
  const host = (text) => [...String(text || "").matchAll(HOST)].some((m) => {
    const labels = m[1].toLowerCase().split(".");
    return labels.slice(0, -1).some((_, i) => listed(labels.slice(i).join(".")));
  });
  /** A refused host, or its name written as a word or two ("Some Name" for somename.tld). */
  const named = (text) => {
    if (host(text)) return true;
    const w = String(text || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const names = [...w, ...w.slice(1).flatMap((x, i) => [w[i] + x, `${w[i]}-${x}`])];
    return names.some((n) => n.length >= 3 && TLDS.some((t) => listed(`${n}.${t}`)));
  };
  /** A press source that cannot be credited: its link, outlet or headline gives the provider away. */
  const source = (s) => host(s.url) || named(s.outlet) || named(s.headline);
  return { host, named, source };
}
