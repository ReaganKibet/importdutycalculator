import { useState } from "react";
import { Link } from "react-router-dom";
import type { ImportType, Result } from "../lib/engine";
import type { PricedVehicle } from "../lib/api";
import { MONTHS, kes, num, pct, titleCase } from "../lib/format";
import { SITE, whatsappLink } from "../lib/site";
import { useTween } from "../lib/useTween";
import { ShieldMark } from "./ShieldMark";

interface Props { row: PricedVehicle; result: Result; yom: number; mom: number | null; importType: ImportType; shareUrl: string }

export function AssessmentSlip({ row, result: x, yom, mom, importType, shareUrl }: Props) {
  const [copied, setCopied] = useState(false);
  const shown = useTween(x.total);
  const reviewed = x.source === "review";
  const direct = importType === "direct";
  const yrs = x.ageMonths / 12;
  const ageTxt = !mom ? `${Math.ceil(yrs)} yrs, counting ${yom} as year 1,`
    : Number.isInteger(yrs) ? `${yrs} yr` : `${Math.floor(yrs)} yr ${x.ageMonths % 12} mo`;
  const name = `${row.make} ${row.model}`;
  const made = `${mom ? MONTHS[mom - 1] + " " : ""}${yom}`;

  const lines: [string, string, string, boolean?][] = reviewed
    ? [["Customs value", `Set by KRA's 2026 review for a ${yom} vehicle. No further depreciation applies.`, kes(x.customsValue), true]]
    : [
        ["CRSP (KRA retail price)", "", kes(row.crsp!), true],
        ["Depreciation", `${ageTxt} old · ${x.depreciationBand}`, pct(x.depreciation), true],
        ["Customs value", `CRSP ÷ 1.25 × ${pct(1 - x.depreciation)}, with the taxes inside it removed`, kes(x.customsValue), true],
      ];
  lines.push(
    ["Import duty", `${pct(x.rates.importDuty)} of customs value`, kes(x.importDuty)],
    ["Excise duty", x.rates.exciseFlat ? `Flat ${kes(x.rates.exciseFlat)} per motorcycle` : `${pct(x.rates.excise)} of customs value + import duty`, kes(x.excise)],
    ["VAT", "16% of customs value + import duty + excise", kes(x.vat)],
  );
  if (direct) lines.push(["Railway Development Levy", "2% of customs value", kes(x.rdl)], ["Import Declaration Fee", "2.5% of customs value", kes(x.idf)]);

  const message = `Hi Wilphil, I'd like to import a ${yom} ${titleCase(name)}${row.engine !== "Not listed" ? ` (${row.engine}, ${row.fuel})` : ""}. Your calculator shows ${kes(x.total)} in KRA taxes. Can you quote the full landed cost?\n${shareUrl}`;

  const copy = async () => {
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 2000); };
    try { await navigator.clipboard.writeText(shareUrl); done(); }
    catch {
      const t = document.createElement("textarea"); t.value = shareUrl; document.body.append(t); t.select();
      try { document.execCommand("copy"); done(); } finally { t.remove(); }
    }
  };

  return (
    <>
      <div className="slip-head">
        <ShieldMark className="stamp" />
        <span className="eyebrow">Duty estimate · {direct ? "direct import" : "registered in Kenya"}{reviewed ? " · KRA 2026 review" : ""}</span>
        <h2 className="veh">{titleCase(name)}</h2>
        <div className="meta">
          {[row.engine !== "Not listed" && row.engine, row.fuel, row.code, row.body, `Made ${made}`].filter(Boolean).map((t) => <span className="chip" key={String(t)}>{t}</span>)}
        </div>
      </div>
      <div className="total">
        <span className="label">Total taxes payable to KRA</span>
        <span className="amt"><small>KES</small>{num(shown)}</span>
      </div>
      {x.warnings.map((w) => <div className="warn" key={w}>{w}</div>)}
      <table>
        <tbody>
          {lines.map(([k, w, v, sub]) => (
            <tr key={k} className={sub ? "sub" : ""}><td className="k">{k}{w && <span className="w">{w}</span>}</td><td className="v">{v}</td></tr>
          ))}
          <tr className="sum"><td className="k">Total taxes</td><td className="v">{kes(x.total)}</td></tr>
        </tbody>
      </table>
      <div className="actions">
        <div className="row">
          <a className="btn" href={whatsappLink(message)} target="_blank" rel="noopener">Import this car with Wilphil <span className="arrow">→</span></a>
          <button className="btn ghost" type="button" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
          <button className="btn ghost" type="button" onClick={() => window.print()}>Print or save PDF</button>
        </div>
        <div className="report-teaser">
          <span><strong>Full landed-cost report</strong> with freight, clearing, port and registration.</span>
          <Link className="tag" to="/#plans">Coming soon</Link>
        </div>
      </div>
      <div className="foot">
        <span>Tax category: {x.categoryLabel}.</span>
        <span>Estimate from {reviewed ? "KRA's 2026 review of selected vehicles" : <>KRA's <a href={SITE.crspUrl} target="_blank" rel="noopener">CRSP list (July 2025)</a></>} and KRA's valuation template. KRA's assessment at the port is final.</span>
      </div>
    </>
  );
}
