// The calculate endpoint: the guest check, device-tied free tier, daily limit, repeats, paid plans and open mode.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleCalculate, type Store } from "./handler";
import { calcKey, parseRequest, rowsFrom, type RawData } from "./calc";
import { FREE_DAILY_LIMIT, nairobiDay, nextReset } from "../lib/quota";
import { networkOf } from "./device";

const rows = rowsFrom(JSON.parse(readFileSync("data/crsp.json", "utf8")) as RawData);
const harrier = rows.findIndex((r) => r.make === "TOYOTA" && r.model === "HARRIER PROGRESS" && r.engine === "1996cc" && r.crsp);
const NOW = new Date("2026-12-02T09:00:00Z");

/** In-memory twin of the SQL functions in supabase/migrations. */
function memoryStore(opts: { paid?: string[] } = {}) {
  const keyToDevice = new Map<string, string>();
  const guestKey = new Map<string, string>();
  const userDevices = new Set<string>();
  const usage = new Map<string, string[]>();
  const devUsage = new Map<string, string[]>();
  const saved: { userId: string | null; deviceId: string }[] = [];
  let n = 0;
  const hasAccount = (d: string) => [...userDevices].some((x) => x.endsWith("|" + d));
  const store: Store = {
    async userFor(token) { return token.startsWith("user-") ? token : null; },
    async resolveDevice(keys) {
      const d = keys.map((k) => keyToDevice.get(k)).find(Boolean) ?? `dev-${++n}`;
      for (const k of keys) if (!keyToDevice.has(k)) keyToDevice.set(k, d);
      return d;
    },
    async useGuestCheck(d, key) {
      const g = guestKey.get(d), acct = hasAccount(d);
      if (g === key) return { allowed: true, charged: false, hasAccount: acct };
      if (g || acct) return { allowed: false, charged: false, hasAccount: acct };
      guestKey.set(d, key);
      return { allowed: true, charged: true, hasAccount: false };
    },
    async useCalculation(userId, d, day, key, limit) {
      userDevices.add(`${userId}|${d}`);
      for (const s of saved) if (s.deviceId === d && s.userId === null) s.userId = userId;
      const unlimited = opts.paid?.includes(userId) ?? false;
      const keys = usage.get(`${userId}|${day}`) ?? [], dkeys = devUsage.get(`${d}|${day}`) ?? [];
      const u = (used: number) => ({ used, limit, remaining: unlimited ? null : Math.max(0, limit - used), plan: unlimited ? "YEAR" : "FREE", planExpiresAt: null });
      const used = Math.max(keys.length, dkeys.length);
      if (keys.includes(key)) return { allowed: true, charged: false, usage: u(used) };
      if (!unlimited && keys.length >= limit) return { allowed: false, charged: false, reason: "ACCOUNT", usage: u(used) };
      if (!unlimited && dkeys.length >= limit && !dkeys.includes(key)) return { allowed: false, charged: false, reason: "DEVICE", usage: u(used) };
      if (!unlimited && !dkeys.includes(key)) devUsage.set(`${d}|${day}`, [...dkeys, key]);
      usage.set(`${userId}|${day}`, [...keys, key]);
      return { allowed: true, charged: true, usage: u(Math.max(keys.length + 1, (devUsage.get(`${d}|${day}`) ?? []).length)) };
    },
    async status(userId, d) {
      if (userId) userDevices.add(`${userId}|${d}`);
      return { usage: null, guest: { used: guestKey.has(d), hasAccount: hasAccount(d) } };
    },
    async saveCalculation(owner) { saved.push({ ...owner }); },
  };
  return { store, saved };
}

/** A phone or computer: its own cookie, page id and fingerprint. */
const device = (name: string) => ({
  cookie: `wp_dev=cookie-${name}-0000000000`, "x-wp-device": `local-${name}-000000000`, "x-wp-fp": "ab".repeat(8) + name.length.toString(16).padStart(2, "0"),
});

