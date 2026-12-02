import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { supabase, GOOGLE_SIGN_IN } from "../lib/supabase";
import { normalisePhone, useAuth } from "../lib/auth";
import { FREE_DAILY_LIMIT } from "../lib/quota";
import { ShieldMark } from "../components/ShieldMark";
import "../styles/auth.css";

/** Only follow `next` to a page on this site. */
export function safeNext(next: string | null, fallback = "/dashboard"): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

function friendly(message: string): string {
  if (/already registered|already exists/i.test(message)) return "An account with this email already exists. Sign in instead, or reset your password.";
  if (/invalid login credentials/i.test(message)) return "That email and password don't match. Check them, or reset your password.";
  if (/email not confirmed/i.test(message)) return "Confirm your email first. We sent you a link when you signed up.";
  if (/password should be at least/i.test(message)) return "Use a password of at least 8 characters.";
  if (/rate limit|too many/i.test(message)) return "Too many attempts. Wait a minute and try again.";
  return message;
}

function AuthShell({ title, lede, children }: { title: string; lede: ReactNode; children: ReactNode }) {
  return (
    <main className="page-auth">
      <div className="inner auth-grid">
        <aside className="auth-aside" aria-hidden="true">
          <ShieldMark />
          <p className="eyebrow">Imports by Wilphil · Duty Calculator</p>
          <h2>Know the duty <em>before</em> you buy the car.</h2>
          <ul>
            <li><b>{FREE_DAILY_LIMIT} free checks</b> every day</li>
            <li>Your own dashboard: every car you check, saved</li>
            <li>Every car, motorcycle and tractor on KRA's CRSP list</li>
            <li>All 5 KRA taxes, line by line</li>
            <li>Port charges, clearance and imports from the Wilphil team</li>
          </ul>
        </aside>
        <section className="auth-card">
          <h1>{title}</h1>
          <p className="lede">{lede}</p>
          {children}
        </section>
      </div>
    </main>
  );
}

function GoogleButton({ next }: { next: string }) {
  if (!GOOGLE_SIGN_IN || !supabase) return null;
  return (
    <>
      <button type="button" className="btn ghost wide" onClick={() => supabase!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + next } })}>
        Continue with Google
      </button>
      <div className="or"><span>or</span></div>
    </>
  );
}

export function SignUpPage() {
  const { session, enabled } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (!enabled) return <Navigate to="/calculator" replace />;
  if (session && !sent) return <Navigate to={next} replace />;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    const phone = normalisePhone(form.phone);
    if (form.name.trim().length < 2) return setError("Enter your name.");
    if (!phone) return setError("Enter a Kenyan mobile number, such as 0712 345 678.");
    if (form.password.length < 8) return setError("Use a password of at least 8 characters.");
    setBusy(true);
    const { data, error } = await supabase!.auth.signUp({
      email: form.email.trim(), password: form.password,
      options: { data: { full_name: form.name.trim(), phone }, emailRedirectTo: location.origin + next },
    });
    setBusy(false);
    if (error) return setError(friendly(error.message));
    if (data.session) navigate(next, { replace: true }); else setSent(true);
  };

  if (sent) return (
    <AuthShell title="Check your email" lede={<>We sent a confirmation link to <b>{form.email}</b>. Open it on this device to start calculating.</>}>
      <p className="hint">No email after a minute? Check your spam folder, or <button className="linklike" onClick={() => setSent(false)}>use a different address</button>.</p>
    </AuthShell>
  );

  return (
    <AuthShell title="Create your free account" lede={<>Get {FREE_DAILY_LIMIT} free duty checks every day, saved to your dashboard. No card, no M-Pesa needed.</>}>
      <GoogleButton next={next} />
      <form className="auth-form" onSubmit={submit} noValidate>
        <label htmlFor="su-name">Full name<input id="su-name" autoComplete="name" value={form.name} onChange={set("name")} required /></label>
        <label htmlFor="su-email">Email<input id="su-email" type="email" autoComplete="email" value={form.email} onChange={set("email")} required /></label>
        <label htmlFor="su-phone">Phone<input id="su-phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="0712 345 678" value={form.phone} onChange={set("phone")} required />
          <span className="hint">For M-Pesa when you upgrade. We don't send marketing SMS.</span></label>
        <label htmlFor="su-pass">Password<input id="su-pass" type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={set("password")} required />
          <span className="hint">At least 8 characters.</span></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn wide" type="submit" disabled={busy}>{busy ? "Creating account…" : "Create free account"}</button>
      </form>
      <p className="switch">Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link></p>
      <p className="fine">By creating an account you agree that estimates are a guide and KRA's assessment at the port is final.</p>
    </AuthShell>
  );
}

export function SignInPage() {
  const { session, enabled } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!enabled) return <Navigate to="/calculator" replace />;
  if (session) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(friendly(error.message)); else navigate(next, { replace: true });
  };
  return (
    <AuthShell title="Welcome back" lede="Sign in to calculate and open your dashboard.">
      <GoogleButton next={next} />
      <form className="auth-form" onSubmit={submit}>
        <label htmlFor="si-email">Email<input id="si-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label htmlFor="si-pass">Password<input id="si-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <Link className="forgot" to="/forgot-password">Forgot password?</Link>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn wide" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="switch">New here? <Link to={`/signup?next=${encodeURIComponent(next)}`}>Create a free account</Link></p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { enabled } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  if (!enabled) return <Navigate to="/calculator" replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + "/reset-password" });
    if (error) setError(friendly(error.message)); else setSent(true);
  };
  return (
    <AuthShell title="Reset your password" lede={sent ? <>If <b>{email}</b> has an account, a reset link is on its way.</> : "Enter your email and we'll send you a link to set a new password."}>
      {!sent && (
        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="fp-email">Email<input id="fp-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn wide" type="submit">Send reset link</button>
        </form>
      )}
      <p className="switch"><Link to="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { session, enabled, ready } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), 2500); return () => clearTimeout(t); }, []);
  if (!enabled) return <Navigate to="/calculator" replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    if (password.length < 8) return setError("Use a password of at least 8 characters.");
    const { error } = await supabase!.auth.updateUser({ password });
    if (error) setError(friendly(error.message)); else navigate("/dashboard", { replace: true });
  };
  if (!session) return (
    <AuthShell title="Set a new password" lede={ready && waited ? "This reset link has expired or was already used." : "Checking your reset link…"}>
      {ready && waited && <p className="switch"><Link to="/forgot-password">Send a new link</Link></p>}
    </AuthShell>
  );
  return (
    <AuthShell title="Set a new password" lede="Choose a new password for your account.">
      <form className="auth-form" onSubmit={submit}>
        <label htmlFor="rp-pass">New password<input id="rp-pass" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn wide" type="submit">Save password</button>
      </form>
    </AuthShell>
  );
}
