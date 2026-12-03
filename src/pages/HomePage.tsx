import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEP_DIRECT } from "../lib/engine";
import sample from "../data/sample.json";
import { useAuth } from "../lib/auth";
import { FREE_DAILY_LIMIT, GUEST_FREE_CHECKS } from "../lib/quota";
import { useData, uniq } from "../lib/data";
import { kes, num, titleCase } from "../lib/format";
import { PLANS, SITE, whatsappLink } from "../lib/site";
import { ShieldMark } from "../components/ShieldMark";
import { ServiceCards } from "../components/ServiceCards";
import { LifetimeLine, useBuy } from "../components/PlanCards";
import "../styles/home.css";

const THIS_YEAR = new Date().getFullYear();

export function HomePage() {
  const data = useData();
  return (
    <main className="page-home">
      <Hero data={data} />
      <Stats data={data} />
      <Flow />
      <Features />
      <Plans />
      <Services />
      <Taxes />
      <Faq />
      <FinalCta />
    </main>
  );
}

type Data = ReturnType<typeof useData>;

function Hero({ data }: { data: Data }) {
  const { enabled, session } = useAuth();
  return (
    <section className="hero" aria-labelledby="heroTitle">
      <div className="inner">
        <div className="hero-copy">
          <span className="pill"><b>New</b> KRA's 2026 review values are in</span>
          <h1 id="heroTitle">Check the import duty on any car. <em>Free.</em></h1>
          <p className="lede">Pick the make, model and year. We use KRA's own price list and valuation rules to show every shilling of import duty, excise, VAT, RDL and IDF{enabled ? ". Your first check needs no account." : "."}</p>
          <QuickEstimate data={data} />
          <div className="hero-alt">
            {enabled && !session
              ? <>Want more than one? <Link to="/signup">Create a free account</Link> for {FREE_DAILY_LIMIT} free checks a day.</>
              : enabled && session ? <>Signed in. <Link to="/dashboard">Open your dashboard</Link></> : <>No sign-up, no hidden line items.</>}
          </div>
          <div className="trust"><span>KRA's official CRSP list</span><span>All 5 taxes, line by line</span><span>Updated for 2026 rules</span></div>
        </div>
        <SampleEstimate />
      </div>
    </section>
  );
}

