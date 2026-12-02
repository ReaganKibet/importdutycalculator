import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { mpesaAvailable } from "../lib/pay";
import { LIFETIME, PLANS, whatsappLink, type Plan } from "../lib/site";
import { PayModal } from "./PayModal";

const ask = (p: Plan, email: string) =>
  whatsappLink(`Hi Wilphil, I'd like the ${p.name} pass (KES ${p.price.toLocaleString("en-KE")}) for the duty calculator.${email ? ` My account email is ${email}.` : ""}`);

/** How "Get" works: the M-Pesa prompt when it's switched on (signing up first if needed), otherwise WhatsApp. */
function useBuy() {
  const { session, enabled } = useAuth();
  const [mpesa, setMpesa] = useState(false);
  const [paying, setPaying] = useState<Plan | null>(null);
  useEffect(() => { void mpesaAvailable().then(setMpesa); }, []);
  const email = session?.user.email ?? "";
  const button = (p: Plan, className: string, label: string) => {
    if (mpesa && enabled && session) return <button type="button" className={className} onClick={() => setPaying(p)}>{label}</button>;
    if (mpesa && enabled) return <Link className={className} to={`/signup?next=${encodeURIComponent("/dashboard#plans")}`}>{label}</Link>;
    return <a className={className} target="_blank" rel="noopener" href={ask(p, email)}>{label}</a>;
  };
  return { mpesa, button, modal: <PayModal plan={paying} onClose={() => setPaying(null)} /> };
}

/** Paid passes. */
export function PlanCards({ compact = false }: { compact?: boolean }) {
  const { button, modal } = useBuy();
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
      <LifetimeLine />
      {modal}
    </>
  );
}

/** The one-off lifetime offer under the pass cards. */
export function LifetimeLine() {
  const { button, modal, mpesa } = useBuy();
  return (
    <>
      <p className="lifetime-line">
        <b>Want it for life?</b> Pay KES {LIFETIME.price.toLocaleString("en-KE")} once and never pay again.{" "}
        {button(LIFETIME, "linkish", "Get Lifetime access →")}
      </p>
      {mpesa && <p className="pay-note">Pay with M-Pesa: we send the prompt to your phone, you enter your PIN, and your pass switches on instantly.</p>}
      {modal}
    </>
  );
}
