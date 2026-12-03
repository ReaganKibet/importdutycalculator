// /api/track: the site's own visit counter. The page sends one small beacon per page view, and one when someone
// taps WhatsApp, calls, or goes to Wilphil's main website. No cookies and no third parties: the page sends the random
// browser id it already keeps for the calculator, and the server stores only a hash of it.
//
// Stored per event: kind, page path, a hash of the browser id, a per-tab visit id, where the visit came from (on the
// first page of a visit), phone/tablet/computer, the operating system, and the country and city Netlify sees.
// Never stored: the IP address, the full browser string, or anything typed on the page.

export const EVENT_KINDS = ["view", "whatsapp", "call", "email", "wilphil"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface SiteEvent {
  kind: EventKind;
  visitor: string;
  session: string;
  path: string;
  landing: boolean;
  source: string | null;
  referrer: string | null;
  device: "mobile" | "tablet" | "desktop";
  os: string;
  country: string | null;
  city: string | null;
}

export interface TrackStore {
  save(e: SiteEvent): Promise<void>;
}

/** What Netlify passes as the second argument to a function: only the bits used here. */
export interface Geo { country?: { code?: string; name?: string }; city?: string }

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|go-http|java\/|facebookexternalhit|whatsapp\/|embedly|vercel|netlify/i;

export function isBot(ua: string): boolean {
  return !ua || BOT.test(ua);
}

export function deviceOf(ua: string): SiteEvent["device"] {
  if (/ipad|tablet|kindle|silk|playbook/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

export function osOf(ua: string): string {
  if (/android/i.test(ua)) return "Android";
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if (/windows/i.test(ua)) return "Windows";
  if (/mac os x|macintosh/i.test(ua)) return "Mac";
  if (/cros/i.test(ua)) return "ChromeOS";
  if (/linux/i.test(ua)) return "Linux";
  return "Other";
}

/** The host a visit came from, without "www." and never this site itself. */
export function hostOf(referrer: string, ownHost: string): string | null {
  try {
    const h = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    const own = ownHost.toLowerCase().replace(/^www\./, "");
    return !h || h === own ? null : h;
  } catch { return null; }
}

const SOURCES: [RegExp, string][] = [
  [/(^|\.)google\./, "Google"], [/(^|\.)bing\.com$/, "Bing"], [/duckduckgo|yahoo\.|yandex|ecosia|brave\.com/, "Other search"],
  [/(^|\.)(facebook|fb)\.com$|^m\.facebook|^l\.facebook|^lm\.facebook/, "Facebook"], [/instagram\.com$/, "Instagram"],
  [/whatsapp\.com$|^wa\.me$|^l\.wl\.co$/, "WhatsApp"], [/tiktok\.com$/, "TikTok"], [/^t\.co$|(^|\.)x\.com$|twitter\.com$/, "X (Twitter)"],
  [/youtube\.com$|youtu\.be$/, "YouTube"], [/linkedin\.com$|lnkd\.in$/, "LinkedIn"], [/importsbywilphil/, "Wilphil website"],
  [/chatgpt\.com$|openai\.com$|perplexity\.ai$|claude\.ai$|gemini\.google/, "AI assistants"],
];

/** A friendly name for where a visit came from: the ?utm_source= tag if the link had one, else the referring site. */
export function sourceOf(utm: string | null, refHost: string | null): string {
  const tag = (utm ?? "").trim().toLowerCase();
  if (tag) {
    for (const [re, name] of SOURCES) if (re.test(tag) || tag === name.toLowerCase()) return name;
    if (tag === "fb" || tag === "ig") return tag === "fb" ? "Facebook" : "Instagram";
    if (tag === "wa") return "WhatsApp";
    return tag.slice(0, 40);
  }
  if (!refHost) return "Direct";
  for (const [re, name] of SOURCES) if (re.test(refHost)) return name;
  return refHost.slice(0, 60);
}

async function hash(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("wilphil-visits|" + text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

const ok = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function handleTrack(request: Request, store: TrackStore | null, geo: Geo | undefined): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  // Always answer 204, so a broken tracker never shows up as an error on the site.
  if (!store) return ok();
  const ua = request.headers.get("user-agent") || "";
  if (isBot(ua)) return ok();

  let b: Record<string, unknown>;
  try { b = JSON.parse((await request.text()).slice(0, 4000)); } catch { return ok(); }
  const kind = EVENT_KINDS.find((k) => k === b.k);
  const visitorId = str(b.v, 64);
  const session = str(b.s, 64);
  let path = str(b.p, 200) || "/";
  if (!kind || !/^[A-Za-z0-9-]{8,64}$/.test(visitorId) || !/^[A-Za-z0-9-]{8,64}$/.test(session)) return ok();
  if (!path.startsWith("/")) path = "/" + path;
  path = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (path.startsWith("/admin")) return ok(); // the owner's own page doesn't count as a visit

  const landing = b.l === true;
  const ownHost = new URL(request.url).hostname;
  const refHost = landing ? hostOf(str(b.r, 500), ownHost) : null;

  try {
    await store.save({
      kind, visitor: await hash(visitorId), session: await hash(session), path, landing,
      source: landing ? sourceOf(str(b.u, 60) || null, refHost) : null,
      referrer: refHost,
      device: deviceOf(ua), os: osOf(ua),
      country: geo?.country?.code?.slice(0, 2) || null,
      city: geo?.city?.slice(0, 60) || null,
    });
  } catch { /* a lost page view is fine */ }
  return ok();
}
