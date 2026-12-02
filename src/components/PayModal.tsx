import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { normalisePhone } from "../lib/phone";
import { mpesaAvailable, paymentState, startPayment } from "../lib/pay";
import { whatsappLink } from "../lib/site";
import type { Plan } from "../lib/site";
import { fmtDate } from "./UsageBadge";

type Step = { s: "checking" } | { s: "off" } | { s: "form"; error?: string } | { s: "sending" } | { s: "waiting"; id: string; note: string } | { s: "paid"; expiresAt: string | null } | { s: "failed"; message: string };

/** Sent when a pass switches on, so the calculator can close its pop-up and finish the check that was blocked. */
export const PASS_ON_EVENT = "wilphil:pass-on";

/** Pay for a pass: enter the M-Pesa number, get the prompt on the phone, enter the PIN, and the pass switches on. */
export function PayModal({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { session, profile, refresh } = useAuth();
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState<Step>({ s: "form" });
  const token = session?.access_token ?? "";
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const onCalculator = pathname.startsWith("/calculator");
  const [countdown, setCountdown] = useState(4);

  // Paid: take them straight to where they calculate. On the calculator they stay with their car filled in
  // and the check they were trying runs; anywhere else they land on their dashboard.
  const goOn = () => {
    window.dispatchEvent(new CustomEvent(PASS_ON_EVENT));
    onClose();
    if (!onCalculator) navigate("/dashboard?pass=on");
  };
  const goOnRef = useRef(goOn);
  goOnRef.current = goOn;
  useEffect(() => {
    if (step.s !== "paid") return;
    setCountdown(4);
    const t = setInterval(() => setCountdown((c) => {
      if (c <= 1) { clearInterval(t); goOnRef.current(); return 0; }
      return c - 1;
    }), 1000);
    return () => clearInterval(t);
  }, [step.s]);

  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (plan && !d.open) {
      setStep({ s: "checking" }); setPhone((p) => p || profile?.phone || ""); d.showModal();
      void mpesaAvailable().then((on) => setStep((cur) => (cur.s === "checking" ? (on ? { s: "form" } : { s: "off" }) : cur)));
    }
    else if (!plan && d.open) d.close();
  }, [plan, profile?.phone]);

  // Watch the payment every 3 seconds until Safaricom answers (about 2 minutes at most).
  useEffect(() => {
    if (step.s !== "waiting") return;
    let stop = false, tries = 0;
    const tick = async () => {
      if (stop) return;
      const p = await paymentState(token, step.id);
      if (stop) return;
      if (p?.status === "paid") { setStep({ s: "paid", expiresAt: p.expiresAt ?? null }); void refresh(); return; }
      if (p?.status === "failed") { setStep({ s: "failed", message: p.message || "The payment didn't go through." }); return; }
      if (++tries > 50) { setStep({ s: "failed", message: "We didn't hear back from M-Pesa. If money left your account, message us on WhatsApp with the M-Pesa code and we'll switch your pass on." }); return; }
      setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 4000);
    return () => { stop = true; clearTimeout(t); };
  }, [step, token, refresh]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    if (!normalisePhone(phone)) { setStep({ s: "form", error: "Enter your M-Pesa number, such as 0712 345 678." }); return; }
    setStep({ s: "sending" });
    const r = await startPayment(token, plan.id, phone);
    setStep(r.ok ? { s: "waiting", id: r.data.id, note: r.data.message } : { s: "failed", message: r.message });
  };

  const price = plan ? `KES ${plan.price.toLocaleString("en-KE")}` : "";
  // "Day Pass" already says pass: no "Day Pass pass"
  const passName = plan ? (/pass$/i.test(plan.name) ? plan.name : `${plan.name} pass`) : "";
  return (
    <dialog ref={ref} className="limit-modal pay-modal" onClose={onClose} aria-labelledby="payTitle">
      <div className="limit-body">
        <button className="close" type="button" onClick={onClose} aria-label="Close">×</button>
        {plan && <>
          <span className="eyebrow">Pay with M-Pesa</span>
          <h2 id="payTitle">{passName}, {price}</h2>

          {step.s === "checking" && (
            <div className="pay-wait" aria-live="polite"><span className="spinner" aria-hidden="true" /><p className="lede">Getting M-Pesa ready…</p></div>
          )}

          {step.s === "off" && (
            <div className="pay-failed" aria-live="polite">
              <p className="pay-error" role="alert">Paying by M-Pesa prompt isn't available right now.</p>
              <p className="lede">Send us a WhatsApp for the {passName} and we'll switch it on for your account as soon as you've paid.</p>
              <a className="btn" target="_blank" rel="noopener"
                href={whatsappLink(`Hi Wilphil, I'd like the ${passName} (${price}) for the duty calculator.${session?.user.email ? ` My account email is ${session.user.email}.` : ""}`)}>Message us on WhatsApp</a>
            </div>
          )}

          {(step.s === "form" || step.s === "sending") && (
            <form onSubmit={send} className="pay-form">
              <p className="lede">We'll send a payment prompt to your phone. Enter your M-Pesa PIN there and your pass switches on right away.</p>
              <label>M-Pesa number
                <input type="tel" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={step.s === "sending"} autoFocus />
              </label>
              {step.s === "form" && step.error && <p className="pay-error" role="alert">{step.error}</p>}
              <button className="btn" type="submit" disabled={step.s === "sending"}>{step.s === "sending" ? "Sending the prompt…" : `Send M-Pesa prompt for ${price}`}</button>
              <p className="hint">Paid to Imports by Wilphil. You'll get an M-Pesa SMS as your receipt.</p>
            </form>
          )}

          {step.s === "waiting" && (
            <div className="pay-wait" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              <p className="lede"><b>Check your phone.</b> {step.note}</p>
              <p className="hint">Keep this window open. It updates by itself once you've paid.</p>
            </div>
          )}

          {step.s === "paid" && (
            <div className="pay-done" aria-live="polite">
              <p className="lede"><b>Payment received. Your {passName} is on.</b> {step.expiresAt ? `Unlimited calculations until ${fmtDate(step.expiresAt)}.` : "Unlimited calculations, for life."}</p>
              <p className="hint">{onCalculator ? "Taking you back to your calculation" : "Taking you to your dashboard"} in {countdown}…</p>
              <button className="btn" type="button" onClick={goOn}>{onCalculator ? "Continue calculating" : "Go to my dashboard"}</button>
            </div>
          )}

          {step.s === "failed" && (
            <div className="pay-failed" aria-live="polite">
              <p className="pay-error" role="alert">{step.message}</p>
              <button className="btn" type="button" onClick={() => setStep({ s: "form" })}>Try again</button>
            </div>
          )}
        </>}
      </div>
    </dialog>
  );
}
