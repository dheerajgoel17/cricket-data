// The week-long score log: gzipped JSON lines in the private storage bucket that holds the in-play history, under scores/<day>/. Written by
// score-feed-compare.mjs --store, read by score-log-report.mjs. Nothing on the site reads it.
import { gzipSync, gunzipSync } from "node:zlib";
import { dbHeaders } from "./inplay-log.mjs";

const BUCKET = "inplay-history";

export function scoreLog({ base, key, fetchImpl = fetch }) {
  const request = (path, { method = "GET", body, type = "application/json" } = {}) =>
    fetchImpl(`${base}/storage/v1/object/${path}`, { method, body, signal: AbortSignal.timeout(15_000), headers: { ...dbHeaders(key), "Content-Type": type } });
  return {
    async write(rows, at = new Date().toISOString()) {
      const name = `${at.slice(0, 10)}/${at.slice(11).replace(/\D/g, "")}.jsonl.gz`;
      const r = await request(`${BUCKET}/scores/${name}`, { method: "POST", body: gzipSync(rows.map((x) => JSON.stringify(x)).join("\n")), type: "application/gzip" });
      if (!r.ok) throw new Error(`score log upload HTTP ${r.status}`);
    },
    async read(day) {
      const rows = [];
      for (let offset = 0; ; offset += 100) {
        const r = await request(`list/${BUCKET}`, { method: "POST", body: JSON.stringify({ prefix: `scores/${day}`, limit: 100, offset, sortBy: { column: "name", order: "asc" } }) });
        if (!r.ok) throw new Error(`score log listing HTTP ${r.status}`);
        const files = await r.json();
        for (const { name } of files) {
          const f = await request(`authenticated/${BUCKET}/scores/${day}/${name}`);
          if (!f.ok) throw new Error(`score log read HTTP ${f.status}`);
          for (const line of gunzipSync(Buffer.from(await f.arrayBuffer())).toString().split("\n")) if (line) rows.push(JSON.parse(line));
        }
        if (files.length < 100) return rows;
      }
    },
  };
}
