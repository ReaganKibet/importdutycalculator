# robots.txt, sitemap.xml and llms.txt

These are templates. The build (`seoFiles` in `vite.config.ts`) fills them in and serves them at the site root.

- `{{SITE_URL}}`: the site's address. Change `DEFAULT_SITE_URL` in `vite.config.ts`, or set `SITE_URL` in Netlify's environment variables and redeploy.
- `{{PLANS}}`, `{{WEBSITE}}`, `{{WHATSAPP}}`, `{{EMAIL}}`: from `src/lib/site.ts`.
- `{{RATES}}`, `{{VAT}}`, `{{RDL}}`, `{{IDF}}`: from `src/lib/engine.ts`.
- `{{BUILD_DATE}}`: the day of the build.

When you add a public page, add it to `sitemap.xml` and `llms.txt`. When you add a private page, add it to both groups in `robots.txt`.
