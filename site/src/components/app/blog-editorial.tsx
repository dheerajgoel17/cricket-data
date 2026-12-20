import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Crumbs } from "@/components/app/page";
import { BrandMark } from "@/components/layout/Header";
import { BLOG_POSTS } from "@/lib/blog";
import { blogIndexHref, blogStoryHref, productHref } from "@/lib/blog-host";
import { REPORT_LIVE } from "@cricket/engine/tip-report.js";

export const BLOG_REPORTS = "Tipster reports";

export function BlogLayout({ children }: { children: ReactNode }) {
  const product = (path: string, label: string) => <a href={productHref(path)} className="text-callout text-muted-foreground transition-colors hover:text-foreground">{label}</a>;
  return <div className="journal flex min-h-svh flex-col">
    <a href="#blog-main" className="sr-only z-[70] focus:not-sr-only focus:fixed focus:left-gutter focus:top-snug focus:rounded-lg focus:bg-card focus:p-snug">Skip to content</a>
    <header className="journal-header sticky top-0 z-50" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto flex h-header max-w-7xl items-center gap-inset px-gutter">
        <Link to={blogIndexHref()} className="group flex items-center gap-snug" aria-label="Fancy.cash blog">
          <BrandMark className="size-9" />
          <span className="text-title font-emphasis tracking-tight">fancy.cash</span><span className="journal-brand-divider hidden sm:block" aria-hidden="true" /><span className="hidden label-cap text-callout text-primary sm:inline">Blog</span>
        </Link>
        <nav aria-label="Blog" className="ml-auto hidden items-center gap-inset sm:flex">
          <Link to={blogIndexHref()} className="text-callout text-muted-foreground hover:text-foreground">Latest</Link>
          <Link to={blogStoryHref(REPORT_LIVE.week)} className="text-callout text-muted-foreground hover:text-foreground">Weekly report</Link>
          <Link to={blogStoryHref(REPORT_LIVE.month)} className="text-callout text-muted-foreground hover:text-foreground">Monthly report</Link>
        </nav>
        <Button asChild size="sm" className="ml-auto sm:ml-0"><a href={productHref("/")}><span className="sm:hidden">Stats ↗</span><span className="hidden sm:inline">Open fancy.cash ↗</span></a></Button>
      </div>
    </header>
    <main id="blog-main" tabIndex={-1} className="journal-shell mx-auto w-full max-w-7xl flex-1 px-gutter pb-section pt-section">
      <aside className="journal-side" aria-label="Blog navigation">
        <h2>Cricket blog</h2>
        <Card className="gap-0 rounded-md py-0 shadow-none"><nav aria-label="Report sections">
          <Link to={blogIndexHref()}>Latest stories <span aria-hidden="true">→</span></Link>
          <Link to={`${blogIndexHref()}?c=${encodeURIComponent(BLOG_REPORTS)}`}>Tipster reports <span aria-hidden="true">→</span></Link>
          <Link to={blogStoryHref(REPORT_LIVE.week)}>Weekly record <span aria-hidden="true">→</span></Link>
          <Link to={blogStoryHref(REPORT_LIVE.month)}>Monthly record <span aria-hidden="true">→</span></Link>
        </nav></Card>
        <h2>On fancy.cash</h2>
        <Card className="gap-0 rounded-md py-0 shadow-none"><nav aria-label="Stats pages">{product("/tips", "Tipster feed")}{product("/props", "Player props")}{product("/", "Fixtures")}</nav></Card>
      </aside>
      <div className="journal-main">{children}</div>
    </main>
    <footer className="journal-footer">
      <div className="mx-auto grid max-w-7xl gap-stack px-gutter py-section md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="flex flex-col gap-snug">
          <span className="flex items-center gap-snug"><BrandMark className="size-8" /><span className="text-title font-emphasis">fancy.cash</span></span>
          <p className="max-w-md text-callout text-muted-foreground">Tips, tipster records and cricket stats, with every number counted from the data. Market data only, never betting advice. Please play responsibly.</p>
        </div>
        <nav aria-label="Blog" className="flex flex-col gap-snug"><h2 className="label-cap text-footnote text-muted-foreground">Blog</h2>
          <Link to={blogStoryHref(REPORT_LIVE.week)} className="text-callout text-muted-foreground hover:text-foreground">Weekly record</Link>
          <Link to={blogStoryHref(REPORT_LIVE.month)} className="text-callout text-muted-foreground hover:text-foreground">Monthly record</Link>
          <Link to={blogIndexHref()} className="text-callout text-muted-foreground hover:text-foreground">All posts</Link></nav>
        <nav aria-label="Fancy.cash" className="flex flex-col gap-snug"><h2 className="label-cap text-footnote text-muted-foreground">Fancy.cash</h2>
          {product("/", "Fixtures")}{product("/props", "Player props")}{product("/tips", "Live tipster feed")}{product("/glossary", "Stats explained")}{product("/about", "How the numbers work")}</nav>
      </div>
    </footer>
  </div>;
}

export function BlogCover({ src, alt }: { src: string; alt: string }) {
  return <div className="journal-cover relative overflow-hidden"><img src={src} alt={alt} className="aspect-video w-full object-cover" /></div>;
}

export function BlogSectionHeading({ id, title, detail }: { id?: string; title: string; detail?: string }) {
  return <h2 id={id} className="journal-section-heading"><span>{title}</span>{detail ? <span>{detail}</span> : null}</h2>;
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
    { slug: REPORT_LIVE.week, title: "Weekly tipster record", label: "This week" },
    { slug: REPORT_LIVE.month, title: "Monthly tipster record", label: "This month" },
    ...BLOG_POSTS.map((p) => ({ slug: p.slug, title: p.title, label: p.category })),
  ].filter((p) => p.slug !== current).slice(0, 4);
  return <aside className="journal-rail" aria-label="More from the Blog">
    <BlogSectionHeading title="Keep reading" />
    <ol>{links.map((p, i) => <li key={p.slug}><span className="journal-rail-number">{String(i + 1).padStart(2, "0")}</span><div><span className="journal-kicker">{p.label}</span><Link to={blogStoryHref(p.slug)}>{p.title}</Link></div></li>)}</ol>
    <Card className="journal-rail-note gap-0 rounded-md py-0 shadow-none"><p className="journal-kicker">The method</p><p>Every figure in a tipster report is counted from settled picks. Read the live feed and see the underlying results on Fancy.cash.</p><a href={productHref("/tips")}>Explore tipsters →</a></Card>
  </aside>;
}

export function BlogArticleFrame({ title, category, summary, byline, cover, coverAlt, slug, children }: {
  title: string; category: string; summary: string; byline: string; cover: string; coverAlt: string; slug: string; children: ReactNode;
}) {
  return <div className="journal-article-page">
    <Crumbs items={[["Blog", blogIndexHref()], [title]]} />
    <div className="journal-article-grid"><article className="journal-article">
      <header className="journal-article-head"><p className="journal-kicker">{category}</p><h1>{title}</h1><p className="journal-standfirst">{summary}</p><p className="journal-byline">{byline}</p></header>
      <BlogCover src={cover} alt={coverAlt} />
      <div className="journal-article-body">{children}</div>
      <BlogShare title={title} path={blogStoryHref(slug)} />
      <Link className="journal-back" to={blogIndexHref()}>← Back to the Blog</Link>
    </article><BlogRelated current={slug} /></div>
  </div>;
}
