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


/** The live weekly report is the lead story; the monthly report stays alongside it. */
function ReportCard({ kind, lead = false }: { kind: "week" | "month"; lead?: boolean }) {
  const key = currentKey(kind);
  const w = reportWindow(kind, key);
  const data = useReport(kind, key, true);
  const r = data.data?.report;
  if (lead) return <Card className="journal-lead gap-0 overflow-hidden rounded-md py-0 shadow-none">
    <Link to={storyHref(REPORT_LIVE[kind])} className="journal-lead-link">
      <BlogCover src={COVER[kind]} alt="" />
      <h2 className="sr-only">{KIND_NAME[kind]} tipster record</h2>
    </Link>
    <div className="journal-lead-caption"><p className="journal-kicker">Tipster reports <span aria-hidden="true">/</span> {w?.label || KIND_NAME[kind]}</p><p className="journal-byline">The Fancy Desk · Updated as results settle</p>
      {r ? <p className="journal-deck">{r.standfirst}</p> : data.isError ? <p className="journal-deck">Open the report for this {kind}'s record.</p> : <Skeleton className="mt-snug h-4 w-3/4" />}
    </div>
  </Card>;
  return (
    <div className="journal-secondary">
      <div className="journal-story-copy">
        <p className="journal-kicker">Tipster reports <span aria-hidden="true">/</span> {w?.label || KIND_NAME[kind]}</p>
        <h2 className="journal-secondary-title"><Link to={storyHref(REPORT_LIVE[kind])}>{KIND_NAME[kind]} tipster record</Link></h2>
        <p className="journal-byline">The Fancy Desk <span aria-hidden="true">·</span> Updated as results settle</p>
      </div>
      <Link to={storyHref(REPORT_LIVE[kind])} className="journal-secondary-art" aria-label={`${KIND_NAME[kind]} tipster record cover`}><BlogCover src={COVER[kind]} alt="" /></Link>
    </div>
  );
}

function StoryCard({ post }: { post: BlogPost }) {
  return (
    <Card className="journal-story-card gap-0 overflow-hidden rounded-md py-0 shadow-none">
      <Link to={storyHref(post.slug)} className="block overflow-hidden"><BlogCover src={post.cover} alt="" /></Link>
      <div className="journal-story-copy">
        <p className="journal-kicker">{post.category} <span aria-hidden="true">/</span> {blogAgo(post.date)}</p>
        <h3 className="journal-secondary-title"><Link to={storyHref(post.slug)}>{post.title}</Link></h3>
        <p className="journal-deck">{post.excerpt}</p>
        <p className="journal-byline">By {post.author} <span aria-hidden="true">·</span> {post.readingMinutes} min read</p>
      </div>
    </Card>
  );
}

const REPORTS = BLOG_REPORTS;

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
        <h1>Cricket tips &amp; tipster reports</h1>
        <p>Stories behind the scores, with tipster records and clear explanations of the numbers.</p>
      </div>
      <nav className="journal-sections" aria-label="Sections">
        <Link to={blogIndexHref()} aria-current={!category ? "page" : undefined}>Latest</Link>
        {categories.map((c) => <Link key={c} to={`${blogIndexHref()}?c=${encodeURIComponent(c)}`} aria-current={category === c ? "page" : undefined}>{c}</Link>)}
      </nav>
      {showReports ? <section aria-labelledby="journal-lead-heading" className="journal-feature">
        <BlogSectionHeading id="journal-lead-heading" title="Featured reports" detail="Updated with results" />
        <Card className="journal-feature-grid gap-0 overflow-hidden rounded-md py-0 shadow-none"><ReportCard kind="week" lead /><div className="journal-feature-list">
          <ReportCard kind="month" />
          {past("week").slice(0, 3).map((k: string) => <article className="journal-feature-archive" key={k}><div className="journal-story-copy"><p className="journal-kicker">Tipster reports <span aria-hidden="true">/</span> {reportWindow("week", k)?.label || k}</p><h3 className="journal-secondary-title"><Link to={storyHref(reportSlug("week", k))}>Weekly tipster record: {reportWindow("week", k)?.label || k}</Link></h3><p className="journal-byline">The Fancy Desk · Final record</p></div><Link to={storyHref(reportSlug("week", k))} aria-label={`Weekly tipster record: ${reportWindow("week", k)?.label || k}`}><span aria-hidden="true">→</span></Link></article>)}
        </div></Card>
      </section> : null}
      {posts.length ? <section aria-labelledby="journal-latest-heading" className="journal-latest">
        <BlogSectionHeading id="journal-latest-heading" title={category || "Latest stories"} detail={`${String(posts.length).padStart(2, "0")} stories`} />
        <div className="journal-story-grid">{posts.map((p) => <StoryCard key={p.slug} post={p} />)}</div>
      </section> : null}
      {showReports ? <section aria-labelledby="journal-archive-heading" className="journal-archive">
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
