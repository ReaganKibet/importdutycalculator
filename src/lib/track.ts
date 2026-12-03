// The site's own visit counter (see src/server/track.ts). One beacon per page view, and one when someone taps
// WhatsApp, calls, emails or opens Wilphil's main website. No cookies; the owner can switch it off for their browser.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { SITE } from "./site";

const OFF_KEY = "wp_notrack";
const SESSION_KEY = "wp_visit";

export function trackingOff(): boolean {
  try { return localStorage.getItem(OFF_KEY) === "1"; } catch { return false; }
}
/** Stops counting this browser, e.g. the owner's own phone. */
export function setTrackingOff(off: boolean) {
  try { if (off) localStorage.setItem(OFF_KEY, "1"); else localStorage.removeItem(OFF_KEY); } catch { /* private mode */ }
}

function browserId(): string {
  // The same id the calculator uses (src/lib/device.ts), so one phone is one visitor.
  try {
    let id = localStorage.getItem("wp_did");
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) { id = crypto.randomUUID(); localStorage.setItem("wp_did", id); }
    return id;
  } catch { return ""; }
}

/** A visit is one tab; it starts again after 30 minutes without a page view. */
function visit(): { id: string; first: boolean } {
  try {
    const now = Date.now();
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null") as { id: string; at: number } | null;
    const fresh = !saved || now - saved.at > 30 * 60_000;
    const id = fresh ? crypto.randomUUID() : saved!.id;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
    return { id, first: fresh };
  } catch { return { id: "", first: false }; }
}

function send(kind: string, path: string) {
  if (trackingOff() || (navigator as Navigator & { webdriver?: boolean }).webdriver) return;
  if (path.startsWith("/admin")) return;
  const v = browserId();
  // A page view keeps the visit alive (or starts a new one); a tap belongs to the visit already under way.
  const s = kind === "view" ? visit() : { id: currentVisit(), first: false };
  if (!v || !s.id) return;
  const body: Record<string, unknown> = { k: kind, p: path, v, s: s.id };
  if (s.first) {
    body.l = true;
    body.r = document.referrer;
    body.u = new URLSearchParams(location.search).get("utm_source") ?? undefined;
  }
  const json = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.("/api/track", new Blob([json], { type: "text/plain" }))) return;
  } catch { /* fall through */ }
  void fetch("/api/track", { method: "POST", body: json, keepalive: true, headers: { "content-type": "text/plain" } }).catch(() => {});
}

function currentVisit(): string {
  try { return (JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null") as { id: string } | null)?.id ?? visit().id; }
  catch { return ""; }
}

/** What kind of tap a link is, or null for links that aren't counted. */
export function linkKind(href: string): string | null {
  if (/^https?:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(href)) return "whatsapp";
  if (/^tel:/i.test(href)) return "call";
  if (/^mailto:/i.test(href)) return "email";
  try { if (new URL(href).hostname.replace(/^www\./, "") === new URL(SITE.website).hostname.replace(/^www\./, "")) return "wilphil"; } catch { /* relative */ }
  return null;
}

/** Counts page views on every route change, and taps on contact links anywhere on the site. Mount once. */
export function useVisitCounter() {
  const { pathname } = useLocation();
  useEffect(() => { send("view", pathname); }, [pathname]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const kind = a && linkKind(a.href);
      if (kind) send(kind, location.pathname);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
}
