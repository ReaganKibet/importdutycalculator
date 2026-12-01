import { Link } from "react-router-dom";
import { SITE, whatsappLink } from "../lib/site";
import { ShieldMark } from "./ShieldMark";

export function SiteHeader({ page }: { page: "home" | "calc" | "other" }) {
  return (
    <header className="site-head">
      <div className="inner">
        <Link className="brand" to="/" aria-label={`${SITE.brand} ${SITE.product}, home`}>
          <ShieldMark />
          <span className="word"><span className="name">{SITE.brand}</span><span className="sub">{SITE.product}</span></span>
        </Link>
        <nav className="nav" aria-label="Main">
          <Link to="/#how">How it works</Link>
          <Link to="/#taxes">KRA taxes</Link>
          <Link to="/#report">Landed-cost report</Link>
          <Link to="/#faq">FAQ</Link>
          {page === "calc"
            ? <a className="btn" href={whatsappLink()} target="_blank" rel="noopener">Talk to us</a>
            : <Link className="btn" to="/calculator">Open calculator</Link>}
        </nav>
      </div>
    </header>
  );
}
