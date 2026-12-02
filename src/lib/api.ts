import type { Result } from "./engine";
import type { GuestState, LimitReason, Usage } from "./quota";
import { deviceHeaders } from "./device";

export interface CalcInput {
  vehicleId: number; yom: number; mom: number | null; importYear: number; importMonth: number | null; importType: "direct" | "local";
}
export interface PricedVehicle {
  type: string; make: string; model: string; code: string; trans: string; drive: string; engine: string; body: string; fuel: string;
  crsp: number | null;
}
export type SignInReason = "GUEST_USED" | "HAS_ACCOUNT" | "EXPIRED";
export type CalcResponse =
  | { ok: true; vehicle: PricedVehicle; result: Result; usage: Usage | null; guest?: GuestState; charged: boolean }
  | { ok: false; error: "SIGN_IN" | "LIMIT_REACHED" | "NO_VALUE" | "BAD_REQUEST" | "NETWORK" | string; reason?: SignInReason | LimitReason;
      message: string; usage?: Usage | null; guest?: GuestState };

export interface Status { open: boolean; usage: Usage | null; guest: GuestState | null }

const auth = (token: string | null): Record<string, string> => (token ? { authorization: `Bearer ${token}` } : {});

export async function calculateOnServer(input: CalcInput, token: string | null): Promise<CalcResponse> {
  try {
    const res = await fetch("/api/calculate", {
      method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/json", ...auth(token), ...(await deviceHeaders()) },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, ...body };
    return { ok: false, error: body.error ?? "NETWORK", reason: body.reason, message: body.message ?? "Something went wrong. Try again.", usage: body.usage, guest: body.guest };
  } catch {
    return { ok: false, error: "NETWORK", message: "We couldn't reach the server. Check your connection and try again." };
  }
}

/** Today's usage when signed in, or whether this device has used its free check. */
export async function fetchStatus(token: string | null): Promise<Status | null> {
  try {
    const res = await fetch("/api/calculate", { credentials: "same-origin", headers: { ...auth(token), ...(await deviceHeaders()) } });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}
