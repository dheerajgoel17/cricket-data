import { markdownToHtml, parseBlogDocument, sortBlogPosts } from "@cricket/engine/blog.js";

type BlogFrontMatter = {
  slug: string;
  title: string;
  excerpt?: string;
  category?: string;
  date?: string;
  author?: string;
  cover?: string;
  coverAlt?: string;
  featured?: boolean;
  tags?: string[];
  keyPoints?: string[];
  body: string;
  readingMinutes: number;
};

export type BlogPost = {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  date: string;
  author: string;
  cover: string;
  coverAlt: string;
  featured: boolean;
  tags: string[];
  keyPoints: string[];
  readingMinutes: number;
  body: string;
  html: string;
};

const sources = import.meta.glob("../../content/blog/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Every story in site/content/blog. Add a Markdown file and it appears here, in the pre-rendered index and in the sitemap. */
export const BLOG_POSTS: BlogPost[] = sortBlogPosts(
  Object.entries(sources).map(([file, source]) => {
    const slug = file.split("/").pop()!.replace(/\.md$/, "");
    const doc = parseBlogDocument(source, slug) as BlogFrontMatter;
    return {
      slug: doc.slug,
      title: doc.title,
      excerpt: doc.excerpt || "",
      category: doc.category || "Blog",
      date: doc.date || "",
      author: doc.author || "The Fancy Desk",
      cover: doc.cover || "/blog/covers/notebook.svg",
      coverAlt: doc.coverAlt || doc.title,
      featured: !!doc.featured,
      tags: Array.isArray(doc.tags) ? doc.tags : [],
      keyPoints: Array.isArray(doc.keyPoints) ? doc.keyPoints : [],
      readingMinutes: doc.readingMinutes,
      body: doc.body,
      html: markdownToHtml(doc.body),
    };
  }),
).filter((post) => post.slug) as BlogPost[];

/** A story in two parts, cut at the section heading nearest its middle, for the ad between them. One with fewer than three headings after its opening stays whole. */
export function splitStory(html: string): [string, string] {
  const at = [...html.matchAll(/<h2[ >]/g)].map((m) => m.index).filter((i) => i > 0);
  if (at.length < 3) return [html, ""];
  const cut = at.reduce((best, i) => (Math.abs(i - html.length / 2) < Math.abs(best - html.length / 2) ? i : best));
  return [html.slice(0, cut), html.slice(cut)];
}

export const getBlogPost = (slug?: string) => BLOG_POSTS.find((p) => p.slug === slug);
export const getFeaturedPost = () => BLOG_POSTS.find((p) => p.featured) || BLOG_POSTS[0];
export const getNextPosts = (slug: string, count = 2) => BLOG_POSTS.filter((p) => p.slug !== slug).slice(0, count);

export const formatBlogDate = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
};

/** The story's share title keeps the Fancy.cash name for search. */
export const blogDocumentTitle = (post?: BlogPost) => post ? `${post.title} | Fancy.cash` : "Fancy.cash Blog: cricket stories and analysis";

/** "Today", "3d ago", else the date: stories are filed by day, so nothing finer is claimed. */
export const blogAgo = (date: string, now = Date.now()) => {
  const t = new Date(`${date}T00:00:00Z`).getTime();
  if (Number.isNaN(t)) return date;
  const days = Math.floor((now - t) / 86_400_000);
  if (days <= 0) return "Today";
  return days < 7 ? `${days}d ago` : formatBlogDate(date);
};
