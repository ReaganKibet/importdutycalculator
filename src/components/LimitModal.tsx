import { useEffect, useRef } from "react";
import { nextReset, type LimitReason } from "../lib/quota";
import { fmtDate } from "./UsageBadge";
import { PlanCards } from "./PlanCards";

/** Shown when today's free calculations are used up. */
export function LimitModal({ open, reason = "ACCOUNT", onClose }: { open: boolean; reason?: LimitReason; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal(); else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="limit-modal" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="limitTitle">
      <div className="limit-body">
        <button className="close" type="button" onClick={onClose} aria-label="Close">×</button>
        <span className="eyebrow">Today's free calculations are used</span>
        <h2 id="limitTitle">Keep calculating with a pass.</h2>
        <p className="lede">
          {reason === "DEVICE"
            ? <>This phone or computer has already used today's free calculations, on another account. Free checks belong to the device as well as the account, so a new account doesn't add more. </>
            : null}
          Free calculations come back at {fmtDate(nextReset().toISOString())}. Need more today? Pick a pass and pay by M-Pesa.
        </p>
        <PlanCards compact />
        <p className="hint">M-Pesa checkout on the site is coming. For now, tap a plan to message us on WhatsApp and we'll switch it on for your account.</p>
      </div>
    </dialog>
  );
}
