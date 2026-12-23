import { SponsorStory, SponsorStorySide, SponsorStrip } from "@/components/app/sponsor-banner";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Crumbs } from "@/components/app/page";
import { BrandMark } from "@/components/layout/Header";
import { BLOG_POSTS } from "@/lib/blog";
import { blogIndexHref, blogStoryHref, productHref } from "@/lib/blog-host";
import { REPORT_LIVE } from "@cricket/engine/tip-report.js";

export function BlogLayout({ children }: { children: ReactNode }) {
  const product = (path: string, label: string) => <a href={productHref(path)} className="text-callout text-muted-foreground transition-colors hover:text-foreground">{label}</a>;
  return <div className="journal flex min-h-svh flex-col pb-[var(--phone-ad-h,0px)] lg:pb-0">
    <a href="#blog-main" className="sr-only z-[70] focus:not-sr-only focus:fixed focus:left-gutter focus:top-snug focus:rounded-lg focus:bg-card focus:p-snug">Skip to content</a>
    <header className="journal-header" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="journal-masthead"><div className="mx-auto flex h-header max-w-7xl items-center justify-between gap-inset px-gutter">
        <Link to={blogIndexHref()} className="journal-brand flex items-center gap-snug" aria-label="Fancy.cash blog"><BrandMark className="size-9" /><span className="text-title font-emphasis tracking-tight">fancy.cash</span></Link>
        <Button asChild size="sm" variant="secondary" className="journal-product-link"><a href={productHref("/")}>Open fancy.cash ↗</a></Button>
      </div></div>
      <div className="journal-nav-bar"><div className="mx-auto flex max-w-7xl items-center px-gutter">
        <nav aria-label="Blog" className="journal-site-nav flex items-center">
          <Link to={blogIndexHref()}>Home</Link>
          <a href={productHref("/")}>Fixtures</a>
          <a href={productHref("/props")}>Player props</a>
          <a href={productHref("/tips")}>Tipsters</a>
          <a href={productHref("/glossary")}>Stats explained</a>
        </nav>
      </div>
      </div>
    </header>
    <main id="blog-main" tabIndex={-1} className="journal-shell mx-auto w-full max-w-7xl flex-1 px-gutter pb-section pt-section">
      <div className="journal-main">{children}</div>
    </main>
    <footer className="journal-footer">
      <div className="mx-auto grid max-w-7xl gap-stack px-gutter py-section md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="flex flex-col gap-snug">
          <span className="flex items-center gap-snug"><BrandMark className="size-8" /><span className="text-title font-emphasis">fancy.cash</span></span>
          <p className="max-w-md text-callout text-muted-foreground">Cricket reports, published calls and match context. Market data only, never betting advice. Please play responsibly.</p>
        </div>
        <nav aria-label="Blog" className="flex flex-col gap-snug"><h2 className="label-cap text-footnote text-muted-foreground">Blog</h2>
          <Link to={blogIndexHref()} className="text-callout text-muted-foreground hover:text-foreground">Blog home</Link>
          <Link to={blogStoryHref(REPORT_LIVE.week)} className="text-callout text-muted-foreground hover:text-foreground">Weekly report</Link>
          <Link to={blogStoryHref(REPORT_LIVE.month)} className="text-callout text-muted-foreground hover:text-foreground">Monthly report</Link></nav>
        <nav aria-label="Fancy.cash" className="flex flex-col gap-snug"><h2 className="label-cap text-footnote text-muted-foreground">Fancy.cash</h2>
          {product("/", "Fixtures")}{product("/props", "Player props")}{product("/tips", "Live tipster feed")}{product("/glossary", "Stats explained")}{product("/about", "How the numbers work")}</nav>
      </div>
    </footer>
    <SponsorStrip always />
  </div>;
}

export function BlogCover({ src, alt }: { src: string; alt: string }) {
  return <div className="journal-cover relative overflow-hidden"><img src={src} alt={alt} className="aspect-video w-full object-cover" /></div>;
}

export function BlogSectionHeading({ id, title, detail }: { id?: string; title: string; detail?: string }) {
  return <h2 id={id} className="journal-section-heading"><span>{title}</span>{detail ? <span>{detail}</span> : null}</h2>;
}

/** Finished reports: title and date only, one row each (their covers are all alike). */
export function BlogReportList({ items }: { items: { href: string; title: string }[] }) {
  return <Card className="journal-report-list gap-0 overflow-hidden rounded-md py-0 shadow-none"><ul>{items.map((item) => <li key={item.href}><h3><Link to={item.href}>{item.title}<span aria-hidden="true">→</span></Link></h3></li>)}</ul></Card>;
}

