// The share cards as HTML for Browser Run to screenshot (1200x630), matching engine/card.js and engine/fancy-poster.js.
// Fonts come from the site's own stylesheet (Satoshi + Barlow Condensed), the book logos from /books.
// Every figure is read from the same fields as the canvas card (never invented); a block with no data is left out.
import { bookLogoFile, bookLogoStem } from "@cricket/engine/books.js";
import { fixtureDetail } from "@cricket/engine/card.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const https = (list) => (list || []).find((u) => /^https:\/\//.test(u)) || "";
const abbr = (n) => { const w = String(n || "").replace(/\(W\)/i, "").trim().split(/\s+/).filter(Boolean); return (w.length > 1 ? w.map((x) => x[0]).join("") : (w[0] || "?")).slice(0, 3).toUpperCase(); };

const MARK = `<svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3cf0a6"/><stop offset="1" stop-color="#1fb877"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="#1a1a1c"/><g fill="url(#bg)"><rect x="17" y="14" width="10" height="37" rx="5"/><rect x="17" y="14" width="25" height="10" rx="5"/><rect x="17" y="29.5" width="18" height="10" rx="5"/><circle cx="48.5" cy="19" r="6"/></g></svg>`;
const BRAND = `<div class="brand">${MARK}<b>Fancy.cash</b></div>`;

const CSS = `*{box-sizing:border-box}html,body{margin:0;padding:0;background:#0f0f0f}body{position:relative;width:1200px;height:630px;overflow:hidden;color:#fff;font-family:Satoshi,system-ui,sans-serif;font-weight:700}
.n{font-family:"Barlow Condensed",Satoshi,sans-serif;font-weight:700;text-transform:uppercase;line-height:1}.mut{color:#8e8e93}.g{color:#27da8e}.r{color:#ff4444}
.green{position:absolute;left:620px;top:0;width:580px;height:630px;background:#27da8e;overflow:hidden}
.brand{position:absolute;left:64px;top:48px;display:flex;align-items:center;gap:16px;font-size:35px;line-height:1}.abs{position:absolute}
.portrait{position:absolute;bottom:0;width:100%}.portrait img{display:block;width:100%}.initials{top:230px;width:100%;text-align:center;font-size:160px;color:#0f0f0f}body [hidden]{display:none!important}
.page-card{height:100%;background:radial-gradient(circle 760px at 1020px 60px,#27da8e47,transparent),#0f0f0f}
.page-card .brand{left:auto;right:72px;top:36px}.page-card .brand svg{width:48px;height:48px}.page-card .brand b{font-size:30px}
.page-label,.page-title,.page-detail,.versus{position:absolute;left:72px;margin:0;max-width:1056px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.page-label{top:92px;font-size:30px;font-weight:500}.page-title{font-size:92px;line-height:1.06}.page-detail{font-size:32px;font-weight:500}.versus{top:285px;font-size:55px}
.match-card .page-label,.match-card .page-title,.match-card .page-detail{max-width:620px}.match-card .page-title{font-size:80px}
.match-crest{top:200px;width:180px;height:180px;border-radius:32px;background:#1c1c1e;display:grid;place-items:center;overflow:hidden}.match-crest img{width:150px;height:150px;object-fit:contain}.match-crest span{font-size:72px}
.match-v{left:922px;top:268px;width:40px;text-align:center;font-size:36px}.match-state{left:742px;top:410px;width:400px;text-align:center;font-size:30px;letter-spacing:.04em}.live{color:#ff4444}
.profile-card{height:100%;background:radial-gradient(circle 360px at 890px 400px,#27da8e38,transparent),#0f0f0f}
.profile-card .page-label,.profile-card .page-title,.profile-card .page-detail{max-width:560px}.profile-card .page-label{top:126px;font-size:22px}.profile-card .page-title{top:160px;font-size:72px}.profile-card .initials{color:#27da8e;top:150px;left:90px;width:320px;height:400px;background:#1c1c1e;border-radius:40px;display:grid;place-items:center}
.name{left:64px;top:122px;width:500px;font-size:54px;line-height:64px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.meta{left:64px;top:188px;width:500px;font-size:22px;line-height:28px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.label{left:64px;top:228px;font-size:24px}.head{left:64px;top:252px;font-size:80px;white-space:nowrap}
.chip{display:inline-flex;align-items:center;height:52px;padding:0 18px;border-radius:14px;background:#1c1c1e}.chip img{height:28px;max-width:150px;object-fit:contain}.price{font-size:48px;margin-left:16px}.row{left:64px;top:352px;display:flex;align-items:center}
.sticker{position:absolute;right:64px;top:48px;width:200px;height:84px;border-radius:20px;background:#0f0f0f;text-align:center}.sticker .n:first-child{font-size:60px;padding-top:6px}.sticker .n+.n{font-size:14px;margin-top:4px}
.chart{left:64px;top:424px;width:470px;height:190px}.bars{position:relative;display:flex;gap:16px;margin-top:22px}.col{width:81px;text-align:center}.track{position:relative;height:68px;border-radius:8px;background:#1c1c1e;overflow:hidden}.fill{position:absolute;left:0;right:0;bottom:0;border-radius:8px}.fig{font-size:20px;line-height:22px;height:22px;margin-bottom:5px}.vs{margin-top:8px;font-size:15px;font-weight:500;color:#8e8e93;line-height:18px}.ln{position:absolute;left:-4px;right:0;border-top:2px dashed #fff}.lv{position:absolute;left:478px;font-size:18px;color:#8e8e93;transform:translateY(-50%)}
.crest-name{top:376px;width:240px;text-align:center;font-size:27px;line-height:1.1;color:#0f0f0f;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}`;