function QuickEstimate({ data }: { data: Data }) {
  const navigate = useNavigate();
  const cars = useMemo(() => data?.rows.filter((r) => r.type === "car") ?? [], [data]);
  const makes = useMemo(() => uniq(cars.map((r) => r.make)).sort(), [cars]);
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState(String(THIS_YEAR - 7));
  const models = useMemo(() => uniq(cars.filter((r) => r.make === make).map((r) => r.model)).sort(), [cars, make]);
  const years = Array.from({ length: 9 }, (_, i) => String(THIS_YEAR - i));

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    if (!make) { navigate("/calculator"); return; }
    const p = new URLSearchParams({ make, yom: year });
    if (model) p.set("model", model);
    navigate(`/calculator?${p}`);
  };

  return (
    <form className="quick" onSubmit={go} autoComplete="off">
      <div className="fields">
        <label htmlFor="qMake">Make
          <select id="qMake" value={make} disabled={!data} onChange={(e) => { setMake(e.target.value); setModel(""); }}>
            <option value="">{data ? "Choose make" : "Loading…"}</option>
            {makes.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label htmlFor="qModel" className="wide">Model
          <select id="qModel" value={model} disabled={!make} onChange={(e) => setModel(e.target.value)}>
            <option value="">{make ? `Choose model (${models.length})` : "Choose make first"}</option>
            {models.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label htmlFor="qYear">Year
          <select id="qYear" value={year} onChange={(e) => setYear(e.target.value)}>
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
      </div>
      <div className="go">
        <button className="btn big" type="submit">Check for free <span className="arrow">→</span></button>
        <span className="hint">Engine, fuel and variant on the next step.</span>
      </div>
    </form>
  );
}

function SampleEstimate() {
  const x = sample;
  const rows: [string, number, boolean?][] = [
    [`Customs value · ${Math.round(x.depreciation * 100)}% depreciation`, x.customsValue, true],
    [`Import duty · ${Math.round(x.importDutyRate * 100)}%`, x.importDuty],
    [`Excise duty · ${Math.round(x.exciseRate * 100)}%`, x.excise],
    ["VAT · 16%", x.vat],
    ["RDL 2% + IDF 2.5%", x.levies],
  ];
  const link = `/calculator?${new URLSearchParams({ make: x.make, model: x.model, engine: x.engine, fuel: x.fuel, code: x.code, yom: String(x.yom) })}`;
  return (
    <aside className="sample" aria-label="Sample estimate">
      <div className="top">
        <div>
          <span className="eyebrow">Sample estimate · direct import</span>
          <h3>{titleCase(`${x.make} ${x.model}`)}</h3>
          <div className="chips">{[x.engine, x.fuel, x.code, `Made ${x.yom}`].filter(Boolean).map((t) => <span className="chip" key={t}>{t}</span>)}</div>
        </div>
        <ShieldMark />
      </div>
      <table><tbody>
        {rows.map(([k, v, sub]) => <tr key={k} className={sub ? "sub" : ""}><td>{k}</td><td>{kes(v)}</td></tr>)}
      </tbody></table>
      <div className="sum"><span className="label">Total payable to KRA</span><span className="amt">{kes(x.total)}</span></div>
      <div className="cap">Imported in {x.importYear}, from KRA's CRSP list. <Link to={link}>Try your own car →</Link></div>
    </aside>
  );
}

function Stats({ data }: { data: Data }) {
  const s = useMemo(() => {
    if (!data) return null;
    const cars = data.rows.filter((r) => r.type === "car");
    return { cars: cars.length, makes: new Set(cars.map((r) => r.make)).size, review: data.rows.filter((r) => r.reviewYears.length).length };
  }, [data]);
  return (
    <div className="inner">
      <div className="stats" aria-label="What the calculator covers">
        <div><b>{s ? num(s.cars) : "5,538"}</b><span>cars, vans and trucks on KRA's list</span></div>
        <div><b>{s ? s.makes : "67"}</b><span>makes, plus motorcycles and tractors</span></div>
        <div><b>{s ? s.review : "268"}</b><span>vehicles revalued in KRA's 2026 review</span></div>
        <div><b>5</b><span>taxes shown, each with its formula</span></div>
      </div>
    </div>
  );
}

function Flow() {
  const { enabled } = useAuth();
  const popular = PLANS.find((p) => p.popular) ?? PLANS[0];
  const steps: [string, string, string, React.ReactNode][] = enabled ? [
    ["Free · no account", "Check a car for free", `Choose the car and see the full KRA breakdown. Your first ${GUEST_FREE_CHECKS === 1 ? "check" : `${GUEST_FREE_CHECKS} checks`} on this phone or computer need no account, no email, no M-Pesa.`,
      <Link key="a" className="btn" to="/calculator">Check for free <span className="arrow">→</span></Link>],
    ["Free · with an account", "Create your free account", `Name, email and phone. You get ${FREE_DAILY_LIMIT} free checks every day, and every estimate is saved to your own dashboard to compare and share.`,
      <Link key="b" className="btn ghost" to="/signup">Create free account</Link>],
    ["From KES " + Math.min(...PLANS.map((p) => p.price)), "Go unlimited when you need it", `Comparing a whole auction list? A pass removes the daily limit. ${PLANS.map((p) => `${p.name} KES ${p.price.toLocaleString("en-KE")}`).join(", ")}.`,
      <a key="c" className="btn ghost" href="#plans">See the {popular.name} pass</a>],
  ] : [
    ["The car", "Find the car on KRA's list", "Choose make, model, engine, fuel and variant. Match the model code on the auction sheet or export certificate, such as DBA-ASU60W.", null],
    ["Its age", "Add its age", "Year of manufacture and the month you expect it to land in Mombasa. Age sets the depreciation band.", null],
    ["The taxes", "See every tax", "Customs value, import duty, excise, VAT, RDL and IDF, each with its rate. Share the link or send it to us for a full quote.", null],
  ];
  return (
    <section id="how" aria-labelledby="howTitle">
      <div className="inner">
        <div className="sec-head center">
          <span className="eyebrow">How it works</span>
          <h2 id="howTitle">Free to start. <em>Three steps</em> to an honest number.</h2>
          <p>KRA doesn't tax the price you paid at auction. It taxes its own retail price for that model, less depreciation for age. That is why the exact model and year matter.</p>
        </div>
        <ol className="flow">
          {steps.map(([tag, h, p, cta], i) => (
            <li key={h}>
              <span className="num-badge">{i + 1}</span>
              <span className="tag-line">{tag}</span>
              <h3>{h}</h3>
              <p>{p}</p>
              {cta}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Features() {
  const items: [string, string][] = [
    ["Every vehicle on KRA's list", "Cars, vans, trucks, motorcycles and tractors from the CRSP list of July 2025, with KRA's 2026 review values."],
    ["All five taxes, shown", "Import duty, excise, VAT, RDL and IDF, each with its rate and the figure it was worked from."],
    ["Your own dashboard", "Every car you check is saved. Re-open it, compare duties side by side, or download the list."],
    ["Share or print", "Each estimate has its own link. Send it to your bank, your buyer or your agent, or save it as a PDF."],
    ["The 8-year rule, checked", "We warn you when a car is too old to import directly, and use the right table for cars already in Kenya."],
    ["A real importer behind it", "Questions about port charges, clearance or a specific car go straight to the Wilphil team on WhatsApp."],
  ];
  return (
    <section className="band" aria-labelledby="featTitle">
      <div className="inner">
        <div className="sec-head">
          <span className="eyebrow">Why this calculator</span>
          <h2 id="featTitle">Built by importers, for people buying their next car.</h2>
        </div>
        <div className="features">
          {items.map(([h, p]) => <div className="feature" key={h}><span className="dot" aria-hidden="true" /><h3>{h}</h3><p>{p}</p></div>)}
        </div>
        <DashboardPreview />
      </div>
    </section>
  );
}

/** A picture of the dashboard, with example cars, to show what an account gives you. */
function DashboardPreview() {
  const { enabled } = useAuth();
  if (!enabled) return null;
  const cars: [string, string, number][] = [
    ["Toyota Harrier Progress", "2019 · 1996cc · Petrol", 1019062],
    ["Mazda CX-5", "2020 · 2188cc · Diesel", 1489210],
    ["Subaru Forester", "2019 · 1995cc · Petrol", 983400],
  ];
  return (
    <div className="dash-preview">
      <div className="copy">
        <span className="eyebrow">Your dashboard</span>
        <h3>Every car you check, in one place.</h3>
        <p>Compare the duty on the cars you're choosing between, re-open any estimate, and send one to us for a full landed-cost quote.</p>
        <Link className="btn" to="/signup">Create free account <span className="arrow">→</span></Link>
      </div>
      <div className="mock" aria-label="Example dashboard">
        <div className="mock-head"><span>Your cars</span><span className="mono">Example</span></div>
        {cars.map(([n, d, t]) => (
          <div className="mock-row" key={n}><div><b>{n}</b><span>{d}</span></div><span className="mono">{kes(t)}</span></div>
        ))}
        <div className="mock-foot"><span className="usage"><span className="dots" aria-hidden="true"><i /><i className="used" /></span>1 free check left today</span></div>
      </div>
    </div>
  );
}

function Taxes() {
  const taxes = [
    ["Import duty", "35%", "On the customs value. 25% for fully electric vehicles and motorcycles. Prime movers at 35% from 30 June 2026."],
    ["Excise duty", "20 · 25 · 35%", "On customs value plus import duty: 20% up to 1500cc, 25% above 1500cc, 35% above 3000cc petrol or 2500cc diesel. Classic cars pay 50% under the Finance Act 2026."],
    ["VAT", "16%", "On customs value plus import duty plus excise."],
    ["Railway Development Levy", "2%", "On the customs value. Direct imports only."],
    ["Import Declaration Fee", "2.5%", "On the customs value. Direct imports only."],
  ];
  const bars: [string, number | null][] = [...DEP_DIRECT.map(([m, r]) => [m === 12 ? "≤ 1 yr" : `${m / 12} yrs`, r] as [string, number]), ["over 8", null]];
  return (
    <section id="taxes" aria-labelledby="taxTitle">
      <div className="inner">
        <div className="sec-head">
          <span className="eyebrow">What KRA charges</span>
          <h2 id="taxTitle">Five taxes, worked from one customs value.</h2>
          <p>KRA starts from the CRSP, removes its 25% margin and the taxes built into the price, applies depreciation, and then charges each tax on the result.</p>
        </div>
        <div className="chain">
          <div className="taxes">
            {taxes.map(([h, r, p]) => <div className="tax" key={h}><h3>{h}</h3><span className="rate">{r}</span><p>{p}</p></div>)}
          </div>
          <div className="dep">
            <span className="eyebrow">Depreciation · direct imports</span>
            <h3>Older cars pay less, up to the 8-year limit.</h3>
            <div className="bars" role="img" aria-label="Depreciation by age: up to 1 year 0%, 2 years 20%, 3 years 30%, 4 years 40%, 5 years 50%, 6 years 55%, 7 years 60%, 8 years 65%. Over 8 years cannot be imported directly.">
              {bars.map(([l, r]) => (
                <div className={`bar${r == null ? " limit" : ""}`} key={l}>
                  <span>{l}</span>
                  <span className="track"><span className="fill" style={{ width: `${r == null ? 100 : (r / 0.65) * 100}%` }} /></span>
                  <span className="v">{r == null ? "banned" : Math.round(r * 100) + "%"}</span>
                </div>
              ))}
            </div>
            <div className="formula">Customs value = CRSP ÷ 1.25 × (1 − depreciation) ÷ (1 + duty) ÷ (1 + excise) ÷ 1.16</div>
            <p>Vehicles already registered in Kenya follow a separate table, from 20% at one year to 95% after 15 years.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Plans() {
  const { enabled, session } = useAuth();
  const { button, modal, mpesa } = useBuy();
  return (
    <section id="plans" aria-labelledby="plansTitle">
      <div className="inner">
        <div className="sec-head center">
          <span className="eyebrow">Plans</span>
          <h2 id="plansTitle">Start free. Go unlimited from <em>KES 200</em>.</h2>
          <p>A wrong guess on duty can cost you hundreds of thousands. For less than a tank of fuel, check every car on your shortlist, as often as you like. Paid by M-Pesa.</p>
        </div>
        <div className="price-grid">
          <div className="plan">
            <h3>Free</h3>
            <div className="price">KES 0</div>
            <ul>
              {enabled && <li>{GUEST_FREE_CHECKS} check without an account</li>}
              <li>{enabled ? `${FREE_DAILY_LIMIT} checks a day with a free account` : "Every vehicle on KRA's list"}</li>
              <li>All 5 KRA taxes with formulas</li>
              {enabled && <li>Estimates saved to your dashboard</li>}
            </ul>
            <Link className="btn ghost" to={enabled && !session ? "/signup" : "/calculator"}>{enabled && !session ? "Create free account" : "Check for free"}</Link>
          </div>
          {PLANS.map((p) => (
            <div className={`plan${p.popular ? " featured" : ""}${p.badge === "Best value" ? " value" : ""}`} key={p.id}>
              {p.badge && <span className="flag">{p.badge}</span>}
              <h3>{p.name}</h3>
              <div className="price"><small>KES</small>{p.price.toLocaleString("en-KE")}<span className="per">/ {p.period}</span></div>
              {p.save && <p className="save">{p.save}</p>}
              <p className="pitch">{p.pitch}</p>
              <ul><li>Every car on KRA's list, no daily limit</li><li>Best for: {p.bestFor}</li><li>{mpesa ? "M-Pesa prompt on your phone, on instantly" : "Pay by M-Pesa, on in minutes"}</li></ul>
              {button(p, `btn${p.popular ? "" : " ghost"}`, `Get ${p.name}`)}
            </div>
          ))}
        </div>
        <LifetimeLine />
        {modal}
        <p className="plans-note">Coming soon: a full landed-cost report ({SITE.reportPrice}) with freight, port, clearing, KEBS and registration. <a href={whatsappLink("Hi Wilphil, please let me know when the landed-cost report is available.")} target="_blank" rel="noopener">Tell me when it's ready</a></p>
      </div>
    </section>
  );
}

function Services() {
  return (
    <section id="services" className="band" aria-labelledby="servTitle">
      <div className="inner">
        <div className="services-head">
          <div className="sec-head">
            <span className="eyebrow">{SITE.brand} · Nairobi · since 2019</span>
            <h2 id="servTitle">Got the duty? <em>We'll handle the rest.</em></h2>
            <p>The calculator covers KRA's taxes. Port charges, clearing and the car itself are where most surprises come from, and that's our day job.</p>
          </div>
          <ShieldMark className="services-mark" />
        </div>
        <ServiceCards />
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="final-cta" aria-labelledby="finalTitle">
      <div className="inner">
        <h2 id="finalTitle">Know the duty <em>before</em> you buy the car.</h2>
        <p className="lede">It takes a minute, and the first check is on us.</p>
        <div className="cta-row"><Link className="btn big" to="/calculator">Check for free <span className="arrow">→</span></Link></div>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["Is it really free?", `Yes. Your first check on a phone or computer needs no account. After that, a free account gives you ${FREE_DAILY_LIMIT} checks every day. Passes are only for people checking many cars a day.`],
  ["Why do I need an account after the first check?", "So your estimates are saved to your dashboard, and so we can keep the calculator free for everyone. We ask for your phone number only so you can pay for a pass by M-Pesa later. We don't send marketing SMS."],
  ["Can I make more accounts for more free checks?", `Free checks belong to the phone or computer as well as the account. A second account on the same device shares that device's ${FREE_DAILY_LIMIT} free checks a day.`],
  ["How accurate is the estimate?", "It follows KRA's own valuation template and its CRSP list of July 2025, with KRA's 2026 review values where a model was revalued. KRA's assessment at the port is final. Differences usually come from choosing a different variant than the one on the car's papers."],
  ["What is the CRSP?", "The Current Retail Selling Price is KRA's list of what each model sells for new in Kenya. KRA uses it, not your auction price, to value used imports. The current list took effect on 1 July 2025."],
  ["How old can a car be?", "Kenya allows direct import of vehicles up to 8 years from the year of manufacture, so in 2026 the oldest car you can bring in is a 2019 model. Locally registered cars have no limit. The calculator warns you when a car is past it."],
  ["Does the duty include freight, port charges and clearing?", "No. The calculator covers KRA's five taxes. Freight, insurance, port charges, clearing and registration come on top. Ask us on WhatsApp and we'll quote them for your car."],
];

function Faq() {
  return (
    <section id="faq" aria-labelledby="faqTitle">
      <div className="inner">
        <div className="sec-head"><span className="eyebrow">Questions</span><h2 id="faqTitle">Before you import</h2></div>
        <div className="faq">
          {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </div>
    </section>
  );
}
