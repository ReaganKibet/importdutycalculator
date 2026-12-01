"""Convert KRA's CRSP Excel (July 2025) into data.json for the duty calculator.

Usage: python3 build_data.py <path to New-CRSP---July-2025.xlsx> <out data.json>

Each vehicle row becomes:
[sheet, make, model, model_code, transmission, drive, engine_label, cc, body, seats, fuel, crsp, category]
sheet: "car" | "moto" | "tractor"
category: key into CATEGORIES in engine.js
"""
import json, re, sys
import openpyxl

FUEL_MAP = [
    (r"PLUG", "Plug-in hybrid"),
    (r"HYBRID|PETROL/ELECTRIC", "Hybrid"),
    (r"E+L*E*C+T*R+IC|\bEV\b", "Electric"),
    (r"D\s*I\s*E\s*S\s*E\s*L|DEISEL", "Diesel"),
    (r"CNG|LNG", "Gas (CNG/LNG)"),
    (r"PETROL|GASOLINE", "Petrol"),
]


def clean(v):
    if v is None:
        return ""
    return re.sub(r"\s+", " ", str(v)).strip()


def fuel_of(raw, engine_label):
    s = clean(raw).upper()
    for pat, name in FUEL_MAP:
        if re.search(pat, s):
            return name
    if re.search(r"KWH|\bEV\b|LI-ION", engine_label.upper()):
        return "Electric"
    return "Not listed"


def refine_fuel(fuel, model):
    m = model.upper()
    if fuel in ("Petrol", "Diesel", "Not listed"):
        if re.search(r"PHEV|PLUG", m):
            return "Plug-in hybrid"
        if "HYBRID" in m:
            return "Hybrid"
    return fuel


def cc_of(v):
    """Return (label, cc_number_or_None)."""
    if v is None or clean(v) == "":
        return "", None
    if isinstance(v, (int, float)):
        return f"{int(round(v))}cc", int(round(v))
    s = clean(v)
    m = re.fullmatch(r"([\d,]+)\s*cc", s, re.I)
    if m:
        n = int(m.group(1).replace(",", ""))
        return f"{n}cc", n
    if re.fullmatch(r"[\d,]+", s):
        n = int(s.replace(",", ""))
        return f"{n}cc", n
    return s, None


def price_of(v):
    if isinstance(v, (int, float)):
        return round(float(v))
    s = re.sub(r"[^0-9.]", "", clean(v))
    return round(float(s)) if s else None


BODY_FIX = {
    "CONVRTIBLE": "CONVERTIBLE", "HATCBACK": "HATCHBACK", "MINVAN": "MINIVAN",
    "S. WAGON": "STATION WAGON", "S/WAGON": "STATION WAGON", "SAL": "SALOON",
    "TRK": "TRUCK", "D/CAB": "DOUBLE CAB", "DOUBLE CABIN": "DOUBLE CAB",
    "DUAL CAB": "DOUBLE CAB", "CREW CAB": "DOUBLE CAB", "S/CAB": "SINGLE CAB",
    "S/CABIN": "SINGLE CAB", "SINGLE CABIN": "SINGLE CAB", "PICKUP": "PICK UP",
    "PM": "PRIME MOVER", "PRIM£ MOVER": "PRIME MOVER", "TRANSIT MIXER": "MIXER",
    "MINI BUS": "BUS", "3": "", "OTHER": "",
}

GOODS = re.compile(r"CAB|PICK|TRUCK|TIPPER|MIXER")


def car_category(body, fuel, cc, engine_label):
    if fuel == "Electric":
        return "ev"
    if body == "AMBULANCE":
        return "ambulance"
    if body in ("PRIME MOVER", "TRACTOR"):
        return "prime_mover"
    goods_or_bus = bool(GOODS.search(body)) or body == "BUS"
    if cc is None:
        # Trucks listed by horsepower are well above 1500cc.
        return "over1500" if (goods_or_bus or re.search(r"HP", engine_label, re.I)) else "over1500"
    if cc <= 1500:
        return "upto1500"
    if not goods_or_bus:
        if fuel == "Diesel" and cc > 2500:
            return "large"
        if fuel != "Diesel" and cc > 3000:
            return "large"
    return "over1500"


def norm(s):
    return re.sub(r"[^A-Z0-9]", "", clean(s).upper())


MAKE_FIX = {"MERCEDES BENZ": "MERCEDES", "SUBRAU": "SUBARU", "MINI COOPER": "MINI"}


