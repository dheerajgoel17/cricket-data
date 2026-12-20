/** The Journal is its own site: on a `blog.` host it lives at the root (`/`, `/<slug>`), on the product host under `/blog`. */
export const isBlogHost = () => typeof location !== "undefined" && /^blog\./i.test(location.hostname);

const base = () => (isBlogHost() ? "" : "/blog");
export const blogIndexHref = () => base() || "/";
export const blogStoryHref = (slug: string) => `${base()}/${slug}`;
export const blogSectionHref = (category: string) => `${blogIndexHref()}?c=${encodeURIComponent(category)}`;
/** The product site, from the Journal host (`blog.example` → `example`); on the product host it is the root. */
export const productHref = (path = "/") => (isBlogHost() ? `${location.protocol}//${location.hostname.replace(/^blog\./i, "")}${location.port ? `:${location.port}` : ""}${path}` : path);
