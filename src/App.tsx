import { useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { HomePage } from "./pages/HomePage";
import { CalculatorPage } from "./pages/CalculatorPage";
import { ForgotPasswordPage, ResetPasswordPage, SignInPage, SignUpPage } from "./pages/AuthPages";
import { DashboardPage } from "./pages/DashboardPage";
import { AdminPage } from "./pages/AdminPage";
import { useVisitCounter } from "./lib/track";

/** Scroll to the top on a new page, or to the section named in the hash. */
function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      // The section may not be on the page yet (the dashboard loads first), so keep looking for 3 seconds
      const id = hash.slice(1);
      let tries = 0;
      let t: ReturnType<typeof setTimeout>;
      const find = () => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        else if (++tries < 60) t = setTimeout(find, 50);
      };
      t = setTimeout(find, 30);
      return () => clearTimeout(t);
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

function NotFound() {
  return (
    <main className="inner not-found">
      <span className="eyebrow">404</span>
      <h1>This page isn't on our list.</h1>
      <p className="lede">The link may be old. The calculator and the guide to KRA's taxes are a click away.</p>
      <div className="cta-row"><Link className="btn" to="/calculator">Open calculator</Link><Link className="btn ghost" to="/">Home</Link></div>
    </main>
  );
}

export default function App() {
  const { pathname } = useLocation();
  useVisitCounter();
  const page = pathname === "/" ? "home" : pathname.startsWith("/calculator") ? "calc" : "other";
  useEffect(() => {
    const titles: Record<string, string> = {
      "/calculator": "Duty calculator", "/signup": "Create account", "/login": "Sign in", "/dashboard": "Your dashboard", "/admin": "Admin",
      "/forgot-password": "Reset password", "/reset-password": "New password",
    };
    document.title = titles[pathname] ? `${titles[pathname]} · Imports by Wilphil` : "Wilphil Duty Calculator · Kenya import duty from KRA's CRSP";
  }, [pathname]);
  return (
    <>
      <ScrollManager />
      <SiteHeader page={page} />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/calculator" element={<CalculatorPage />} />
        <Route path="/signup" element={<SignUpPage />} />
        <Route path="/login" element={<SignInPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/account" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <SiteFooter />
    </>
  );
}
