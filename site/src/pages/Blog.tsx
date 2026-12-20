import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { BLOG_POSTS, blogAgo, blogDocumentTitle, formatBlogDate, getBlogPost, getFeaturedPost, getNextPosts, type BlogPost } from "@/lib/blog";
import { BrandMark } from "@/components/layout/Header";
import { blogIndexHref, blogSectionHref, blogStoryHref, productHref } from "@/lib/blog-host";
import "./blog.css";

function setMeta(attr: "name" | "property", key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute("content", value);
}

function useJournalMeta(post?: BlogPost, category = "") {
  const path = post ? blogStoryHref(post.slug) : blogIndexHref();
  const title = blogDocumentTitle(post);
  const description = post?.excerpt || "Fancy.cash Journal: cricket notes, markets and the stories around the numbers. Slow reads, clear workings and the occasional argument with a scorecard.";
  useEffect(() => {
    document.documentElement.classList.add("fj-on");
    setMeta("name", "theme-color", "#0c0c0e");
    document.title = title;
    setMeta("name", "description", description);
    setMeta("name", "robots", "index, follow, max-image-preview:large");
    setMeta("property", "og:type", post ? "article" : "website");
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("property", "og:url", `${location.origin}${path}`);
    setMeta("property", "og:image", `${location.origin}/og.png`);
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", title);
    setMeta("name", "twitter:description", description);
    setMeta("name", "twitter:image", `${location.origin}/og.png`);
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) { link = document.createElement("link"); link.rel = "canonical"; document.head.appendChild(link); }
    link.href = `${location.origin}${path}`;
    return () => { document.documentElement.classList.remove("fj-on"); };
  }, [title, description, path, post]);
  return { title, description, category };
}

function useScrollTop(key: string | undefined) {
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [key]);
}

const sections = () => [...new Set(BLOG_POSTS.map((p) => p.category))];
const Arrow = () => <svg className="fj-arrow" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h9M8.5 4 12.5 8l-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Header({ category }: { category?: string }) {
  return (
    <>
      <header className="fj-head">
        <div className="fj-head-in">
          <Link to={blogIndexHref()} className="fj-brand" aria-label="Fancy.cash Journal home">
            <BrandMark className="fj-brandmark" />
            <span className="fj-wordmark">Fancy.cash</span>
            <span className="fj-wordmark-journal">Journal</span>
          </Link>
          <a href={productHref("/")} className="fj-cta">Fancy.cash <Arrow /></a>
        </div>
      </header>
      <nav className="fj-chips" aria-label="Journal sections">
        <Link className={!category ? "is-current" : ""} to={blogIndexHref()}>Latest</Link>
        {sections().map((c) => <Link key={c} className={category === c ? "is-current" : ""} to={blogSectionHref(c)}>{c}</Link>)}
      </nav>
    </>
  );
}

function JournalFooter() {
  return (
    <footer className="fj-footer">
      <div className="fj-footer-in">
        <div className="fj-footer-about">
          <p className="fj-footer-mark">Fancy.cash <span>Journal</span></p>
          <p>The Fancy.cash blog: match notes, tipster news and track records, explainers and product updates, with the working shown.</p>
        </div>
        <nav aria-label="Sections"><h2>Sections</h2>{sections().map((c) => <Link key={c} to={blogSectionHref(c)}>{c}</Link>)}</nav>
        <nav aria-label="Fancy.cash"><h2>Fancy.cash</h2><a href={productHref("/")}>Fixtures</a><a href={productHref("/props")}>Props</a><a href={productHref("/glossary")}>Glossary</a><a href={productHref("/about")}>How the numbers work</a></nav>
        <p className="fj-footer-legal">Fancy.cash is a stats and market-data site; nothing here is betting advice. Prices quoted in a story are correct at publication and liable to change. Please play responsibly. © 2026 Fancy.cash.</p>
      </div>
    </footer>
  );
}

const byline = (post: BlogPost) => <p className="fj-meta"><span className="fj-meta-cat">{post.category}</span><span>{blogAgo(post.date)}</span></p>;
const storyLink = (post: BlogPost) => blogStoryHref(post.slug);

function Tile({ post }: { post: BlogPost }) {
  return (
    <article className="fj-tile">
      <Link to={storyLink(post)} className="fj-tile-art" tabIndex={-1} aria-hidden="true"><img src={post.cover} alt="" loading="lazy" /></Link>
      <div className="fj-tile-copy">
        <h3><Link to={storyLink(post)}>{post.title}</Link></h3>
        {byline(post)}
      </div>
    </article>
  );
}

function RailBox({ currentSlug }: { currentSlug?: string }) {
  const list = BLOG_POSTS.filter((p) => p.slug !== currentSlug).slice(0, 5);
  return (
    <aside className="fj-railbox" aria-label="More from the Journal">
      <section className="fj-panel">
        <h2 className="fj-panel-h">Headlines</h2>
        <ol className="fj-headlines">{list.map((p, i) => <li key={p.slug}><span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><div><p className="fj-cat">{p.category}</p><Link to={storyLink(p)}>{p.title}</Link></div></li>)}</ol>
      </section>
      <section className="fj-panel fj-promo">
        <h2 className="fj-panel-h">On Fancy.cash</h2>
        <p>Live lines, hit rates and player history for every match, free.</p>
        <a href={productHref("/")} className="fj-cta fj-cta-solid">Open the stats <Arrow /></a>
      </section>
    </aside>
  );
}

