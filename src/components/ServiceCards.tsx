import { SERVICES, SITE, whatsappLink } from "../lib/site";

/** Wilphil's services after the duty: clearing and port charges, clearance, importing a specific car. */
export function ServiceCards({ car, compact = false }: { car?: string; compact?: boolean }) {
  return (
    <div className={`services${compact ? " compact" : ""}`}>
      {SERVICES.map((s, i) => (
        <article className="service" key={s.id}>
          <span className="n">0{i + 1}</span>
          <h3>{s.title}</h3>
          {!compact && <p>{s.body}</p>}
          <a className="btn ghost" href={whatsappLink(s.message(car))} target="_blank" rel="noopener">{s.cta} <span className="arrow">→</span></a>
        </article>
      ))}
      {!compact && (
        <p className="services-foot">
          Prefer to browse first? See cars and services at <a href={SITE.website} target="_blank" rel="noopener">{SITE.websiteDisplay}</a>, or call or WhatsApp <a href={whatsappLink()} target="_blank" rel="noopener">{SITE.whatsappDisplay}</a>.
        </p>
      )}
    </div>
  );
}
