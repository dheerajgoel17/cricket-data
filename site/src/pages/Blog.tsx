import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { BLOG_POSTS, blogDocumentTitle, formatBlogDate, getBlogPost, getFeaturedPost, getNextPosts, type BlogPost } from "@/lib/blog";
import { BrandMark } from "@/components/layout/Header";
import "./blog.css";

function setMeta(attr: "name" | "property", key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute("content", value);
}

function useJournalMeta(post?: BlogPost, category = "") {
  const path = post ? `/blog/${post.slug}` : "/blog";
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

function Masthead() {
  return (
    <>
      <div className="fj-topline">
        <span>Fancy.cash Journal</span>
        <span className="fj-topline-mid">Cricket notes · numbers · context</span>
        <span>December 2026</span>
      </div>
      <header className="fj-masthead">
        <Link to="/blog" className="fj-brand" aria-label="Fancy.cash Journal home">
          <BrandMark className="fj-brandmark" />
          <span className="fj-wordmark">Fancy.cash</span>
          <span className="fj-wordmark-journal">Journal</span>
        </Link>
        <p className="fj-masthead-line">Cricket, prices and the spaces in between.</p>
        <a href="/" className="fj-site-link">Open Fancy.cash <span aria-hidden="true">↗</span></a>
      </header>
    </>
  );
}

function JournalFooter() {
  return (
    <footer className="fj-footer">
      <div>
        <p className="fj-footer-mark">Fancy.cash <span>Journal</span></p>
        <p className="fj-footer-note">The cricket notebook from the people who build Fancy.cash. Stats, context and an honest look at the small print.</p>
      </div>
      <nav aria-label="Journal footer">
        <Link to="/blog">All stories</Link>
        <a href="/">Fixtures</a>
        <a href="/glossary">Glossary</a>
        <a href="/about">How the numbers work</a>
      </nav>
      <p className="fj-footer-legal">Published by Fancy.cash. Cricket stats and market data, not betting advice. © 2026.</p>
    </footer>
  );
}

function StoryCard({ post, number }: { post: BlogPost; number: number }) {
  return (
    <article className="fj-card">
      <Link to={`/blog/${post.slug}`} className="fj-card-art" tabIndex={-1} aria-hidden="true">
        <img src={post.cover} alt="" loading="lazy" />
      </Link>
      <p className="fj-kicker">{String(number).padStart(2, "0")} / {post.category}</p>
      <h3><Link to={`/blog/${post.slug}`}>{post.title}</Link></h3>
      <p className="fj-card-deck">{post.excerpt}</p>
      <p className="fj-card-meta">{formatBlogDate(post.date)} · {post.readingMinutes} min read</p>
    </article>
  );
}

export function BlogIndexPage() {
  useScrollTop("index");
  useJournalMeta();
  const [params] = useSearchParams();
  const categories = useMemo(() => [...new Set(BLOG_POSTS.map((p) => p.category))], []);
  const category = params.get("c") || "";
  const categoryPosts = category ? BLOG_POSTS.filter((p) => p.category === category) : BLOG_POSTS;
  const featured = getFeaturedPost();
  const list = category ? categoryPosts : categoryPosts.filter((p) => p.slug !== featured?.slug);

  return (
    <div className="fj">
      <Masthead />
      <main id="fj-main" className="fj-main">
        {featured && !category ? (
          <section className="fj-front" aria-labelledby="fj-cover-title">
            <div className="fj-front-copy">
              <p className="fj-kicker">Cover story / {featured.category}</p>
              <h1 id="fj-cover-title" className="fj-front-title">{featured.title}</h1>
              <p className="fj-front-deck">{featured.excerpt}</p>
              <p className="fj-front-meta">By {featured.author} <span>·</span> {formatBlogDate(featured.date)} <span>·</span> {featured.readingMinutes} min read</p>
              <Link to={`/blog/${featured.slug}`} className="fj-button">Read the story <span aria-hidden="true">→</span></Link>
            </div>
            <div className="fj-front-art">
              <img src={featured.cover} alt={featured.coverAlt} />
              <p>{featured.coverAlt}</p>
            </div>
          </section>
        ) : null}

        <section className="fj-latest" aria-labelledby="fj-latest-title">
          <header className="fj-section-head">
            <div>
              <p className="fj-kicker">The latest</p>
              <h2 id="fj-latest-title">{category ? category : "Fresh from the notebook"}</h2>
            </div>
            <p className="fj-section-deck">{category ? `${categoryPosts.length} story${categoryPosts.length === 1 ? "" : "s"} filed under ${category}.` : "New reading, filed as we go."}</p>
          </header>
          <nav className="fj-topics" aria-label="Journal categories">
            <Link className={category ? "" : "is-current"} to="/blog">All</Link>
            {categories.map((c) => <Link key={c} className={category === c ? "is-current" : ""} to={`/blog?c=${encodeURIComponent(c)}`}>{c}</Link>)}
          </nav>
          {list.length ? <div className="fj-grid">{list.map((post, i) => <StoryCard key={post.slug} post={post} number={i + 1} />)}</div> : <p className="fj-empty">Nothing filed under that label yet.</p>}
        </section>

        {!category ? (
          <section className="fj-manifesto" aria-label="About Fancy.cash Journal">
            <p className="fj-manifesto-mark" aria-hidden="true">“</p>
            <p className="fj-manifesto-quote">A scorecard is a record, not a forecast.</p>
            <p className="fj-manifesto-copy">Fancy.cash Journal is a slower place for cricket&apos;s numbers: why a market did what it did, what a rule really says, and the bits of the game a column of figures cannot hold. Written by the people who build Fancy.cash.</p>
          </section>
        ) : null}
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

export function BlogPostPage() {
  const { slug } = useParams();
  const post = getBlogPost(slug);
  useScrollTop(slug);
  useJournalMeta(post);
  const next = post ? getNextPosts(post.slug) : [];

  if (!post) {
    return (
      <div className="fj">
        <Masthead />
        <main className="fj-main fj-missing">
          <p className="fj-kicker">Fancy.cash Journal / 404</p>
          <h1>That story is not in the notebook.</h1>
          <p>It may have moved, or it may not have been filed yet.</p>
          <Link className="fj-button" to="/blog">Back to the Journal <span aria-hidden="true">→</span></Link>
        </main>
        <JournalFooter />
      </div>
    );
  }

  return (
    <div className="fj">
      <ReadingProgress />
      <Masthead />
      <main className="fj-main">
        <article className="fj-story">
          <nav className="fj-breadcrumb" aria-label="Breadcrumb"><Link to="/blog">Journal</Link><span aria-hidden="true">/</span><span>{post.category}</span></nav>
          <header className="fj-story-head">
            <p className="fj-kicker">{post.category} / {post.readingMinutes} min read</p>
            <h1>{post.title}</h1>
            <p className="fj-story-deck">{post.excerpt}</p>
            <p className="fj-story-meta">By {post.author} <span>·</span> {formatBlogDate(post.date)}</p>
          </header>
          {post.keyPoints.length ? (
            <aside className="fj-takeaways" aria-label="Key points">
              <p className="fj-takeaways-label">Key points</p>
              <ul>{post.keyPoints.map((point) => <li key={point}>{point}</li>)}</ul>
            </aside>
          ) : null}
          <figure className="fj-story-cover">
            <img src={post.cover} alt={post.coverAlt} />
            <figcaption>{post.coverAlt}</figcaption>
          </figure>
          <div className="fj-prose" dangerouslySetInnerHTML={{ __html: post.html }} />
          <footer className="fj-story-foot">
            <p>Filed under <Link to={`/blog?c=${encodeURIComponent(post.category)}`}>{post.category}</Link>. First published {formatBlogDate(post.date)}.</p>
            <Link to="/blog" className="fj-text-link">← Back to the Journal</Link>
          </footer>
        </article>

        {next.length ? (
          <section className="fj-next" aria-labelledby="fj-next-title">
            <header className="fj-section-head"><div><p className="fj-kicker">Keep reading</p><h2 id="fj-next-title">Next from the Journal</h2></div></header>
            <div className="fj-grid">{next.map((p, i) => <StoryCard key={p.slug} post={p} number={i + 1} />)}</div>
          </section>
        ) : null}
      </main>
      <JournalFooter />
    </div>
  );
}
