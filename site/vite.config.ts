import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadEnv, type ProxyOptions } from "vite";
import { defineConfig, type Plugin } from "vitest/config";
import { dataManifest, headScript } from "./scripts/data-manifest.mjs";

/**
 * Gate cookie from the production proxy: host-only (drop Domain), and drop Secure only on plain http://localhost.
 * A phone on a Cloudflare quick tunnel (`*.trycloudflare.com`, HTTPS) must keep Secure and must not get Domain=localhost.
 */
function gateCookies(proxy: { on: (ev: string, fn: (...args: any[]) => void) => void }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  proxy.on("proxyRes", (proxyRes: { headers: Record<string, string | string[] | undefined> }, req: { headers: Record<string, string | string[] | undefined> }) => {
    const sc = proxyRes.headers["set-cookie"];
    if (!sc) return;
    const host = String(req.headers.host || "").split(":")[0].toLowerCase();
    const local = host === "localhost" || host === "127.0.0.1";
    proxyRes.headers["set-cookie"] = (Array.isArray(sc) ? sc : [sc]).map((c) => {
      let out = c.replace(/;\s*Domain=[^;]*/gi, "");
      if (local) out = out.replace(/;\s*Secure/gi, "");
      return out;
    });
  });
}

function prodProxy(site: string): ProxyOptions {
  return { target: site, changeOrigin: true, configure: gateCookies };
}

/** Build only: puts every data file's content hash and the early gate request in the page head (`scripts/data-manifest.mjs`, `src/lib/data-url.ts`). */
function dataVersion(): Plugin {
  let manifest: Record<string, string> = {};
  return {
    name: "data-version",
    apply: "build",
    buildStart() { manifest = dataManifest(path.resolve(import.meta.dirname, "public/data")); },
    transformIndexHtml: { order: "post", handler: (html) => html.replace("</head>", `${headScript(manifest)}</head>`) },
    generateBundle() { this.emitFile({ type: "asset", fileName: "data-manifest.json", source: JSON.stringify(manifest) }); }, // the Cloudflare Worker checks a ?v= URL against it (cloudflare/worker.js)
  };
}

/** Dev only: serves /api/* with the same handlers Vercel runs, unless SITE_URL is set (then every route but ads-admin, tips and match-news comes from production, so local and production show the same data). `LIVE_LOCAL=1` keeps SITE_URL for /data and gate, but runs live / inplay here (to try a live-parser change before deploy; gate stays on production so wrapped /data still opens). */
function devApi(opts: { allLocal: boolean; liveLocal: boolean }): Plugin {
  return {
    name: "dev-api",
    configResolved(config) { for (const [k, v] of Object.entries(loadEnv(config.mode, config.root, ""))) process.env[k] ??= v; }, // site/.env.local feeds the handlers' process.env
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const name = /^\/api\/([a-z][a-z0-9-]*)$/.exec((req.url || "").split("?")[0] || "")?.[1];
        const liveHere = opts.allLocal || opts.liveLocal;
        const load = name === "live" && liveHere ? () => import("./api/live.js")
          : name === "inplay" && liveHere ? () => import("./api/inplay.js")
          : name === "gate" && opts.allLocal ? () => import("./api/gate.js")
          : name === "ads-admin" ? () => import("./api/ads-admin.js")
          : name === "tips" && process.env.SUPABASE_SERVICE_KEY ? () => import("./api/tips.js") // same database as production, read only; lets a feed change show before it is deployed
          : name === "match-news" ? () => import("./api/match-news.js") // Preview discovery; always local so NEWS_* env is used before deploy
          : null;
        if (!load) return next();
        const { default: handler } = await load();
        let raw = "";
        for await (const c of req) raw += c;
        (req as any).body = raw; // eslint-disable-line @typescript-eslint/no-explicit-any
        (req as any).query = Object.fromEntries(new URL(req.url || "/", "http://localhost").searchParams); // eslint-disable-line @typescript-eslint/no-explicit-any
        (res as any).status = (c: number) => { res.statusCode = c; return res; }; // eslint-disable-line @typescript-eslint/no-explicit-any
        (res as any).json = (o: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); }; // eslint-disable-line @typescript-eslint/no-explicit-any
        return handler(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  const site = String(env.SITE_URL || process.env.SITE_URL || "").replace(/\/$/, "");
  const useProd = !!site && mode !== "test";
  const liveLocal = String(env.LIVE_LOCAL || process.env.LIVE_LOCAL || "") === "1";
  if (useProd && liveLocal) console.info(`[vite] ${site} for /data and gate; live/inplay run here (LIVE_LOCAL=1)`);
  else if (useProd) console.info(`[vite] ${site} for /data and every /api route except ads-admin, tips and match-news (those run here)`);
  const apiSkip = liveLocal
    ? (env.SUPABASE_SERVICE_KEY ? "^/api/(?!ads-admin|tips|match-news|live|inplay)" : "^/api/(?!ads-admin|match-news|live|inplay)")
    : (env.SUPABASE_SERVICE_KEY ? "^/api/(?!ads-admin|tips|match-news)" : "^/api/(?!ads-admin|match-news)");
  const proxy = useProd ? { "/data": prodProxy(site), [apiSkip]: prodProxy(site) } : undefined;
  return {
    plugins: [react(), tailwindcss(), dataVersion(), devApi({ allLocal: !useProd, liveLocal: useProd && liveLocal })],
    resolve: { alias: [{ find: "@", replacement: path.resolve(import.meta.dirname, "src") }, { find: /^cn$/, replacement: path.resolve(import.meta.dirname, "src/lib/utils.ts") }] },
    // `photos.js` reads `process.env.VITE_IMG_CDN` (not `import.meta.env`) so Metro can bundle the same file for the app.
    define: { "process.env.VITE_IMG_CDN": JSON.stringify(env.VITE_IMG_CDN || "") },
    // Quick tunnels send Host: *.trycloudflare.com; Vite blocks unknown hosts unless listed (DNS rebinding guard).
    server: { port: 4173, proxy, allowedHosts: [".trycloudflare.com"] },
    preview: { port: 4173, proxy, allowedHosts: [".trycloudflare.com"] },
    build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 600 },
    test: { environment: "jsdom", globals: true, setupFiles: ["./src/test-setup.ts"], include: ["src/**/*.test.{ts,tsx}"] },
  };
});
