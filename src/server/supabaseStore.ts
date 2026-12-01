// Supabase-backed storage for the calculate endpoint. Uses the service role key, so it runs on the server only.
import { createClient } from "@supabase/supabase-js";
import type { Store } from "./handler";

export function supabaseStore(url: string | undefined, serviceKey: string | undefined): Store | null {
  if (!url || !serviceKey) return null;
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async userFor(token) {
      const { data, error } = await db.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    async useCalculation(userId, day, key, limit) {
      const { data, error } = await db.rpc("use_calculation", { p_user: userId, p_day: day, p_key: key, p_limit: limit });
      if (error) throw error;
      const d = data as { allowed: boolean; charged: boolean; used: number; unlimited: boolean; plan: string; plan_expires_at: string | null };
      return {
        allowed: d.allowed, charged: d.charged,
        usage: { used: d.used, limit, remaining: d.unlimited ? null : Math.max(0, limit - d.used), plan: d.plan, planExpiresAt: d.plan_expires_at },
      };
    },
    async saveCalculation(userId, req, vehicle, total, result) {
      await db.from("calculations").insert({
        user_id: userId,
        vehicle: { make: vehicle.make, model: vehicle.model, engine: vehicle.engine, fuel: vehicle.fuel, code: vehicle.code, body: vehicle.body, type: vehicle.type },
        inputs: req, total: Math.round(total), result,
      });
    },
  };
}
