// Supabase-backed storage for the calculate endpoint. Uses the service role key, so it runs on the server only.
import { createClient } from "@supabase/supabase-js";
import type { Usage } from "../lib/quota";
import type { Store } from "./handler";
import type { AdminStore } from "./admin";
import type { PayStore, PayStatus } from "./pay";
import type { TrackStore } from "./track";
import { ALL_PLANS } from "../lib/site";

interface UsageRow { used: number; unlimited: boolean; plan: string; plan_expires_at: string | null }
const toUsage = (d: UsageRow, limit: number): Usage =>
  ({ used: d.used, limit, remaining: d.unlimited ? null : Math.max(0, limit - d.used), plan: d.plan, planExpiresAt: d.plan_expires_at });

export function supabaseStore(url: string | undefined, serviceKey: string | undefined): Store | null {
  if (!url || !serviceKey) return null;
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw error;
    return data as T;
  };
  return {
    async userFor(token) {
      const { data, error } = await db.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    resolveDevice: (keys) => rpc<string>("resolve_device", { p_keys: keys }),
    async useGuestCheck(deviceId, key) {
      const d = await rpc<{ allowed: boolean; charged: boolean; has_account: boolean }>("use_guest_check", { p_device: deviceId, p_key: key });
      return { allowed: d.allowed, charged: d.charged, hasAccount: d.has_account };
    },
    async useCalculation(userId, deviceId, day, key, limit) {
      const d = await rpc<UsageRow & { allowed: boolean; charged: boolean; reason: "ACCOUNT" | "DEVICE" | null }>(
        "use_calculation", { p_user: userId, p_device: deviceId, p_day: day, p_key: key, p_limit: limit });
      return { allowed: d.allowed, charged: d.charged, usage: toUsage(d, limit), reason: d.reason ?? undefined };
    },
    async status(userId, deviceId, day, limit) {
      const d = await rpc<{ guest_used: boolean; has_account: boolean; usage: UsageRow | null }>(
        "device_status", { p_user: userId, p_device: deviceId, p_day: day, p_limit: limit });
      return { usage: d.usage ? toUsage(d.usage, limit) : null, guest: { used: d.guest_used, hasAccount: d.has_account } };
    },
    async saveCalculation({ userId, deviceId }, req, vehicle, total, result) {
      await db.from("calculations").insert({
        user_id: userId, device_id: deviceId,
        vehicle: { make: vehicle.make, model: vehicle.model, engine: vehicle.engine, fuel: vehicle.fuel, code: vehicle.code, body: vehicle.body, type: vehicle.type },
        inputs: req, total: Math.round(total), result,
      });
    },
  };
}

/** Storage for the admin page. Server only. */
export function supabaseAdminStore(url: string | undefined, serviceKey: string | undefined): AdminStore | null {
  if (!url || !serviceKey) return null;
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async emailFor(token) {
      const { data, error } = await db.auth.getUser(token);
      return error || !data.user?.email || !data.user.email_confirmed_at ? null : data.user.email;
    },
    async overview(days) {
      const { data, error } = await db.rpc("admin_overview", { p_days: days });
      if (error) throw error;
      return data;
    },
    async traffic(days) {
      // null until 005_visits.sql has been run in Supabase
      const { data, error } = await db.rpc("admin_traffic", { p_days: days });
      return error ? null : data;
    },
    async grantPass(email, plan, days, amount, receipt) {
      const { data, error } = await db.rpc("admin_grant_pass", { p_email: email, p_plan: plan, p_days: days, p_amount: amount, p_receipt: receipt });
      if (error) throw error;
      return data as { ok: boolean; message?: string; expires_at?: string | null };
    },
  };
}

/** Storage for M-Pesa payments. Server only. */
export function supabasePayStore(url: string | undefined, serviceKey: string | undefined): PayStore | null {
  if (!url || !serviceKey) return null;
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const plan = (id: string) => ALL_PLANS.find((p) => p.id === id);
  return {
    async userFor(token) {
      const { data, error } = await db.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    async createPayment({ userId, plan: planId, amount, phone }) {
      const { data, error } = await db.from("payments")
        .insert({ user_id: userId, plan: planId, days: plan(planId)?.days ?? null, amount_kes: amount, phone }).select("id").single();
      if (error) throw error;
      return (data as { id: string }).id;
    },
    async attachCheckout(id, checkout, merchant) {
      const { error } = await db.from("payments").update({ checkout_request_id: checkout, merchant_request_id: merchant, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    async failPayment(id, message) {
      await db.from("payments").update({ status: "failed", message, updated_at: new Date().toISOString() }).eq("id", id);
    },
    async getPayment(id, userId) {
      const { data } = await db.from("payments")
        .select("id, status, plan, amount_kes, checkout_request_id, created_at, message, subscriptions(expires_at)")
        .eq("id", id).eq("user_id", userId).maybeSingle();
      if (!data) return null;
      const d = data as unknown as { id: string; status: PayStatus; plan: string; amount_kes: number; checkout_request_id: string | null; created_at: string; message: string | null; subscriptions: { expires_at: string | null } | null };
      return { id: d.id, status: d.status, plan: d.plan, amount: d.amount_kes, checkoutRequestId: d.checkout_request_id, createdAt: d.created_at, message: d.message, expiresAt: d.subscriptions?.expires_at ?? null };
    },
    async completePayment(r) {
      const { error } = await db.rpc("complete_payment", { p_checkout: r.checkoutRequestId, p_ok: r.ok, p_message: r.message, p_receipt: r.receipt, p_amount: r.amount });
      if (error) throw error;
    },
  };
}

/** Storage for the site's own visit counter. Server only. */
export function supabaseTrackStore(url: string | undefined, serviceKey: string | undefined): TrackStore | null {
  if (!url || !serviceKey) return null;
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async save(e) {
      const { error } = await db.from("site_events").insert(e);
      if (error) throw error;
    },
  };
}
