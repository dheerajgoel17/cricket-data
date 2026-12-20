import { useEffect, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Crumbs } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { BrandMark } from "@/components/layout/Header";
import { blogIndexHref, blogStoryHref, productHref } from "@/lib/blog-host";
import { BLOG_POSTS, blogAgo, formatBlogDate, getBlogPost, type BlogPost } from "@/lib/blog";
import { setTitle, useShare } from "@/lib/title";
import { REPORT_LIVE, currentKey, parseReportSlug, reportKeys, reportSlug, reportWindow } from "@cricket/engine/tip-report.js";
import { ReportBody, ReportSkeleton, useReport } from "./TipsterReport";

const COVER = { week: "/blog/covers/tipster-week.webp", month: "/blog/covers/tipster-month.webp" } as const;
const KIND_NAME = { week: "Weekly", month: "Monthly" } as const;
const storyHref = blogStoryHref;


/** The Journal has its own editorial frame outside the product shell. */
function JournalLayout({ children }: { children: ReactNode }) {
  const product = (path: string, label: string) => <a href={productHref(path)} className="text-callout text-muted-foreground transition-colors hover:text-foreground">{label}</a>;
  return (
    <div className="journal flex min-h-svh flex-col">
      <a href="#journal-main" className="sr-only z-[70] focus:not-sr-only focus:fixed focus:left-gutter focus:top-snug focus:rounded-lg focus:bg-card focus:p-snug">Skip to content</a>
      <header className="journal-header sticky top-0 z-50" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex h-header max-w-6xl items-center gap-inset px-gutter">
          <Link to={blogIndexHref()} className="group flex items-center gap-snug" aria-label="Fancy.cash blog">
            <BrandMark className="size-9" />
            <span className="text-title font-emphasis tracking-tight">fancy.cash</span><span className="journal-brand-divider hidden sm:block" aria-hidden="true" /><span className="hidden label-cap text-callout text-primary sm:inline">Journal</span>
          </Link>
          <nav aria-label="Journal" className="ml-auto hidden items-center gap-inset sm:flex">
            <Link to={blogIndexHref()} className="text-callout text-white/75 hover:text-white">Latest</Link>
            <Link to={storyHref(REPORT_LIVE.week)} className="text-callout text-white/75 hover:text-white">Weekly report</Link>
            <Link to={storyHref(REPORT_LIVE.month)} className="text-callout text-white/75 hover:text-white">Monthly report</Link>
          </nav>
          <Button asChild size="sm" className="ml-auto sm:ml-0"><a href={productHref("/")}><span className="sm:hidden">Stats ↗</span><span className="hidden sm:inline">Open fancy.cash ↗</span></a></Button>
        </div>
      </header>
      <main id="journal-main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-gutter pb-section pt-section">{children}</main>
      <footer className="journal-footer">
        <div className="mx-auto grid max-w-6xl gap-stack px-gutter py-section md:grid-cols-[1.4fr_1fr_1fr]">
          <div className="flex flex-col gap-snug">
            <span className="flex items-center gap-snug"><BrandMark className="size-8" /><span className="text-title font-emphasis">fancy.cash</span></span>
            <p className="max-w-md text-callout text-muted-foreground">Tips, tipster records and cricket stats, with every number counted from the data. Market data only, never betting advice. Please play responsibly.</p>
          </div>
          <nav aria-label="Blog" className="flex flex-col gap-snug"><h2 className="label-cap text-footnote text-muted-foreground">Blog</h2>
            <Link to={storyHref(REPORT_LIVE.week)} className="text-callout text-muted-foreground hover:text-foreground">Weekly record</Link>
            <Link to={storyHref(REPORT_LIVE.month)} className="text-callout text-muted-foreground hover:text-foreground">Monthly record</Link>
            <Link to={blogIndexHref()} className="text-callout text-muted-foreground hover:text-foreground">All posts</Link></nav>
          <nav aria-label="Fancy.cash" className="flex flex-col gap-snug"><h2 className="label-cap text-footnote text-muted-foreground">Fancy.cash</h2>
            {product("/", "Fixtures")}{product("/props", "Player props")}{product("/tips", "Live tipster feed")}{product("/glossary", "Stats explained")}{product("/about", "How the numbers work")}</nav>
        </div>
      </footer>
    </div>
  );
}

