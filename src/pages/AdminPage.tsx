import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { kes, num, titleCase } from "../lib/format";
import { ALL_PLANS as PLANS } from "../lib/site";
import { setTrackingOff, trackingOff } from "../lib/track";
import "../styles/admin.css";

interface Traffic {
  totals: { views: number; visitors: number; visits: number; new_visitors: number; views_today: number; visitors_today: number; online: number;
    checkers: number; calc_visitors: number; whatsapp: number; calls: number; wilphil: number; signups: number; pay_started: number; payers: number };
  daily: { day: string; visitors: number; views: number; checkers: number }[];
  pages: { path: string; views: number; visitors: number }[];
  sources: { source: string; visits: number; visitors: number }[];
  devices: { device: string; visitors: number }[];
  systems: { os: string; visitors: number }[];
  places: { city: string; country: string | null; visitors: number }[];
  hours: { hour: number; visitors: number }[];
}

interface Overview {
  days: number;
  totals: { users: number; users_7d: number; users_period: number; checks: number; checks_today: number; checks_period: number;
    guest_checks: number; devices: number; active_passes: number; revenue: number; revenue_period: number };
  daily: { day: string; checks: number; signups: number }[];
  top_cars: { make: string; model: string; checks: number; people: number; avg_total: number }[];
  recent_users: { id: string; email: string; created_at: string; last_sign_in_at: string | null; full_name: string | null; phone: string | null; checks: number; plan: string | null }[];
  recent_checks: { created_at: string; total: number; make: string; model: string; yom: number; email: string | null; phone: string | null }[];
  payments: { created_at: string; plan: string; amount_kes: number | null; mpesa_receipt: string | null; expires_at: string | null; email: string }[];
  /** null until 005_visits.sql has been run in Supabase. */
  traffic: Traffic | null;
}

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }) : "–";
const planName = (id: string | null) => (id ? PLANS.find((p) => p.id === id)?.name ?? id : "Free");

