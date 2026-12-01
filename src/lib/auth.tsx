// Who is signed in, their profile, plan and today's free calculations.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, ACCOUNTS_ON } from "./supabase";
import { FREE_DAILY_LIMIT, nairobiDay, type Usage } from "./quota";

export interface Profile { full_name: string; phone: string }

interface AuthState {
  enabled: boolean;
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  usage: Usage | null;
  setUsage: (u: Usage | null) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

async function fetchUsage(userId: string): Promise<Usage> {
  const now = new Date().toISOString();
  const [u, s] = await Promise.all([
    supabase!.from("daily_usage").select("keys").eq("user_id", userId).eq("day", nairobiDay()).maybeSingle(),
    supabase!.from("subscriptions").select("plan, expires_at").eq("user_id", userId).lte("starts_at", now)
      .or(`expires_at.is.null,expires_at.gt.${now}`).order("expires_at", { ascending: false, nullsFirst: true }).limit(1).maybeSingle(),
  ]);
  const used = (u.data?.keys as string[] | undefined)?.length ?? 0;
  const plan = s.data as { plan: string; expires_at: string | null } | null;
  return {
    used, limit: FREE_DAILY_LIMIT,
    remaining: plan ? null : Math.max(0, FREE_DAILY_LIMIT - used),
    plan: plan?.plan ?? "FREE", planExpiresAt: plan?.expires_at ?? null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!ACCOUNTS_ON);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);

  const load = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!s || !supabase) { setProfile(null); setUsage(null); return; }
    const [p, u] = await Promise.all([
      supabase.from("profiles").select("full_name, phone").eq("id", s.user.id).maybeSingle(),
      fetchUsage(s.user.id).catch(() => null),
    ]);
    setProfile((p.data as Profile | null) ?? { full_name: (s.user.user_metadata?.full_name as string) ?? "", phone: "" });
    setUsage(u);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => load(data.session).finally(() => setReady(true)));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { void load(s); });
    return () => data.subscription.unsubscribe();
  }, [load]);

  const value: AuthState = {
    enabled: ACCOUNTS_ON, ready, session, profile, usage, setUsage,
    refresh: async () => { if (session) setUsage(await fetchUsage(session.user.id).catch(() => usage)); },
    signOut: async () => { await supabase?.auth.signOut(); await load(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}

/** "07xx xxx xxx", "+254 7xx…" or "2547…" to 2547XXXXXXXX. Returns null if it isn't a Kenyan mobile number. */
export function normalisePhone(input: string): string | null {
  const d = input.replace(/[\s\-()]/g, "").replace(/^\+/, "");
  const m = d.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? "254" + m[1] : null;
}

export const firstName = (p: Profile | null, email?: string) => (p?.full_name?.trim().split(/\s+/)[0]) || email?.split("@")[0] || "there";
