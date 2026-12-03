# Imports by Wilphil · Duty Calculator

A free Kenya import duty calculator in the Imports by Wilphil brand. Pick a vehicle from KRA's CRSP list (July 2025, with KRA's 2026 review values), add its age, and see import duty, excise, VAT, RDL and IDF line by line.

Built with React 18, TypeScript and Vite, with Supabase for accounts and a Netlify Function for calculations.

## How the free tier works
- **1 free check without an account**, per phone or computer. After that, a free account (name, email, phone, password).
- Each account gets **2 free calculations a day**, resetting at midnight Nairobi time. Re-opening the same car and dates on the same day is free.
- **Free checks belong to the device too.** The server recognises a phone or computer by its own HttpOnly cookie, an id the page keeps in localStorage, and a browser fingerprint combined with the network it's on (`src/server/device.ts`, `src/lib/device.ts`). A second account on the same device shares that device's 2 a day, and a device that has been signed in on must sign in rather than take another guest check. This stops casual repeat sign-ups; someone who changes browser *and* network can still get a fresh device, so treat it as a strong deterrent, not a lock.
- The guest check is saved against the device and moves into the account when that person signs up on the same device.
- The limit is enforced on the server: KRA's prices live only in `data/crsp.json`, which the browser never downloads. The browser asks `/api/calculate`, which checks the account, records the calculation in Supabase and returns the figures.
- Paid passes (`src/lib/site.ts` > `PLANS`) remove the limit. Until M-Pesa checkout is connected, a pass is switched on by adding a row in Supabase (see below).
- Without the Supabase variables the site runs open: no sign-in, no limit.

## Turning accounts on (one time)
1. Create a free project at supabase.com. Region: closest to Kenya (for example Frankfurt or Mumbai).
2. Supabase > SQL Editor > New query: paste `supabase/migrations/001_accounts.sql` and Run. Then do the same with `002_devices.sql`, `003_admin.sql`, `004_payments.sql` and `005_visits.sql`, in that order.
3. Supabase > Authentication > URL Configuration: Site URL = your live address (for example `https://wilphil-duty-calculator.netlify.app`). Add the same address with `/**` under Redirect URLs.
4. Supabase > Project Settings > API: copy the Project URL, the `anon` public key and the `service_role` secret key.
5. Netlify > Project configuration > Environment variables, add:
   - `VITE_SUPABASE_URL` and `SUPABASE_URL`: the Project URL
   - `VITE_SUPABASE_ANON_KEY`: the anon key
   - `SUPABASE_SERVICE_ROLE_KEY`: the service_role key (secret, server only)
   - `ADMIN_EMAILS`: the email(s) allowed into `/admin`, comma separated
6. Netlify > Deploys > Trigger deploy. Sign-up is live.

Optional: to skip email confirmation, turn off Supabase > Authentication > Providers > Email > Confirm email.

