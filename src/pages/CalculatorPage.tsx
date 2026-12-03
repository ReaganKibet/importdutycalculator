import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { ImportType, Result, VehicleType } from "../lib/engine";
import { calculateOnServer, type CalcInput, type PricedVehicle } from "../lib/api";
import { useAuth } from "../lib/auth";
import { LimitModal } from "../components/LimitModal";
import { PASS_ON_EVENT } from "../components/PayModal";
import { UsageBadge } from "../components/UsageBadge";
import { useData, uniq, type Row } from "../lib/data";
import { MONTHS, kes, titleCase } from "../lib/format";
import { AssessmentSlip } from "../components/AssessmentSlip";
import { RatesTable } from "../components/RatesTable";
import { MobileTotalBar } from "../components/MobileTotalBar";
import { ServiceCards } from "../components/ServiceCards";
import { FREE_DAILY_LIMIT, type LimitReason } from "../lib/quota";
import "../styles/calculator.css";

const THIS_YEAR = new Date().getFullYear();
const TABS: [VehicleType, string][] = [["car", "Cars, vans & trucks"], ["moto", "Motorcycles"], ["tractor", "Tractors & machinery"]];
const EXAMPLE = { make: "TOYOTA", model: "HARRIER PROGRESS", engine: "1996cc", fuel: "Petrol", yom: String(THIS_YEAR - 7) };

/** Keep a choice only while it is still on offer; a single option is chosen for the user. */
const settle = (value: string, options: string[]) => (options.includes(value) ? value : options.length === 1 ? options[0] : "");

