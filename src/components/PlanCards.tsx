import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { mpesaAvailable } from "../lib/pay";
import { LIFETIME, PLANS, whatsappLink, type Plan } from "../lib/site";
import { PayModal } from "./PayModal";

const ask = (p: Plan, email: string) =>
  whatsappLink(`Hi Wilphil, I'd like the ${p.name} pass (KES ${p.price.toLocaleString("en-KE")}) for the duty calculator.${email ? ` My account email is ${email}.` : ""}`);

const ALL_PLANS = [...PLANS, LIFETIME];
export const planById = (id: string | null | undefined) => ALL_PLANS.find((p) => p.id === (id ?? "").toUpperCase()) ?? null;

/** Where to send someone who isn't signed in yet: back to the dashboard with the M-Pesa box open for this pass. */
export const buyAfterSignup = (p: Plan) => `/signup?next=${encodeURIComponent(`/dashboard?buy=${p.id.toLowerCase()}#plans`)}`;

/**
 * How "Get" works everywhere: signed in → the M-Pesa box opens right here and asks for the phone number;
 * not signed in → sign up first, then the box opens on the dashboard; M-Pesa switched off → WhatsApp.
 * While we're still checking whether M-Pesa is on, the button waits for the answer instead of guessing.
 */
export function useBuy() {
  const { session, enabled } = useAuth();
  const navigate = useNavigate();
  const [mpesa, setMpesa] = useState<boolean | null>(null);
  const [paying, setPaying] = useState<Plan | null>(null);
  useEffect(() => { void mpesaAvailable().then(setMpesa); }, []);
  const email = session?.user.email ?? "";

  const go = (on: boolean, p: Plan) => {
    if (on && enabled && session) { setPaying(p); return; }
    if (on && enabled) { navigate(buyAfterSignup(p)); return; }
    window.open(ask(p, email), "_blank", "noopener");
  };
  // Synchronous when we already know, so the WhatsApp tab isn't blocked as a pop-up
  const buy = (p: Plan) => { if (mpesa !== null) go(mpesa, p); else void mpesaAvailable().then((on) => go(on, p)); };

  const button = (p: Plan, className: string, label: string) => (
    <button type="button" className={className} onClick={() => buy(p)}>{label}</button>
  );
  return { mpesa: !!mpesa, buy, button, modal: <PayModal plan={paying} onClose={() => setPaying(null)} /> };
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