function shell(body, { css, script, layout = "" }) {
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https:; style-src 'unsafe-inline' https:; font-src https:; script-src 'unsafe-inline'">
${css ? `<link rel="stylesheet" href="${esc(css)}">` : ""}<style>${CSS}${layout}</style><body>${body}<script>${script || ""}(async()=>{try{await document.fonts.load('700 20px Satoshi');await document.fonts.load('500 20px Satoshi');await document.fonts.load('700 20px "Barlow Condensed"');await Promise.all([...document.images].map((i)=>i.complete?0:new Promise((r)=>{i.onload=i.onerror=r})));}catch(e){}document.body.dataset.ready="1"})()</script>`;
}

/** One bar chart of `bars` ([{ value, vs?, state? }]) against `line`; `colour(bar)` picks the bar's class. */
function chart(bars, line, colour, { width = 470, rowW = 81, gap = 16, trackH = 68, showDates = false } = {}) {
  const vals = bars.map((b) => Number(b.value)).filter(Number.isFinite);
  if (!vals.length) return "";
  const max = Math.max(line, ...vals, 1) * 1.2, ly = trackH - (line / max) * trackH;
  const cols = bars.map((b) => {
    const v = Number(b.value), cl = colour(b), h = Math.max(4, (v / max) * trackH);
    return `<div class="col" style="width:${rowW}px"><div class="fig n ${cl}">${esc(v)}</div><div class="track" style="height:${trackH}px"><div class="fill" style="height:${h.toFixed(1)}px;background:${cl === "g" ? "#27da8e" : cl === "r" ? "#ff4444" : "#f5a524"}"></div></div><div class="vs">${showDates && b.date ? `${esc(b.date)}<br>` : ""}${esc(abbr(b.vs))}</div></div>`;
  }).join("");
  const top = 27 + ly;
  return `<div class="bars" style="gap:${gap}px;width:${width}px">${cols}<div class="ln" style="top:${top.toFixed(1)}px"></div><div class="lv n" style="top:${top.toFixed(1)}px">${esc(line)}</div></div>`;
}

function bookArt(origin, stem, name) {
  const file = stem && bookLogoFile(stem);
  return file ? `<img src="${esc(origin)}/books/${esc(file)}" alt="${esc(name)}">` : esc(name);
}

