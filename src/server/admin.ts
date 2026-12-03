// /api/admin, for the site owner only.
//   GET  ?days=30 → numbers for the admin page: website visits, users, checks, the cars people check, revenue, recent activity.
//   POST {email, plan, amount, receipt} → switches on a pass for that account (until M-Pesa does it by itself).
// Admins are the signed-in accounts whose email is in the ADMIN_EMAILS environment variable (comma separated).
import { ALL_PLANS as PLANS } from "../lib/site";

export interface AdminStore {
  /** The signed-in account's email for a valid access token, or null. */
  emailFor(token: string): Promise<string | null>;
  overview(days: number): Promise<unknown>;
  /** Website visits for the period, or null when the visit counter isn't set up yet. */
  traffic(days: number): Promise<unknown>;
  grantPass(email: string, plan: string, days: number | null, amount: number, receipt: string): Promise<{ ok: boolean; message?: string; expires_at?: string | null }>;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export function adminList(env: string | undefined): string[] {
  return (env ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export async function handleAdmin(request: Request, store: AdminStore | null, admins: string[]): Promise<Response> {
  if (!store) return json(503, { error: "NOT_SET_UP", message: "Accounts aren't switched on yet. Add the Supabase settings in Netlify." });
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const email = token ? (await store.emailFor(token))?.toLowerCase() : null;
  if (!email) return json(401, { error: "SIGN_IN", message: "Sign in first." });
  if (!admins.includes(email)) return json(403, { error: "NOT_ADMIN", message: "This account isn't an admin. Add its email to ADMIN_EMAILS in Netlify." });

  if (request.method === "GET") {
    const days = Math.min(365, Math.max(1, Number(new URL(request.url).searchParams.get("days")) || 30));
    const [overview, traffic] = await Promise.all([store.overview(days), store.traffic(days).catch(() => null)]);
    return json(200, { days, ...(overview as object), traffic: traffic ?? null });
  }
  if (request.method === "POST") {
    let b: { email?: unknown; plan?: unknown; amount?: unknown; receipt?: unknown };
    try { b = await request.json(); } catch { return json(400, { error: "BAD_REQUEST", message: "Send JSON." }); }
    const plan = PLANS.find((p) => p.id === b.plan);
    if (typeof b.email !== "string" || !b.email.includes("@")) return json(400, { error: "BAD_REQUEST", message: "Enter the customer's account email." });
    if (!plan) return json(400, { error: "BAD_REQUEST", message: "Choose a pass." });
    const amount = b.amount === undefined || b.amount === "" ? plan.price : Number(b.amount);
    if (!Number.isFinite(amount) || amount < 0) return json(400, { error: "BAD_REQUEST", message: "Enter the amount paid in KES." });
    const r = await store.grantPass(b.email, plan.id, plan.days, Math.round(amount), typeof b.receipt === "string" ? b.receipt.slice(0, 40) : "");
    return json(r.ok ? 200 : 404, r.ok ? { ok: true, plan: plan.id, expiresAt: r.expires_at ?? null } : { error: "NO_ACCOUNT", message: r.message });
  }
  return json(405, { error: "METHOD", message: "Use GET or POST." });
}
