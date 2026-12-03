// M-Pesa STK push: sending the prompt, Safaricom's callback, and asking Safaricom when the callback is late.
import { describe, expect, it } from "vitest";
import { handleMpesaCallback, handlePay, type Payment, type PayStore } from "./pay";
import { darajaPassword, darajaTimestamp, mpesaConfig, parseCallback } from "./mpesa";

const cfg = mpesaConfig({
  MPESA_CONSUMER_KEY: "k", MPESA_CONSUMER_SECRET: "s", MPESA_SHORTCODE: "174379", MPESA_PASSKEY: "pk",
  MPESA_CALLBACK_SECRET: "cb-secret", URL: "https://importdutycalculator.netlify.app",
})!;

function store() {
  const pays = new Map<string, Payment & { userId: string; phone: string }>();
  const completed: unknown[] = [];
  const s: PayStore = {
    async userFor(t) { return t === "user-token" ? "u1" : null; },
    async createPayment(p) {
      const id = `pay-${pays.size + 1}`;
      pays.set(id, { id, status: "pending", plan: p.plan, amount: p.amount, checkoutRequestId: null, createdAt: new Date(0).toISOString(), message: null, expiresAt: null, userId: p.userId, phone: p.phone });
      return id;
    },
    async attachCheckout(id, c) { pays.get(id)!.checkoutRequestId = c; },
    async failPayment(id, m) { Object.assign(pays.get(id)!, { status: "failed", message: m }); },
    async getPayment(id, u) { const p = pays.get(id); return p && p.userId === u ? p : null; },
    async completePayment(r) {
      completed.push(r);
      for (const p of pays.values()) if (p.checkoutRequestId === r.checkoutRequestId && p.status === "pending") Object.assign(p, { status: r.ok ? "paid" : "failed", message: r.message });
    },
  };
  return { s, pays, completed };
}

/** A pretend Daraja that records what we sent. */
function daraja(stk: object = { ResponseCode: "0", CheckoutRequestID: "ws_CO_1", MerchantRequestID: "m1", CustomerMessage: "Success" }, query: object = { ResultCode: "0" }) {
  const sent: { url: string; body: any }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    sent.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.includes("/oauth/")) return Response.json({ access_token: "t" });
    if (url.includes("stkpushquery")) return Response.json(query);
    return Response.json(stk);
  }) as typeof fetch;
  return { f, sent };
}

const post = (body: object, token = "user-token") => new Request("https://x/api/pay", { method: "POST", body: JSON.stringify(body), headers: { authorization: `Bearer ${token}` } });

