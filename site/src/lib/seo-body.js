// The short text a page carries before the app starts: one place for the build step (`scripts/seo.mjs`) and the Worker (`cloudflare/page-head.js`). Plain ESM, no DOM.
const NAV = [["/", "Fixtures and hot props"], ["/blog", "Fancy.cash Blog"], ["/players", "Players"], ["/teams", "Teams and venues"], ["/leagues", "Leagues"], ["/competitions", "Competitions"], ["/glossary", "Stats explained"], ["/about", "Rules and data"]];

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A short text body for crawlers; the app replaces it as soon as it starts. */
export function bodyHtml(h1, text) {
  return `<main style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap"><h1>${esc(h1)}</h1><p>${esc(text)}</p><nav aria-label="Main"><ul>${NAV.map(([h, l]) => `<li><a href="${h}">${esc(l)}</a></li>`).join("")}</ul></nav></main>`;
}

const OPEN = "<!--page-body-->", CLOSE = "<!--/page-body-->";
/** The build marks a page's body, so the Worker can put another in its place. */
export const wrapBody = (html) => `${OPEN}${html}${CLOSE}`;
/** `shell` with `html` as its body; unchanged when it carries no marks. */
export const swapBody = (shell, html) => String(shell).replace(new RegExp(`${OPEN}[\\s\\S]*${CLOSE}`), () => wrapBody(html));
