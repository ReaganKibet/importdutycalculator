// Who is signed in, their profile, plan and today's free calculations, or a visitor's free check.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, ACCOUNTS_ON } from "./supabase";
import type { GuestState, Usage } from "./quota";
import { fetchStatus } from "./api";

export interface Profile { full_name: string; phone: string }

interface AuthState {
  enabled: boolean;
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  usage: Usage | null;
  setUsage: (u: Usage | null) => void;
  /** For visitors without an account: whether this device has used its free check. */
  guest: GuestState | null;
  setGuest: (g: GuestState | null) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!ACCOUNTS_ON);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [guest, setGuest] = useState<GuestState | null>(null);

  const load = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!supabase) return;
    if (!s) {
      setProfile(null); setUsage(null);
      const st = await fetchStatus(null);
      setGuest(st?.guest ?? null);
      return;
    }
    const [p, st] = await Promise.all([
      supabase.from("profiles").select("full_name, phone").eq("id", s.user.id).maybeSingle(),
      fetchStatus(s.access_token),
    ]);
    setProfile((p.data as Profile | null) ?? { full_name: (s.user.user_metadata?.full_name as string) ?? "", phone: "" });
    setUsage(st?.usage ?? null);
    setGuest(st?.guest ?? null);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => load(data.session).finally(() => setReady(true)));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setTimeout(() => void load(s), 0); }); // outside the callback, as Supabase advises
    return () => data.subscription.unsubscribe();
  }, [load]);

  const value: AuthState = {
    enabled: ACCOUNTS_ON, ready, session, profile, usage, setUsage, guest, setGuest,
    refresh: async () => {
      const st = await fetchStatus(session?.access_token ?? null);
      if (st) { setUsage(st.usage); setGuest(st.guest); }
    },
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
