// Splits KRA's full list (data/crsp.json, server only) into what the browser may see:
//   src/data/vehicles.json  the vehicle list WITHOUT prices, same order (row index = vehicle id)
//   src/data/sample.json    one worked example for the landing page
// Run: npm run data:split   (also runs before every build)
import { readFileSync, writeFileSync } from "node:fs";
import { calculate, isError } from "../src/lib/engine";
import { rowsFrom, type RawData } from "../src/server/calc";

const raw = JSON.parse(readFileSync("data/crsp.json", "utf8")) as RawData;
const rows = rowsFrom(raw);

const fields = ["type", "make", "model", "code", "trans", "drive", "engine", "body", "fuel", "reviewYears", "reviewOnly"];
const out = rows.map((r) => [
  r.type, r.make, r.model, r.code, r.trans, r.drive, r.engine, r.body, r.fuel,
  r.review ? Object.keys(r.review).sort() : 0, r.crsp == null ? 1 : 0,
]);
writeFileSync("src/data/vehicles.json", JSON.stringify({ effective: (raw as { effective?: string }).effective ?? "", fields, rows: out }));

const year = new Date().getFullYear(), yom = year - 7;
const id = rows.findIndex((r) => r.make === "TOYOTA" && r.model === "HARRIER PROGRESS" && r.engine === "1996cc" && r.crsp);
const h = rows[id];
const x = calculate({ crsp: h.crsp, cat: h.cat, type: h.type, review: h.review }, { yom, importYear: year, importType: "direct" });
if (isError(x)) throw new Error(x.error);
writeFileSync("src/data/sample.json", JSON.stringify({
  vehicleId: id, make: h.make, model: h.model, engine: h.engine, fuel: h.fuel, code: h.code, yom, importYear: year,
  depreciation: x.depreciation, importDutyRate: x.rates.importDuty, exciseRate: x.rates.excise,
  customsValue: Math.round(x.customsValue), importDuty: Math.round(x.importDuty), excise: Math.round(x.excise),
  vat: Math.round(x.vat), levies: Math.round(x.rdl + x.idf), total: Math.round(x.total),
}, null, 1));
console.log(`vehicles.json: ${out.length} rows (no prices); sample total KES ${Math.round(x.total).toLocaleString()}`);