function portrait(f) {
  const face = https(f.photos), kit = https(f.kitPhotos);
  return `<div class="abs initials n"${face ? " hidden" : ""}>${esc(f.initials)}</div>${face ? `<div class="portrait"><img id="face" src="${esc(face)}" alt="">${kit ? `<img id="kit" src="${esc(kit)}" alt="">` : ""}</div>` : ""}`;
}

const PORTRAIT_SCRIPT = `{
  const face = document.getElementById('face'), kit = document.getElementById('kit');
  const position = () => {
    if (!face?.complete) return;
    if (!face.naturalWidth) {
      face.parentElement.hidden = true;
      document.querySelector('.initials').hidden = false;
    } else if (kit) {
      kit.hidden = kit.complete && !kit.naturalWidth;
      kit.style.marginTop = -(face.offsetHeight * .334) + 'px';
    }
  };
  position();
  document.querySelectorAll('.portrait img').forEach((img) => { img.addEventListener('load', position); img.addEventListener('error', position); });
}`;

const POSTER_CSS = `
body{width:1080px;height:1350px}.poster-header{position:relative;height:440px;overflow:hidden;border-bottom:2px solid #2c2c2e;background:radial-gradient(circle 320px at 810px 250px,#27da8e38,transparent)}
.poster-title{position:absolute;left:44px;top:38px;width:540px}.poster-title h1{margin:0;font-size:62px;line-height:1.04;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.poster-title p{margin:14px 0 0;font-size:28px;line-height:1.1;font-weight:500}
.poster-photo{left:580px;top:0;width:460px;height:100%}.poster-photo .initials{top:110px;color:#27da8e}
.poster-crests{position:absolute;left:44px;bottom:34px;display:flex;gap:14px;align-items:center;font-size:30px}.poster-crest{width:170px;text-align:center;font-size:62px}.poster-crest img{width:170px;height:130px;object-fit:contain;display:block}
.poster-stats{position:absolute;left:44px;top:500px;width:660px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));row-gap:24px}
.poster-stats dl{margin:0;min-width:0}.poster-stats dt,.poster-books h2{color:#8e8e93;font-size:25px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0}.poster-stats dd{margin:8px 0 0;font-size:46px;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.poster-stats small{font-size:24px;margin-left:8px}.poster-stats .prop-value{font-size:34px}
.poster-books{position:absolute;right:44px;top:470px;width:296px;padding:16px 12px;border:2px solid #2c2c2e;border-radius:26px;background:#161618}.poster-books h2{margin:0 12px 8px}
.poster-quote{height:81px;border:2px solid transparent;border-radius:14px;padding:7px 12px}.poster-quote.best{border-color:#27da8e}.poster-quote div{display:flex;justify-content:space-between;font-size:39px}.poster-quote span{display:block;font-size:17px;color:#8e8e93;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.poster-quote img{height:22px;max-width:130px;object-fit:contain;display:block}
.poster-chart{position:absolute;left:44px;top:904px}.poster-chart .bars{margin-top:13px}.poster-chart .lv{left:946px;font-size:22px}.poster-chart .vs{font-size:22px;line-height:25px}.poster-chart .fig{font-size:26px}.poster-chart .track{background:#161618}
.poster-footer .brand{left:44px;top:auto;bottom:44px}
`;

function playColour(value, line, under) {
  if (value === line) return "a";
  return (under ? value < line : value > line) ? "g" : "r";
}

