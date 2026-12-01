// KRA's vehicle list for the browser, loaded on demand. Prices stay on the server: the browser only
// needs makes, models and variants to build the form, and asks /api/calculate for the figures.
import { useEffect, useState } from "react";
import type { VehicleType } from "./engine";

export interface Row {
  id: number;
  type: VehicleType;
  make: string;
  model: string;
  code: string;
  trans: string;
  drive: string;
  engine: string;
  body: string;
  fuel: string;
  /** Years of manufacture KRA's 2026 review sets a value for, if any. */
  reviewYears: string[];
  /** Listed only in KRA's 2026 review, so only those years can be calculated. */
  reviewOnly: boolean;
}

export interface Dataset { effective: string; rows: Row[] }

interface Raw { effective: string; fields: string[]; rows: unknown[][] }

let cache: Promise<Dataset> | null = null;

export function loadData(): Promise<Dataset> {
  cache ??= import("../data/vehicles.json").then((m) => {
    const raw = (m.default ?? m) as unknown as Raw;
    const ix = Object.fromEntries(raw.fields.map((f, i) => [f, i]));
    const rows = raw.rows.map((r, id) => ({
      id, type: r[ix.type], make: r[ix.make], model: r[ix.model], code: r[ix.code], trans: r[ix.trans], drive: r[ix.drive],
      engine: r[ix.engine], body: r[ix.body], fuel: r[ix.fuel],
      reviewYears: (r[ix.reviewYears] || []) as string[], reviewOnly: r[ix.reviewOnly] === 1,
    }) as Row);
    return { effective: raw.effective, rows };
  });
  return cache;
}

export function useData(): Dataset | null {
  const [d, setD] = useState<Dataset | null>(null);
  useEffect(() => { let live = true; loadData().then((x) => live && setD(x)); return () => { live = false; }; }, []);
  return d;
}

export const uniq = <T,>(a: T[]) => [...new Set(a)];
