// Recognising a phone or computer, so the free tier belongs to the device and not only to the email address.
// Three signals, strongest first:
//   c: a long-lived cookie the server sets (HttpOnly, the page can't read or clear it by script)
//   l: an id the page keeps in localStorage and sends as x-wp-device
//   f: a browser fingerprint hash (screen, GPU, fonts, time zone…) sent as x-wp-fp, joined with the network
//      the request comes from, so two identical phones on different networks are not confused.
// Clearing cookies and storage still leaves the fingerprint on the same network; switching both network and browser
// does get a fresh device. It is a strong deterrent, not a guarantee.

export const DEVICE_COOKIE = "wp_dev";
const ID = /^[A-Za-z0-9-]{16,64}$/;
const FP = /^[a-f0-9]{16,64}$/;

export interface DeviceSignals { keys: string[]; setCookie: string | null }

function cookie(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** The network a request came from: the /24 for IPv4, the /48 for IPv6. */
export function networkOf(ip: string): string {
  ip = ip.trim();
  if (!ip) return "";
  if (ip.includes(".") && !ip.includes(":")) return ip.split(".").slice(0, 3).join(".");
  const v4 = ip.match(/::ffff:(\d+\.\d+\.\d+)\.\d+$/i);
  if (v4) return v4[1];
  return ip.toLowerCase().split(":").slice(0, 3).join(":");
}

export function clientIp(request: Request): string {
  return request.headers.get("x-nf-client-connection-ip")
    ?? request.headers.get("x-forwarded-for")?.split(",")[0]
    ?? request.headers.get("x-real-ip") ?? "";
}

export function deviceSignals(request: Request, newId: () => string = () => crypto.randomUUID()): DeviceSignals {
  const keys: string[] = [];
  let setCookie: string | null = null;
  let c = cookie(request.headers.get("cookie"), DEVICE_COOKIE);
  if (!c || !ID.test(c)) {
    c = newId();
    const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
    setCookie = `${DEVICE_COOKIE}=${c}; Path=/; Max-Age=63072000; HttpOnly; SameSite=Lax${secure}`;
  }
  keys.push("c:" + c);
  const l = request.headers.get("x-wp-device");
  if (l && ID.test(l)) keys.push("l:" + l);
  const f = request.headers.get("x-wp-fp")?.toLowerCase();
  if (f && FP.test(f)) keys.push(`f:${f}@${networkOf(clientIp(request)) || "?"}`);
  return { keys, setCookie };
}
