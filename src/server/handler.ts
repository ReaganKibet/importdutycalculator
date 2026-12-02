// /api/calculate
//   GET  → what this visitor may do now: today's usage when signed in, or whether the guest check is used.
//   POST → checks who is asking, applies the free tier (1 check without an account, then 2 a day per account and per device),
//          then calculates.
// Storage is injected (see supabaseStore.ts) so the same handler runs on Netlify, in `npm run dev` and in tests.
import { FREE_DAILY_LIMIT, nairobiDay, type GuestState, type LimitReason, type Usage } from "../lib/quota";
import { calcKey, parseRequest, runCalculation, type CalcRequest, type FullRow } from "./calc";
import { deviceSignals } from "./device";

export interface QuotaDecision { allowed: boolean; charged: boolean; usage: Usage; reason?: LimitReason }
export interface GuestDecision { allowed: boolean; charged: boolean; hasAccount: boolean }

export interface Store {
  /** Returns the user id for a valid access token, or null. */
  userFor(token: string): Promise<string | null>;
  /** Finds the device that any of these keys belongs to (first key wins), or makes a new one, and records all keys for it. */
  resolveDevice(keys: string[]): Promise<string>;
  /** The one free check without an account, per device. A repeat of that same check is free. */
  useGuestCheck(deviceId: string, key: string): Promise<GuestDecision>;
  /** Atomically records a signed-in calculation against the account's and the device's daily allowance. */
  useCalculation(userId: string, deviceId: string, day: string, key: string, limit: number): Promise<QuotaDecision>;
  /** Read-only view for the page. Also links the account to the device and moves the guest estimate into the account. */
  status(userId: string | null, deviceId: string, day: string, limit: number): Promise<{ usage: Usage | null; guest: GuestState }>;
  saveCalculation(owner: { userId: string | null; deviceId: string }, req: CalcRequest, vehicle: FullRow, total: number, result: unknown): Promise<void>;
}

const json = (status: number, body: unknown, setCookie?: string | null) => {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (setCookie) headers["set-cookie"] = setCookie;
  return new Response(JSON.stringify(body), { status, headers });
};

/** store = null means accounts are not set up yet: everyone calculates freely, as before. */
export async function handleCalculate(request: Request, rows: FullRow[], store: Store | null, now = new Date()): Promise<Response> {
  if (request.method !== "POST" && request.method !== "GET") return json(405, { error: "METHOD", message: "Use GET or POST." });

  if (request.method === "GET") {
    if (!store) return json(200, { open: true, usage: null, guest: null });
    const { keys, setCookie } = deviceSignals(request);
    const deviceId = await store.resolveDevice(keys);
    const userId = await signedIn(request, store);
    const s = await store.status(userId, deviceId, nairobiDay(now), FREE_DAILY_LIMIT);
    return json(200, { open: false, ...s }, setCookie);
  }

  let body: unknown;
  try { body = await request.json(); } catch { return json(400, { error: "BAD_REQUEST", message: "Send the vehicle and dates as JSON." }); }
  const req = parseRequest(body, rows.length, now.getUTCFullYear());
  if (typeof req === "string") return json(400, { error: "BAD_REQUEST", message: req });

  if (!store) {
    const out = runCalculation(rows, req);
    if ("error" in out) return json(422, { error: "NO_VALUE", message: out.error });
    return json(200, { vehicle: publicVehicle(out.vehicle), result: out.result, usage: null, charged: false });
  }

  const { keys, setCookie } = deviceSignals(request);
  const deviceId = await store.resolveDevice(keys);
  const hasToken = !!bearer(request);
  const userId = await signedIn(request, store);
  if (hasToken && !userId) return json(401, { error: "SIGN_IN", reason: "EXPIRED", message: "Your session ended. Sign in again to calculate." }, setCookie);

  // A visitor without an account: one free check on this device.
  if (!userId) {
    const g = await store.useGuestCheck(deviceId, calcKey(req));
    if (!g.allowed) {
      return json(401, {
        error: "SIGN_IN", reason: g.hasAccount ? "HAS_ACCOUNT" : "GUEST_USED",
        message: g.hasAccount
          ? "This device already has an account. Sign in to keep calculating."
          : "You've used your free check on this device. Create a free account to get 2 free calculations a day.",
        guest: { used: true, hasAccount: g.hasAccount },
      }, setCookie);
    }
    const out = runCalculation(rows, req);
    if ("error" in out) return json(422, { error: "NO_VALUE", message: out.error }, setCookie);
    if (g.charged) await store.saveCalculation({ userId: null, deviceId }, req, out.vehicle, out.result.total, out.result).catch(() => undefined);
    return json(200, { vehicle: publicVehicle(out.vehicle), result: out.result, usage: null, guest: { used: true, hasAccount: false }, charged: g.charged }, setCookie);
  }

  const d = await store.useCalculation(userId, deviceId, nairobiDay(now), calcKey(req), FREE_DAILY_LIMIT);
  if (!d.allowed) {
    return json(402, {
      error: "LIMIT_REACHED", reason: d.reason ?? "ACCOUNT", usage: d.usage,
      message: d.reason === "DEVICE"
        ? "This phone or computer has already used today's free calculations, on another account."
        : "You've used today's free calculations.",
    }, setCookie);
  }
  const out = runCalculation(rows, req);
  if ("error" in out) return json(422, { error: "NO_VALUE", message: out.error, usage: d.usage }, setCookie);
  if (d.charged) await store.saveCalculation({ userId, deviceId }, req, out.vehicle, out.result.total, out.result).catch(() => undefined);
  return json(200, { vehicle: publicVehicle(out.vehicle), result: out.result, usage: d.usage, charged: d.charged }, setCookie);
}

const bearer = (request: Request) => (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
async function signedIn(request: Request, store: Store): Promise<string | null> {
  const token = bearer(request);
  return token ? store.userFor(token) : null;
}

/** The chosen vehicle with its CRSP, without KRA's review values for other years. */
function publicVehicle({ review: _review, cat: _cat, ...v }: FullRow) { return v; }
