import { useEffect, useState, type RefObject } from "react";
import { num } from "../lib/format";
import { useTween } from "../lib/useTween";

/** On phones the slip sits below the form, so the running total follows the reader until the slip is in view. */
export function MobileTotalBar({ total, target }: { total: number; target: RefObject<HTMLElement> }) {
  const [hidden, setHidden] = useState(false);
  const shown = useTween(total);
  useEffect(() => {
    const el = target.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [target]);
  return (
    <div className={`total-bar${hidden ? " is-hidden" : ""}`} aria-hidden={hidden}>
      <div><span className="label">KRA taxes</span><span className="amt"><small>KES</small>{num(shown)}</span></div>
      <button type="button" className="btn" tabIndex={hidden ? -1 : 0}
        onClick={() => target.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>See breakdown</button>
    </div>
  );
}
