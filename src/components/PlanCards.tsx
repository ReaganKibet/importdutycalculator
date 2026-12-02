import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { mpesaAvailable } from "../lib/pay";
import { ALL_PLANS, LIFETIME, PLANS, whatsappLink, type Plan } from "../lib/site";
import { PayModal } from "./PayModal";

const ask = (p: Plan, email: string) =>
  whatsappLink(`Hi Wilphil, I'd like the ${p.name} pass (KES ${p.price.toLocaleString("en-KE")}) for the duty calculator.${email ? ` My account email is ${email}.` : ""}`);

void mpesaAvailable(); // ask once as the app loads, so "Get" is ready before anyone taps it

/** How "Get" works: the M-Pesa pay window right away when M-Pesa is on (after a quick sign-up if needed,
 *  which comes straight back to the window via ?buy=PLAN), otherwise WhatsApp. */
export function useBuy() {
  const { session, enabled, ready } = useAuth();
  const [mpesa, setMpesa] = useState(false);
  const [paying, setPaying] = useState<Plan | null>(null);
  const [params, setParams] = useSearchParams();
  useEffect(() => { void mpesaAvailable().then(setMpesa); }, []);
  const want = params.get("buy");
  useEffect(() => {
    if (!want || !mpesa || !ready || !session) return;
    const p = ALL_PLANS.find((x) => x.id === want);
    if (p) setPaying(p);
    const next = new URLSearchParams(params); next.delete("buy"); setParams(next, { replace: true });
  }, [want, mpesa, ready, session, params, setParams]);
  const email = session?.user.email ?? "";
  const button = (p: Plan, className: string, label: string) => {
    if (mpesa && enabled && session) return <button type="button" className={className} onClick={() => setPaying(p)}>{label}</button>;
    if (mpesa && enabled) return <Link className={className} to={`/signup?next=${encodeURIComponent(`${location.pathname}?buy=${p.id}`)}`}>{label}</Link>;
    return <a className={className} target="_blank" rel="noopener" href={ask(p, email)}>{label}</a>;
  };
  return { mpesa, button, modal: <PayModal plan={paying} onClose={() => setPaying(null)} /> };
}

export const SEAMLESS = "Pay in seconds with M-Pesa: tap Get, enter your number, and the M-Pesa prompt pops up on your phone. Enter your PIN and your pass is on, right here. No paybill numbers to type.";

/** Paid passes. */
export function PlanCards({ compact = false }: { compact?: boolean }) {
  const buy = useBuy();
  const { button, modal } = buy;
  return (
    <>
      <div className={`plan-cards${compact ? " compact" : ""}`}>
        {PLANS.map((p) => (
          <div key={p.id} className={`plan-card${p.popular ? " popular" : ""}${p.badge === "Best value" ? " value" : ""}`}>
            {p.badge && <span className="flag">{p.badge}</span>}
            <h3>{p.name}</h3>
            <div className="price"><small>KES</small>{p.price.toLocaleString("en-KE")}<span className="per">/ {p.period}</span></div>
            {p.save && <p className="save">{p.save}</p>}
            <p className="period">{p.pitch}</p>
            {!compact && <p className="best">Best for: {p.bestFor}</p>}
            {button(p, `btn${p.popular ? "" : " ghost"}`, `Get ${p.name}`)}
          </div>
        ))}
      </div>
      <LifetimeLine buy={buy} />
      {modal}
    </>
  );
}

/** The one-off lifetime offer under the pass cards. */
export function LifetimeLine({ buy }: { buy?: ReturnType<typeof useBuy> }) {
  const own = useBuy();
  const { button, mpesa } = buy ?? own;
  const modal = buy ? null : own.modal;
  return (
    <>
      <p className="lifetime-line">
        <b>Want it for life?</b> Pay KES {LIFETIME.price.toLocaleString("en-KE")} once and never pay again.{" "}
        {button(LIFETIME, "linkish", "Get Lifetime access →")}
      </p>
      {mpesa && <p className="pay-note">{SEAMLESS}</p>}
      {modal}
    </>
  );
}