/** Report covers already have editorial type; keep the date in surrounding copy. */
function Cover({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`journal-cover relative overflow-hidden ${className || ""}`}>
      <img src={src} alt={alt} className="aspect-video w-full object-cover" />
    </div>
  );
}

function ShareRow({ title, path }: { title: string; path: string }) {
  const url = encodeURIComponent(`${location.origin}${path}`), text = encodeURIComponent(title);
  const links: [string, string][] = [["X", `https://twitter.com/intent/tweet?url=${url}&text=${text}`], ["WhatsApp", `https://wa.me/?text=${text}%20${url}`], ["Telegram", `https://t.me/share/url?url=${url}&text=${text}`]];
  return (
    <div className="flex flex-wrap items-center gap-snug" aria-label="Share">
      <span className="label-cap text-footnote text-muted-foreground">Share</span>
      {links.map(([name, href]) => <Button key={name} asChild variant="secondary" size="sm"><a href={href} target="_blank" rel="noopener noreferrer">{name}</a></Button>)}
    </div>
  );
}

/** The live weekly report is the lead story; the monthly report stays alongside it. */
function ReportCard({ kind, lead = false }: { kind: "week" | "month"; lead?: boolean }) {
  const key = currentKey(kind);
  const w = reportWindow(kind, key);
  const data = useReport(kind, key, true);
  const r = data.data?.report;
  return (
    <article className={lead ? "journal-lead" : "journal-secondary"}>
      <Link to={storyHref(REPORT_LIVE[kind])} className="group block overflow-hidden" aria-label={`${KIND_NAME[kind]} tipster record`}>
        <Cover src={COVER[kind]} alt="" />
      </Link>
      <div className="journal-story-copy">
        <p className="journal-kicker">Tipster reports <span aria-hidden="true">/</span> {w?.label || KIND_NAME[kind]}</p>
        <h2 className={lead ? "journal-lead-title" : "journal-secondary-title"}><Link to={storyHref(REPORT_LIVE[kind])}>{KIND_NAME[kind]} tipster record</Link></h2>
        {r ? <p className="journal-deck">{r.standfirst}</p> : data.isError ? <p className="journal-deck">Open the report for this {kind}'s record.</p> : <Skeleton className="h-4 w-3/4" />}
        <p className="journal-byline">The Fancy Desk <span aria-hidden="true">·</span> Updated as results settle</p>
        <Link className="journal-read-link" to={storyHref(REPORT_LIVE[kind])}>Read the report <span aria-hidden="true">→</span></Link>
      </div>
    </article>
  );
}

function StoryCard({ post }: { post: BlogPost }) {
  return (
    <article className="journal-story-card">
      <Link to={storyHref(post.slug)} className="block overflow-hidden"><Cover src={post.cover} alt="" /></Link>
      <div className="journal-story-copy">
        <p className="journal-kicker">{post.category} <span aria-hidden="true">/</span> {blogAgo(post.date)}</p>
        <h3 className="journal-secondary-title"><Link to={storyHref(post.slug)}>{post.title}</Link></h3>
        <p className="journal-deck">{post.excerpt}</p>
        <p className="journal-byline">By {post.author} <span aria-hidden="true">·</span> {post.readingMinutes} min read</p>
      </div>
    </article>
  );
}

const REPORTS = "Tipster reports";

function JournalRail({ current }: { current: string }) {
  const links = [
    { slug: REPORT_LIVE.week, title: "Weekly tipster record", label: "This week" },
    { slug: REPORT_LIVE.month, title: "Monthly tipster record", label: "This month" },
    ...BLOG_POSTS.map((p) => ({ slug: p.slug, title: p.title, label: p.category })),
  ].filter((p) => p.slug !== current).slice(0, 4);
  return <aside className="journal-rail" aria-label="More from the Journal">
    <h2 className="journal-section-heading"><span>Keep reading</span></h2>
    <ol>{links.map((p, i) => <li key={p.slug}><span className="journal-rail-number">{String(i + 1).padStart(2, "0")}</span><div><span className="journal-kicker">{p.label}</span><Link to={storyHref(p.slug)}>{p.title}</Link></div></li>)}</ol>
    <div className="journal-rail-note"><p className="journal-kicker">The method</p><p>Every figure in a tipster report is counted from settled picks. Read the live feed and see the underlying results on Fancy.cash.</p><a href={productHref("/tips")}>Explore tipsters →</a></div>
  </aside>;
}

function IndexPage() {
  setTitle("Blog: tips, tipster records and cricket stats");
  useShare(COVER.week, "Tips, weekly and monthly tipster records, news and explainers from Fancy.cash, with every number counted from the data.");
  const [params] = useSearchParams();
  const category = params.get("c") || "";
  const first = useReport("week", currentKey("week"), true).data?.first || "";
  const start = Date.parse(first) || Date.now();
  // every finished window since the first settled tip; a week that began before the data did is left to its month
  const past = (kind: "week" | "month") => reportKeys(kind, first || new Date().toISOString()).slice(1).filter((k: string) => { const w = reportWindow(kind, k); return w && (kind === "month" || w.fromMs >= start); });
  const categories = [REPORTS, ...new Set(BLOG_POSTS.map((p) => p.category))];
  const showReports = !category || category === REPORTS;
  const posts = category ? BLOG_POSTS.filter((p) => p.category === category) : BLOG_POSTS;
  const archive = (kind: "week" | "month") => <div className="journal-archive-list">
    <h3>{KIND_NAME[kind]} tipster records</h3>
    {past(kind).length ? <ol>{past(kind).map((k: string) => <li key={k}>
      <Link to={storyHref(reportSlug(kind, k))}><span>{reportWindow(kind, k)?.label || k}</span><span aria-hidden="true">→</span></Link>
    </li>)}</ol> : <p>Finished {kind === "week" ? "weeks" : "months"} appear here, each as its own article.</p>}
  </div>;
  return (
    <div className="journal-index">
      <div className="journal-intro">
        <p className="journal-kicker">Cricket / Tipster intelligence / Field notes</p>
        <h1>Fancy.cash blog <span>— The Journal</span></h1>
        <p>Stories behind the scores. Tipster records, market notes and clear explanations of the numbers.</p>
      </div>
      <nav className="journal-sections" aria-label="Sections">
        <Link to={blogIndexHref()} aria-current={!category ? "page" : undefined}>Latest</Link>
        {categories.map((c) => <Link key={c} to={`${blogIndexHref()}?c=${encodeURIComponent(c)}`} aria-current={category === c ? "page" : undefined}>{c}</Link>)}
      </nav>
      {showReports ? <section aria-labelledby="journal-lead-heading" className="journal-feature">
        <h2 id="journal-lead-heading" className="journal-section-heading"><span>Featured reports</span><span>Updated with results</span></h2>
        <div className="journal-feature-grid"><ReportCard kind="week" lead /><ReportCard kind="month" /></div>
      </section> : null}
      {posts.length ? <section aria-labelledby="journal-latest-heading" className="journal-latest">
        <h2 id="journal-latest-heading" className="journal-section-heading"><span>{category || "Latest stories"}</span><span>{String(posts.length).padStart(2, "0")} stories</span></h2>
        <div className="journal-story-grid">{posts.map((p) => <StoryCard key={p.slug} post={p} />)}</div>
      </section> : null}
      {showReports ? <section aria-labelledby="journal-archive-heading" className="journal-archive">
        <h2 id="journal-archive-heading" className="journal-section-heading"><span>From the archive</span><span>Every finished window</span></h2>
        <div className="grid gap-section md:grid-cols-2">
          {archive("week")}{archive("month")}
        </div>
      </section> : null}
      {category && !showReports && !posts.length ? <p className="journal-deck">Nothing filed under this section yet.</p> : null}
    </div>
  );
}

function ReportPageInner({ kind, slugKey }: { kind: "week" | "month"; slugKey: string | null }) {
  const key = slugKey || currentKey(kind);
  const w = reportWindow(kind, key);
  const slug = slugKey ? reportSlug(kind, key) : REPORT_LIVE[kind];
  const title = `${KIND_NAME[kind]} tipster record${w ? `: ${w.label}` : ""}`;
  setTitle(title);
  const description = kind === "week" ? "How every tracked tipster did this week: the record, the form, the streaks and every pick, counted from settled tips." : "The month in tipster results: leaderboard, week-by-week form, markets and prices, counted from settled tips.";
  useShare(COVER[kind], description);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [slug]);
  const data = useReport(kind, key, !!w && Date.now() < w.toMs);
  const report = data.data?.report;
  const stamp = report ? new Date(report.asOf).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";
  if (!w) return <EmptyState title="That report does not exist" body="Weekly records start on a Monday; monthly ones on the 1st." action={<Button asChild variant="secondary" size="sm"><Link to={blogIndexHref()}>All posts</Link></Button>} />;
  return (
    <div className="journal-article-page">
      <Crumbs items={[["Journal", blogIndexHref()], [title]]} />
      <div className="journal-article-grid"><article className="journal-article">
        <header className="journal-article-head">
          <p className="journal-kicker">Tipster reports <span aria-hidden="true">/</span> {report?.live ? "Live record" : w.label}</p>
          <h1>{title}</h1>
          <p className="journal-standfirst">{report?.standfirst || description}</p>
          <p className="journal-byline">By The Fancy Desk <span aria-hidden="true">·</span> {w.label}{report ? ` · ${report.live ? "Updated" : "Final as of"} ${stamp} IST` : ""}</p>
        </header>
        <Cover src={COVER[kind]} alt={`${KIND_NAME[kind]} tipster record cover`} />
        <div className="journal-article-body">{report ? <ReportBody report={report} /> : data.isError ? <EmptyState title="Could not load this report" body="Try again in a minute." action={<Button variant="secondary" size="sm" onClick={() => void data.refetch()}>Try again</Button>} /> : <ReportSkeleton />}</div>
        <ShareRow title={title} path={storyHref(slug)} />
        <Link className="journal-back" to={blogIndexHref()}>← Back to the Journal</Link>
      </article><JournalRail current={slug} /></div>
    </div>
  );
}

