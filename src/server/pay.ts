// Paying for a pass with M-Pesa.
//   GET  /api/pay              → { mpesa: true|false }: whether the M-Pesa prompt is switched on.
//   POST /api/pay {plan,phone} → sends the STK push to the phone, returns { id } of the payment to watch.
//   GET  /api/pay?id=…         → the payment's state: pending, paid (with the pass end date) or failed (with why).
//   POST /api/mpesa-callback?key=… → Safaricom's result. Marks the payment and switches the pass on.
import { ALL_PLANS } from "../lib/site";
import { normalisePhone } from "../lib/phone";
import { parseCallback, stkPush, stkQuery, type MpesaConfig } from "./mpesa";

export type PayStatus = "pending" | "paid" | "failed";
export interface Payment { id: string; status: PayStatus; plan: string; amount: number; checkoutRequestId: string | null; createdAt: string; message: string | null; expiresAt: string | null }

export interface PayStore {
  userFor(token: string): Promise<string | null>;
  createPayment(p: { userId: string; plan: string; amount: number; phone: string }): Promise<string>;
  attachCheckout(id: string, checkoutRequestId: string, merchantRequestId: string | null): Promise<void>;
  failPayment(id: string, message: string): Promise<void>;
  getPayment(id: string, userId: string): Promise<Payment | null>;
  /** Marks the payment paid or failed, once. When paid, switches the pass on. */
  completePayment(r: { checkoutRequestId: string; ok: boolean; message: string; receipt: string | null; amount: number | null }): Promise<void>;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** How long after sending a prompt we start asking Safaricom directly, in case the callback is lost. */
const QUERY_AFTER_MS = 25_000;

export async function handlePay(request: Request, store: PayStore | null, cfg: MpesaConfig | null, f: typeof fetch = fetch, now = new Date()): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "GET" && !url.searchParams.get("id")) return json(200, { mpesa: !!(store && cfg) });
  if (!store || !cfg) return json(503, { error: "NOT_SET_UP", message: "M-Pesa payments aren't switched on yet." });

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const userId = token ? await store.userFor(token) : null;
  if (!userId) return json(401, { error: "SIGN_IN", message: "Sign in to buy a pass." });

  if (request.method === "GET") {
    const p = await store.getPayment(url.searchParams.get("id")!, userId);
    if (!p) return json(404, { error: "NOT_FOUND", message: "We couldn't find that payment." });
    if (p.status === "pending" && p.checkoutRequestId && now.getTime() - Date.parse(p.createdAt) > QUERY_AFTER_MS) {
      const q = await stkQuery(cfg, p.checkoutRequestId, f, now).catch(() => ({ state: "pending" as const }));
      if (q.state !== "pending") {
        await store.completePayment({ checkoutRequestId: p.checkoutRequestId, ok: q.state === "paid", message: q.state === "failed" ? q.message : "Paid", receipt: null, amount: null });
        return json(200, await store.getPayment(p.id, userId));
      }
    }
    return json(200, p);
  }

  if (request.method !== "POST") return json(405, { error: "METHOD", message: "Use GET or POST." });
  let b: { plan?: unknown; phone?: unknown };
  try { b = await request.json(); } catch { return json(400, { error: "BAD_REQUEST", message: "Send JSON." }); }
  const plan = ALL_PLANS.find((p) => p.id === b.plan);
  if (!plan) return json(400, { error: "BAD_REQUEST", message: "Choose a pass." });
  const phone = typeof b.phone === "string" ? normalisePhone(b.phone) : null;
  if (!phone) return json(400, { error: "BAD_PHONE", message: "Enter your M-Pesa number, such as 0712 345 678." });

  const amount = cfg.testAmount ?? plan.price;
  const id = await store.createPayment({ userId, plan: plan.id, amount, phone });
  const r = await stkPush(cfg, { amount, phone, reference: "WILPHIL", description: `${plan.name} pass` }, f, now)
    .catch((e: Error) => ({ ok: false as const, message: e.message, checkoutRequestId: undefined, merchantRequestId: undefined }));
  if (!r.ok || !r.checkoutRequestId) {
    await store.failPayment(id, r.message);
    return json(502, { error: "MPESA", message: r.message, id });
  }
  await store.attachCheckout(id, r.checkoutRequestId, r.merchantRequestId ?? null);
  return json(200, { id, status: "pending", message: `We've sent an M-Pesa prompt to +${phone}. Enter your PIN to pay KES ${amount.toLocaleString("en-KE")}.` });
}

/** Safaricom's callback. Always answers "accepted" so Safaricom doesn't retry; a wrong key is ignored. */
export async function handleMpesaCallback(request: Request, store: PayStore | null, secret: string | undefined): Promise<Response> {
  const ok = () => json(200, { ResultCode: 0, ResultDesc: "Accepted" });
  if (request.method !== "POST" || !store || !secret) return ok();
  if (new URL(request.url).searchParams.get("key") !== secret) return ok();
  const r = parseCallback(await request.json().catch(() => null));
  if (r) await store.completePayment(r);
  return ok();
}