export function CalculatorPage() {
  const data = useData();
  const [params, setParams] = useSearchParams();
  const init = params.get("make") ? Object.fromEntries(params) : EXAMPLE as Record<string, string>;

  const [type, setType] = useState<VehicleType>((["moto", "tractor"].includes(init.type) ? init.type : "car") as VehicleType);
  const [make, setMake] = useState(init.make ?? "");
  const [filter, setFilter] = useState("");
  const [model, setModel] = useState(init.model ?? "");
  const [engine, setEngine] = useState(init.engine ?? "");
  const [fuel, setFuel] = useState(init.fuel ?? "");
  const [variantId, setVariantId] = useState<number | null>(null);
  const [codeHint, setCodeHint] = useState(init.code ?? "");
  const [yom, setYom] = useState(init.yom ?? "");
  const [mom, setMom] = useState(init.mom ?? "");
  const [impYear, setImpYear] = useState(init.imp && +init.imp >= THIS_YEAR ? init.imp : String(THIS_YEAR));
  const [impMonth, setImpMonth] = useState(init.impm ?? "");
  const [importType, setImportType] = useState<ImportType>(init.reg === "ke" ? "local" : "direct");

  // The cascade: each list depends on the choices above it.
  const rows = data?.rows ?? [];
  const byType = useMemo(() => rows.filter((r) => r.type === type), [rows, type]);
  const makes = useMemo(() => uniq(byType.map((r) => r.make)).sort(), [byType]);
  const effMake = makes.includes(make) ? make : "";
  const allModels = useMemo(() => uniq(byType.filter((r) => r.make === effMake).map((r) => r.model)).sort(), [byType, effMake]);
  const q = filter.trim().toUpperCase();
  const models = useMemo(() => allModels.filter((m) => !q || m.includes(q)), [allModels, q]);
  const effModel = settle(model, models);
  const base = useMemo(() => byType.filter((r) => r.make === effMake && r.model === effModel), [byType, effMake, effModel]);
  const engines = useMemo(() => uniq(base.map((r) => r.engine)).sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0)), [base]);
  const effEngine = settle(engine, engines);
  const byEngine = useMemo(() => base.filter((r) => r.engine === effEngine), [base, effEngine]);
  const fuels = useMemo(() => uniq(byEngine.map((r) => r.fuel)).sort(), [byEngine]);
  const effFuel = settle(fuel, fuels);
  const cands = useMemo(() => byEngine.filter((r) => r.fuel === effFuel), [byEngine, effFuel]);
  const variant: Row | null =
    cands.find((r) => r.id === variantId) ?? (codeHint ? cands.find((r) => r.code === codeHint) : undefined) ?? (cands.length === 1 ? cands[0] : null);

  const years = useMemo(() => {
    if (variant?.reviewOnly) return [...variant.reviewYears].reverse();
    const span = type === "car" && importType === "direct" ? 9 : 40, out: string[] = [];
    for (let y = +impYear; y >= +impYear - span; y--) out.push(String(y));
    return out;
  }, [variant, type, importType, impYear]);
  const latestReview = [...(variant?.reviewYears ?? [])].reverse().find((y) => years.includes(y));
  const effYom = years.includes(yom) ? yom : latestReview ?? years[Math.min(5, years.length - 1)];

  const input: CalcInput | null = useMemo(() => variant ? {
    vehicleId: variant.id, yom: +effYom, mom: +mom || null, importYear: +impYear, importMonth: +impMonth || null, importType,
  } : null, [variant, effYom, mom, impYear, impMonth, importType]);
  const inputKey = input ? JSON.stringify(input) : "";

  // Figures come from the server, which applies the free daily limit.
  const auth = useAuth();
  const navigate = useNavigate();
  const [calc, setCalc] = useState<{ key: string; vehicle: PricedVehicle; result: Result } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState<LimitReason | null>(null);
  const [guestCheck, setGuestCheck] = useState(false);
  const fresh = !!calc && calc.key === inputKey;
  const isGuest = auth.enabled && !auth.session;
  // A visitor gets one free check on this device; after that, an account.
  const needsAccount = isGuest && !!(auth.guest?.used || auth.guest?.hasAccount);
  const autoRun = useRef(params.get("run") === "1");
  const back = () => encodeURIComponent(`/calculator?${shareUrl}&run=1`);

  const run = async () => {
    if (!input || busy) return;
    if (needsAccount) { navigate(auth.guest?.hasAccount ? `/login?next=${back()}` : `/signup?next=${back()}`); return; }
    setBusy(true); setError("");
    const res = await calculateOnServer(input, auth.session?.access_token ?? null);
    setBusy(false);
    if (res.ok) {
      setCalc({ key: JSON.stringify(input), vehicle: res.vehicle, result: res.result });
      if (res.usage) auth.setUsage(res.usage);
      if (res.guest) { auth.setGuest(res.guest); setGuestCheck(true); }
      return;
    }
    if (res.usage) auth.setUsage(res.usage);
    if (res.guest) auth.setGuest(res.guest);
    if (res.error === "LIMIT_REACHED") setLimit(res.reason === "DEVICE" ? "DEVICE" : "ACCOUNT");
    else if (res.error === "SIGN_IN" && res.reason === "EXPIRED") { await auth.signOut(); navigate(`/login?next=${back()}`); }
    else if (res.error === "SIGN_IN") setError(res.message);
    else setError(res.message);
  };

  // Paid for a pass from the limit pop-up: close it and finish the check they were trying.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const onPass = () => { setLimit(null); void runRef.current(); };
    window.addEventListener(PASS_ON_EVENT, onPass);
    return () => window.removeEventListener(PASS_ON_EVENT, onPass);
  }, []);

  // Without accounts there is no limit, so figures follow the form as it changes.
  useEffect(() => {
    if (!auth.enabled && input && !fresh) { const t = setTimeout(() => void run(), 150); return () => clearTimeout(t); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.enabled, inputKey]);
  // Back from sign-up or sign-in with a car already chosen: calculate it once.
  useEffect(() => {
    if (autoRun.current && auth.enabled && auth.ready && auth.session && input) { autoRun.current = false; void run(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.ready, auth.session, inputKey]);

  // Mirror the selection into the address so every estimate has its own link.
  const shareUrl = useMemo(() => {
    if (!variant) return "";
    const p = new URLSearchParams({ type, make: variant.make, model: variant.model, engine: variant.engine, fuel: variant.fuel, yom: effYom, imp: impYear });
    if (variant.code) p.set("code", variant.code);
    if (mom) p.set("mom", mom);
    if (impMonth) p.set("impm", impMonth);
    if (importType === "local") p.set("reg", "ke");
    return p;
  }, [variant, type, effYom, impYear, mom, impMonth, importType]);
  useEffect(() => { if (shareUrl) setParams(shareUrl, { replace: true }); }, [shareUrl, setParams]);
  const result = fresh ? calc!.result : null;

  const slipRef = useRef<HTMLElement>(null);
  const done = { make: !!effMake, model: !!effModel, engine: !!effEngine, fuel: !!effFuel, variant: !!variant };
  const pick = (setter: (v: string) => void, ...resets: (() => void)[]) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    setter(e.target.value); resets.forEach((r) => r()); setCodeHint("");
  };
  const clearVariant = () => setVariantId(null);
  const placeholder = (ready: boolean, n: number, what: string, before: string) =>
    !ready ? `Choose ${before} first` : n === 0 ? `No ${what} listed` : `Choose ${what}${n > 1 ? ` (${n})` : ""}`;

  return (
    <main className="page-calc">
      <div className="inner page-head">
        <span className="eyebrow">KRA CRSP · July 2025 list · 2026 review</span>
        <h1>Kenya import duty calculator</h1>
        <p className="lede">Pick a vehicle from KRA's official price list, add its year of manufacture and when you plan to import it, and see every tax KRA will charge, line by line.</p>
      </div>

      <div className="inner">
        <div className="tabs" role="tablist" aria-label="Vehicle type">
          {TABS.map(([t, label]) => (
            <button key={t} className="tab" role="tab" aria-selected={type === t}
              onClick={() => { setType(t); setMake(""); setFilter(""); clearVariant(); setCodeHint(""); }}>{label}</button>
          ))}
        </div>

        <div className="desk">
          <form autoComplete="off" onSubmit={(e) => e.preventDefault()}>
            <Step n={1} done={done.make}><label htmlFor="make">Make</label>
              <select id="make" value={effMake} disabled={!data} onChange={pick(setMake, () => setFilter(""), clearVariant)}>
                <option value="">{data ? "Choose make" : "Loading KRA's list…"}</option>
                {makes.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Step>

            <Step n={2} done={done.model}><label htmlFor="model">Model and trim</label>
              <input type="search" id="modelFilter" placeholder="Type to filter models, e.g. Fielder" aria-label="Filter models"
                value={filter} disabled={!effMake} onChange={(e) => setFilter(e.target.value)} />
              <select id="model" value={effModel} disabled={!models.length} onChange={pick(setModel, clearVariant)}>
                <option value="">{placeholder(!!effMake, models.length, "model", "make")}</option>
                {models.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Step>

            <Step n={3} done={done.engine}><label htmlFor="engine">Engine capacity</label>
              <select id="engine" value={effEngine} disabled={!engines.length} onChange={pick(setEngine, clearVariant)}>
                {engines.length !== 1 && <option value="">{placeholder(!!effModel, engines.length, "engine", "model")}</option>}
                {engines.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Step>

            <Step n={4} done={done.fuel}><label htmlFor="fuel">Fuel</label>
              <select id="fuel" value={effFuel} disabled={!fuels.length} onChange={pick(setFuel, clearVariant)}>
                {fuels.length !== 1 && <option value="">{placeholder(!!effEngine, fuels.length, "fuel", "engine")}</option>}
                {fuels.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Step>

            <Step n={5} done={done.variant}><label htmlFor="variant">Exact variant</label>
              <select id="variant" value={variant ? String(variant.id) : ""} disabled={!cands.length}
                onChange={(e) => { setVariantId(e.target.value ? +e.target.value : null); setCodeHint(""); }}>
                {cands.length !== 1 && <option value="">{cands.length ? `Choose one of ${cands.length} variants` : "Choose fuel first"}</option>}
                {cands.map((r) => <option key={r.id} value={r.id}>{variantLabel(r)}</option>)}
              </select>
              {cands.length > 1 && <span className="hint">KRA lists several versions of this model. Pick the one matching the model code on your car's papers.</span>}
            </Step>

            <Step n={6} done={!!variant}><span className="label">Year of manufacture</span>
              <div className="pair">
                <select id="yom" aria-label="Year of manufacture" value={effYom} onChange={(e) => setYom(e.target.value)}>
                  {years.map((y) => <option key={y}>{y}</option>)}
                </select>
                <select id="mom" aria-label="Month of manufacture" value={mom} onChange={(e) => setMom(e.target.value)}>
                  <option value="">Month (optional)</option>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </div>
              <span className="hint">Month is optional. Adding it gives the exact depreciation band.</span>
            </Step>

            <Step n={7} done={!!variant}><span className="label">Expected import date</span>
              <div className="pair">
                <select id="impYear" aria-label="Expected import year" value={impYear} onChange={(e) => setImpYear(e.target.value)}>
                  {[THIS_YEAR, THIS_YEAR + 1, THIS_YEAR + 2].map((y) => <option key={y}>{y}</option>)}
                </select>
                <select id="impMonth" aria-label="Expected import month" value={impMonth} onChange={(e) => setImpMonth(e.target.value)}>
                  <option value="">Month (optional)</option>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
              </div>
            </Step>

            <Step n={8} done={!!variant}><span className="label">Import type</span>
              <div className="seg" role="group" aria-label="Import type">
                <button type="button" aria-pressed={importType === "direct"} onClick={() => setImportType("direct")}>Direct import</button>
                <button type="button" aria-pressed={importType === "local"} onClick={() => setImportType("local")}>Registered in Kenya</button>
              </div>
            </Step>
          </form>

          <section className="slip" aria-live="polite" ref={slipRef} id="estimate">
            {!data ? <div className="empty"><span className="spinner" aria-hidden="true" />Loading KRA's price list…</div>
              : !variant ? <div className="empty">Choose a {type === "moto" ? "motorcycle" : type === "tractor" ? "tractor or machine" : "vehicle"} on the left to see the duty.</div>
              : fresh ? <AssessmentSlip row={calc!.vehicle} result={calc!.result} yom={+effYom} mom={+mom || null} importType={importType}
                  shareUrl={`${location.origin}${location.pathname}?${shareUrl.toString()}`} />
              : (
                <div className="ready">
                  {calc && <p className="stale-note">You changed the details. Calculate again to update the figures.</p>}
                  <span className="eyebrow">Ready to calculate</span>
                  <h2 className="veh">{titleCase(`${variant.make} ${variant.model}`)}</h2>
                  <div className="meta">
                    {[variant.engine !== "Not listed" && variant.engine, variant.fuel, variant.code, `Made ${mom ? MONTHS[+mom - 1] + " " : ""}${effYom}`, importType === "local" ? "Registered in Kenya" : "Direct import"]
                      .filter(Boolean).map((t) => <span className="chip" key={String(t)}>{t}</span>)}
                  </div>
                  <button className="btn calc-btn" type="button" onClick={() => void run()} disabled={busy}>
                    {busy ? <><span className="spinner" aria-hidden="true" />Calculating…</>
                      : needsAccount ? (auth.guest?.hasAccount ? <>Sign in to calculate <span className="arrow">→</span></> : <>Create a free account to calculate <span className="arrow">→</span></>)
                      : isGuest ? <>Check for free <span className="arrow">→</span></>
                      : <>Calculate duty <span className="arrow">→</span></>}
                  </button>
                  {error && <p className="form-error" role="alert">{error}</p>}
                  {needsAccount
                    ? <p className="hint">{auth.guest?.hasAccount
                        ? <>This phone or computer already has an account. New here? <Link to={`/signup?next=${back()}`}>Create one</Link></>
                        : <>You've used your free check. A free account gives you {FREE_DAILY_LIMIT} checks a day, saved to your dashboard. Already have one? <Link to={`/login?next=${back()}`}>Sign in</Link></>}</p>
                    : isGuest
                      ? <p className="hint">Your first check is free. No account, no M-Pesa. Have an account? <Link to={`/login?next=${back()}`}>Sign in</Link></p>
                      : <UsageBadge />}
                  <ul className="ready-list">
                    <li>Customs value from KRA's CRSP and depreciation</li>
                    <li>Import duty, excise duty and VAT</li>
                    <li>Railway Development Levy and Import Declaration Fee</li>
                  </ul>
                </div>
              )}
          </section>
        </div>

        {fresh && isGuest && guestCheck && (
          <div className="guest-banner" role="status">
            <div>
              <strong>That was your free check.</strong>
              <span>Create a free account to save this estimate to your dashboard and get {FREE_DAILY_LIMIT} free checks every day.</span>
            </div>
            <Link className="btn" to={`/signup?next=${encodeURIComponent("/dashboard")}`}>Create free account <span className="arrow">→</span></Link>
          </div>
        )}
        {fresh && (
          <section className="next-steps" aria-labelledby="nextTitle">
            <span className="eyebrow">Next for this car</span>
            <h2 id="nextTitle">Port charges, clearance or the car itself? Ask Wilphil.</h2>
            <ServiceCards compact car={`a ${effYom} ${titleCase(`${calc!.vehicle.make} ${calc!.vehicle.model}`)} (KRA duty ${kes(calc!.result.total)})`} />
          </section>
        )}
      </div>

      <RatesTable />
      {result && <MobileTotalBar total={result.total} target={slipRef} />}
      <LimitModal open={!!limit} reason={limit ?? "ACCOUNT"} onClose={() => setLimit(null)} />
    </main>
  );
}

function Step({ n, done, children }: { n: number; done: boolean; children: React.ReactNode }) {
  return <div className={`step${done ? " done" : ""}`}><span className="n">{n}</span><div className="field">{children}</div></div>;
}

function variantLabel(r: Row) {
  const yrs = r.reviewYears.join(", ");
  const note = r.reviewOnly ? ` — KRA 2026 review (${yrs})` : yrs ? ` — reviewed for ${yrs}` : "";
  return ([r.code, r.trans, r.drive, r.body].filter(Boolean).join(" · ") || "Standard") + note;
}
