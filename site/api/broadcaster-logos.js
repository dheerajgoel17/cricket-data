// GET /api/broadcaster-logos -> {rows:[{id,name,regions,site_url,logo_url}]}: the verified external logo URLs in the broadcaster_logos table
// (written by scripts/resolve-broadcaster-logos.mjs), read with the public key (row-level security shows only resolved rows). Cached for an hour.
// Without SUPABASE_URL / SUPABASE_ANON_KEY the list is empty and the page shows channel names. Presentation only.
const UA = "cricket-props-hub-logos/0.1 (server)";

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_ANON_KEY || "").trim();
  if (!base || !key) { res.setHeader("Cache-Control", "no-store"); return res.status(200).json({ rows: [] }); }
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  try {
    const q = new URLSearchParams({ select: "id,name,regions,site_url,logo_url", status: "eq.resolved", limit: "500" });
    const r = await fetch(`${base}/rest/v1/broadcaster_logos?${q}`, { headers: { apikey: key, Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rows = (await r.json()).filter((x) => /^https:\/\//.test(x.logo_url || ""));
    return res.status(200).json({ rows });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: String(e.message || "unavailable").slice(0, 80), rows: [] });
  }
}
