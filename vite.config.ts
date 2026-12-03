import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { SITE, ALL_PLANS } from "./src/lib/site";
import { CATEGORIES, CATEGORY_ORDER, VAT, RDL, IDF } from "./src/lib/engine";

/**
 * The site's public address. To move the site, change it here (or set SITE_URL in Netlify's
 * environment variables). robots.txt, sitemap.xml, llms.txt and the link-preview address all follow it.
 */
const DEFAULT_SITE_URL = "https://importdutycalculator.importsbywilphil.co.ke";
const SITE_URL = (process.env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");

const pct = (n: number) => `${+(n * 100).toFixed(2)}%`;
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

/** Fills the templates in seo/ with the address, prices, rates and contacts the rest of the site uses. */
function seoFile(name: string): string {
  const values: Record<string, string> = {
    SITE_URL,
    BUILD_DATE: new Date().toISOString().slice(0, 10),
    PLANS: ALL_PLANS.map((p) => `- ${p.name}: ${kes(p.price)}${p.days ? `, unlimited checks for ${p.period}` : " once, unlimited checks for life"}`).join("\n"),
    RATES: CATEGORY_ORDER.map((k) => {
      const c = CATEGORIES[k];
      return `- ${c.label}: import duty ${pct(c.importDuty)}, excise ${c.exciseFlat ? `${kes(c.exciseFlat)} flat` : pct(c.excise)}`;
    }).join("\n"),
    VAT: pct(VAT), RDL: pct(RDL), IDF: pct(IDF),
    WEBSITE: SITE.website, WHATSAPP: SITE.whatsappDisplay, EMAIL: SITE.email,
  };
  return readFileSync(`seo/${name}`, "utf8").replace(/\{\{(\w+)\}\}/g, (m, key: string) => values[key] ?? m);
}

const SEO_FILES = ["robots.txt", "sitemap.xml", "llms.txt"];
const SEO_TYPES: Record<string, string> = { txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8" };

/** Serves robots.txt, sitemap.xml and llms.txt in dev and writes them into the build. */
function seoFiles(): Plugin {
  return {
    name: "wilphil-seo-files",
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url ?? "").split("?")[0].slice(1);
        if (!SEO_FILES.includes(name)) return next();
        res.setHeader("Content-Type", SEO_TYPES[name.split(".").pop()!]);
        res.end(seoFile(name));
      });
    },
    generateBundle() {
      for (const name of SEO_FILES) this.emitFile({ type: "asset", fileName: name, source: seoFile(name) });
    },
    // Link previews (og:url) name the same address.
    transformIndexHtml: (html) => html.replaceAll(DEFAULT_SITE_URL, SITE_URL),
  };
}

/** Serves /api/calculate and /api/admin during `npm run dev` with the same handler Netlify runs. */
function apiDevServer(): Plugin {
  return {
    name: "wilphil-api-dev",
    configureServer(server: ViteDevServer) {
      server.middlewares.use("/api/calculate", async (req, res) => {
        const { rowsFrom } = await server.ssrLoadModule("/src/server/calc.ts");
        const { handleCalculate } = await server.ssrLoadModule("/src/server/handler.ts");
        const { supabaseStore } = await server.ssrLoadModule("/src/server/supabaseStore.ts");
        const rows = rowsFrom(JSON.parse(readFileSync("data/crsp.json", "utf8")));
        const env = process.env;
        const store = supabaseStore(env.SUPABASE_URL ?? env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const request = new Request("http://localhost/api/calculate", {
          method: req.method, headers: req.headers as Record<string, string>,
          body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
        });
        const out: Response = await handleCalculate(request, rows, store);
        res.statusCode = out.status;
        out.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await out.text());
      });
      server.middlewares.use("/api/admin", async (req, res) => {
        const { handleAdmin, adminList } = await server.ssrLoadModule("/src/server/admin.ts");
        const { supabaseAdminStore } = await server.ssrLoadModule("/src/server/supabaseStore.ts");
        const env = process.env;
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const request = new Request("http://localhost/api/admin" + (req.url ?? ""), {
          method: req.method, headers: req.headers as Record<string, string>,
          body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
        });
        const out: Response = await handleAdmin(request, supabaseAdminStore(env.SUPABASE_URL ?? env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY), adminList(env.ADMIN_EMAILS));
        res.statusCode = out.status;
        out.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await out.text());
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), apiDevServer(), seoFiles()],
  // The vehicle list is one ~575 kB chunk (about 60 kB gzipped), loaded on demand.
  build: { chunkSizeWarningLimit: 800 },
  test: { environment: "node" },
} as Parameters<typeof defineConfig>[0]);
