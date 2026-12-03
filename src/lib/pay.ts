// The page's side of M-Pesa checkout (see src/server/pay.ts).
export interface PayState { id: string; status: "pending" | "paid" | "failed"; message: string | null; expiresAt?: string | null }
type Res<T> = { ok: true; data: T } | { ok: false; message: string };

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

let mpesaOn: Promise<boolean> | null = null;
/** Whether the M-Pesa prompt is switched on. Asked once per page load. */
export function mpesaAvailable(): Promise<boolean> {
  // A network blip shouldn't switch M-Pesa off for the rest of the visit: only a real answer is remembered.
  mpesaOn ??= fetch("/api/pay")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((b) => !!b.mpesa)
    .catch(() => { mpesaOn = null; return false; });
  return mpesaOn;
}

export async function startPayment(token: string, plan: string, phone: string): Promise<Res<{ id: string; message: string }>> {
  try {
    const r = await fetch("/api/pay", { method: "POST", headers: { "content-type": "application/json", ...auth(token) }, body: JSON.stringify({ plan, phone }) });
    const b = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, data: { id: b.id, message: b.message } } : { ok: false, message: b.message ?? "M-Pesa didn't accept the request. Try again." };
  } catch { return { ok: false, message: "We couldn't reach the server. Check your connection and try again." }; }
}

export async function paymentState(token: string, id: string): Promise<PayState | null> {
  try {
    const r = await fetch(`/api/pay?id=${encodeURIComponent(id)}`, { headers: auth(token) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
