import { useAuth } from "../lib/auth";
import { LIFETIME, PLANS, whatsappLink, type Plan } from "../lib/site";

const ask = (p: Plan, email: string) =>
  whatsappLink(`Hi Wilphil, I'd like the ${p.name} pass (KES ${p.price.toLocaleString("en-KE")}) for the duty calculator.${email ? ` My account email is ${email}.` : ""}`);

/** Paid passes. Until M-Pesa checkout is connected, "Get" opens WhatsApp with the pass and account filled in. */
export function PlanCards({ compact = false }: { compact?: boolean }) {
  const { session } = useAuth();
  const email = session?.user.email ?? "";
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
            <a className={`btn${p.popular ? "" : " ghost"}`} target="_blank" rel="noopener" href={ask(p, email)}>Get {p.name}</a>
          </div>
        ))}
      </div>
      <LifetimeLine email={email} />
    </>
  );
}

export function LifetimeLine({ email = "" }: { email?: string }) {
  return (
    <p className="lifetime-line">
      <b>Want it for life?</b> Pay KES {LIFETIME.price.toLocaleString("en-KE")} once and never pay again.{" "}
      <a href={ask(LIFETIME, email)} target="_blank" rel="noopener">Get Lifetime access →</a>
    </p>
  );
}
