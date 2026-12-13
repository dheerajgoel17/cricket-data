// What the site's polled routes cost a visitor. Open the site, paste this into the browser console, keep the table it prints, and repeat after a deploy.
// wireKB is what travelled, bodyKB the size once decompressed; `wrapped` bodies are random base64 and barely compress. Nothing is read from the bodies beyond that.
const rows = [];
for (const path of ["/api/live", "/api/inplay", "/api/state", "/api/tips"]) {
  const started = performance.now();
  const r = await fetch(path, { cache: "no-store", credentials: "same-origin" });
  const text = await r.text();
  const entry = performance.getEntriesByName(new URL(path, location.href).href).pop();
  rows.push({
    path, status: r.status, wrapped: text.startsWith('{"v":1,"iv"'), encoding: r.headers.get("content-encoding"),
    wireKB: Math.round((entry?.encodedBodySize || 0) / 1024), bodyKB: Math.round((entry?.decodedBodySize || 0) / 1024),
    ms: Math.round(performance.now() - started), edge: r.headers.get("cf-cache-status"),
  });
}
console.table(rows);
