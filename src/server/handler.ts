// POST /api/calculate. Checks who is asking, applies the free daily limit, then calculates.
// Storage is injected (see supabaseStore.ts) so the same handler runs on Netlify, in `npm run dev` and in tests.
import { FREE_DAILY_LIMIT, nairobiDay, type Usage } from "../lib/quota";
import { calcKey, parseRequest, runCalculation, type CalcRequest, type FullRow } from "./calc";

export interface QuotaDecision { allowed: boolean; charged: boolean; usage: Usage }

export interface Store {
  /** Returns the user id for a valid access token, or null. */
  userFor(token: string): Promise<string | null>;
  /** Atomically records the calculation against today's allowance. */
  useCalculation(userId: string, day: string, key: string, limit: number): Promise<QuotaDecision>;
  saveCalculation(userId: string, req: CalcRequest, vehicle: FullRow, total: number, result: unknown): Promise<void>;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** store = null means accounts are not set up yet: everyone calculates freely, as before. */
export async function handleCalculate(request: Request, rows: FullRow[], store: Store | null, now = new Date()): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "METHOD", message: "Use POST." });
  let body: unknown;
  try { body = await request.json(); } catch { return json(400, { error: "BAD_REQUEST", message: "Send the vehicle and dates as JSON." }); }
  const req = parseRequest(body, rows.length, now.getUTCFullYear());
  if (typeof req === "string") return json(400, { error: "BAD_REQUEST", message: req });

  let usage: Usage | null = null;
  let userId: string | null = null;
  if (store) {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    userId = token ? await store.userFor(token) : null;
    if (!userId) return json(401, { error: "SIGN_IN", message: "Create a free account or sign in to calculate." });
    const d = await store.useCalculation(userId, nairobiDay(now), calcKey(req), FREE_DAILY_LIMIT);
    usage = d.usage;
    if (!d.allowed) return json(402, { error: "LIMIT_REACHED", message: "You've used today's free calculations.", usage });
    const out = runCalculation(rows, req);
    if ("error" in out) return json(422, { error: "NO_VALUE", message: out.error, usage });
    if (d.charged) {
      await store.saveCalculation(userId, req, out.vehicle, out.result.total, out.result).catch(() => undefined);
    }
    return json(200, { vehicle: publicVehicle(out.vehicle), result: out.result, usage, charged: d.charged });
  }
  const out = runCalculation(rows, req);
  if ("error" in out) return json(422, { error: "NO_VALUE", message: out.error });
  return json(200, { vehicle: publicVehicle(out.vehicle), result: out.result, usage, charged: false });
}

/** The chosen vehicle with its CRSP, without KRA's review values for other years. */
function publicVehicle({ review: _review, cat: _cat, ...v }: FullRow) { return v; }
