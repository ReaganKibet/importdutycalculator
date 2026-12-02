import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { nextReset } from "../lib/quota";
import { ALL_PLANS as PLANS } from "../lib/site";

export const planName = (id: string) => PLANS.find((p) => p.id === id)?.name ?? id;
export const fmtDate = (iso: string) => new Date(iso).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });

/** "2 free calculations left today", or the paid plan and when it ends. */
export function UsageBadge() {
  const { enabled, session, usage } = useAuth();
  if (!enabled || !session || !usage) return null;
  if (usage.remaining === null)
    return <span className="usage paid">{planName(usage.plan)} · unlimited{usage.planExpiresAt ? ` until ${fmtDate(usage.planExpiresAt)}` : ""}</span>;
  const dots = Array.from({ length: usage.limit }, (_, i) => <i key={i} className={i < usage.limit - (usage.remaining ?? 0) ? "used" : ""} />);
  return (
    <span className={`usage${usage.remaining === 0 ? " out" : ""}`}>
      <span className="dots" aria-hidden="true">{dots}</span>
      {usage.remaining === 0
        ? <>No free calculations left today · resets {fmtDate(nextReset().toISOString())} · <Link to="/dashboard#plans">Upgrade</Link></>
        : <>{usage.remaining} free calculation{usage.remaining === 1 ? "" : "s"} left today</>}
    </span>
  );
}
