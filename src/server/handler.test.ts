// The calculate endpoint: sign-in, the free daily limit, repeats, paid plans and open mode.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleCalculate, type Store } from "./handler";
import { calcKey, parseRequest, rowsFrom, type RawData } from "./calc";
import { FREE_DAILY_LIMIT, nairobiDay, nextReset } from "../lib/quota";

const rows = rowsFrom(JSON.parse(readFileSync("data/crsp.json", "utf8")) as RawData);
const harrier = rows.findIndex((r) => r.make === "TOYOTA" && r.model === "HARRIER PROGRESS" && r.engine === "1996cc" && r.crsp);
const NOW = new Date("2026-12-02T09:00:00Z");

/** In-memory twin of the use_calculation SQL function. */
function memoryStore(opts: { paid?: string[] } = {}) {
  const usage = new Map<string, string[]>();
  const saved: unknown[] = [];
  const store: Store = {
    async userFor(token) { return token.startsWith("user-") ? token : null; },
    async useCalculation(userId, day, key, limit) {
      const k = `${userId}|${day}`, keys = usage.get(k) ?? [];
      const unlimited = opts.paid?.includes(userId) ?? false;
      const usageOf = (n: number) => ({ used: n, limit, remaining: unlimited ? null : Math.max(0, limit - n), plan: unlimited ? "MONTH" : "FREE", planExpiresAt: null });
      if (keys.includes(key)) return { allowed: true, charged: false, usage: usageOf(keys.length) };
      if (!unlimited && keys.length >= limit) return { allowed: false, charged: false, usage: usageOf(keys.length) };
      usage.set(k, [...keys, key]);
      return { allowed: true, charged: true, usage: usageOf(keys.length + 1) };
    },
    async saveCalculation(...args) { saved.push(args); },
  };
  return { store, saved };
}

const call = (store: Store | null, body: object, token?: string, now = NOW) =>
  handleCalculate(new Request("http://x/api/calculate", {
    method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  }), rows, store, now);

const car = (yom: number) => ({ vehicleId: harrier, yom, importYear: 2026, importType: "direct" });

describe("calculate endpoint with accounts", () => {
  it("asks guests to sign in", async () => {
    const res = await call(memoryStore().store, car(2019));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("SIGN_IN");
  });

  it(`allows ${FREE_DAILY_LIMIT} free calculations, then stops`, async () => {
    const { store, saved } = memoryStore();
    const a = await (await call(store, car(2019), "user-1")).json();
    expect(Math.round(a.result.total)).toBe(1164642);
    expect(a.vehicle.crsp).toBeGreaterThan(0);
    expect(a.usage.remaining).toBe(1);
    const b = await (await call(store, car(2020), "user-1")).json();
    expect(b.usage.remaining).toBe(0);
    const c = await call(store, car(2021), "user-1");
    expect(c.status).toBe(402);
    expect((await c.json()).error).toBe("LIMIT_REACHED");
    expect(saved).toHaveLength(2);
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

  it("keeps each user's allowance separate", async () => {
    const { store } = memoryStore();
    await call(store, car(2019), "user-1");
    await call(store, car(2020), "user-1");
    expect((await call(store, car(2021), "user-2")).status).toBe(200);
  });

  it("does not limit a paid plan", async () => {
    const { store } = memoryStore({ paid: ["user-9"] });
    for (const y of [2019, 2020, 2021, 2022, 2023]) {
      const r = await call(store, car(y), "user-9");
      expect(r.status).toBe(200);
      expect((await r.json()).usage.remaining).toBeNull();
    }
  });

  it("rejects a bad vehicle id without charging", async () => {
    const { store } = memoryStore();
    const r = await call(store, { ...car(2019), vehicleId: 999999 }, "user-1");
    expect(r.status).toBe(400);
    expect((await (await call(store, car(2019), "user-1")).json()).usage.remaining).toBe(1);
  });
});

describe("calculate endpoint without accounts", () => {
  it("calculates for anyone", async () => {
    const r = await call(null, car(2019));
    expect(r.status).toBe(200);
    expect(Math.round((await r.json()).result.total)).toBe(1164642);
  });
});

describe("helpers", () => {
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
