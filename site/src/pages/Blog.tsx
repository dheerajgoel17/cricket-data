import { useEffect, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Crumbs, DirectoryList, Section } from "@/components/app/page";
import { PillGroup } from "@/components/app/pill-group";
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


/** The Journal's own frame: Fancy.cash colours, type and motion, but its own header and footer (like a news site beside a sportsbook), outside the app's sidebar and tab bar. */
function JournalLayout({ children }: { children: ReactNode }) {
  const product = (path: string, label: string) => <a href={productHref(path)} className="text-callout text-muted-foreground transition-colors hover:text-foreground">{label}</a>;
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <a href="#journal-main" className="sr-only z-[70] focus:not-sr-only focus:fixed focus:left-gutter focus:top-snug focus:rounded-lg focus:bg-card focus:p-snug">Skip to content</a>
      <header className="chrome-bar sticky top-0 z-50 shadow-[0_0.5px_0_var(--hairline)]" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex h-header max-w-5xl items-center gap-inset px-gutter">
          <Link to={blogIndexHref()} className="group flex items-center gap-snug" aria-label="Fancy.cash blog">
            <BrandMark className="size-9 transition-transform duration-150 group-hover:-rotate-6" />
            <span className="flex flex-col leading-none"><span className="text-title font-emphasis">fancy.cash</span><span className="label-cap text-caption text-primary">Blog</span></span>
          </Link>
          <nav aria-label="Tipster records" className="ml-auto hidden items-center gap-inset sm:flex">
            <Link to={storyHref(REPORT_LIVE.week)} className="text-callout text-muted-foreground transition-colors hover:text-foreground">This week</Link>
            <Link to={storyHref(REPORT_LIVE.month)} className="text-callout text-muted-foreground transition-colors hover:text-foreground">This month</Link>
          </nav>
          <Button asChild size="sm" className="ml-auto sm:ml-0"><a href={productHref("/")}>Open fancy.cash</a></Button>
        </div>
      </header>
      <main id="journal-main" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-gutter pb-section pt-stack">{children}</main>
      <footer className="border-t border-hairline bg-card/50">
        <div className="mx-auto grid max-w-5xl gap-stack px-gutter py-section md:grid-cols-[1.4fr_1fr_1fr]">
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

/** A cover with its date range laid over the artwork, so every report shows which week or month it is. */
function Cover({ src, alt, date, className }: { src: string; alt: string; date?: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-card ring-1 ring-hairline ${className || ""}`}>
      <img src={src} alt={alt} className="aspect-video w-full object-cover" />
      {date ? <span className="absolute bottom-[5%] right-[3%] rounded-full bg-black/60 px-3 py-1 label-cap text-callout text-primary backdrop-blur-sm sm:px-4 sm:py-1.5 sm:text-body">{date}</span> : null}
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

/** One report as a card: the cover with its dates, the headline and, once counted, the running figures. */
function ReportCard({ kind }: { kind: "week" | "month" }) {
  const key = currentKey(kind);
  const w = reportWindow(kind, key);
  const data = useReport(kind, key, true);
  const r = data.data?.report;
  const body = (
    <Link to={storyHref(REPORT_LIVE[kind])} className="group flex flex-col gap-snug">
      <Cover src={COVER[kind]} alt={`${KIND_NAME[kind]} tipster record`} date={w?.label} className="" />
      <div className="flex flex-col gap-tight">
        <p className="label-cap text-footnote text-primary">Live · updated as results settle</p>
        <h2 className="text-title font-emphasis leading-tight group-hover:underline">{KIND_NAME[kind]} tipster record</h2>
        {r ? <p className="text-callout text-muted-foreground">{r.standfirst}</p> : data.isError ? <p className="text-callout text-muted-foreground">Open the report for this {kind}'s record.</p> : <Skeleton className="h-4 w-3/4" />}
      </div>
    </Link>
  );
  return body;
}

function StoryCard({ post }: { post: BlogPost }) {
  return (
    <Link to={storyHref(post.slug)} className="group flex flex-col gap-snug">
      <Cover src={post.cover} alt={post.coverAlt} />
      <div className="flex flex-col gap-tight">
        <p className="label-cap text-footnote text-primary">{post.category} · {blogAgo(post.date)}</p>
        <h3 className="text-title font-emphasis leading-tight group-hover:underline">{post.title}</h3>
        <p className="text-callout text-muted-foreground">{post.excerpt}</p>
      </div>
    </Link>
  );
}

const REPORTS = "Tipster reports";

function IndexPage() {
  setTitle("Blog: tips, tipster records and cricket stats");
  useShare(COVER.week, "Tips, weekly and monthly tipster records, news and explainers from Fancy.cash, with every number counted from the data.");
  const [params, setParams] = useSearchParams();
  const category = params.get("c") || "";
  const first = useReport("week", currentKey("week"), true).data?.first || "";
  const start = Date.parse(first) || Date.now();
  // every finished window since the first settled tip; a week that began before the data did is left to its month
  const past = (kind: "week" | "month") => reportKeys(kind, first || new Date().toISOString()).slice(1).filter((k: string) => { const w = reportWindow(kind, k); return w && (kind === "month" || w.fromMs >= start); });
  const categories = [REPORTS, ...new Set(BLOG_POSTS.map((p) => p.category))];
  const showReports = !category || category === REPORTS;
  const posts = category ? BLOG_POSTS.filter((p) => p.category === category) : BLOG_POSTS;
  const rows = (kind: "week" | "month") => past(kind).map((k: string) => ({ key: k, to: storyHref(reportSlug(kind, k)), title: reportWindow(kind, k)?.label || k, sub: kind === "week" ? "Weekly tipster record" : "Monthly tipster record" }));
  return (
    <div className="flex flex-col gap-stack">
      <h1 className="sr-only">Fancy.cash blog: tips, tipster records, news and explainers</h1>
      <div className="-mx-gutter"><PillGroup chips className="px-gutter" layoutId="blog-section" label="Sections" value={category || "all"} onChange={(v) => setParams(v === "all" ? {} : { c: v })} items={[["all", "Latest"], ...categories.map((c): [string, ReactNode] => [c, c])]} /></div>
      <div className="grid gap-stack md:grid-cols-2">
        {showReports ? <><ReportCard kind="week" /><ReportCard kind="month" /></> : null}
        {posts.map((p) => <StoryCard key={p.slug} post={p} />)}
      </div>
      {showReports ? (
        <div className="grid gap-stack md:grid-cols-2">
          <Section title="Weekly tipster records">{past("week").length ? <DirectoryList label="Weekly records" rows={rows("week")} /> : <p className="text-callout text-muted-foreground">Finished weeks appear here, each as its own article.</p>}</Section>
          <Section title="Monthly tipster records">{past("month").length ? <DirectoryList label="Monthly records" rows={rows("month")} /> : <p className="text-callout text-muted-foreground">Finished months appear here, each as its own article.</p>}</Section>
        </div>
      ) : null}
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
    <article className="flex flex-col gap-stack">
      <Crumbs items={[["Blog", blogIndexHref()], [title]]} />
      <header className="flex flex-col gap-snug">
        <p className="label-cap text-footnote text-primary">{report?.live ? "Live" : KIND_NAME[kind]} tipster record</p>
        <h1 className="large-title">{title}</h1>
        <p className="text-callout text-muted-foreground">By The Fancy Desk{report ? ` · ${report.live ? "updated" : "final as of"} ${stamp} IST` : ""}</p>
      </header>
      <Cover src={COVER[kind]} alt={`${KIND_NAME[kind]} tipster record, ${w.label}`} date={w.label} />
      {report ? <ReportBody report={report} /> : data.isError ? <EmptyState title="Could not load this report" body="Try again in a minute." action={<Button variant="secondary" size="sm" onClick={() => void data.refetch()}>Try again</Button>} /> : <ReportSkeleton />}
      <ShareRow title={title} path={storyHref(slug)} />
    </article>
  );
}

function StoryPageInner({ slug }: { slug?: string }) {
  const post = getBlogPost(slug);
  setTitle(post ? post.title : "Story not found");
  useShare(post?.cover || "", post?.excerpt || "");
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [slug]);
  if (!post) return <EmptyState title="That story does not exist" body="It may have moved." action={<Button asChild variant="secondary" size="sm"><Link to={blogIndexHref()}>All posts</Link></Button>} />;
  return (
    <article className="flex flex-col gap-stack">
      <Crumbs items={[["Blog", blogIndexHref()], [post.title]]} />
      <header className="flex flex-col gap-snug">
        <p className="label-cap text-footnote text-primary">{post.category}</p>
        <h1 className="large-title">{post.title}</h1>
        <p className="text-callout text-muted-foreground">By {post.author} · {formatBlogDate(post.date)} · {post.readingMinutes} min read</p>
      </header>
      <Cover src={post.cover} alt={post.coverAlt} />
      <p className="text-title font-emphasis leading-snug">{post.excerpt}</p>
      <div className="journal-prose" dangerouslySetInnerHTML={{ __html: post.html }} />
      <ShareRow title={post.title} path={storyHref(post.slug)} />
    </article>
  );
}

export const BlogIndexPage = () => <JournalLayout><IndexPage /></JournalLayout>;

export function BlogPostPage() {
  const { slug } = useParams();
  const report = parseReportSlug(slug);
  return <JournalLayout>{report ? <ReportPageInner kind={report.kind === "month" ? "month" : "week"} slugKey={report.key} /> : <StoryPageInner slug={slug} />}</JournalLayout>;
}
