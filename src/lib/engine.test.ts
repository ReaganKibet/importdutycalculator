// Checks the engine against KRA's TEMPLATE 2025 sheet (CRSP 1000, no depreciation) and worked examples.
import { describe, expect, it } from "vitest";
import { ageMonths, calculate, depreciation, isError, type CategoryKey, type Options, type Result } from "./engine";

const o: Options = { yom: 2026, importYear: 2026, importType: "direct" };
const ok = (r: ReturnType<typeof calculate>): Result => {
  if (isError(r)) throw new Error(r.error);
  return r;
};

describe("KRA TEMPLATE 2025, direct import grand totals", () => {
  const tpl: Partial<Record<CategoryKey, number>> = {
    upto1500: 393.44401873137514, over1500: 409.7062579821201, large: 438.6169055390001,
    ev: 297.2251248113317, ambulance: 273.1034482758621, machinery: 141.3793103448276,
  };
  for (const [cat, want] of Object.entries(tpl)) {
    it(cat, () => expect(ok(calculate({ crsp: 1000, cat: cat as CategoryKey, type: "car" }, o)).total).toBeCloseTo(want!, 2));
  }
  it("motorcycle with flat excise", () =>
    expect(ok(calculate({ crsp: 1000, cat: "motorcycle", type: "moto" }, o)).total).toBeCloseTo(15298.583448275864, 2));
  it("prime mover customs value at 35%", () =>
    expect(ok(calculate({ crsp: 1000, cat: "prime_mover", type: "car" }, o)).customsValue).toBeCloseTo(510.8556832694764, 2));
  it("previously registered customs value", () =>
    expect(ok(calculate({ crsp: 1000, cat: "upto1500", type: "car" }, { ...o, importType: "local" })).customsValue)
      .toBeCloseTo(1000 / 1.25 * 0.8 / 1.35 / 1.2 / 1.16, 2));
});

describe("Toyota Harrier Progress 2019, imported 2026", () => {
  const h = ok(calculate({ crsp: 7106566.626390936, cat: "over1500", type: "car" }, { yom: 2019, importYear: 2026, importType: "direct" }));
  // 2019 counts as year 1, so in 2026 the car is in its 8th year: ">7 <=8 years", 65% (Reagan, 2026-12-02).
  it("depreciation", () => expect(h.depreciation).toBe(0.65));
  it("total", () => expect(Math.round(h.total)).toBe(1019062));
});

describe("depreciation bands", () => {
  const d = (y: number, t: "direct" | "local") => depreciation(ageMonths(2026 - y, null, 2026, null), t).rate;
  it.each([[0, 0], [1, 0.2], [2, 0.3], [6, 0.6], [7, 0.65]])("direct %iy -> %f", (y, w) => expect(d(y, "direct")).toBe(w));
  it.each([[0, 0.2], [1, 0.35], [5, 0.75], [14, 0.94], [20, 0.95]])("local %iy -> %f", (y, w) => expect(d(y, "local")).toBe(w));
  it("flags direct imports over 8 years", () =>
    expect(ok(calculate({ crsp: 1e6, cat: "over1500", type: "car" }, { yom: 2018, importYear: 2026, importType: "direct" })).warnings).toHaveLength(1));
  it("exact months still count exactly", () => expect(depreciation(ageMonths(2019, 6, 2026, 3), "direct").rate).toBe(0.6));
});

describe("KRA 2026 review", () => {
  const veh = { crsp: 7106567, cat: "over1500" as const, type: "car" as const, review: { "2019": 928293 } };
  it("replaces the CRSP valuation for that year", () => {
    const r = ok(calculate(veh, { yom: 2019, importYear: 2026, importType: "direct" }));
    expect(r.customsValue).toBe(928293);
    expect(r.importDuty).toBeCloseTo(928293 * 0.35, 4);
  });
  it("falls back to CRSP for other years", () =>
    expect(ok(calculate(veh, { yom: 2020, importYear: 2026, importType: "direct" })).source).toBe("crsp"));
  it("errors for a review-only vehicle without that year", () =>
    expect(isError(calculate({ crsp: null, cat: "over1500", type: "car", review: { "2019": 1 } }, { yom: 2020, importYear: 2026, importType: "direct" }))).toBe(true));
});
