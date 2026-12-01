import { useAuth } from "../lib/auth";
import { PLANS, whatsappLink } from "../lib/site";

/** Paid plans. Until M-Pesa checkout is connected, "Get" opens WhatsApp with the plan and account filled in. */
export function PlanCards({ compact = false }: { compact?: boolean }) {
  const { session } = useAuth();
  const email = session?.user.email ?? "";
  return (
    <div className={`plan-cards${compact ? " compact" : ""}`}>
      {PLANS.map((p) => (
        <div key={p.id} className={`plan-card${p.popular ? " popular" : ""}`}>
          {p.popular && <span className="flag">Most popular</span>}
          <h3>{p.name}</h3>
          <div className="price"><small>KES</small>{p.price.toLocaleString("en-KE")}</div>
          <p className="period">Unlimited calculations for {p.period}</p>
          <p className="best">{p.bestFor}</p>
          <a className={`btn${p.popular ? "" : " ghost"}`} target="_blank" rel="noopener"
            href={whatsappLink(`Hi Wilphil, I'd like the ${p.name} (KES ${p.price}) for the duty calculator. My account email is ${email}.`)}>
            Get {p.name}
          </a>
        </div>
      ))}
    </div>
  );
}
