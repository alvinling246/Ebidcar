"""Prepare CSV intermediates without changing the raw Kaggle dataset.

All transformations are deterministic and use row-local values, not target
statistics. Description and instalments never become training features.
"""
import argparse
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_INPUT = ROOT / "resale_car.csv"
DEFAULT_OUTPUT = ROOT / "ml" / "data"
RAW_COLUMNS = ["Description", "Monthly_Installment", "List_Price", "Model", "Milleage", "Gear_Type", "Location"]
CATEGORICAL_FEATURES = ["brand", "model", "transmission", "state"]
NUMERIC_FEATURES = ["listing_year", "mileage_km", "engine_litres"]
FEATURES = CATEGORICAL_FEATURES + NUMERIC_FEATURES
TARGET = "price_rm"
BRANDS = ["Mercedes-Benz", "Land Rover", "Alfa Romeo", "Volkswagen", "Mitsubishi", "Ssangyong", "Perodua", "Peugeot", "Porsche", "Hyundai", "Renault", "Citroen", "Inokom", "Suzuki", "Toyota", "Proton", "Nissan", "Subaru", "Jaguar", "Lexus", "Honda", "Mazda", "Isuzu", "Volvo", "Haval", "Maxus", "Rover", "Audi", "Ford", "MINI", "BMW", "Kia"]


def normalize(value):
    return " ".join(str(value or "").split())


def missing(value):
    return normalize(value).casefold() in {"", "n/a", "na", "null", "none", "nan", "-"}


def parse_price(value):
    match = re.fullmatch(r"RM\s*([\d,]+(?:\.\d+)?)", normalize(value), re.I)
    if not match:
        raise ValueError("missing_or_invalid_price")
    price = float(match[1].replace(",", ""))
    if price <= 0:
        raise ValueError("nonpositive_price")
    return price


def parse_mileage(value):
    text = normalize(value)
    match = re.fullmatch(r"([\d,.]+)\s*-\s*([\d,.]+)K\s*KM", text, re.I)
    if match:
        low, high = [float(v.replace(",", "")) * 1000 for v in match.groups()]
        kind = "range_midpoint"
    else:
        match = re.fullmatch(r"([\d,]+(?:\.\d+)?)\s*KM", text, re.I)
        if not match:
            raise ValueError("unparseable_mileage")
        low = high = float(match[1].replace(",", ""))
        kind = "exact"
    if not 0 <= low <= high <= 2_000_000:
        raise ValueError("invalid_mileage_bounds")
    return low, high, kind


def split_vehicle_label(label):
    label = normalize(label)
    for brand in BRANDS:
        if label.casefold().startswith(brand.casefold() + " "):
            model = label[len(brand):].strip()
            if model:
                # Model spelling is normalized consistently in training and inference.
                return brand, model.casefold()
    raise ValueError("unrecognized_brand_or_model")


def parse_description(description):
    match = re.match(r"^(\d{4})(?:\s*/\s*(\d{4}))?\s+(.+?)\s+(\d+\.\d+)\b", normalize(description))
    if not match:
        raise ValueError("unparseable_description")
    year, secondary_year, label, engine = match.groups()
    year, engine = int(year), float(engine)
    if not 1980 <= year <= 2030 or not 0 < engine <= 10:
        raise ValueError("invalid_year_or_engine")
    return year, int(secondary_year) if secondary_year else None, label, engine


def clean_record(raw, source_record, source_line_end):
    price = parse_price(raw["List_Price"])
    low, high, mileage_kind = parse_mileage(raw["Milleage"])
    year, secondary_year, description_label, engine = parse_description(raw["Description"])
    recovered = missing(raw["Model"])
    brand, model = split_vehicle_label(description_label if recovered else raw["Model"])
    descriptor_brand, descriptor_model = split_vehicle_label(description_label)
    flags = []
    if recovered:
        flags.append("model_recovered_from_description")
    if (brand, model) != (descriptor_brand, descriptor_model):
        flags.append("description_model_disagrees")
    if secondary_year:
        flags.append("dual_year_meaning_unverified")
    transmission = normalize(raw["Gear_Type"]).casefold()
    if transmission not in {"automatic", "manual"}:
        raise ValueError("invalid_transmission")
    location = normalize(raw["Location"])
    if missing(location):
        raise ValueError("missing_location")
    state = location.split(",", 1)[0].strip()
    return {
        "record_id": f"listing-{source_record:04d}",
        "source_record": source_record,
        "source_line_end": source_line_end,
        "brand": brand, "model": model, "listing_year": year,
        "mileage_km": (low + high) / 2, "engine_litres": engine,
        "transmission": transmission, "state": state, TARGET: price,
        "mileage_low_km": low, "mileage_high_km": high,
        "mileage_basis": mileage_kind,
        "year_basis": "first_year_in_description_unverified",
        "secondary_year": secondary_year or "",
        "model_basis": "description_recovery" if recovered else "model_column",
        "review_flags": ";".join(flags),
        "_description": normalize(raw["Description"]).casefold(),
        "_location": location.casefold(),
    }


