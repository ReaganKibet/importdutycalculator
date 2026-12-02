// Safaricom Daraja: M-Pesa Express (STK push). Sends a "pay KES X to Imports by Wilphil" prompt to the customer's phone;
// they enter their M-Pesa PIN, and Safaricom calls our callback with the result.
// Docs: https://developer.safaricom.co.ke (M-Pesa Express Simulate and Query).

export interface MpesaConfig {
  base: string;
  key: string;
  secret: string;
  /** Paybill number, or for a till the store (head office) number. */
  shortcode: string;
  passkey: string;
  type: "paybill" | "till";
  /** Till number that receives the money, for type "till". */
  till: string;
  callbackUrl: string;
  /** For testing on the live line: charge this many shillings instead of the pass price. */
  testAmount: number | null;
}

type Env = Record<string, string | undefined>;

/** Reads the MPESA_* settings. Returns null until they are all set, and the site falls back to WhatsApp. */
export function mpesaConfig(env: Env): MpesaConfig | null {
  const { MPESA_CONSUMER_KEY: key, MPESA_CONSUMER_SECRET: secret, MPESA_SHORTCODE: shortcode, MPESA_PASSKEY: passkey, MPESA_CALLBACK_SECRET: cbSecret } = env;
  const site = env.MPESA_CALLBACK_BASE || env.URL; // Netlify sets URL to the site's main address
  if (!key || !secret || !shortcode || !passkey || !cbSecret || !site) return null;
  const type = env.MPESA_TYPE === "till" ? "till" : "paybill";
  if (type === "till" && !env.MPESA_TILL) return null;
  // Safaricom's test line (shortcode 174379) can take real money from a real phone, and it goes to Safaricom,
  // not to Wilphil. So the live site (Netlify CONTEXT=production) only takes payments on the production line.
  const live = env.MPESA_ENV === "production";
  if (!live && env.CONTEXT === "production" && env.MPESA_ALLOW_SANDBOX !== "1") return null;
  const test = Number(env.MPESA_TEST_AMOUNT);
  return {
    base: live ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke",
    key, secret, shortcode, passkey, type, till: env.MPESA_TILL ?? "",
    callbackUrl: `${site.replace(/\/$/, "")}/api/mpesa-callback?key=${encodeURIComponent(cbSecret)}`,
    testAmount: Number.isFinite(test) && test > 0 ? Math.round(test) : null,
  };
}

/** Daraja's timestamp: Nairobi time as YYYYMMDDHHmmss. */
export function darajaTimestamp(now = new Date()): string {
  return new Date(now.getTime() + 3 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

export function darajaPassword(cfg: Pick<MpesaConfig, "shortcode" | "passkey">, timestamp: string): string {
  return btoa(cfg.shortcode + cfg.passkey + timestamp);
}

type Fetch = typeof fetch;

async function token(cfg: MpesaConfig, f: Fetch): Promise<string> {
  const res = await f(`${cfg.base}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { authorization: "Basic " + btoa(`${cfg.key}:${cfg.secret}`) },
  });
  const body = await res.json().catch(() => ({})) as { access_token?: string };
  if (!res.ok || !body.access_token) throw new Error("M-Pesa sign-in failed. Check MPESA_CONSUMER_KEY and MPESA_CONSUMER_SECRET.");
  return body.access_token;
}

export interface StkResult { ok: boolean; checkoutRequestId?: string; merchantRequestId?: string; message: string }

export async function stkPush(cfg: MpesaConfig, p: { amount: number; phone: string; reference: string; description: string }, f: Fetch = fetch, now = new Date()): Promise<StkResult> {
  const ts = darajaTimestamp(now);
  const res = await f(`${cfg.base}/mpesa/stkpush/v1/processrequest`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await token(cfg, f)}` },
    body: JSON.stringify({
      BusinessShortCode: cfg.shortcode,
      Password: darajaPassword(cfg, ts),
      Timestamp: ts,
      TransactionType: cfg.type === "till" ? "CustomerBuyGoodsOnline" : "CustomerPayBillOnline",
      Amount: cfg.testAmount ?? p.amount,
      PartyA: p.phone,
      PartyB: cfg.type === "till" ? cfg.till : cfg.shortcode,
      PhoneNumber: p.phone,
      CallBackURL: cfg.callbackUrl,
      AccountReference: p.reference.slice(0, 12),
      TransactionDesc: p.description.slice(0, 13),
    }),
  });
  const b = await res.json().catch(() => ({})) as { ResponseCode?: string; CheckoutRequestID?: string; MerchantRequestID?: string; CustomerMessage?: string; errorMessage?: string };
  if (res.ok && b.ResponseCode === "0" && b.CheckoutRequestID)
    return { ok: true, checkoutRequestId: b.CheckoutRequestID, merchantRequestId: b.MerchantRequestID, message: b.CustomerMessage ?? "Check your phone." };
  return { ok: false, message: b.errorMessage ?? "M-Pesa didn't accept the request. Check the number and try again." };
}