/** The 4:5 player file published by the Share button and card maker. */
export function playerPosterHtml(f, { origin = "", css = "" } = {}) {
  const under = f.side === "under";
  const crest = (photos, team) => {
    const src = https(photos);
    return `<span class="poster-crest n mut">${src ? `<img src="${esc(src)}" alt="${esc(team)}">` : esc(abbr(team))}</span>`;
  };
  const cell = (label, value, colour = "", sub = "") => `<dl><dt class="n">${esc(label)}</dt><dd class="n ${colour}">${esc(value)}${sub ? `<small class="mut">${esc(sub)}</small>` : ""}</dd></dl>`;
  const rate = (label, record) => record?.p == null ? cell(label, "--", "mut") : cell(label, `${Math.round(record.p * 100)}%`, record.p >= 0.6 ? "g" : record.p < 0.4 ? "r" : "", `${record.hits}/${record.played}`);
  const stats = [
    cell([f.year, "Avg"].filter(Boolean).join(" "), f.season?.mean == null ? "--" : Number(f.season.mean.toFixed(1)), f.season?.mean == null ? "mut" : f.season.mean > f.line ? "g" : "r"),
    cell("Line", `${under ? "Under" : "Over"} ${f.line}`),
    cell("Prop", f.stat, "prop-value"),
    rate([f.year, "Hit rate"].filter(Boolean).join(" "), f.season),
    cell(f.fair ? `Fair · ${f.fair.label}` : "Fair", f.fair?.odds?.toFixed(2) ?? "--"),
    cell(f.book ? `Listed · ${f.book}` : "Listed", f.price?.toFixed(2) ?? "--", f.price ? "g" : "mut"),
    rate("Last 5 hit", f.l5),
    rate(f.h2h ? `vs ${abbr(f.h2h.name)}` : "vs Opp", f.h2h),
    rate(f.atGround ? `At ${f.atGround.name}` : "At ground", f.atGround),
  ].join("");
  const quotes = (f.bookLines || []).slice(0, 4).map((row) => `<div class="poster-quote${row.best ? " best" : ""}">
    <div class="n">${esc(row.line)}<b class="${row.best ? "g" : "mut"}">${row.price.toFixed(2)}</b></div><span>${bookArt(origin, row.stem, row.book)}</span></div>`).join("");
  const recent = (f.recent?.length ? f.recent : f.last5 || []).slice(-8);
  const bars = recent.length ? chart(recent, f.line, (b) => playColour(Number(b.value), f.line, under), { width: 932, rowW: 103, gap: 14, trackH: 200, showDates: true }) : "";
  return shell(`<header class="poster-header"><div class="abs poster-photo">${portrait(f)}</div>
    <div class="poster-title"><h1>${esc(f.name)}</h1><p class="mut">${esc(f.team)}</p><p class="mut">${esc([f.fmt, f.role].filter(Boolean).join(" · "))}</p></div>
    <div class="poster-crests">${crest(f.teamPhotos, f.team)}${f.opp ? `<span class="mut">v</span>${crest(f.oppPhotos, f.opp)}` : ""}</div></header>
    <section class="poster-stats">${stats}</section>${quotes ? `<aside class="poster-books"><h2 class="n">${esc(f.bookTitle || "Book lines")}</h2>${quotes}</aside>` : ""}
    ${bars ? `<section class="poster-chart"><div class="n mut" style="font-size:25px">Last ${recent.length} innings</div>${bars}</section>` : ""}
    <footer class="poster-footer">${BRAND}</footer>`, { css, script: PORTRAIT_SCRIPT, layout: POSTER_CSS });
}

