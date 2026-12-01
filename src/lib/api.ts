import type { Result } from "./engine";
import type { Usage } from "./quota";

export interface CalcInput {
  vehicleId: number; yom: number; mom: number | null; importYear: number; importMonth: number | null; importType: "direct" | "local";
}
export interface PricedVehicle {
  type: string; make: string; model: string; code: string; trans: string; drive: string; engine: string; body: string; fuel: string;
  crsp: number | null;
}
export type CalcResponse =
  | { ok: true; vehicle: PricedVehicle; result: Result; usage: Usage | null; charged: boolean }
  | { ok: false; error: "SIGN_IN" | "LIMIT_REACHED" | "NO_VALUE" | "BAD_REQUEST" | "NETWORK" | string; message: string; usage?: Usage | null };

export async function calculateOnServer(input: CalcInput, token: string | null): Promise<CalcResponse> {
  try {
    const res = await fetch("/api/calculate", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, ...body };
    return { ok: false, error: body.error ?? "NETWORK", message: body.message ?? "Something went wrong. Try again.", usage: body.usage };
  } catch {
    return { ok: false, error: "NETWORK", message: "We couldn't reach the server. Check your connection and try again." };
  }
}