def load_overrides(path, rows):
    """KRA's 2026 review: customs values for specific cars by year of manufacture.
    Attaches {year: customs_value} to matching CRSP rows, or adds new rows (crsp None)."""
    ws = openpyxl.load_workbook(path, data_only=True)["Table 1"]
    report = {"matched": 0, "added": 0, "skipped": []}
    added = {}
    for r in list(ws.iter_rows(values_only=True))[1:]:
        make, model, code, cc, fuel, year, cv = (list(r) + [None] * 7)[:7]
        if not any((make, model, cv)):
            continue
        # Known data-entry slips in the file
        if make == "XC90 MOMENTUM":
            make, model, code, cc, year, fuel = "VOLVO", "XC90 MOMENTUM", model, code, cc, fuel
        if make == "HARRIER":
            make, model = "TOYOTA", "HARRIER PROGRESS"
        make = MAKE_FIX.get(clean(make).upper(), clean(make).upper())
        if isinstance(cv, str):
            cv = price_of(cv)
        if not isinstance(year, int) or not (1990 <= year <= 2030) or not cv:
            report["skipped"].append(f"{make} {clean(model)} (no valid year or value)")
            continue
        code = "" if clean(code).upper() in ("", "N/A", "NONE") else clean(code)
        cars = [x for x in rows if x[0] == "car" and x[1] == make and norm(x[2]) == norm(model)]
        hit = [x for x in cars if code and norm(x[3]) == norm(code)] or ([x for x in cars] if not code else [])
        if hit:
            for x in hit:
                x[13] = x[13] or {}
                x[13][str(year)] = round(cv)
            report["matched"] += 1
            continue
        key = (make, norm(model), norm(code))
        if key not in added:
            label, ccn = cc_of(cc)
            f = fuel_of(fuel, label)
            f = refine_fuel(f, clean(model))
            m = clean(model).upper()
            body = "TRUCK" if re.search(r"TGS|SINOTRUCK|TRUCK", m) else ("BUS" if "BUS" in m else "")
            cat = "machinery" if re.search(r"EXCAVATOR|LOADER", m) else car_category(body, f, ccn, label)
            added[key] = ["car", make, m, code, "", "", label, ccn, body, "", f, None, cat, {}]
            rows.append(added[key])
            report["added"] += 1
        added[key][13][str(year)] = round(cv)
    return report


def main(src, out, review=None):
    wb = openpyxl.load_workbook(src, data_only=True, read_only=True)
    names = wb.sheetnames
    car_ws = wb[[n for n in names if n.upper().startswith("M.VEHICLE")][0]]
    moto_ws = wb[[n for n in names if n.upper().startswith("MOTOR CYCLE")][0]]
    trac_ws = wb[[n for n in names if n.upper().startswith("TRACTOR")][0]]

    rows, skipped = [], []

    for r in list(car_ws.iter_rows(values_only=True))[2:]:
        make = clean(r[0]).upper()
        if not make:
            continue
        label, cc = cc_of(r[5])
        fuel = fuel_of(r[9], label)
        body = clean(r[6]).upper()
        body = BODY_FIX.get(body, body)
        price = price_of(r[10])
        if not price:
            skipped.append(("car", make, clean(r[1])))
            continue
        fuel = refine_fuel(fuel, clean(r[1]))
        cat = car_category(body, fuel, cc, label)
        seats = clean(r[8])
        rows.append(["car", make, clean(r[1]).upper(), clean(r[2]), clean(r[3]).upper(), clean(r[4]).upper(),
                     label, cc, body, seats, fuel, price, cat, None])

    for r in list(moto_ws.iter_rows(values_only=True))[2:]:
        make = clean(r[0]).upper()
        if not make:
            continue
        label, cc = cc_of(r[4])
        fuel = fuel_of(r[6], label)
        price = price_of(r[7])
        if not price:
            skipped.append(("moto", make, clean(r[1])))
            continue
        rows.append(["moto", make, clean(r[1]).upper(), clean(r[2]), clean(r[3]).upper(), "",
                     label, cc, "MOTORCYCLE", clean(r[5]), fuel, price, "motorcycle", None])

    make = None
    for r in trac_ws.iter_rows(values_only=True):
        a, b, c = (list(r) + [None, None, None])[:3]
        if a and b is None and c is None and clean(a).upper() not in ("MODEL",):
            make = clean(a).upper()
            continue
        price = price_of(c) if c is not None else None
        if a and price and make:
            hp = clean(b)
            rows.append(["tractor", make, clean(a).upper(), "", "", "",
                         f"{hp} hp" if hp else "", None, "TRACTOR / MACHINERY", "", "Diesel", price, "machinery", None])

    review_report = load_overrides(review, rows) if review else None
    rows.sort(key=lambda x: (x[0], x[1], x[2], x[7] or 0, x[11] or 0))
    data = {
        "source": "KRA Current Retail Selling Price (CRSP), July 2025",
        "source_url": "https://www.kra.go.ke/images/publications/New-CRSP---July-2025.xlsx",
        "effective": "2025-07-01",
        "fields": ["type", "make", "model", "code", "trans", "drive", "engine", "cc", "body", "seats", "fuel", "crsp", "cat", "review"],
        "rows": rows,
    }
    with open(out, "w") as f:
        f.write('{"source":%s,"source_url":%s,"effective":%s,"review":%s,"fields":%s,"rows":[\n' % (
            json.dumps(data["source"]), json.dumps(data["source_url"]), json.dumps(data["effective"]),
            json.dumps("KRA 2026 review of selected vehicles (customs value by year of manufacture)" if review else None), json.dumps(data["fields"])))
        f.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows))
        f.write("\n]}\n")
    from collections import Counter
    print("rows", len(rows), Counter(r[0] for r in rows), Counter(r[12] for r in rows))
    print("fuels", Counter(r[10] for r in rows))
    print("skipped", skipped)
    print("review", review_report)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
