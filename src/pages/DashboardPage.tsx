import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { firstName, useAuth } from "../lib/auth";
import { kes, titleCase } from "../lib/format";
import { FREE_DAILY_LIMIT, nextReset } from "../lib/quota";
import { PLANS, whatsappLink } from "../lib/site";
import { UsageBadge, fmtDate, planName } from "../components/UsageBadge";
import { PlanCards, planById, useBuy } from "../components/PlanCards";
import { ServiceCards } from "../components/ServiceCards";
import type { CalcInput } from "../lib/api";
import "../styles/auth.css";

interface Saved {
  id: number; created_at: string; total: number; inputs: CalcInput;
  vehicle: { make: string; model: string; engine: string; fuel: string; code: string; type: string; body?: string };
}

/** The calculator link that re-opens a saved estimate. Opening it again the same day is free. */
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

const carName = (s: Saved) => titleCase(`${s.vehicle.make} ${s.vehicle.model}`);
const details = (s: Saved) => [s.inputs.yom, s.vehicle.engine !== "Not listed" && s.vehicle.engine, s.vehicle.fuel, s.vehicle.code].filter(Boolean).join(" · ");
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

/** One row per vehicle and year: the latest estimate for it and how often it was checked. */
export function garage(saved: Saved[]) {
  const map = new Map<string, { latest: Saved; count: number }>();
  for (const s of saved) {
    const k = [s.vehicle.make, s.vehicle.model, s.vehicle.engine, s.vehicle.fuel, s.vehicle.code, s.inputs.yom, s.inputs.importType].join("|");
    const g = map.get(k);
    if (!g) map.set(k, { latest: s, count: 1 }); else g.count++;
  }
  return [...map.values()];
}

