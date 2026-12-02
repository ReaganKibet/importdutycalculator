// Server side of a calculation: validates the request, finds the vehicle in KRA's full list
// (prices included) and runs the engine. Kept free of any network or database code so it can be tested.
import { calculate, isError, type CategoryKey, type ImportType, type Result, type VehicleType } from "../lib/engine";

export interface CalcRequest {
  vehicleId: number;
  yom: number;
  mom: number | null;
  importYear: number;
  importMonth: number | null;
  importType: ImportType;
}

export interface FullRow {
  type: VehicleType; make: string; model: string; code: string; trans: string; drive: string; engine: string;
  body: string; fuel: string; crsp: number | null; cat: CategoryKey; review: Record<string, number> | null;
}

export interface RawData { fields: string[]; rows: unknown[][] }

export function rowsFrom(raw: RawData): FullRow[] {
  const ix = Object.fromEntries(raw.fields.map((f, i) => [f, i]));
  return raw.rows.map((r) => ({
    type: r[ix.type], make: r[ix.make], model: r[ix.model], code: r[ix.code] || "", trans: r[ix.trans] || "",
    drive: r[ix.drive] || "", engine: r[ix.engine] || "Not listed", body: r[ix.body] || "", fuel: r[ix.fuel] || "",
    crsp: r[ix.crsp] ?? null, cat: r[ix.cat], review: r[ix.review] || null,
  }) as FullRow);
}

const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : typeof v === "string" && /^\d+$/.test(v) ? +v : NaN);
const optMonth = (v: unknown) => (v == null || v === "" || v === 0 ? null : int(v));

export function parseRequest(body: unknown, rowCount: number, thisYear = new Date().getUTCFullYear()): CalcRequest | string {
  if (!body || typeof body !== "object") return "Send the vehicle and dates as JSON.";
  const b = body as Record<string, unknown>;
  const req: CalcRequest = {
    vehicleId: int(b.vehicleId), yom: int(b.yom), mom: optMonth(b.mom),
    importYear: int(b.importYear), importMonth: optMonth(b.importMonth),
    importType: b.importType === "local" ? "local" : "direct",
  };
  if (!(req.vehicleId >= 0 && req.vehicleId < rowCount)) return "Choose a vehicle from the list.";
  if (!(req.yom >= 1950 && req.yom <= thisYear + 2)) return "Choose a year of manufacture.";
  if (!(req.importYear >= thisYear - 1 && req.importYear <= thisYear + 3)) return "Choose an import year.";
  for (const m of [req.mom, req.importMonth]) if (m !== null && !(m >= 1 && m <= 12)) return "Choose a valid month.";
  return req;
}

/** Same car, same dates: re-opening it on the same day does not use another free calculation. */
export const calcKey = (r: CalcRequest) => [r.vehicleId, r.yom, r.mom ?? 0, r.importYear, r.importMonth ?? 0, r.importType].join("|");

export function runCalculation(rows: FullRow[], req: CalcRequest): { vehicle: FullRow; result: Result } | { error: string } {
  const vehicle = rows[req.vehicleId];
  const result = calculate({ crsp: vehicle.crsp, cat: vehicle.cat, type: vehicle.type, review: vehicle.review }, req);
  return isError(result) ? result : { vehicle, result };
}
