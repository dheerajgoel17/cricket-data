import { useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/app/empty-state";
import { BlogArticleFrame, BlogCover, BlogLayout, BlogSectionHeading, BLOG_REPORTS } from "@/components/app/blog-editorial";
import { blogIndexHref, blogStoryHref } from "@/lib/blog-host";
import { BLOG_POSTS, blogAgo, formatBlogDate, getBlogPost, type BlogPost } from "@/lib/blog";
import { setTitle, useShare } from "@/lib/title";
import { REPORT_LIVE, currentKey, parseReportSlug, reportKeys, reportSlug, reportWindow } from "@cricket/engine/tip-report.js";
import { ReportBody, ReportSkeleton, useReport } from "./TipsterReport";

const COVER = { week: "/blog/covers/tipster-week.webp", month: "/blog/covers/tipster-month.webp" } as const;
const KIND_NAME = { week: "Weekly", month: "Monthly" } as const;
const storyHref = blogStoryHref;


function ReportCard({ kind }: { kind: "week" | "month" }) {
  const key = currentKey(kind);
  const w = reportWindow(kind, key);
  const data = useReport(kind, key, true);
  const r = data.data?.report;
  return (
    <Card className="journal-report-card gap-0 overflow-hidden rounded-md py-0 shadow-none">
      <Link to={storyHref(REPORT_LIVE[kind])} className="journal-report-art" aria-label={`${KIND_NAME[kind]} tipster record cover`}><BlogCover src={COVER[kind]} alt="" /></Link>
      <div className="journal-story-copy">
        <p className="journal-kicker">Tipster reports <span aria-hidden="true">/</span> {w?.label || KIND_NAME[kind]}</p>
        <h2 className="journal-secondary-title"><Link to={storyHref(REPORT_LIVE[kind])}>{KIND_NAME[kind]} tipster record</Link></h2>
        {r ? <p className="journal-deck">{r.standfirst}</p> : data.isError ? <p className="journal-deck">Open the report for this {kind}'s record.</p> : <Skeleton className="h-4 w-3/4" />}
        <p className="journal-byline">The Fancy Desk <span aria-hidden="true">·</span> Updated as results settle</p>
      </div>
    </Card>
  );
}

function StoryLead({ post }: { post: BlogPost }) {
  return (
    <Card className="journal-lead gap-0 overflow-hidden rounded-md py-0 shadow-none">
      <Link to={storyHref(post.slug)} className="journal-lead-link" aria-label={post.title}><BlogCover src={post.cover} alt="" /></Link>
      <div className="journal-lead-caption">
        <p className="journal-kicker">{post.category} <span aria-hidden="true">/</span> {blogAgo(post.date)}</p>
        <h3 className="journal-lead-title"><Link to={storyHref(post.slug)}>{post.title}</Link></h3>
        <p className="journal-deck">{post.excerpt}</p>
        <p className="journal-byline">By {post.author} <span aria-hidden="true">·</span> {post.readingMinutes} min read</p>
      </div>
    </Card>
  );
}

function StoryTeaser({ post }: { post: BlogPost }) {
  return <article className="journal-secondary">
    <div className="journal-story-copy"><p className="journal-kicker">{post.category} <span aria-hidden="true">/</span> {blogAgo(post.date)}</p>
      <h3 className="journal-secondary-title"><Link to={storyHref(post.slug)}>{post.title}</Link></h3>
      <p className="journal-byline">By {post.author} · {post.readingMinutes} min read</p></div>
    <Link to={storyHref(post.slug)} className="journal-secondary-art" aria-label={`${post.title} cover`}><BlogCover src={post.cover} alt="" /></Link>
  </article>;
}

const REPORTS = BLOG_REPORTS;

function IndexPage() {
  setTitle("Blog: cricket stories and analysis");
  useShare(BLOG_POSTS[0]?.cover || COVER.week, "Cricket stories, match analysis, player form, ground guides and tipster reports from Fancy.cash.");
  const [params] = useSearchParams();
  const category = params.get("c") || "";
  const first = useReport("week", currentKey("week"), true).data?.first || "";
  const start = Date.parse(first) || Date.now();
  // every finished window since the first settled tip; a week that began before the data did is left to its month
  const past = (kind: "week" | "month") => reportKeys(kind, first || new Date().toISOString()).slice(1).filter((k: string) => { const w = reportWindow(kind, k); return w && (kind === "month" || w.fromMs >= start); });
  const categories = [...new Set(BLOG_POSTS.map((p) => p.category)), REPORTS];
  const showReports = !category || category === REPORTS;
  const posts = category ? BLOG_POSTS.filter((p) => p.category === category) : BLOG_POSTS;
  const lead = posts.find((p) => p.featured) || posts[0];
  const archive = (kind: "week" | "month") => <div className="journal-archive-list">
    <h3>{KIND_NAME[kind]} tipster records</h3>
    {past(kind).length ? <ol>{past(kind).map((k: string) => <li key={k}>
      <Link to={storyHref(reportSlug(kind, k))}><span>{reportWindow(kind, k)?.label || k}</span><span aria-hidden="true">→</span></Link>
    </li>)}</ol> : <p>Finished {kind === "week" ? "weeks" : "months"} appear here, each as its own article.</p>}
  </div>;
  return (
    <div className="journal-index">
      <div className="journal-intro">
        <h1>Cricket stories &amp; analysis</h1>
        <p>Match context, player form and ground guides, alongside tipster records counted from the data.</p>
      </div>
      <nav className="journal-sections" aria-label="Sections">
        <Link to={blogIndexHref()} aria-current={!category ? "page" : undefined}>Latest</Link>
        {categories.map((c) => <Link key={c} to={`${blogIndexHref()}?c=${encodeURIComponent(c)}`} aria-current={category === c ? "page" : undefined}>{c}</Link>)}
      </nav>
      {lead ? <section aria-labelledby="journal-latest-heading" className="journal-latest">
        <BlogSectionHeading id="journal-latest-heading" title={category || "Latest stories"} detail={`${String(posts.length).padStart(2, "0")} stories`} />
        <Card className={`journal-feature-grid gap-0 overflow-hidden rounded-md py-0 shadow-none${posts.length === 1 ? " journal-feature-single" : ""}`}><StoryLead post={lead} /><div className="journal-feature-list">
          {posts.filter((p) => p.slug !== lead.slug).map((p) => <StoryTeaser key={p.slug} post={p} />)}
        </div></Card>
      </section> : null}
      {showReports ? <section aria-labelledby="journal-reports-heading" className="journal-feature">
        <BlogSectionHeading id="journal-reports-heading" title="Tipster reports" detail="Updated with results" />
        <div className="journal-report-grid"><ReportCard kind="week" /><ReportCard kind="month" /></div>
        {!category ? <Link className="journal-read-link" to={`${blogIndexHref()}?c=${encodeURIComponent(REPORTS)}`}>Browse report archive →</Link> : null}
      </section> : null}
      {category === REPORTS ? <section aria-labelledby="journal-archive-heading" className="journal-archive">
        <BlogSectionHeading id="journal-archive-heading" title="From the archive" detail="Every finished window" />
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
  return <BlogArticleFrame
    title={title}
    category={`Tipster reports / ${report?.live ? "Live record" : w.label}`}
    summary={report?.standfirst || description}
    byline={`By The Fancy Desk · ${w.label}${report ? ` · ${report.live ? "Updated" : "Final as of"} ${stamp} IST` : ""}`}
    cover={COVER[kind]}
    coverAlt={`${KIND_NAME[kind]} tipster record cover`}
    slug={slug}
  >{report ? <ReportBody report={report} /> : data.isError ? <EmptyState title="Could not load this report" body="Try again in a minute." action={<Button variant="secondary" size="sm" onClick={() => void data.refetch()}>Try again</Button>} /> : <ReportSkeleton />}</BlogArticleFrame>;
}

function StoryPageInner({ slug }: { slug?: string }) {
  const post = getBlogPost(slug);
  setTitle(post ? post.title : "Story not found");
  useShare(post?.cover || "", post?.excerpt || "");
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [slug]);
  if (!post) return <EmptyState title="That story does not exist" body="It may have moved." action={<Button asChild variant="secondary" size="sm"><Link to={blogIndexHref()}>All posts</Link></Button>} />;
  return <BlogArticleFrame
    title={post.title}
    category={`${post.category} / ${formatBlogDate(post.date)}`}
    summary={post.excerpt}
    byline={`By ${post.author} · ${formatBlogDate(post.date)} · ${post.readingMinutes} min read`}
    cover={post.cover}
    coverAlt={post.coverAlt}
    slug={post.slug}
  ><div className="journal-prose">
    {post.keyPoints.length ? <aside className="journal-key-points" aria-label="Key points"><h2>Key points</h2><ul>{post.keyPoints.map((p) => <li key={p}>{p}</li>)}</ul></aside> : null}
    <div dangerouslySetInnerHTML={{ __html: post.html }} />
  </div></BlogArticleFrame>;
}

export const BlogIndexPage = () => <BlogLayout><IndexPage /></BlogLayout>;

export function BlogPostPage() {
  const { slug } = useParams();
  const report = parseReportSlug(slug);
  return <BlogLayout>{report ? <ReportPageInner kind={report.kind === "month" ? "month" : "week"} slugKey={report.key} /> : <StoryPageInner slug={slug} />}</BlogLayout>;
}
