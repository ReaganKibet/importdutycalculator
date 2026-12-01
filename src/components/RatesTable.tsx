import { CATEGORIES, CATEGORY_ORDER } from "../lib/engine";
import { kes, pct } from "../lib/format";

export function RatesTable() {
  return (
    <section className="inner rates" aria-labelledby="ratesTitle">
      <span className="eyebrow">Reference</span>
      <h2 id="ratesTitle">Rates used</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Category</th><th>Import duty</th><th>Excise</th><th>VAT</th><th>RDL</th><th>IDF</th></tr></thead>
          <tbody>
            {CATEGORY_ORDER.map((k) => { const c = CATEGORIES[k]; return (
              <tr key={k}><td>{c.label}</td><td>{pct(c.importDuty)}</td><td>{c.exciseFlat ? kes(c.exciseFlat) : pct(c.excise)}</td><td>16%</td><td>2%</td><td>2.5%</td></tr>
            ); })}
          </tbody>
        </table>
      </div>
      <p className="hint">Direct import depreciation: 0% up to 1 year, then 20, 30, 40, 50, 55, 60 and 65% for each year up to 8 years. Previously registered: 20% at 1 year, rising to 95% after 15 years. RDL and IDF apply to direct imports only. Prime movers are at 35% under the EAC Gazette of 30 June 2026. Classic cars pay 50% excise under the Finance Act 2026.</p>
    </section>
  );
}
