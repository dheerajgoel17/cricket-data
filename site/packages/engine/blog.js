// Fancy.cash Journal content: a deliberately small, dependency-free Markdown reader for the editorial pages.
// It supports what a Journal story needs (headings, lists, quotes, fenced code, tables, image figures,
// emphasis, inline code and links). Unknown syntax is escaped as text, never emitted as HTML.

const _esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const _safeUrl = (url) => {
  const u = String(url || "").trim();
  return /^(?:https?:\/\/|\/(?!\/)|#)/i.test(u) ? u : "";
};

/** Inline Markdown on already-safe plain text. Code spans are kept out of emphasis. */
function inline(src) {
  let s = _esc(src);
  const stash = [];
  const keep = (html) => `\u0000${stash.push(html) - 1}\u0000`;
  s = s.replace(/`([^`]+)`/g, (_, code) => keep(`<code>${code}</code>`));
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
    const href = _safeUrl(url);
    return href ? keep(`<img src="${_esc(href)}" alt="${alt}" loading="lazy" />`) : alt;
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, text, url, title) => {
    const href = _safeUrl(url);
    if (!href) return text;
    return keep(`<a href="${_esc(href)}"${title ? ` title="${title}"` : ""}>${text}</a>`);
  });
  s = s.replace(/\[\[([0-9]+(?:\.[0-9]+)?)\]\]/g, (_, price) => keep(`<span class="fj-price">${price}</span>`));
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[Number(i)]);
  // Typographic punctuation in prose only; the placeholders restore code/link contents
  s = s.replace(/ -- /g, " — ").replace(/\.\.\./g, "…");
  return s;
}

export const headingSlug = (s) => String(s || "").toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");

const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/;
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/;

const splitRow = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/** Render one story body. All input is trusted repo content; output is escaped except our own tags. */
export function markdownToHtml(markdown) {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let para = [];
  const flush = () => {
    if (!para.length) return;
    out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }

    if (line.trim().startsWith("```")) {
      flush();
      const lang = line.trim().slice(3).trim();
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) code.push(lines[i]);
      out.push(`<pre><code${lang ? ` class="language-${_esc(lang)}"` : ""}>${_esc(code.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = /^(#{2,4})\s+(.+?)\s*#*$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      out.push(`<h${level} id="${headingSlug(heading[2])}">${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) { flush(); out.push("<hr />"); continue; }

    const image = IMAGE_LINE.exec(line);
    if (image) {
      flush();
      const href = _safeUrl(image[2]) || image[2];
      out.push(`<figure class="fj-figure"><img src="${_esc(href)}" alt="${image[1]}" loading="lazy" />${image[3] ? `<figcaption>${inline(image[3])}</figcaption>` : ""}</figure>`);
      continue;
    }

    if (i + 1 < lines.length && line.includes("|") && TABLE_SEP.test(lines[i + 1])) {
      flush();
      const head = splitRow(line);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].includes("|") && lines[i].trim(); i++) rows.push(splitRow(lines[i]));
      out.push(`<div class="fj-table-wrap" role="region" aria-label="Data table" tabindex="0"><table class="fj-table"><thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${head.map((_, n) => `<td>${inline(row[n] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      flush();
      const quote = [];
      for (; i < lines.length && /^\s*>\s?/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ""));
      out.push(`<blockquote>${markdownToHtml(quote.join("\n"))}</blockquote>`);
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flush();
      const ordered = !!numbered;
      const pat = ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*+]\s+(.*)$/;
      const items = [];
      for (; i < lines.length; i++) {
        const m = pat.exec(lines[i]);
        if (m) { items.push(m[1]); continue; }
        if (!lines[i].trim()) break;
        if (items.length && /^\s{2,}\S/.test(lines[i])) { items[items.length - 1] += " " + lines[i].trim(); continue; }
        i--;
        break;
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }

    para.push(line.trim());
  }
  flush();
  return out.join("\n");
}

/** Word count excluding Markdown punctuation; a short note is still one minute. */
export function readingMinutes(markdown) {
  const words = String(markdown || "").replace(/[#>*_`[\]()!|-]/g, " ").trim().split(/\s+/).filter(Boolean);
  return Math.max(1, Math.round(words.length / 220));
}

const parseValue = (raw) => {
  const v = raw.trim();
  if (!v) return "";
  if (v.startsWith("[") || v.startsWith('"')) { try { return JSON.parse(v); } catch { /* fall through to text */ } }
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return Number(v);
  if (v === "true" || v === "false") return v === "true";
  return v.replace(/^['"]|['"]$/g, "");
};

/** Parse the small `---` frontmatter block plus the story body. `fallbackSlug` comes from the filename. */
export function parseBlogDocument(raw, fallbackSlug = "") {
  const source = String(raw || "").replace(/\r\n?/g, "\n");
  const fm = /^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/.exec(source);
  if (!fm) throw new Error("blog post needs a frontmatter block");
  const data = {};
  for (const line of fm[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon < 1) throw new Error(`bad frontmatter line: ${line}`);
    data[line.slice(0, colon).trim()] = parseValue(line.slice(colon + 1));
  }
  const body = source.slice(fm[0].length).trim();
  const slug = String(data.slug || fallbackSlug).trim();
  if (!data.title || !slug) throw new Error("blog post needs a title and slug");
  return { ...data, slug, body, readingMinutes: Number(data.readingMinutes) || readingMinutes(body) };
}

/** Sort by date desc, slug asc (stable across machines). */
export const sortBlogPosts = (posts) => [...posts].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(a.slug).localeCompare(String(b.slug)));
