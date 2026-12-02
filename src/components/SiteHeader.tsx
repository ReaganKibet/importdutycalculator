import { Link } from "react-router-dom";
import { SITE } from "../lib/site";
import { firstName, useAuth } from "../lib/auth";
import { ShieldMark } from "./ShieldMark";

export function SiteHeader({ page }: { page: "home" | "calc" | "other" }) {
  const { enabled, session, profile } = useAuth();
  return (
    <header className="site-head">
      <div className="inner">
        <Link className="brand" to="/" aria-label={`${SITE.brand} ${SITE.product}, home`}>
          <ShieldMark />
          <span className="word"><span className="name">{SITE.brand}</span><span className="sub">{SITE.product}</span></span>
        </Link>
        <nav className="nav" aria-label="Main">
          <Link to="/#how">How it works</Link>
          <Link to="/#plans">Pricing</Link>
          <Link to="/#services">Clearing & import</Link>
          {page !== "calc" && <Link to="/calculator">Calculator</Link>}
          {enabled && (session
            ? <Link className="acct" to="/dashboard" aria-label="Your dashboard"><span className="avatar" aria-hidden="true">{firstName(profile, session.user.email).slice(0, 1).toUpperCase()}</span><span className="acct-name">Dashboard</span></Link>
            : <Link className="signin" to="/login">Sign in</Link>)}
          {page !== "calc" && <Link className="btn" to="/calculator">Check for free</Link>}
          {page === "calc" && enabled && !session && <Link className="btn" to="/signup">Create account</Link>}
        </nav>
      </div>
    </header>
  );
}