export type QueryResult = { state: "pending" } | { state: "paid" } | { state: "failed"; message: string };

/** Asks Daraja how a prompt ended, for when the callback is slow or lost. */
export async function stkQuery(cfg: MpesaConfig, checkoutRequestId: string, f: Fetch = fetch, now = new Date()): Promise<QueryResult> {
  const ts = darajaTimestamp(now);
  const res = await f(`${cfg.base}/mpesa/stkpushquery/v1/query`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await token(cfg, f)}` },
    body: JSON.stringify({ BusinessShortCode: cfg.shortcode, Password: darajaPassword(cfg, ts), Timestamp: ts, CheckoutRequestID: checkoutRequestId }),
  });
  const b = await res.json().catch(() => ({})) as { ResultCode?: string | number; ResultDesc?: string; errorCode?: string };
  if (b.ResultCode === undefined) return { state: "pending" }; // "The transaction is being processed"
  if (String(b.ResultCode) === "0") return { state: "paid" };
  return { state: "failed", message: friendlyResult(Number(b.ResultCode), b.ResultDesc) };
}

export interface CallbackResult { checkoutRequestId: string; ok: boolean; message: string; receipt: string | null; amount: number | null; phone: string | null }

/** Reads Safaricom's callback body. */
export function parseCallback(body: unknown): CallbackResult | null {
  const cb = (body as { Body?: { stkCallback?: { CheckoutRequestID?: string; ResultCode?: number; ResultDesc?: string; CallbackMetadata?: { Item?: { Name: string; Value?: string | number }[] } } } })?.Body?.stkCallback;
  if (!cb?.CheckoutRequestID || cb.ResultCode === undefined) return null;
  const item = (n: string) => cb.CallbackMetadata?.Item?.find((i) => i.Name === n)?.Value;
  const ok = Number(cb.ResultCode) === 0;
  return {
    checkoutRequestId: cb.CheckoutRequestID, ok,
    message: ok ? "Paid" : friendlyResult(Number(cb.ResultCode), cb.ResultDesc),
    receipt: item("MpesaReceiptNumber") != null ? String(item("MpesaReceiptNumber")) : null,
    amount: item("Amount") != null ? Number(item("Amount")) : null,
    phone: item("PhoneNumber") != null ? String(item("PhoneNumber")) : null,
  };
}

/** Plain words for Daraja's result codes. */
export function friendlyResult(code: number, desc?: string): string {
  switch (code) {
    case 1032: return "You cancelled the M-Pesa prompt.";
    case 1037: return "The prompt timed out before the PIN was entered. Try again with your phone unlocked.";
    case 1: return "Not enough money in M-Pesa for this pass.";
    case 2001: return "The M-Pesa PIN was wrong.";
    case 1025: case 9999: return "M-Pesa couldn't send the prompt. Try again in a minute.";
    default: return desc || "The payment didn't go through.";
  }
}