export function BlogIndexPage() {
  useScrollTop("index");
  useJournalMeta();
  const [params] = useSearchParams();
  const category = params.get("c") || "";
  const posts = category ? BLOG_POSTS.filter((p) => p.category === category) : BLOG_POSTS;
  const lead = category ? undefined : getFeaturedPost();
  const grid = lead ? BLOG_POSTS.filter((p) => p.slug !== lead.slug) : posts;

  return (
    <div className="fj">
      <Header category={category} />
      <main id="fj-main" className="fj-wrap">
        {category ? (
          <h1 className="fj-h1">{category}</h1>
        ) : <h1 className="fj-sr">Fancy.cash Journal: cricket news, tips, tipster track records and explainers</h1>}

        {lead ? (
          <section className="fj-top" aria-labelledby="fj-top-title">
            <h2 id="fj-top-title" className="fj-h2">Top Stories</h2>
            <article className="fj-hero">
              <Link to={storyLink(lead)} className="fj-hero-art" tabIndex={-1} aria-hidden="true"><img src={lead.cover} alt={lead.coverAlt} /></Link>
              <div className="fj-hero-copy">
                <h3><Link to={storyLink(lead)}>{lead.title}</Link></h3>
                <p className="fj-deck">{lead.excerpt}</p>
                {byline(lead)}
              </div>
            </article>
          </section>
        ) : null}

        <section aria-labelledby="fj-feed-title">
          <h2 id="fj-feed-title" className="fj-h2">{category ? "All stories" : "Latest"}</h2>
          {grid.length ? <div className="fj-grid">{grid.map((p) => <Tile key={p.slug} post={p} />)}</div> : <p className="fj-empty">{posts.length ? "That is everything for now. New stories land here first." : "Nothing filed under that label yet."}</p>}
        </section>
      </main>
      <JournalFooter />
    </div>
  );
}

function ReadingProgress() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, []);
  return <div className="fj-progress" aria-hidden="true"><span style={{ transform: `scaleX(${progress})` }} /></div>;
}

function Share({ post }: { post: BlogPost }) {
  const url = encodeURIComponent(`${location.origin}${blogStoryHref(post.slug)}`);
  const text = encodeURIComponent(post.title);
  return (
    <div className="fj-share" aria-label="Share this story">
      <span>Share</span>
      <a href={`https://twitter.com/intent/tweet?url=${url}&text=${text}`} rel="noopener noreferrer" target="_blank">X</a>
      <a href={`https://wa.me/?text=${text}%20${url}`} rel="noopener noreferrer" target="_blank">WhatsApp</a>
      <a href={`https://t.me/share/url?url=${url}&text=${text}`} rel="noopener noreferrer" target="_blank">Telegram</a>
    </div>
  );
}

export function BlogPostPage() {
  const { slug } = useParams();
  const post = getBlogPost(slug);
  useScrollTop(slug);
  useJournalMeta(post);
  const next = post ? getNextPosts(post.slug, 3) : [];

  if (!post) {
    return (
      <div className="fj">
        <Header />
        <main className="fj-wrap fj-missing">
          <h1>That story is not in the notebook.</h1>
          <p>It may have moved, or it may not have been filed yet.</p>
          <Link className="fj-cta fj-cta-solid" to={blogIndexHref()}>Back to the Journal <Arrow /></Link>
        </main>
        <JournalFooter />
      </div>
    );
  }

  return (
    <div className="fj">
      <ReadingProgress />
      <Header category={post.category} />
      <main className="fj-wrap">
        <nav className="fj-crumbs" aria-label="Breadcrumb"><Link to={blogIndexHref()}>Journal</Link><span aria-hidden="true">›</span><Link to={blogSectionHref(post.category)}>{post.category}</Link></nav>
        <div className="fj-cols fj-cols-story">
          <article className="fj-story">
            <header className="fj-story-head">
              <p className="fj-chip">{post.category}</p>
              <h1>{post.title}</h1>
              <p className="fj-published">By {post.author} · {formatBlogDate(post.date)} · {post.readingMinutes} min read</p>
            </header>
            <figure className="fj-story-cover"><img src={post.cover} alt={post.coverAlt} /></figure>
            {post.keyPoints.length ? (
              <aside className="fj-takeaways" aria-label="Key points">
                <p className="fj-takeaways-title">{post.excerpt}</p>
                <ul>{post.keyPoints.map((point) => <li key={point}>{point}</li>)}</ul>
              </aside>
            ) : <p className="fj-takeaways fj-takeaways-title">{post.excerpt}</p>}
            <div className="fj-prose" dangerouslySetInnerHTML={{ __html: post.html }} />
            <p className="fj-notice" role="note"><span aria-hidden="true">i</span>Prices quoted in a story are market data, correct at the time of publication but liable to change. Not betting advice.</p>
            <Share post={post} />
            <p className="fj-filed">Filed under <Link to={blogSectionHref(post.category)}>{post.category}</Link>. <Link to={blogIndexHref()}>← Back to the Journal</Link></p>
          </article>
          <RailBox currentSlug={post.slug} />
        </div>
        {next.length ? (
          <section className="fj-more" aria-labelledby="fj-next-title">
            <h2 id="fj-next-title" className="fj-h2">Keep reading</h2>
            <div className="fj-next-grid">{next.map((p) => <Tile key={p.slug} post={p} />)}</div>
          </section>
        ) : null}
      </main>
      <JournalFooter />
    </div>
  );
}