## Google sign-in
1. Google Cloud Console > APIs & Services > OAuth consent screen: External, app name "Imports by Wilphil", your support email. Publish it.
2. Credentials > Create credentials > OAuth client ID > Web application. Authorised redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`.
3. Supabase > Authentication > Providers > Google: turn on, paste the Client ID and Client secret, Save.
4. Netlify: add `VITE_GOOGLE_SIGN_IN=1` and redeploy. "Continue with Google" appears on sign-in and sign-up.

## M-Pesa prompt (STK push)
"Get Day/Monthly/Yearly/Lifetime" sends an M-Pesa prompt to the buyer's phone. When they enter their PIN, Safaricom calls `/api/mpesa-callback`, the payment is recorded in `payments` and the pass switches on by itself. If the callback is slow, the page asks Safaricom directly after 25 seconds.
1. developer.safaricom.co.ke > My Apps > Add app with **M-Pesa Express**. Copy the consumer key and secret.
2. Test first with the sandbox: `MPESA_ENV=sandbox`, `MPESA_SHORTCODE=174379` and the sandbox passkey from Daraja's test credentials.
3. Go live: Daraja > Go Live with your Paybill or Till. Safaricom emails the production passkey. Set `MPESA_ENV=production`, your shortcode, passkey, and for a till `MPESA_TYPE=till` and `MPESA_TILL`.
4. Netlify: add the `MPESA_*` variables from `.env.example` (with a long random `MPESA_CALLBACK_SECRET`) and redeploy. Set `MPESA_TEST_AMOUNT=1` to try a real KES 1 payment, then remove it.
Until these are set, "Get" opens WhatsApp as before.

## Website visits

The site counts its own visits: no Google Analytics, no cookies, no IP addresses. Each page view sends a small beacon to `/api/track` (`src/lib/track.ts` → `src/server/track.ts`), which stores the page, a hash of the browser's random id, where the visit came from, phone or computer, and the city Netlify sees, in the `site_events` table (`supabase/migrations/005_visits.sql`). Taps on WhatsApp, phone, email and Wilphil's main website are counted too. Bots and the `/admin` page are skipped. Untick "Count my visits on this browser" on `/admin` so your own browsing doesn't count. Add `?utm_source=facebook` (or tiktok, whatsapp…) to links you post to see each post's visits under "Where visitors come from".

## Giving someone a pass by hand
Use **Switch on a pass** on `/admin` (email, pass, amount, M-Pesa code). A new pass starts when the current one ends.

## Run it
```
npm install
cp .env.example .env.local   # optional: fill in to test accounts locally
npm run dev        # http://localhost:5173 (also serves /api/calculate)
npm test           # tax engine checks against KRA's TEMPLATE 2025 sheet
npm run build      # production build in dist/
```

## Pages
- `/`: landing page, light theme. "Check for free" with a quick pick, sample estimate, the free-to-paid steps, features with a dashboard preview, pricing, Wilphil's services (clearing and port charges, clearance, importing a specific car), KRA's taxes, FAQ.
- `/admin`: for the emails in `ADMIN_EMAILS`. Website visits (visitors, page views, people who checked a car, visit-to-sale funnel, where visitors come from, cities, phone vs computer, top pages, busiest hours, WhatsApp taps), then revenue, active passes, accounts, checks per day, guest checks, the cars people check most, latest checks, payments, and a form to switch on a pass after an M-Pesa payment.
- `/dashboard`: after sign-in. Free checks left or the pass, your cars (latest estimate per car), searchable history with CSV download, Wilphil services, passes.
- `/calculator`: the full calculator. The address bar always holds the current selection, so every estimate can be shared. Each estimate has "Import this car with Wilphil" (WhatsApp with the car and the duty filled in), copy link, and print or save as PDF. On phones a running total follows the form.

## Where things are
| Path | What |
| --- | --- |
| `src/lib/engine.ts` | The tax engine. Follows KRA's TEMPLATE 2025 sheet, plus prime movers at 35% (EAC Gazette, 30 June 2026) and classic cars at 50% excise (Finance Act 2026). |
| `src/lib/engine.test.ts` | Engine tests (Vitest). |
| `src/server/` | The calculate endpoint: request checks, daily limit, Supabase storage. Tests in `handler.test.ts`. |
| `netlify/functions/calculate.ts` | Netlify wrapper for the endpoint, served at `/api/calculate`. |
| `supabase/migrations/` | Database tables, security rules and the `use_calculation` function. |
| `data/crsp.json` | KRA's full list with prices. Server only. |
| `src/data/vehicles.json` | The same list without prices, for the form. Generated by `npm run data:split`. |
| `src/lib/auth.tsx` | Sign-in state, profile and today's usage. |
| `src/lib/site.ts` | WhatsApp number, email, website, services and the report price. Change business details here. |
| `src/lib/data.ts` | Loads KRA's list on demand as its own chunk. |
| `src/pages/` | Home, calculator, sign-up and sign-in, account. |
| `src/components/` | Header, footer, shield mark, assessment slip, rates table, phone total bar. |
| `src/styles/` | `global.css` holds the brand tokens (Wilphil Brand Kit v1.0: onyx, Wilphil Gold, Cormorant Garamond, Plus Jakarta Sans, JetBrains Mono). |
| `source/` | The KRA spreadsheets the data comes from. |

## Updating the data when KRA publishes a new CRSP
Put the new spreadsheet in `source/`, then:
```
pip install openpyxl
npm run data       # runs tools/build_data.py, writes data/crsp.json, then splits out the price-free list
npm test
```
Update the file names in the `data` script in `package.json` if they change.

## Deploying
`netlify.toml` is set up: Netlify builds with `npm run build`, serves `dist/` and deploys `netlify/functions/`. Every push to `main` redeploys.

## Roadmap
1. M-Pesa checkout (Daraja STK push) that adds the `subscriptions` row automatically.
2. Landed-cost report, about KES 299 by M-Pesa: duty plus freight, insurance, port, clearing, KEBS and NTSA, as a branded PDF. Needs a small backend for M-Pesa (Daraja STK push).
3. Leads for Wilphil from every estimate (live now, via WhatsApp).
4. Dealer plan: saved quotes, bulk checks, the dealer's logo on reports.