describe("M-Pesa STK push", () => {
  it("says whether M-Pesa is switched on", async () => {
    expect(await (await handlePay(new Request("https://x/api/pay"), store().s, cfg)).json()).toEqual({ mpesa: true });
    expect(await (await handlePay(new Request("https://x/api/pay"), store().s, null)).json()).toEqual({ mpesa: false });
  });

  it("sends the prompt for the pass price to the customer's phone", async () => {
    const { s, pays } = store(); const d = daraja();
    const r = await handlePay(post({ plan: "MONTH", phone: "0712 345 678" }), s, cfg, d.f, new Date("2026-12-02T06:00:00Z"));
    expect(r.status).toBe(200);
    const push = d.sent.find((x) => x.url.includes("processrequest"))!.body;
    expect(push).toMatchObject({ BusinessShortCode: "174379", Amount: 350, PartyA: "254712345678", PhoneNumber: "254712345678", PartyB: "174379",
      TransactionType: "CustomerPayBillOnline", Timestamp: "20261202090000",
      CallBackURL: "https://importdutycalculator.netlify.app/api/mpesa-callback?key=cb-secret" });
    expect(push.Password).toBe(darajaPassword(cfg, "20261202090000"));
    expect(pays.get("pay-1")!.checkoutRequestId).toBe("ws_CO_1");
  });

  it("uses Buy Goods for a till", async () => {
    const till = mpesaConfig({ MPESA_CONSUMER_KEY: "k", MPESA_CONSUMER_SECRET: "s", MPESA_SHORTCODE: "600000", MPESA_PASSKEY: "pk", MPESA_CALLBACK_SECRET: "c", URL: "https://a.b", MPESA_TYPE: "till", MPESA_TILL: "5123456" })!;
    const d = daraja();
    await handlePay(post({ plan: "DAY", phone: "0712345678" }), store().s, till, d.f);
    expect(d.sent.find((x) => x.url.includes("processrequest"))!.body).toMatchObject({ TransactionType: "CustomerBuyGoodsOnline", PartyB: "5123456", BusinessShortCode: "600000" });
  });

  it("needs a signed-in account, a real pass and a Kenyan number", async () => {
    const d = daraja();
    expect((await handlePay(post({ plan: "MONTH", phone: "0712345678" }, "nope"), store().s, cfg, d.f)).status).toBe(401);
    expect((await handlePay(post({ plan: "FREE", phone: "0712345678" }), store().s, cfg, d.f)).status).toBe(400);
    expect((await (await handlePay(post({ plan: "MONTH", phone: "12345" }), store().s, cfg, d.f)).json()).error).toBe("BAD_PHONE");
  });

  it("records a refused prompt as failed", async () => {
    const { s, pays } = store();
    const r = await handlePay(post({ plan: "DAY", phone: "0712345678" }), s, cfg, daraja({ errorMessage: "Invalid PhoneNumber" }).f);
    expect(r.status).toBe(502);
    expect(pays.get("pay-1")!.status).toBe("failed");
  });

  it("switches the pass on when Safaricom calls back", async () => {
    const { s, pays } = store();
    await handlePay(post({ plan: "MONTH", phone: "0712345678" }), s, cfg, daraja().f);
    const body = { Body: { stkCallback: { MerchantRequestID: "m1", CheckoutRequestID: "ws_CO_1", ResultCode: 0, ResultDesc: "ok",
      CallbackMetadata: { Item: [{ Name: "Amount", Value: 350 }, { Name: "MpesaReceiptNumber", Value: "SKL4XY12AB" }, { Name: "PhoneNumber", Value: 254712345678 }] } } } };
    await handleMpesaCallback(new Request("https://x/api/mpesa-callback?key=wrong", { method: "POST", body: JSON.stringify(body) }), s, "cb-secret");
    expect(pays.get("pay-1")!.status).toBe("pending");
    const r = await handleMpesaCallback(new Request("https://x/api/mpesa-callback?key=cb-secret", { method: "POST", body: JSON.stringify(body) }), s, "cb-secret");
    expect(await r.json()).toEqual({ ResultCode: 0, ResultDesc: "Accepted" });
    expect(pays.get("pay-1")!.status).toBe("paid");
  });

  it("asks Safaricom directly when the callback is late", async () => {
    const { s, pays } = store();
    await handlePay(post({ plan: "MONTH", phone: "0712345678" }), s, cfg, daraja().f);
    const watch = (now: Date, d = daraja(undefined, { ResultCode: "1032", ResultDesc: "Request cancelled by user" })) =>
      handlePay(new Request("https://x/api/pay?id=pay-1", { headers: { authorization: "Bearer user-token" } }), s, cfg, d.f, now);
    expect((await (await watch(new Date(10_000))).json()).status).toBe("pending"); // too soon to ask
    const late = await (await watch(new Date(60_000))).json();
    expect(late.status).toBe("failed");
    expect(late.message).toBe("You cancelled the M-Pesa prompt.");
    expect(pays.get("pay-1")!.status).toBe("failed");
  });

  it("reads Safaricom's callback and timestamp format", () => {
    expect(parseCallback({ Body: { stkCallback: { CheckoutRequestID: "x", ResultCode: 1037, ResultDesc: "timeout" } } })).toMatchObject({ ok: false, receipt: null });
    expect(parseCallback({ nonsense: true })).toBeNull();
    expect(darajaTimestamp(new Date("2026-12-31T21:30:05Z"))).toBe("20270101003005");
  });
});

describe("Safaricom's test line on the live site", () => {
  const base = { MPESA_CONSUMER_KEY: "k", MPESA_CONSUMER_SECRET: "s", MPESA_SHORTCODE: "174379", MPESA_PASSKEY: "pk", MPESA_CALLBACK_SECRET: "c", URL: "https://a.b" };
  it("is switched off in production so customers never pay the test paybill", () => {
    expect(mpesaConfig({ ...base, CONTEXT: "production" })).toBeNull();
    expect(mpesaConfig({ ...base, CONTEXT: "production", MPESA_ENV: "sandbox" })).toBeNull();
  });
  it("still works in deploy previews, on purpose in production, and for the real line", () => {
    expect(mpesaConfig({ ...base, CONTEXT: "deploy-preview" })?.base).toContain("sandbox");
    expect(mpesaConfig({ ...base, CONTEXT: "production", MPESA_ALLOW_SANDBOX: "1" })).not.toBeNull();
    expect(mpesaConfig({ ...base, CONTEXT: "production", MPESA_ENV: "production" })?.base).toBe("https://api.safaricom.co.ke");
  });
});