const call = (store: Store | null, body: object, token?: string, now = NOW, dev: Record<string, string> = device("phone")) =>
  handleCalculate(new Request("https://x/api/calculate", {
    method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", "x-nf-client-connection-ip": "41.90.1.20", ...dev, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  }), rows, store, now);

const car = (yom: number) => ({ vehicleId: harrier, yom, importYear: 2026, importType: "direct" });

describe("without an account", () => {
  it("gives one free check per device", async () => {
    const { store, saved } = memoryStore();
    const a = await call(store, car(2019));
    expect(a.status).toBe(200);
    expect(Math.round((await a.json()).result.total)).toBe(1019062);
    const b = await call(store, car(2020));
    expect(b.status).toBe(401);
    expect((await b.json()).reason).toBe("GUEST_USED");
    expect(saved).toEqual([{ userId: null, deviceId: "dev-1" }]);
  });

  it("lets the same free check be opened again", async () => {
    const { store } = memoryStore();
    await call(store, car(2019));
    const again = await call(store, car(2019));
    expect(again.status).toBe(200);
    expect((await again.json()).charged).toBe(false);
  });

  it("still knows the device after cookies and storage are cleared", async () => {
    const { store } = memoryStore();
    await call(store, car(2019));
    const cleared = await call(store, car(2020), undefined, NOW, { "x-wp-fp": device("phone")["x-wp-fp"] });
    expect(cleared.status).toBe(401);
  });

  it("treats the same phone model on another network as another device", async () => {
    const { store } = memoryStore();
    await call(store, car(2019));
    const other = await handleCalculate(new Request("https://x/api/calculate", {
      method: "POST", body: JSON.stringify(car(2020)),
      headers: { "content-type": "application/json", "x-nf-client-connection-ip": "105.160.3.9", "x-wp-fp": device("phone")["x-wp-fp"] },
    }), rows, store, NOW);
    expect(other.status).toBe(200);
  });

  it("sets a device cookie when there is none", async () => {
    const r = await call(memoryStore().store, car(2019), undefined, NOW, {});
    expect(r.headers.get("set-cookie")).toMatch(/^wp_dev=[\w-]+; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax; Secure$/);
  });

  it("asks a device that has signed in before to sign in, not use a guest check", async () => {
    const { store } = memoryStore();
    await call(store, car(2019), "user-1");
    const r = await call(store, car(2020));
    expect(r.status).toBe(401);
    expect((await r.json()).reason).toBe("HAS_ACCOUNT");
  });
});

describe("with a free account", () => {
  it(`allows ${FREE_DAILY_LIMIT} calculations a day, then stops`, async () => {
    const { store, saved } = memoryStore();
    const a = await (await call(store, car(2019), "user-1")).json();
    expect(Math.round(a.result.total)).toBe(1019062);
    expect(a.vehicle.crsp).toBeGreaterThan(0);
    expect(a.usage.remaining).toBe(1);
    const b = await (await call(store, car(2020), "user-1")).json();
    expect(b.usage.remaining).toBe(0);
    const c = await call(store, car(2021), "user-1");
    expect(c.status).toBe(402);
    const body = await c.json();
    expect(body.error).toBe("LIMIT_REACHED");
    expect(body.reason).toBe("ACCOUNT");
    expect(saved).toHaveLength(2);
  });

  it("moves the guest check into the new account", async () => {
    const { store, saved } = memoryStore();
    await call(store, car(2019));
    await call(store, car(2020), "user-1");
    expect(saved.map((s) => s.userId)).toEqual(["user-1", "user-1"]);
  });

  it("stops a second account on the same device", async () => {
    const { store } = memoryStore();
    await call(store, car(2019), "user-1");
    await call(store, car(2020), "user-1");
    const r = await call(store, car(2021), "user-2");
    expect(r.status).toBe(402);
    expect((await r.json()).reason).toBe("DEVICE");
  });

  it("lets the same account calculate on its own second device until the account limit", async () => {
    const { store } = memoryStore();
    await call(store, car(2019), "user-1", NOW, device("phone"));
    expect((await call(store, car(2020), "user-1", NOW, device("laptop"))).status).toBe(200);
    expect((await call(store, car(2021), "user-1", NOW, device("laptop"))).status).toBe(402);
  });

  it("does not charge again for a repeat on the same day", async () => {
    const { store } = memoryStore();
    await call(store, car(2019), "user-1");
    await call(store, car(2020), "user-1");
    const again = await call(store, car(2019), "user-1");
    expect(again.status).toBe(200);
    expect((await again.json()).charged).toBe(false);
  });

  it("resets the next Nairobi day", async () => {
    const { store } = memoryStore();
    await call(store, car(2019), "user-1");
    await call(store, car(2020), "user-1");
    const tomorrow = await call(store, car(2021), "user-1", new Date("2026-12-02T21:30:00Z")); // 00:30 in Nairobi
    expect(tomorrow.status).toBe(200);
  });

  it("keeps separate people on separate devices apart", async () => {
    const { store } = memoryStore();
    await call(store, car(2019), "user-1", NOW, device("phone"));
    await call(store, car(2020), "user-1", NOW, device("phone"));
    expect((await call(store, car(2021), "user-2", NOW, device("laptop"))).status).toBe(200);
  });

  it("does not limit a paid plan", async () => {
    const { store } = memoryStore({ paid: ["user-9"] });
    for (const y of [2019, 2020, 2021, 2022, 2023]) {
      const r = await call(store, car(y), "user-9");
      expect(r.status).toBe(200);
      expect((await r.json()).usage.remaining).toBeNull();
    }
  });

  it("asks an expired session to sign in again", async () => {
    const r = await call(memoryStore().store, car(2019), "expired-token");
    expect(r.status).toBe(401);
    expect((await r.json()).reason).toBe("EXPIRED");
  });

  it("rejects a bad vehicle id without charging", async () => {
    const { store } = memoryStore();
    const r = await call(store, { ...car(2019), vehicleId: 999999 }, "user-1");
    expect(r.status).toBe(400);
    expect((await (await call(store, car(2019), "user-1")).json()).usage.remaining).toBe(1);
  });
});

describe("status for the page", () => {
  it("reports whether the guest check is used", async () => {
    const { store } = memoryStore();
    const get = async () => (await handleCalculate(new Request("https://x/api/calculate", { headers: device("phone") }), rows, store, NOW)).json();
    expect((await get()).guest.used).toBe(false);
    await call(store, car(2019));
    expect((await get()).guest.used).toBe(true);
  });
});

describe("calculate endpoint without accounts", () => {
  it("calculates for anyone", async () => {
    const r = await call(null, car(2019));
    expect(r.status).toBe(200);
    expect(Math.round((await r.json()).result.total)).toBe(1019062);
  });
});

describe("helpers", () => {
  it("groups addresses by network", () => {
    expect(networkOf("41.90.1.20")).toBe("41.90.1");
    expect(networkOf("2c0f:fe38:2001:1::5")).toBe("2c0f:fe38:2001");
    expect(networkOf("::ffff:41.90.1.20")).toBe("41.90.1");
  });
  it("uses the Nairobi calendar day", () => {
    expect(nairobiDay(new Date("2026-12-02T20:59:00Z"))).toBe("2026-12-02");
    expect(nairobiDay(new Date("2026-12-02T21:00:00Z"))).toBe("2026-12-03");
  });
  it("resets at midnight Nairobi", () => expect(nextReset(NOW).toISOString()).toBe("2026-12-02T21:00:00.000Z"));
  it("treats empty months as not given", () => {
    const r = parseRequest({ vehicleId: 1, yom: 2019, mom: "", importYear: 2026, importMonth: 0, importType: "direct" }, 10, 2026);
    expect(typeof r === "string" ? r : calcKey(r)).toBe("1|2019|0|2026|0|direct");
  });
});
