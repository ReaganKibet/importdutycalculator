import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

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
  plugins: [react(), apiDevServer()],
  // The vehicle list is one ~575 kB chunk (about 60 kB gzipped), loaded on demand.
  build: { chunkSizeWarningLimit: 800 },
  test: { environment: "node" },
} as Parameters<typeof defineConfig>[0]);
