// Kenya used-vehicle import tax engine, following KRA's "TEMPLATE 2025" sheet in the
// July 2025 CRSP workbook, with the EAC Gazette of 30 June 2026 (prime movers 35%)
// and the Finance Act 2026 (classic cars 50% excise).

export const VAT = 0.16;
export const RDL = 0.02;
export const IDF = 0.025;
export const MARGIN = 1.25;
export const MOTO_EXCISE_FLAT = 12953; // KES per unit, KRA template
export const MAX_DIRECT_MONTHS = 96; // 8-year import age limit

export type CategoryKey =
  | "upto1500" | "over1500" | "large" | "ev" | "prime_mover"
  | "ambulance" | "motorcycle" | "machinery" | "classic";

export interface Category {
  label: string;
  importDuty: number;
  excise: number;
  exciseFlat?: number;
  /** KRA's template divides EVs by 1.35 to find the value, but charges 25% duty. */
  valuationDuty?: number;
}

export const CATEGORIES: Record<CategoryKey, Category> = {
  upto1500: { label: "Motor vehicle up to 1500cc", importDuty: 0.35, excise: 0.20 },
  over1500: { label: "Motor vehicle above 1500cc", importDuty: 0.35, excise: 0.25 },
  large: { label: "Large engine: above 3000cc petrol or 2500cc diesel", importDuty: 0.35, excise: 0.35 },
  ev: { label: "100% electric vehicle", importDuty: 0.25, excise: 0.10, valuationDuty: 0.35 },
  prime_mover: { label: "Prime mover", importDuty: 0.35, excise: 0 },
  ambulance: { label: "Ambulance", importDuty: 0, excise: 0.25 },
  motorcycle: { label: "Motorcycle", importDuty: 0.25, excise: 0, exciseFlat: MOTO_EXCISE_FLAT },
  machinery: { label: "Tractor or heavy machinery", importDuty: 0, excise: 0 },
  classic: { label: "Classic car (30+ years, CRSP above KES 10m)", importDuty: 0.35, excise: 0.50 },
};

export const CATEGORY_ORDER: CategoryKey[] = [
  "upto1500", "over1500", "large", "ev", "prime_mover", "ambulance", "motorcycle", "machinery", "classic",
];

/** Direct imports: [max age in months, rate]. Age 0 to 12 months: 0%. */
export const DEP_DIRECT: [number, number][] = [
  [12, 0], [24, 0.20], [36, 0.30], [48, 0.40], [60, 0.50], [72, 0.55], [84, 0.60], [96, 0.65],
];
/** Previously registered in Kenya: by whole years (1 to 15), over 15 = 95%. */
export const DEP_LOCAL: Record<number, number> = {
  1: 0.20, 2: 0.35, 3: 0.50, 4: 0.60, 5: 0.70, 6: 0.75, 7: 0.80, 8: 0.83, 9: 0.86,
  10: 0.89, 11: 0.90, 12: 0.91, 13: 0.92, 14: 0.93, 15: 0.94,
};

export type ImportType = "direct" | "local";
export type VehicleType = "car" | "moto" | "tractor";

export interface Vehicle {
  crsp: number | null;
  cat: CategoryKey;
  type: VehicleType;
  /** KRA 2026 review: customs value by year of manufacture. */
  review?: Record<string, number> | null;
}

export interface Options {
  yom: number;
  mom?: number | null;
  importYear: number;
  importMonth?: number | null;
  importType: ImportType;
}

export interface Depreciation { rate: number; band?: string; tooOld?: boolean; error?: string }

export interface Result {
  source: "crsp" | "review";
  category: CategoryKey;
  categoryLabel: string;
  rates: Category;
  ageMonths: number;
  depreciation: number;
  depreciationBand?: string;
  customsValue: number;
  importDuty: number;
  exciseValue: number;
  excise: number;
  vatValue: number;
  vat: number;
  rdl: number;
  idf: number;
  total: number;
  warnings: string[];
}

export function ageMonths(yom: number, mom: number | null | undefined, importYear: number, importMonth: number | null | undefined): number {
  // KRA counts the year of manufacture as year 1: a 2019 car imported in 2026 is in its 8th year (">7 <=8", 65%),
  // and 2019 is the oldest year allowed in under the 8-year rule. With months unknown, that's January of the
  // manufacture year to December of the import year. With months given, the exact months count.
  const m1 = mom || 1;
  const m2 = importMonth || 12;
  return (importYear * 12 + m2) - (yom * 12 + m1);
}

export function depreciation(months: number, importType: ImportType): Depreciation {
  if (months < 0) return { rate: 0, error: "The import date is before the year of manufacture." };
  if (importType === "local") {
    const years = Math.max(1, Math.ceil(months / 12));
    return { rate: years > 15 ? 0.95 : DEP_LOCAL[years], band: years > 15 ? "over 15 years" : years + (years === 1 ? " year" : " years") };
  }
  for (const [max, rate] of DEP_DIRECT) {
    if (months <= max) {
      const lo = max - 12;
      return { rate, band: lo === 0 ? "up to 1 year" : `over ${lo / 12}, up to ${max / 12} years` };
    }
  }
  return { rate: 0.65, band: "over 8 years", tooOld: true };
}

export function calculate(vehicle: Vehicle, opts: Options): Result | { error: string } {
  const months = ageMonths(opts.yom, opts.mom, opts.importYear, opts.importMonth);
  const dep = depreciation(months, opts.importType);
  let catKey = vehicle.cat;
  if (vehicle.type === "car" && months >= 360 && (vehicle.crsp ?? 0) > 10_000_000 && ["upto1500", "over1500", "large"].includes(catKey)) catKey = "classic";
  const cat = CATEGORIES[catKey];
  const warnings: string[] = [];
  if (dep.error) warnings.push(dep.error);
  if (dep.tooOld && opts.importType === "direct" && vehicle.type === "car")
    warnings.push("Kenya does not allow direct import of vehicles more than 8 years old. This figure is for reference only.");

  const rv = vehicle.review?.[String(opts.yom)];
  let source: Result["source"] = "crsp";
  if (rv && (opts.importType !== "local" || !vehicle.crsp)) source = "review";
  if (!rv && !vehicle.crsp) return { error: "KRA's 2026 review gives no value for this year of manufacture." };
  if (source === "review" && opts.importType === "local")
    warnings.push("KRA's 2026 review value is set for direct imports. For a previously registered vehicle, treat this as a rough guide.");

  const customsValue = source === "review"
    ? rv!
    : vehicle.crsp! / MARGIN * (1 - dep.rate) / (1 + (cat.valuationDuty ?? cat.importDuty)) / (1 + cat.excise) / (1 + VAT);
  const importDuty = customsValue * cat.importDuty;
  const exciseValue = customsValue + importDuty;
  const excise = cat.exciseFlat ? cat.exciseFlat : exciseValue * cat.excise;
  const vatValue = customsValue + importDuty + excise;
  const vat = vatValue * VAT;
  const direct = opts.importType !== "local";
  const rdl = direct ? customsValue * RDL : 0;
  const idf = direct ? customsValue * IDF : 0;
  const total = importDuty + excise + vat + rdl + idf;
  return {
    source, category: catKey, categoryLabel: cat.label, rates: cat,
    ageMonths: months, depreciation: dep.rate, depreciationBand: dep.band,
    customsValue, importDuty, exciseValue, excise, vatValue, vat, rdl, idf, total, warnings,
  };
}

export const isError = (r: Result | { error: string }): r is { error: string } => "error" in r;
