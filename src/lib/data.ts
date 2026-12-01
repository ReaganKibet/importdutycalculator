// KRA's CRSP list, loaded on demand as its own chunk so the landing page paints first.
import { useEffect, useState } from "react";
import type { CategoryKey, VehicleType } from "./engine";

export interface Row {
  id: number;
  type: VehicleType;
  make: string;
  model: string;
  code: string;
  trans: string;
  drive: string;
  engine: string;
  cc: number | null;
  body: string;
  seats: string;
  fuel: string;
  crsp: number | null;
  cat: CategoryKey;
  review: Record<string, number> | null;
}

export interface Dataset { source: string; effective: string; rows: Row[] }

interface RawData { source: string; effective: string; fields: string[]; rows: unknown[][] }

let cache: Promise<Dataset> | null = null;

export function loadData(): Promise<Dataset> {
  cache ??= import("../data/crsp.json").then((m) => {
    const raw = (m.default ?? m) as unknown as RawData;
    const ix = Object.fromEntries(raw.fields.map((f, i) => [f, i]));
    const rows = raw.rows.map((r, id) => ({
      id,
      type: r[ix.type], make: r[ix.make], model: r[ix.model], code: r[ix.code] || "", trans: r[ix.trans] || "",
      drive: r[ix.drive] || "", engine: r[ix.engine] || "Not listed", cc: r[ix.cc], body: r[ix.body] || "",
      seats: r[ix.seats] || "", fuel: r[ix.fuel] || "", crsp: r[ix.crsp], cat: r[ix.cat], review: r[ix.review] || null,
    }) as Row);
    return { source: raw.source, effective: raw.effective, rows };
  });
  return cache;
}

export function useData(): Dataset | null {
  const [d, setD] = useState<Dataset | null>(null);
  useEffect(() => { let live = true; loadData().then((x) => live && setD(x)); return () => { live = false; }; }, []);
  return d;
}

export const uniq = <T,>(a: T[]) => [...new Set(a)];
