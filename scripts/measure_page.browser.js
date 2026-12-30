// What a page's first load downloads. Open the page in a new private window (empty cache), wait for it to settle, then paste this into the browser console.
// wireKB is what travelled, bodyKB the size once decompressed. Keep the table, and repeat after a change. Images from other hosts report 0 unless they allow timing.
const entries = performance.getEntriesByType("resource");
const kb = (n) => Math.round(n / 1024);
const data = entries.filter((e) => e.name.includes("/data/"))
  .map((e) => ({ file: e.name.split("/data/")[1].split("?")[0], wireKB: kb(e.encodedBodySize), bodyKB: kb(e.decodedBodySize), doneMs: Math.round(e.responseEnd) }))
  .sort((a, b) => b.wireKB - a.wireKB);
console.table(data);
console.log(`${entries.length} requests, ${kb(entries.reduce((s, e) => s + e.encodedBodySize, 0))} KB on the wire, ${data.reduce((s, d) => s + d.wireKB, 0)} KB of it data`);