/** Standalone player, fixture and venue previews use the layout from renderCard. */
export function pageCardHtml(f, { css = "" } = {}) {
  const detail = (text, top, muted = true) => text ? `<p class="page-detail${muted ? " mut" : ""}" style="top:${top}px">${esc(text)}</p>` : "";
  if (f.kind === "player") {
    return shell(`<main class="page-card profile-card"><div class="abs" style="left:640px;bottom:0;width:500px;height:100%">${portrait(f)}</div>${BRAND}
<div class="page-label n g">Player</div><h1 class="page-title">${esc(f.name)}</h1>
${detail(f.team, 248)}${detail("Hit rates, form and listed lines", 382, false)}${detail("Free, with every price in decimal", 434)}</main>`, { css, script: PORTRAIT_SCRIPT });
  }
  if (f.kind === "venue") {
    return shell(`<main class="page-card">${BRAND}<div class="page-label mut">Ground stats</div><h1 class="page-title" style="top:245px;font-size:72px">${esc(f.name)}</h1>
${detail("Runs, sixes, fours and match totals", 382)}</main>`, { css });
  }
  const crest = (photos, name, x) => {
    const src = https(photos);
    return `<div class="abs match-crest" style="left:${x}px">${src ? `<img src="${esc(src)}" alt="">` : `<span class="n g">${esc(abbr(name))}</span>`}</div>`;
  };
  const state = f.phase === "live" ? `<div class="abs match-state n live">Live now</div>` : f.phase === "final" ? `<div class="abs match-state n mut">Result</div>` : "";
  const detailText = f.kind === "fixture" ? fixtureDetail(f, { live: false }) : [f.when, f.venue].filter(Boolean).join(" · ");
  const crests = f.kind === "fixture" ? `${crest(f.aPhotos, f.a, 742)}<span class="abs match-v mut">v</span>${crest(f.bPhotos, f.b, 962)}${state}` : "";
  return shell(`<main class="page-card${crests ? " match-card" : ""}">${BRAND}<div class="page-label mut">${esc(f.series || "Cricket")}</div>
<h1 class="page-title" style="top:157px">${esc(f.a)}</h1><span class="versus g">v</span><div class="page-title" style="top:350px">${esc(f.b)}</div>
${detail(detailText, 473)}${crests}</main>`, { css });
}

/** The prop card: `f` is `cardFields` + `attachForm`. */
export function propCardHtml(f, { origin = "", css = "" } = {}) {
  const meta = [f.team, f.fmt, f.opp ? `v ${f.opp}` : ""].filter(Boolean).join("  ·  ");
  const l5 = f.l5 && f.l5.played >= 3 ? f.l5 : null;
  const bars = (f.last5 || []).slice(-5);
  const play = f.side === "under" ? "UNDER" : "OVER";
  const colour = (b) => playColour(Number(b.value), f.line, f.side === "under");
  const stem = f.source ? bookLogoStem(f.source) : "";
  const body = `<div class="green">${portrait(f)}
${l5 ? `<div class="sticker"><div class="n g">${l5.hits}/${l5.played}</div><div class="n mut">${play} IN LAST ${l5.played}</div></div>` : ""}</div>
${BRAND}
<div class="abs name">${esc(f.name)}</div>${meta ? `<div class="abs meta mut">${esc(meta)}</div>` : ""}
<div class="abs label n g">${esc(String(f.stat || ""))}</div><div class="abs head n">${play} ${esc(f.line)}</div>
${f.price ? `<div class="abs row">${f.book ? `<span class="chip">${bookArt(origin, stem, f.book)}</span>` : ""}<span class="price n g">${f.price.toFixed(2)}</span></div>` : ""}
${bars.length ? `<div class="abs chart"><div class="n mut" style="font-size:20px">LAST 5 INNINGS</div>${chart(bars, f.line, colour)}</div>` : ""}`;
  return shell(body, { css, script: PORTRAIT_SCRIPT });
}