function StoryPageInner({ slug }: { slug?: string }) {
  const post = getBlogPost(slug);
  setTitle(post ? post.title : "Story not found");
  useShare(post?.cover || "", post?.excerpt || "");
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [slug]);
  if (!post) return <EmptyState title="That story does not exist" body="It may have moved." action={<Button asChild variant="secondary" size="sm"><Link to={blogIndexHref()}>All posts</Link></Button>} />;
  return (
    <div className="journal-article-page">
      <Crumbs items={[["Journal", blogIndexHref()], [post.title]]} />
      <div className="journal-article-grid"><article className="journal-article">
        <header className="journal-article-head">
          <p className="journal-kicker">{post.category} <span aria-hidden="true">/</span> {formatBlogDate(post.date)}</p>
          <h1>{post.title}</h1>
          <p className="journal-standfirst">{post.excerpt}</p>
          <p className="journal-byline">By {post.author} <span aria-hidden="true">·</span> {formatBlogDate(post.date)} <span aria-hidden="true">·</span> {post.readingMinutes} min read</p>
        </header>
        <Cover src={post.cover} alt={post.coverAlt} />
        <div className="journal-article-body journal-prose">
          {post.keyPoints.length ? <aside className="journal-key-points" aria-label="Key points"><h2>Key points</h2><ul>{post.keyPoints.map((p) => <li key={p}>{p}</li>)}</ul></aside> : null}
          <div dangerouslySetInnerHTML={{ __html: post.html }} />
        </div>
        <ShareRow title={post.title} path={storyHref(post.slug)} />
        <Link className="journal-back" to={blogIndexHref()}>← Back to the Journal</Link>
      </article><JournalRail current={post.slug} /></div>
    </div>
  );
}

export const BlogIndexPage = () => <JournalLayout><IndexPage /></JournalLayout>;

export function BlogPostPage() {
  const { slug } = useParams();
  const report = parseReportSlug(slug);
  return <JournalLayout>{report ? <ReportPageInner kind={report.kind === "month" ? "month" : "week"} slugKey={report.key} /> : <StoryPageInner slug={slug} />}</JournalLayout>;
}