/** Fetches the admin numbers. null token or a 401/403 shows the right message instead. */
function useOverview(token: string | null, days: number) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin?days=${days}`, { headers: { authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (res.ok) { setData(body); setError(null); } else setError({ code: body.error ?? "ERROR", message: body.message ?? "Something went wrong." });
    } catch { setError({ code: "NETWORK", message: "We couldn't reach the server." }); }
  }, [token, days]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, reload: load };
}

export function AdminPage() {
  const { enabled, ready, session } = useAuth();
  const [days, setDays] = useState(30);
  const { data, error, reload } = useOverview(session?.access_token ?? null, days);

  if (!enabled) return <AdminShell><p className="lede">Accounts aren't switched on yet. Add the Supabase settings in Netlify first (see the README).</p></AdminShell>;
  if (!ready) return <AdminShell><p className="lede">Loading…</p></AdminShell>;
  if (!session) return <Navigate to="/login?next=/admin" replace />;
  if (error) return <AdminShell><p className="lede">{error.message}</p>{error.code === "NOT_ADMIN" && <p className="muted">Signed in as {session.user.email}.</p>}</AdminShell>;
  if (!data) return <AdminShell><p className="lede">Loading the numbers…</p></AdminShell>;

  const t = data.totals;
  return (
    <main className="page-admin">
      <div className="inner admin-head">
        <div>
          <span className="eyebrow">Admin</span>
          <h1>How the site is doing</h1>
        </div>
        <div className="seg-days" role="group" aria-label="Period">
          {[7, 30, 90].map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>)}
        </div>
      </div>

      <Visits traffic={data.traffic} days={data.days} />

      <div className="inner section-head"><h2>Accounts, checks and sales</h2></div>
      <div className="inner kpis">
        <Kpi k="Revenue" v={kes(t.revenue_period)} s={`${kes(t.revenue)} all time`} gold />
        <Kpi k="Active passes" v={num(t.active_passes)} s="People with unlimited checks now" />
        <Kpi k="Accounts" v={num(t.users)} s={`+${num(t.users_7d)} this week · +${num(t.users_period)} in ${data.days} days`} />
        <Kpi k="Checks" v={num(t.checks_period)} s={`${num(t.checks_today)} today · ${num(t.checks)} all time`} />
        <Kpi k="Guest checks" v={num(t.guest_checks)} s={`Free checks without an account · ${num(t.devices)} devices seen`} />
        <Kpi k="Sign-up rate" v={t.guest_checks ? `${Math.round((t.users / Math.max(t.guest_checks, 1)) * 100)}%` : "–"} s="Accounts for every 100 guest checks" />
      </div>

      <div className="inner">
        <section className="admin-card">
          <div className="row-head"><h2>Checks and sign-ups per day</h2><span className="legend"><i className="c" /> Checks <i className="s" /> Sign-ups</span></div>
          <Chart days={data.daily.map((d) => ({ day: d.day, bar: d.checks, dot: d.signups }))} labels={["checks", "sign-ups"]} />
        </section>
      </div>

      <div className="inner admin-grid">
        <section className="admin-card">
          <h2>Cars people are checking</h2>
          <p className="muted">Last {data.days} days. These are the cars your buyers want: stock them, or quote them.</p>
          <Table head={["Car", "Checks", "People", "Average duty"]} empty="No checks yet."
            rows={data.top_cars.map((c) => [<b key="c">{titleCase(`${c.make} ${c.model}`)}</b>, num(c.checks), num(c.people), kes(c.avg_total)])} />
        </section>
        <GrantPass token={session.access_token} onDone={reload} />
      </div>

      <div className="inner">
        <section className="admin-card">
          <h2>Accounts</h2>
          <p className="muted">Newest first. Their phone is for M-Pesa and for following up on a car they checked.</p>
          <Table head={["Name", "Email", "Phone", "Joined", "Last sign-in", "Checks", "Pass"]} empty="No accounts yet."
            rows={data.recent_users.map((u) => [u.full_name || "–", u.email, u.phone ? <a key="p" href={`https://wa.me/${u.phone}`} target="_blank" rel="noopener">+{u.phone}</a> : "–",
              when(u.created_at), when(u.last_sign_in_at), num(u.checks), planName(u.plan)])} />
        </section>
      </div>

      <div className="inner admin-grid">
        <section className="admin-card">
          <h2>Latest checks</h2>
          <Table head={["Car", "Year", "Duty", "Who", "When"]} empty="No checks yet."
            rows={data.recent_checks.map((c) => [titleCase(`${c.make} ${c.model}`), c.yom, kes(c.total), c.email ?? "Guest", when(c.created_at)])} />
        </section>
        <section className="admin-card">
          <h2>Payments</h2>
          <Table head={["Account", "Pass", "KES", "M-Pesa code", "Ends"]} empty="No passes sold yet."
            rows={data.payments.map((p) => [p.email, planName(p.plan), p.amount_kes == null ? "–" : num(p.amount_kes), p.mpesa_receipt ?? "–", p.expires_at ? when(p.expires_at) : "Never"])} />
        </section>
      </div>
    </main>
  );
}

function AdminShell({ children }: { children: React.ReactNode }) {
  return <main className="page-admin"><div className="inner admin-empty"><span className="eyebrow">Admin</span><h1>Admin dashboard</h1>{children}<Link to="/dashboard">Back to your dashboard</Link></div></main>;
}

