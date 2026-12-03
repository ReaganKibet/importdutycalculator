// The visit counter: real browsers are counted with the right details, bots and junk are dropped silently.
import { describe, expect, it } from "vitest";
import { deviceOf, handleTrack, hostOf, isBot, osOf, sourceOf, type SiteEvent } from "./track";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A146P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function store() {
  const saved: SiteEvent[] = [];
  return { saved, s: { async save(e: SiteEvent) { saved.push(e); } } };
}
const req = (body: unknown, ua = ANDROID, url = "https://importsbywilphil.co.ke/api/track") =>
  new Request(url, { method: "POST", headers: { "user-agent": ua, "content-type": "text/plain" }, body: typeof body === "string" ? body : JSON.stringify(body) });
const ids = { v: "0b6f1c1e-6c0a-4f0e-9d7e-1f6d2b7a9c11", s: "5a1d9e2c-2a4b-4c7d-8e9f-0a1b2c3d4e5f" };

describe("visit counter", () => {
  it("saves a landing page view with its source, device and place, hashing the ids", async () => {
    const { s, saved } = store();
    const r = await handleTrack(req({ k: "view", p: "/calculator?x=1", l: true, r: "https://www.google.com/", ...ids }), s, { country: { code: "KE" }, city: "Nairobi" });
    expect(r.status).toBe(204);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ kind: "view", path: "/calculator", landing: true, source: "Google", referrer: "google.com", device: "mobile", os: "Android", country: "KE", city: "Nairobi" });
    expect(saved[0].visitor).toMatch(/^[0-9a-f]{32}$/);
    expect(saved[0].visitor).not.toContain(ids.v);
  });

  it("uses the utm_source tag over the referrer, and calls a visit with no referrer Direct", async () => {
    expect(sourceOf("facebook", "google.com")).toBe("Facebook");
    expect(sourceOf("fb", null)).toBe("Facebook");
    expect(sourceOf("Newsletter", null)).toBe("newsletter");
    expect(sourceOf(null, null)).toBe("Direct");
    expect(sourceOf(null, "l.facebook.com")).toBe("Facebook");
    expect(sourceOf(null, "l.wl.co")).toBe("WhatsApp");
    expect(sourceOf(null, "importsbywilphil.co.ke")).toBe("Wilphil website");
    expect(sourceOf(null, "kenyacars.co.ke")).toBe("kenyacars.co.ke");
  });

  it("ignores the site's own pages as a referrer, and only records a source on the first page of a visit", async () => {
    expect(hostOf("https://www.importsbywilphil.co.ke/calculator", "importsbywilphil.co.ke")).toBeNull();
    const { s, saved } = store();
    await handleTrack(req({ k: "view", p: "/dashboard", r: "https://google.com/", ...ids }), s, undefined);
    expect(saved[0]).toMatchObject({ landing: false, source: null, referrer: null, country: null });
  });

  it("counts WhatsApp taps", async () => {
    const { s, saved } = store();
    await handleTrack(req({ k: "whatsapp", p: "/calculator", ...ids }, WINDOWS), s, undefined);
    expect(saved[0]).toMatchObject({ kind: "whatsapp", device: "desktop", os: "Windows" });
  });

  it("drops bots, the admin page, unknown kinds and junk without an error", async () => {
    const { s, saved } = store();
    for (const r of [
      req({ k: "view", p: "/", ...ids }, "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"),
      req({ k: "view", p: "/", ...ids }, "facebookexternalhit/1.1"),
      req({ k: "view", p: "/", ...ids }, ""),
      req({ k: "view", p: "/admin", ...ids }),
      req({ k: "purchase", p: "/", ...ids }),
      req({ k: "view", p: "/", v: "x", s: ids.s }),
      req("not json"),
    ]) expect((await handleTrack(r, s, undefined)).status).toBe(204);
    expect(saved).toHaveLength(0);
    expect((await handleTrack(new Request("https://x/api/track"), s, undefined)).status).toBe(405);
  });

  it("answers 204 even when accounts aren't set up or saving fails", async () => {
    expect((await handleTrack(req({ k: "view", p: "/", ...ids }), null, undefined)).status).toBe(204);
    const broken = { async save() { throw new Error("db down"); } };
    expect((await handleTrack(req({ k: "view", p: "/", ...ids }), broken, undefined)).status).toBe(204);
  });

  it("tells phones, tablets and computers apart", () => {
    expect([deviceOf(ANDROID), deviceOf(IPAD), deviceOf(WINDOWS)]).toEqual(["mobile", "tablet", "desktop"]);
    expect(osOf(IPAD)).toBe("iOS");
    expect(isBot(WINDOWS)).toBe(false);
  });
});