function downloadCsv(rows: Saved[]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["Date", "Make", "Model", "Engine", "Fuel", "Model code", "Year", "Import type", "KRA taxes (KES)"].map(esc).join(",")];
  for (const s of rows) lines.push([shortDate(s.created_at), s.vehicle.make, s.vehicle.model, s.vehicle.engine, s.vehicle.fuel, s.vehicle.code, s.inputs.yom,
    s.inputs.importType === "local" ? "Registered in Kenya" : "Direct import", s.total].map(esc).join(","));
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "wilphil-duty-estimates.csv" });
  document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export function DashboardPage() {
  const { enabled, ready, session, profile, usage, refresh, signOut } = useAuth();
  const [saved, setSaved] = useState<Saved[] | null>(null);
  const [q, setQ] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  // Just paid for a pass (?pass=on): say so at the top, then tidy the address
  const [params, setParams] = useSearchParams();
  const [justPaid] = useState(params.get("pass") === "on");
  useEffect(() => {
    if (params.get("pass") !== "on") return;
    const next = new URLSearchParams(params); next.delete("pass");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!session) return;
    fetch("/api/admin?days=1", { headers: { authorization: `Bearer ${session.access_token}` } }).then((r) => setIsAdmin(r.ok)).catch(() => undefined);
  }, [session?.access_token]);

  useEffect(() => {
    if (!session || !supabase) return;
    void refresh().then(() =>
      supabase!.from("calculations").select("id, created_at, total, inputs, vehicle").order("created_at", { ascending: false }).limit(200)
        .then(({ data }) => setSaved((data as Saved[] | null) ?? [])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  const cars = useMemo(() => garage(saved ?? []), [saved]);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (saved ?? []).filter((s) => !t || `${s.vehicle.make} ${s.vehicle.model} ${s.vehicle.code} ${s.inputs.yom}`.toLowerCase().includes(t));
  }, [saved, q]);

  if (!enabled) return <Navigate to="/calculator" replace />;
  if (!ready) return <main className="page-account inner"><p className="lede">Loading your dashboard…</p></main>;
  if (!session) return <Navigate to="/login?next=/dashboard" replace />;

  const unlimited = usage?.remaining === null;
  const last = saved?.[0];

  return (
    <main className="page-account">
      <div className="inner acc-head">
        <div>
          <span className="eyebrow">Dashboard</span>
          <h1>Karibu, {firstName(profile, session.user.email)}.</h1>
          <div className="acc-meta">
            <span>{session.user.email}</span>
            {profile?.phone && <span>+{profile.phone}</span>}
            <button className="linklike" onClick={() => void signOut()}>Sign out</button>
          </div>
        </div>
        <div className="cta-row">
          {isAdmin && <Link className="btn ghost big" to="/admin">Admin</Link>}
          <Link className="btn big" to="/calculator">New calculation <span className="arrow">→</span></Link>
        </div>
      </div>

      {justPaid && (
        <div className="inner">
          <div className="paid-banner" role="status">
            <p><b>Payment received. Your {usage?.plan ? planName(usage.plan) : "pass"} is on.</b>{" "}
              {usage?.remaining === null ? (usage.planExpiresAt ? `Unlimited calculations until ${fmtDate(usage.planExpiresAt)}.` : "Unlimited calculations, no end date.") : "Unlimited calculations from now."}</p>
            <Link className="btn" to="/calculator">Start calculating <span className="arrow">→</span></Link>
          </div>
        </div>
      )}

      <div className="inner tiles">
        <div className="tile">
          <span className="k">{unlimited ? "Your pass" : "Free checks today"}</span>
          <b>{unlimited ? planName(usage!.plan) : `${usage?.remaining ?? FREE_DAILY_LIMIT} of ${usage?.limit ?? FREE_DAILY_LIMIT}`}</b>
          <span className="s">{unlimited ? (usage?.planExpiresAt ? `Unlimited until ${fmtDate(usage.planExpiresAt)}` : "Unlimited, no end date") : `Resets ${fmtDate(nextReset().toISOString())}`}</span>
        </div>
        <div className="tile"><span className="k">Estimates saved</span><b>{saved ? saved.length : "–"}</b><span className="s">Re-opening one today is free</span></div>
        <div className="tile"><span className="k">Cars checked</span><b>{saved ? cars.length : "–"}</b><span className="s">Grouped by model and year</span></div>
        <div className="tile"><span className="k">Last estimate</span><b className="mono">{last ? kes(last.total) : "–"}</b><span className="s">{last ? `${carName(last)}, ${shortDate(last.created_at)}` : "Nothing yet"}</span></div>
      </div>

      <div className="inner acc-grid">
        <div className="acc-main">
          <section className="acc-card wide" aria-labelledby="carsTitle">
            <div className="row-head"><h2 id="carsTitle">Your cars</h2>{!unlimited && <UsageBadge />}</div>
            {saved === null ? <p className="muted">Loading…</p>
              : cars.length === 0 ? <Empty />
              : (
                <div className="garage">
                  {cars.slice(0, 9).map(({ latest: s, count }) => (
                    <article className="car-card" key={s.id}>
                      <span className="type">{s.inputs.importType === "local" ? "Registered in Kenya" : "Direct import"}</span>
                      <h3>{carName(s)}</h3>
                      <span className="det">{details(s)}</span>
                      <span className="tot">{kes(s.total)}</span>
                      <span className="when">{count > 1 ? `Checked ${count} times · ` : ""}{shortDate(s.created_at)}</span>
                      <div className="acts">
                        <Link className="btn ghost" to={estimateLink(s)}>Open estimate</Link>
                        <a className="btn ghost" target="_blank" rel="noopener"
                          href={whatsappLink(`Hi Wilphil, I'm looking at a ${s.inputs.yom} ${carName(s)} (${details(s)}). Your calculator shows ${kes(s.total)} in KRA taxes. Can you quote the port charges, clearing and full landed cost?`)}>
                          Get a full quote
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
          </section>

          {saved && saved.length > 0 && (
            <section className="acc-card wide" aria-labelledby="histTitle">
              <div className="row-head">
                <h2 id="histTitle">History</h2>
                <div className="hist-tools">
                  <input type="search" placeholder="Search make, model or year" aria-label="Search estimates" value={q} onChange={(e) => setQ(e.target.value)} />
                  <button className="btn ghost" type="button" onClick={() => downloadCsv(filtered)}>Download CSV</button>
                </div>
              </div>
              <div className="hist-scroll">
                <table className="hist">
                  <thead><tr><th>Car</th><th>Year</th><th>Import</th><th className="r">KRA taxes</th><th>Date</th><th /></tr></thead>
                  <tbody>
                    {filtered.map((s) => (
                      <tr key={s.id}>
                        <td><b>{carName(s)}</b><span>{[s.vehicle.engine !== "Not listed" && s.vehicle.engine, s.vehicle.fuel, s.vehicle.code].filter(Boolean).join(" · ")}</span></td>
                        <td className="mono">{s.inputs.yom}</td>
                        <td>{s.inputs.importType === "local" ? "In Kenya" : "Direct"}</td>
                        <td className="r mono gold">{kes(s.total)}</td>
                        <td className="mono">{shortDate(s.created_at)}</td>
                        <td><Link to={estimateLink(s)}>Open</Link></td>
                      </tr>
                    ))}
                    {filtered.length === 0 && <tr><td colSpan={6} className="muted">No estimates match “{q}”.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <aside className="acc-side">
          <section className="acc-card" aria-labelledby="helpTitle">
            <h2 id="helpTitle">After the duty</h2>
            <p className="muted">Port charges, clearing, or the car itself. The Wilphil team replies on WhatsApp.</p>
            <ServiceCards compact car={last ? `a ${last.inputs.yom} ${carName(last)}` : undefined} />
          </section>
          {!unlimited && (
            <section className="acc-card upsell">
              <h2>Checking many cars?</h2>
              <p className="muted">A pass removes the daily limit. From KES {Math.min(...PLANS.map((p) => p.price))} by M-Pesa.</p>
              <a className="btn" href="#plans">See passes</a>
            </section>
          )}
        </aside>
      </div>

      <section className="inner acc-plans" id="plans">
        <span className="eyebrow">Passes</span>
        <h2>{unlimited ? "Your pass and others" : `Need more than ${FREE_DAILY_LIMIT} a day?`}</h2>
        <p className="lede">Unlimited calculations for as long as your pass runs. Paid by M-Pesa.</p>
        <PlanCards />
        <BuyFromLink />
      </section>
    </main>
  );
}

function Empty() {
  return (
    <div className="empty-state">
      <p>Your cars appear here after you calculate. Every estimate is saved, and re-opening one on the same day doesn't use a free check.</p>
      <Link className="btn" to="/calculator">Check your first car <span className="arrow">→</span></Link>
    </div>
  );
}

/** Coming back from sign-up (or a link) with ?buy=month: open the M-Pesa box for that pass straight away. */
function BuyFromLink() {
  const [params, setParams] = useSearchParams();
  const { session } = useAuth();
  const { buy, modal } = useBuy();
  const plan = planById(params.get("buy"));
  useEffect(() => {
    if (!plan || !session) return;
    buy(plan);
    const next = new URLSearchParams(params); next.delete("buy");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.id, session]);
  return modal;
}