def assign_groups(rows):
    """Conservatively co-locate similar ads; do not delete suspected repeats."""
    parent = list(range(len(rows)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    seen = {}
    for i, row in enumerate(rows):
        signature = tuple(row[key] for key in ["brand", "model", "listing_year", "engine_litres", "mileage_low_km", "mileage_high_km", "transmission", "_location"])
        for key in [("description", row["_description"]), ("vehicle", signature)]:
            if key in seen:
                parent[find(i)] = find(seen[key])
            else:
                seen[key] = i
    components = defaultdict(list)
    for i, row in enumerate(rows):
        components[find(i)].append(row)
    for members in components.values():
        ids = "|".join(sorted(row["record_id"] for row in members))
        group_id = hashlib.sha256(ids.encode()).hexdigest()[:16]
        for row in members:
            row["group_id"] = group_id
            if len(members) > 1:
                row["review_flags"] = ";".join(filter(None, [row["review_flags"], "possible_repeated_listing"]))
    return components


def write_csv(path, rows, columns):
    with path.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def prepare(input_path=DEFAULT_INPUT, output_dir=DEFAULT_OUTPUT):
    input_path, output_dir = Path(input_path), Path(output_dir)
    original_hash = hashlib.sha256(input_path.read_bytes()).hexdigest()
    cleaned, excluded, source_descriptions, seen = [], [], {}, {}
    raw_missing = Counter()
    with input_path.open(newline="", encoding="utf-8-sig") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != RAW_COLUMNS:
            raise ValueError(f"Expected CSV columns: {RAW_COLUMNS}; received {reader.fieldnames}")
        raw_count = 0
        for raw_count, raw in enumerate(reader, 1):
            if None in raw or any(raw[column] is None for column in RAW_COLUMNS):
                raise ValueError(f"Malformed CSV record {raw_count}")
            raw_missing.update(column for column in RAW_COLUMNS if missing(raw[column]))
            base = {"source_record": raw_count, "source_line_end": reader.line_num, "description": raw["Description"]}
            try:
                row = clean_record(raw, raw_count, reader.line_num)
            except ValueError as error:
                excluded.append({**base, "reason": str(error), "duplicate_of_record": ""})
                continue
            exact = tuple(raw[column] for column in RAW_COLUMNS)
            if exact in seen:
                excluded.append({**base, "reason": "exact_duplicate", "duplicate_of_record": seen[exact]})
                continue
            seen[exact] = raw_count
            cleaned.append(row)
            source_descriptions[row["record_id"]] = raw["Description"]
    if not cleaned:
        raise ValueError("No usable records remain after cleaning")
    groups = assign_groups(cleaned)
    columns = [key for key in cleaned[0] if not key.startswith("_")]
    output_dir.mkdir(parents=True, exist_ok=True)
    write_csv(output_dir / "cleaned_cars.csv", cleaned, columns)
    write_csv(output_dir / "excluded_rows.csv", excluded, ["source_record", "source_line_end", "reason", "duplicate_of_record", "description"])
    review = [{**row, "description": source_descriptions[row["record_id"]]} for row in cleaned if row["review_flags"]]
    write_csv(output_dir / "review_rows.csv", review, columns + ["description"])
    model_counts = Counter(f"{row['brand']} {row['model']}" for row in cleaned)
    summary = {
        "raw_sha256": original_hash, "raw_records": raw_count,
        "cleaned_records": len(cleaned), "excluded_records": len(excluded),
        "excluded_reasons": dict(Counter(row["reason"] for row in excluded)),
        "raw_missing_by_column": {column: raw_missing[column] for column in RAW_COLUMNS},
        "recovered_model_records": sum(row["model_basis"] == "description_recovery" for row in cleaned),
        "dual_year_records": sum(bool(row["secondary_year"]) for row in cleaned),
        "description_model_disagreements": sum("description_model_disagrees" in row["review_flags"] for row in cleaned),
        "mileage_basis_counts": dict(Counter(row["mileage_basis"] for row in cleaned)),
        "unique_vehicle_models": len(model_counts), "model_counts": dict(sorted(model_counts.items())),
        "group_count": len(groups), "multi_listing_groups": sum(len(members) > 1 for members in groups.values()),
        "review_records": len(review), "features": FEATURES, "target": TARGET,
        "grouping_rule": "Connected components of matching normalized descriptions OR matching brand/model/year/engine/mileage bounds/transmission/full location; not proof of vehicle identity.",
        "year_rule": "First year in description used as a listing-year proxy; manufacture/registration meaning is unverified. Secondary years retained for review. No age relative to today is invented.",
        "source": json.loads((ROOT / "ml" / "source.json").read_text(encoding="utf-8")),
    }
    (output_dir / "preparation_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    if hashlib.sha256(input_path.read_bytes()).hexdigest() != original_hash:
        raise RuntimeError("Raw dataset changed during preparation")
    print(f"Prepared {len(cleaned)} of {raw_count} records; excluded {len(excluded)}; {len(groups)} groups.", flush=True)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    prepare(args.input, args.output)


if __name__ == "__main__":
    main()