/** The Match Fancy market card: `ff` is `fancyPosterFields`. */
export function fancyCardHtml(ff, { origin = "", css = "", aLogo = "", bLogo = "" } = {}) {
  const tiles = [["OVER", ff.overLine, ff.over, ff.overBook, ff.overStem, "over"], ["UNDER", ff.underLine, ff.under, ff.underBook, ff.underStem, "under"]].map(([name, line, price, book, stem, side]) => {
    const on = ff.side === side, file = stem && bookLogoFile(stem);
    return `<div style="position:relative;width:242px;height:168px;border-radius:20px;background:#1c1c1e;${on ? "box-shadow:inset 0 0 0 3px #27da8e;" : ""}"><div class="abs n ${on ? "g" : "mut"}" style="left:22px;top:18px;font-size:20px">${name}</div>
<div class="abs n" style="left:22px;top:44px;font-size:70px;${line == null ? "color:#8e8e93" : ""}">${line != null ? esc(line) : "--"}</div>
<div class="abs n ${price ? (on ? "g" : "") : "mut"}" style="left:22px;top:112px;font-size:36px">${price ? price.toFixed(2) : "--"}</div>
<div class="abs" style="right:22px;top:118px">${file ? `<img src="${esc(origin)}/books/${esc(file)}" style="height:24px;max-width:90px;object-fit:contain" alt="${esc(book)}">` : book ? `<span class="n mut" style="font-size:16px">${esc(book)}</span>` : ""}</div></div>`;
  }).join("");
  const bars = (ff.last || []).slice(-10);
  const colour = (b) => (b.s === "push" ? "a" : (ff.side === "over" ? b.s === "hit" : b.s === "miss") ? "g" : "r");
  const vals = bars.map((b) => b.v), max = Math.max(ff.line, ...vals, 1) * 1.15, H = 106, ly = H - (ff.line / max) * H;
  const cols = bars.map((b) => `<div style="flex:1;position:relative;height:${H}px"><div class="abs" style="left:0;right:0;bottom:0;border-radius:4px;height:${Math.max(0, (b.v / max) * H).toFixed(1)}px;background:${{ g: "#27da8e", r: "#ff4444", a: "#f5a524" }[colour(b)]}"></div></div>`).join("");
  const won = (s) => (ff.side === "over" ? s.over : s.under), side = ff.side === "over" ? "OVER" : "UNDER";
  const pills = [ff.at ? ["AT GROUND", `${won(ff.at)}/${ff.at.n}`] : null, ff.fair ? [`FAIR ${side}`, ff.fair.toFixed(2)] : null].filter(Boolean)
    .map(([k, v], i) => `<div class="abs" style="left:${30 + i * 266}px;top:500px;width:250px;height:90px;border-radius:20px;background:#0f0f0f;padding:14px 22px"><div class="n mut" style="font-size:18px">${k}</div><div class="n" style="font-size:44px;margin-top:6px">${v}</div></div>`).join("");
  const crest = (src, letters, x) => `<div class="abs" style="left:${x - 95}px;top:175px;width:190px;height:190px;display:flex;align-items:center;justify-content:center">${src ? `<img src="${esc(src)}" style="width:190px;height:190px;object-fit:contain" alt="">` : `<span class="n" style="font-size:90px;color:#0f0f0f">${esc(abbr(letters))}</span>`}</div>`;
  const body = `<div class="green">${crest(aLogo, ff.a, 150)}${crest(bLogo, ff.b, 430)}<div class="abs" style="left:0;width:580px;top:250px;text-align:center;font-size:40px;color:#0f0f0f">v</div>
<div class="abs crest-name" style="left:30px">${esc(ff.a)}</div><div class="abs crest-name" style="left:310px">${esc(ff.b)}</div>
${ff.played ? `<div class="sticker"><div class="n g">${ff.hits}/${ff.played}</div><div class="n mut">${side} IN LAST ${ff.played}</div></div>` : ""}${pills}</div>
${BRAND}<div class="abs name">${esc(ff.label)}</div><div class="abs meta mut">${esc([ff.team || "Whole match", ff.batFirst ? "If bats first" : "", ff.fmt].filter(Boolean).join("  ·  "))}</div>
<div class="abs" style="left:64px;top:244px;display:flex;gap:16px">${tiles}</div>
${bars.length ? `<div class="abs n mut" style="left:64px;top:438px;font-size:20px">LAST ${bars.length}</div><div class="abs" style="left:64px;top:484px;width:460px;height:${H}px"><div style="display:flex;gap:8px;height:${H}px">${cols}</div><div class="abs" style="left:-4px;right:-6px;top:${ly.toFixed(1)}px;border-top:2px dashed #fff"></div><div class="abs n mut" style="left:466px;top:${(ly - 10).toFixed(1)}px;font-size:18px">${esc(ff.line)}</div></div>` : ""}`;
  return shell(body, { css });
}
