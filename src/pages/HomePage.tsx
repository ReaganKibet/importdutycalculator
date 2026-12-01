import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEP_DIRECT } from "../lib/engine";
import sample from "../data/sample.json";
import { useAuth } from "../lib/auth";
import { FREE_DAILY_LIMIT } from "../lib/quota";
import { useData, uniq } from "../lib/data";
import { kes, num, titleCase } from "../lib/format";
import { PLANS, SITE, whatsappLink } from "../lib/site";
import { ShieldMark } from "../components/ShieldMark";
import "../styles/home.css";

const THIS_YEAR = new Date().getFullYear();

export function HomePage() {
  const data = useData();
  return (
    <main className="page-home">
      <Hero data={data} />
      <Stats data={data} />
      <HowItWorks />
      <Taxes />
      <Plans />
      <House />
      <Faq />
    </main>
  );
}

type Data = ReturnType<typeof useData>;

function Hero({ data }: { data: Data }) {
  return (
    <section className="hero" aria-labelledby="heroTitle">
      <div className="inner">
        <div className="hero-copy">
          <span className="eyebrow">Kenya import duty · KRA CRSP July 2025 · 2026 review</span>
          <h1 id="heroTitle">Know the duty <em>before</em> you buy the car.</h1>
          <p className="lede">Pick the make, model and year. We apply KRA's own price list and valuation rules and show every shilling of import duty, excise, VAT, RDL and IDF. No sign-up, no hidden line items.</p>
          <QuickEstimate data={data} />
          <div className="trust"><span>KRA's official price list</span><span>All 5 taxes, line by line</span><span>Updated for 2026 rules</span></div>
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
        <button className="btn" type="submit">Calculate duty <span className="arrow">→</span></button>
        <span className="hint">{FREE_DAILY_LIMIT} free calculations a day. Engine, fuel and variant on the next page.</span>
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

function HowItWorks() {
  const steps = [
    ["Find the car on KRA's list", "Choose make, model, engine, fuel and variant. Match the model code on the auction sheet or export certificate, such as DBA-ASU60W."],
    ["Add its age", "Year of manufacture and the month you expect it to land in Mombasa. Age sets the depreciation band, and Kenya allows direct imports up to 8 years old."],
    ["See every tax", "Customs value, import duty, excise, VAT, RDL and IDF, each with the rate and the figure it was worked from. Share the link or send it to us for a full quote."],
  ];
  return (
    <section id="how" aria-labelledby="howTitle">
      <div className="inner">
        <div className="sec-head">
          <span className="eyebrow">How it works</span>
          <h2 id="howTitle">Three choices, one honest number.</h2>
          <p>KRA doesn't tax the price you paid at auction. It taxes its own retail price for that model, less depreciation for age. That is why the exact model and year matter.</p>
        </div>
        <ol className="steps steps-ol">
          {steps.map(([h, p], i) => <li key={h}><span className="k">STEP {i + 1}</span><h3>{h}</h3><p>{p}</p></li>)}
        </ol>
      </div>
    </section>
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
    <section id="taxes" className="band" aria-labelledby="taxTitle">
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
  const { enabled } = useAuth();
  const popular = PLANS.find((p) => p.popular) ?? PLANS[0];
  return (
    <section id="report" aria-labelledby="reportTitle">
      <div className="inner">
        <div className="sec-head">
          <span className="eyebrow">Plans</span>
          <h2 id="reportTitle">Start free. Upgrade only when you need more.</h2>
          <p>Most buyers check two or three cars. That's free every day. Comparing a whole auction list? A pass removes the limit.</p>
        </div>
        <div className="plans">
          <div className="plan">
            <div className="top"><h3>Free</h3><span className="tag live">Live now</span></div>
            <div className="price">KES 0</div>
            <ul><li>{FREE_DAILY_LIMIT} calculations every day</li><li>Every vehicle on KRA's CRSP list</li><li>All 5 KRA taxes with formulas</li><li>Estimates saved to your account</li></ul>
            <Link className="btn ghost" to={enabled ? "/signup" : "/calculator"}>{enabled ? "Create free account" : "Open calculator"}</Link>
          </div>
          <div className="plan featured">
            <div className="top"><h3>Passes</h3><span className="tag">Unlimited</span></div>
            <div className="price">From KES {Math.min(...PLANS.map((p) => p.price))}<small>via M-Pesa</small></div>
            <ul>{PLANS.map((p) => <li key={p.id}>{p.name}: KES {p.price.toLocaleString("en-KE")} for {p.period}</li>)}<li>No daily limit while the pass runs</li></ul>
            <Link className="btn" to={enabled ? "/account#plans" : "/calculator"}>Get the {popular.name} pass</Link>
          </div>
          <div className="plan">
            <div className="top"><h3>Landed-cost report</h3><span className="tag">Coming soon</span></div>
            <div className="price">{SITE.reportPrice}<small>per vehicle</small></div>
            <ul><li>KRA duty plus freight, marine insurance and port charges</li><li>Clearing, KEBS inspection, NTSA registration and plates</li><li>Branded PDF to share with your bank or buyer</li></ul>
            <a className="btn ghost" href={whatsappLink("Hi Wilphil, please let me know when the landed-cost report is available.")} target="_blank" rel="noopener">Notify me on WhatsApp</a>
          </div>
        </div>
      </div>
    </section>
  );
}

function House() {
  return (
    <section className="band" aria-labelledby="houseTitle">
      <div className="inner house">
        <div className="shield"><ShieldMark /></div>
        <div className="copy">
          <span className="eyebrow">{SITE.brand} · Nairobi · since 2019</span>
          <h2 id="houseTitle">Rather we handle the whole import?</h2>
          <p className="lede">We source clean, low-mileage cars from Japan, the United Kingdom and Singapore, verify them at source, then ship, clear and deliver them road-ready.</p>
          <blockquote>“Duty and clearance for this one comes to KSh 720,000. Full breakdown attached. No hidden line items.”</blockquote>
          <div className="pillars">
            <div><b>Verified at source</b>Auction sheets, service records and accident history checked before it ships.</div>
            <div><b>Logistics as craft</b>Yokohama, Southampton or Singapore to Mombasa, cleared and papered.</div>
            <div><b>No surprises</b>The car you see is the car you get, priced in full up front.</div>
          </div>
          <div className="cta-row">
            <a className="btn" href={whatsappLink("Hi Wilphil, I'd like help importing a car.")} target="_blank" rel="noopener">Chat on WhatsApp <span className="arrow">→</span></a>
            <a className="btn ghost" href={SITE.stockUrl} target="_blank" rel="noopener">See cars in stock</a>
          </div>
        </div>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["How accurate is the estimate?", "It follows KRA's own valuation template and its CRSP list of July 2025, with KRA's 2026 review values where a model was revalued. KRA's assessment at the port is final. Differences usually come from choosing a different variant than the one on the car's papers."],
  ["What is the CRSP?", "The Current Retail Selling Price is KRA's list of what each model sells for new in Kenya. KRA uses it, not your auction price, to value used imports. The current list took effect on 1 July 2025."],
  ["How old can a car be?", "Kenya allows direct import of vehicles up to 8 years from the year of manufacture, so in 2026 the oldest car you can bring in is a 2019 model. Locally registered cars have no limit. The calculator warns you when a car is past it."],
  ["My model isn't on the list. What now?", "KRA values unlisted vehicles case by case, usually from the closest listed model. Send us the auction sheet on WhatsApp and we'll tell you how KRA is likely to value it."],
  ["Does the duty include freight and clearing?", "No. The calculator covers KRA's five taxes. Freight, insurance, port charges, clearing and registration come on top. The landed-cost report will add those, and until then we can quote them for you."],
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
