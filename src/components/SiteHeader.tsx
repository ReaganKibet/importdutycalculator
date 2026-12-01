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
          <Link to="/#taxes">KRA taxes</Link>
          <Link to="/#report">Plans</Link>
          {page !== "calc" && <Link to="/calculator">Calculator</Link>}
          {enabled && (session
            ? <Link className="acct" to="/account" aria-label="Your account"><span className="avatar" aria-hidden="true">{firstName(profile, session.user.email).slice(0, 1).toUpperCase()}</span><span className="acct-name">Account</span></Link>
            : <Link className="signin" to="/login">Sign in</Link>)}
          {enabled && !session
            ? <Link className="btn" to="/signup">Start free</Link>
            : page !== "calc" && <Link className="btn" to="/calculator">Open calculator</Link>}
        </nav>
      </div>
    </header>
  );
}
