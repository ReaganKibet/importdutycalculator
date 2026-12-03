// The admin endpoint: only listed emails get in, and passes are granted with the right length.
import { describe, expect, it } from "vitest";
import { adminList, handleAdmin, type AdminStore } from "./admin";

function store() {
  const granted: unknown[] = [];
  const s: AdminStore = {
    async emailFor(token) { return token === "owner" ? "Owner@Wilphil.com" : token === "someone" ? "someone@example.com" : null; },
    async overview(days) { return { totals: { users: 3 }, asked: days }; },
    async traffic(days) { return { totals: { visitors: 12 }, asked: days }; },
    async grantPass(email, plan, days, amount, receipt) {
      if (email === "missing@example.com") return { ok: false, message: "No account uses that email." };
      granted.push({ email, plan, days, amount, receipt });
      return { ok: true, expires_at: null };
    },
  };
  return { s, granted };
}
const admins = adminList(" owner@wilphil.com , ");
const req = (token: string | null, init: RequestInit = {}, q = "") =>
  new Request("https://x/api/admin" + q, { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) } });

describe("admin endpoint", () => {
  it("needs a signed-in admin", async () => {
    const { s } = store();
    expect((await handleAdmin(req(null), s, admins)).status).toBe(401);
    expect((await handleAdmin(req("someone"), s, admins)).status).toBe(403);
    expect((await handleAdmin(req("owner"), null, admins)).status).toBe(503);
  });

  it("returns the overview for the chosen period", async () => {
    const r = await handleAdmin(req("owner", {}, "?days=7"), store().s, admins);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ days: 7, asked: 7, totals: { users: 3 }, traffic: { totals: { visitors: 12 } } });
  });

  it("switches on a pass, with the plan's length and price by default", async () => {
    const { s, granted } = store();
    const r = await handleAdmin(req("owner", { method: "POST", body: JSON.stringify({ email: "buyer@example.com", plan: "MONTH", receipt: "SKL4XY12AB" }) }), s, admins);
    expect(r.status).toBe(200);
    expect(granted).toEqual([{ email: "buyer@example.com", plan: "MONTH", days: 30, amount: 350, receipt: "SKL4XY12AB" }]);
  });

  it("rejects an unknown plan or account", async () => {
    const { s } = store();
    expect((await handleAdmin(req("owner", { method: "POST", body: JSON.stringify({ email: "a@b.com", plan: "FOREVER" }) }), s, admins)).status).toBe(400);
    expect((await handleAdmin(req("owner", { method: "POST", body: JSON.stringify({ email: "missing@example.com", plan: "DAY" }) }), s, admins)).status).toBe(404);
  });
});
