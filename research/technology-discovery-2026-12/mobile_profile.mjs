import { chromium, devices } from 'playwright';
import fs from 'node:fs';

const site = (process.argv[2] || '').replace(/\/+$/, '');
const out = process.argv[3];
if (!site || !out) throw new Error('usage: node mobile_profile.mjs SITE_URL OUT_JSON');
const paths = ['/', '/player/11813', '/props'];
const browser = await chromium.launch({ headless: true });
const rows = [];
for (const path of paths) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__fancyPerf = { long: [], lcp: 0, fcp: 0 };
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__fancyPerf.long.push({ start: e.startTime, duration: e.duration });
    }).observe({ type: 'longtask', buffered: true });
    try {
      new PerformanceObserver((list) => {
        const es = list.getEntries(); if (es.length) window.__fancyPerf.lcp = es[es.length - 1].startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') window.__fancyPerf.fcp = e.startTime;
      }).observe({ type: 'paint', buffered: true });
    } catch {}
  });
  const cdp = await context.newCDPSession(page);
  const t0 = Date.now();
  let error = null;
  try {
    await page.goto(site + path, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForSelector('#root > *', { timeout: 60000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
  } catch (e) { error = String(e.message || e).slice(0, 240); }
  await page.waitForTimeout(1200);
  const data = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const resources = performance.getEntriesByType('resource').map((e) => ({
      name: e.name.replace(location.origin, ''), initiator: e.initiatorType,
      transfer: e.transferSize || 0, encoded: e.encodedBodySize || 0, decoded: e.decodedBodySize || 0,
      duration: Math.round(e.duration || 0)
    }));
    const p = window.__fancyPerf || { long: [], lcp: 0, fcp: 0 };
    return {
      title: document.title,
      ready: { dcl: Math.round(nav?.domContentLoadedEventEnd || 0), load: Math.round(nav?.loadEventEnd || 0) },
      fcp: Math.round(p.fcp), lcp: Math.round(p.lcp),
      longTasks: p.long.map((x) => ({ start: Math.round(x.start), duration: Math.round(x.duration) })).slice(0, 20),
      resources,
      rootText: (document.getElementById('root')?.innerText || '').length,
    };
  }).catch((e) => ({ evalError: String(e.message || e).slice(0, 200) }));
  const heap = await cdp.send('Runtime.getHeapUsage').catch(() => null);
  const totals = {};
  for (const r of data.resources || []) {
    const key = r.name.startsWith('/data/') ? 'data' : r.name.startsWith('/api/') ? 'api' : r.name.startsWith('/assets/') ? 'assets' : 'other';
    totals[key] = totals[key] || { count: 0, transfer: 0, encoded: 0, decoded: 0 };
    totals[key].count++; totals[key].transfer += r.transfer; totals[key].encoded += r.encoded; totals[key].decoded += r.decoded;
  }
  rows.push({
    path, error, elapsedMs: Date.now() - t0, title: data.title, ready: data.ready, fcp: data.fcp, lcp: data.lcp,
    totals, heapUsedMB: heap ? +(heap.usedSize / 1e6).toFixed(1) : null, heapTotalMB: heap ? +(heap.totalSize / 1e6).toFixed(1) : null,
    longTaskCount: data.longTasks?.length || 0, longestMs: Math.max(0, ...(data.longTasks || []).map((x) => x.duration)),
    resourceCount: data.resources?.length || 0,
    dataFiles: (data.resources || []).filter((r) => r.name.startsWith('/data/')).map((r) => ({ name: r.name, transfer: r.transfer, decoded: r.decoded })),
    rootText: data.rootText,
  });
  console.log(path, JSON.stringify(rows[rows.length - 1].totals), 'heap', rows[rows.length - 1].heapUsedMB, 'lcp', rows[rows.length - 1].lcp);
  await context.close();
}
await browser.close();
fs.writeFileSync(out, JSON.stringify({ measuredAt: new Date().toISOString(), viewport: devices['iPhone 13'].viewport, device: 'iPhone 13', sitePath: site.replace(/^https?:\/\//, '').split('/')[0], rows }, null, 1));