function Kpi({ k, v, s, gold = false }: { k: string; v: string; s: string; gold?: boolean }) {
  return <div className={`kpi${gold ? " gold" : ""}`}><span className="k">{k}</span><b>{v}</b><span className="s">{s}</span></div>;
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  return (
    <div className="tbl-scroll">
      <table className="tbl">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 ? <tr><td colSpan={head.length} className="muted">{empty}</td></tr>
            : rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** Bars per day, with a dot for a second number (sign-ups, or people who checked a car). */
function Chart({ days, labels }: { days: { day: string; bar: number; dot: number }[]; labels: [string, string] }) {
  const max = useMemo(() => Math.max(1, ...days.map((d) => Math.max(d.bar, d.dot))), [days]);
  return (
    <div className="chart" role="img" aria-label={`${labels[0]} per day, highest ${max}`}>
      {days.map((d) => (
        <div className="col" key={d.day} title={`${d.day}: ${d.bar} ${labels[0]}, ${d.dot} ${labels[1]}`}>
          <span className="bar" style={{ height: `${(d.bar / max) * 100}%` }} />
          {d.dot > 0 && <span className="pt" style={{ bottom: `${(d.dot / max) * 100}%` }} />}
        </div>
      ))}
      <div className="axis"><span>{days[0]?.day.slice(5)}</span><span>max {max}</span><span>{days[days.length - 1]?.day.slice(5)}</span></div>
    </div>
  );
}

const share = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : "–");
const DEVICE_NAMES: Record<string, string> = { mobile: "Phones", tablet: "Tablets", desktop: "Computers" };
const PAGE_NAMES: Record<string, string> = { "/": "Home", "/calculator": "Calculator", "/signup": "Create account", "/login": "Sign in",
  "/dashboard": "Customer dashboard", "/forgot-password": "Forgot password", "/reset-password": "New password" };
const hourName = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

/** A ranked list with a gold bar behind each row, for sources, places and pages. */
function Bars({ rows, empty }: { rows: { label: React.ReactNode; value: number; note?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <p className="muted">{empty}</p>;
  return (
    <ul className="hbars">
      {rows.map((r, i) => (
        <li key={i}>
          <span className="fill" style={{ width: `${(r.value / max) * 100}%` }} />
          <span className="lbl">{r.label}</span>
          <span className="val">{num(r.value)}{r.note && <small> {r.note}</small>}</span>
        </li>
      ))}
    </ul>
  );
}

/** The "Website visits" part of the page: who came, from where, and how many went on to check a car. */
function Visits({ traffic, days }: { traffic: Traffic | null; days: number }) {
  const [off, setOff] = useState(trackingOff);
  const toggle = () => { setTrackingOff(!off); setOff(!off); };
  const head = (
    <div className="inner section-head">
      <h2>Website visits</h2>
      <label className="self-toggle"><input type="checkbox" checked={!off} onChange={toggle} /> Count my visits on this browser</label>
    </div>
  );
  if (!traffic) {
    return (<>{head}<div className="inner"><section className="admin-card">
      <h2>Switch on the visit counter</h2>
      <p className="muted">Run <b>supabase/migrations/005_visits.sql</b> in Supabase (SQL Editor &gt; New query &gt; paste &gt; Run). Visits start counting from that moment; there is nothing to set in Netlify.</p>
    </section></div></>);
  }
  const t = traffic.totals;
  const funnel = [
    { label: "Visited the site", value: t.visitors },
    { label: "Opened the calculator", value: t.calc_visitors },
    { label: "Checked a car", value: t.checkers },
    { label: "Created an account", value: t.signups },
    { label: "Started an M-Pesa payment", value: t.pay_started },
    { label: "Paid for a pass", value: t.payers },
  ];
  const deviceTotal = traffic.devices.reduce((a, d) => a + d.visitors, 0);
  const busiest = traffic.hours.reduce((a, h) => (h.visitors > a.visitors ? h : a), { hour: 0, visitors: 0 });
  const hourMax = Math.max(1, busiest.visitors);
  return (
    <>
      {head}
      <div className="inner kpis">
        <Kpi k="Visitors" v={num(t.visitors)} s={`${num(t.visitors_today)} today · ${num(t.new_visitors)} new in ${days} days`} gold />
        <Kpi k="Page views" v={num(t.views)} s={`${num(t.visits)} visits · ${t.visits ? (t.views / t.visits).toFixed(1) : "–"} pages a visit`} />
        <Kpi k="Checked a car" v={num(t.checkers)} s="People who ran the calculator" />
        <Kpi k="Visit to check" v={share(t.checkers, t.visitors)} s="Visitors who went on to check a car" />
        <Kpi k="WhatsApp taps" v={num(t.whatsapp)} s={`${num(t.calls)} calls or emails · ${num(t.wilphil)} to Wilphil's site`} />
        <Kpi k="On the site now" v={num(t.online)} s="Last 5 minutes" />
      </div>

      <div className="inner">
        <section className="admin-card">
          <div className="row-head"><h2>Visitors per day</h2><span className="legend"><i className="c" /> Visitors <i className="s" /> Checked a car</span></div>
          <Chart days={traffic.daily.map((d) => ({ day: d.day, bar: d.visitors, dot: d.checkers }))} labels={["visitors", "checked a car"]} />
        </section>
      </div>

      <div className="inner admin-grid">
        <section className="admin-card">
          <h2>From visit to sale</h2>
          <p className="muted">Last {days} days. Each step as a share of everyone who visited.</p>
          <Bars empty="No visits yet." rows={t.visitors ? funnel.map((f) => ({ label: f.label, value: f.value, note: share(f.value, t.visitors) })) : []} />
        </section>
        <section className="admin-card">
          <h2>Where visitors come from</h2>
          <p className="muted">The site or app that sent each visit. Tag your own links, e.g. <code>?utm_source=facebook</code>, to see your posts here.</p>
          <Bars empty="No visits yet." rows={traffic.sources.map((r) => ({ label: r.source, value: r.visits, note: "visits" }))} />
        </section>
      </div>

      <div className="inner admin-grid three">
        <section className="admin-card">
          <h2>Where they are</h2>
          <Bars empty="No visits yet." rows={traffic.places.map((p) => ({ label: p.country && p.country !== "KE" ? `${p.city}, ${p.country}` : p.city, value: p.visitors }))} />
        </section>
        <section className="admin-card">
          <h2>Phone or computer</h2>
          <Bars empty="No visits yet." rows={traffic.devices.map((d) => ({ label: DEVICE_NAMES[d.device] ?? d.device, value: d.visitors, note: share(d.visitors, deviceTotal) }))} />
          <p className="muted">{traffic.systems.map((o) => `${o.os} ${num(o.visitors)}`).join(" · ") || "–"}</p>
        </section>
        <section className="admin-card">
          <h2>Pages they open</h2>
          <Bars empty="No visits yet." rows={traffic.pages.map((p) => ({ label: PAGE_NAMES[p.path] ?? p.path, value: p.views, note: "views" }))} />
        </section>
      </div>

      <div className="inner">
        <section className="admin-card">
          <div className="row-head"><h2>Busiest hours</h2><span className="muted">{busiest.visitors ? `Most visitors around ${hourName(busiest.hour)}, Nairobi time. A good time to post.` : "Nairobi time"}</span></div>
          <div className="hours" role="img" aria-label="Visitors by hour of day">
            {traffic.hours.map((h) => (
              <div key={h.hour} className="hr" title={`${hourName(h.hour)}: ${h.visitors} visitors`}>
                <span style={{ height: `${(h.visitors / hourMax) * 100}%` }} />
                <small>{h.hour % 3 === 0 ? hourName(h.hour) : ""}</small>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function GrantPass({ token, onDone }: { token: string; onDone: () => void }) {
  const [form, setForm] = useState({ email: "", plan: PLANS.find((p) => p.popular)?.id ?? PLANS[0].id, amount: "", receipt: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = PLANS.find((p) => p.id === form.plan)!;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(form) });
      const b = await res.json().catch(() => ({}));
      if (res.ok) {
        setMsg({ ok: true, text: `${plan.name} is on for ${form.email}${b.expiresAt ? ` until ${when(b.expiresAt)}` : ""}.` });
        setForm({ ...form, email: "", amount: "", receipt: "" }); onDone();
      } else setMsg({ ok: false, text: b.message ?? "That didn't work." });
    } catch { setMsg({ ok: false, text: "We couldn't reach the server." }); }
    setBusy(false);
  };
  return (
    <section className="admin-card">
      <h2>Switch on a pass</h2>
      <p className="muted">Paid you by M-Pesa? Enter their account email and the M-Pesa code. A new pass starts when their current one ends.</p>
      <form className="grant" onSubmit={submit}>
        <label>Account email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Pass
          <select value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
            {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name}: KES {p.price.toLocaleString("en-KE")}, {p.period}</option>)}
          </select>
        </label>
        <div className="pair">
          <label>Amount paid (KES)<input inputMode="numeric" placeholder={String(plan.price)} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
          <label>M-Pesa code<input placeholder="e.g. SKL4XY12AB" value={form.receipt} onChange={(e) => setForm({ ...form, receipt: e.target.value.toUpperCase() })} /></label>
        </div>
        {msg && <p className={msg.ok ? "ok-msg" : "form-error"} role="status">{msg.text}</p>}
        <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Switch on pass"}</button>
      </form>
    </section>
  );
}