export function BlogKeyPoints({ items }: { items: string[] }) {
  return <Card className="journal-key-points gap-0 rounded-sm py-0 shadow-none"><aside aria-label="Key points"><h2>Key points</h2><ul>{items.map((item) => <li key={item}>{item}</li>)}</ul></aside></Card>;
}

export function BlogTipCallout({ meta, title, detail, note }: { meta: string; title: string; detail: string; note?: string }) {
  return <Card className="journal-report-call gap-0 rounded-sm shadow-none">
    <p className="journal-kicker">{meta}</p><h3>{title}</h3><p>{detail}</p>
    {note ? <blockquote><strong>From the post:</strong> {note}</blockquote> : null}
  </Card>;
}

export function BlogDataTable({ head, rows, right = [] }: { head: string[]; rows: (string | number)[][]; right?: number[] }) {
  return <div className="fj-table-wrap" role="region" aria-label="Data table" tabIndex={0}>
    <Table className={`fj-table${head.length >= 5 ? " journal-table-wide" : ""}`}>
      <TableHeader><TableRow>{head.map((heading, i) => <TableHead key={heading} scope="col" className={right.includes(i) ? "text-right" : ""}>{heading}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.map((row, i) => <TableRow key={i}>{row.map((cell, j) => <TableCell key={j} className={right.includes(j) ? "text-right" : ""}>{cell}</TableCell>)}</TableRow>)}</TableBody>
    </Table>
  </div>;
}

function BlogShare({ title, path }: { title: string; path: string }) {
  const url = encodeURIComponent(`${location.origin}${path}`), text = encodeURIComponent(title);
  const links: [string, string][] = [["X", `https://twitter.com/intent/tweet?url=${url}&text=${text}`], ["WhatsApp", `https://wa.me/?text=${text}%20${url}`], ["Telegram", `https://t.me/share/url?url=${url}&text=${text}`]];
  return <div className="flex flex-wrap items-center gap-snug" aria-label="Share">
    <span className="label-cap text-footnote text-muted-foreground">Share</span>
    {links.map(([name, href]) => <Button key={name} asChild variant="secondary" size="sm"><a href={href} target="_blank" rel="noopener noreferrer">{name}</a></Button>)}
  </div>;
}

function BlogRelated({ current }: { current: string }) {
  const links = [
    ...BLOG_POSTS.map((p) => ({ slug: p.slug, title: p.title, label: p.category })),
    { slug: REPORT_LIVE.week, title: "Weekly tipster report", label: "Tipster reports" },
    { slug: REPORT_LIVE.month, title: "Monthly tipster report", label: "Tipster reports" },
  ].filter((p) => p.slug !== current).slice(0, 4);
  return <section className="journal-rail" aria-label="More from the Blog">
    <BlogSectionHeading title="Keep reading" />
    <ol>{links.map((p, i) => <li key={p.slug}><span className="journal-rail-number">{String(i + 1).padStart(2, "0")}</span><div><span className="journal-kicker">{p.label}</span><Link to={blogStoryHref(p.slug)}>{p.title}</Link></div></li>)}</ol>
    {current.startsWith("tipster-report-") ? <Card className="journal-rail-note gap-0 rounded-md py-0 shadow-none"><p className="journal-kicker">The method</p><p>Every figure in a tipster report is counted from settled picks. Read the live feed and see the underlying results on Fancy.cash.</p><a href={productHref("/tips")}>Explore tipsters →</a></Card> : null}
  </section>;
}

export function BlogArticleFrame({ title, category, summary, byline, cover, coverAlt, slug, children }: {
  title: string; category: string; summary: string; byline: string; cover: string; coverAlt: string; slug: string; children: ReactNode;
}) {
  const [author, ...meta] = byline.replace(/^By /, "").split(" · ");
  return <div className="journal-article-page">
    <Crumbs items={[["Blog", blogIndexHref()], [title]]} />
    <div className="journal-article-grid"><div className="flex w-full items-start justify-center gap-section"><article className="journal-article">
      <header className="journal-article-head"><p className="journal-kicker">{category}</p><h1>{title}</h1><p className="journal-byline">Published by {author}{meta.length ? ` · ${meta.join(" · ")}` : ""}</p></header>
      <p className="journal-standfirst">{summary}</p>
      <BlogCover src={cover} alt={coverAlt} />
      <div className="journal-article-body">{children}<div className="pt-section empty:hidden"><SponsorStory slot="blog_story" /></div></div>
      <BlogShare title={title} path={blogStoryHref(slug)} />
      <Link className="journal-back" to={blogIndexHref()}>← Back to the Blog</Link>
    </article><SponsorStorySide /></div><BlogRelated current={slug} /></div>
  </div>;
}
