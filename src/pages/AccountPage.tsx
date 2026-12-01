import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { firstName, useAuth } from "../lib/auth";
import { kes, titleCase } from "../lib/format";
import { nextReset } from "../lib/quota";
import { UsageBadge, fmtDate, planName } from "../components/UsageBadge";
import { PlanCards } from "../components/PlanCards";
import type { CalcInput } from "../lib/api";
import "../styles/auth.css";

interface Saved {
  id: number; created_at: string; total: number; inputs: CalcInput;
  vehicle: { make: string; model: string; engine: string; fuel: string; code: string; type: string };
}

export function estimateLink(s: Pick<Saved, "inputs" | "vehicle">): string {
  const p = new URLSearchParams({
    type: s.vehicle.type, make: s.vehicle.make, model: s.vehicle.model, engine: s.vehicle.engine, fuel: s.vehicle.fuel,
    yom: String(s.inputs.yom), imp: String(s.inputs.importYear),
  });
  if (s.vehicle.code) p.set("code", s.vehicle.code);
  if (s.inputs.mom) p.set("mom", String(s.inputs.mom));
  if (s.inputs.importMonth) p.set("impm", String(s.inputs.importMonth));
  if (s.inputs.importType === "local") p.set("reg", "ke");
  return `/calculator?${p}`;
}

export function AccountPage() {
  const { enabled, ready, session, profile, usage, refresh, signOut } = useAuth();
  const [saved, setSaved] = useState<Saved[] | null>(null);

  useEffect(() => {
    if (!session || !supabase) return;
    void refresh();
    supabase.from("calculations").select("id, created_at, total, inputs, vehicle").order("created_at", { ascending: false }).limit(30)
      .then(({ data }) => setSaved((data as Saved[] | null) ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  if (!enabled) return <Navigate to="/calculator" replace />;
  if (!ready) return <main className="page-account inner"><p className="lede">Loading your account…</p></main>;
  if (!session) return <Navigate to="/login?next=/account" replace />;

  return (
    <main className="page-account">
      <div className="inner acc-head">
        <span className="eyebrow">Your account</span>
        <h1>Karibu, {firstName(profile, session.user.email)}.</h1>
        <div className="acc-meta">
          <span>{session.user.email}</span>
          {profile?.phone && <span>+{profile.phone}</span>}
          <button className="linklike" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>

      <div className="inner acc-grid">
        <section className="acc-card">
          <h2>Plan</h2>
          {usage?.remaining === null ? (
            <>
              <p className="big">{planName(usage.plan)}</p>
              <p className="muted">Unlimited calculations{usage.planExpiresAt ? ` until ${fmtDate(usage.planExpiresAt)}` : ", no end date"}.</p>
            </>
          ) : (
            <>
              <p className="big">Free</p>
              <p className="muted">{usage?.limit ?? 2} calculations a day. Resets {fmtDate(nextReset().toISOString())}.</p>
              <a className="btn ghost" href="#plans">See passes</a>
            </>
          )}
          <UsageBadge />
        </section>

        <section className="acc-card wide">
          <div className="row-head"><h2>Saved estimates</h2><Link className="btn" to="/calculator">New calculation</Link></div>
          {saved === null ? <p className="muted">Loading…</p>
            : saved.length === 0 ? <p className="muted">Your estimates appear here after you calculate. Re-opening one on the same day doesn't use a free calculation.</p>
            : (
              <ul className="saved">
                {saved.map((s) => (
                  <li key={s.id}>
                    <Link to={estimateLink(s)}>
                      <span className="car">{titleCase(`${s.vehicle.make} ${s.vehicle.model}`)}</span>
                      <span className="det">{[s.inputs.yom, s.vehicle.engine !== "Not listed" && s.vehicle.engine, s.vehicle.fuel, s.inputs.importType === "local" ? "registered in Kenya" : "direct import"].filter(Boolean).join(" · ")}</span>
                      <span className="tot">{kes(s.total)}</span>
                      <span className="when">{fmtDate(s.created_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>

      <section className="inner acc-plans" id="plans">
        <span className="eyebrow">Passes</span>
        <h2>Need more than 2 a day?</h2>
        <p className="lede">Unlimited calculations for as long as your pass runs. Paid by M-Pesa.</p>
        <PlanCards />
        <p className="hint">M-Pesa checkout on the site is coming. For now, tap a plan to message us on WhatsApp and we'll switch it on for your account.</p>
      </section>
    </main>
  );
}
