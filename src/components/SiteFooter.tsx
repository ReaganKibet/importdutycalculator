import { Link } from "react-router-dom";
import { SITE, whatsappLink } from "../lib/site";
import { ShieldMark } from "./ShieldMark";

export function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="inner">
        <div className="cols">
          <div>
            <Link className="brand" to="/"><ShieldMark /><span className="word"><span className="name">{SITE.brand}</span><span className="sub">Nairobi · since 2019</span></span></Link>
            <p>Clean, low-mileage vehicles from Japan, the United Kingdom and Singapore, delivered road-ready across Kenya.</p>
          </div>
          <div>
            <h4>Calculator</h4>
            <ul>
              <li><Link to="/calculator">Duty calculator</Link></li>
              <li><Link to="/#taxes">How KRA taxes a car</Link></li>
              <li><a href={SITE.crspUrl} target="_blank" rel="noopener">KRA CRSP list (July 2025)</a></li>
            </ul>
          </div>
          <div>
            <h4>Contact</h4>
            <ul>
              <li><a href={whatsappLink()} target="_blank" rel="noopener">WhatsApp {SITE.whatsappDisplay}</a></li>
              <li><a href={`mailto:${SITE.email}`}>{SITE.email}</a></li>
              <li><a href={SITE.stockUrl} target="_blank" rel="noopener">See cars in stock</a></li>
            </ul>
          </div>
        </div>
        <div className="fine"><span>Estimates only. KRA's assessment at the port is final.</span><span>© {new Date().getFullYear()} {SITE.brand}</span></div>
      </div>
    </footer>
  );
}
