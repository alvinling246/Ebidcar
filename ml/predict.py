"""Offline point predictions with conservative data-coverage checks.

No intervals, auction starting bids, or current-market validation are claimed.
"""
import argparse
import json
import math

import joblib
import pandas as pd

from .prepare import ROOT, FEATURES, normalize

HISTORICAL_MODEL_FILE = ROOT / "ml" / "models" / "price_model.joblib"
SYNTHETIC_MODEL_FILE = ROOT / "ml" / "models" / "synthetic_price_model.joblib"

# Verified Malaysian specifications. The model features use the marketed size.
# Limit normalization to these model years and exact litre values.
DEMO_ENGINE_ALIASES = {
    ("perodua", "axia"): (2020, 2025, {0.998: 1.0}),
    ("perodua", "bezza"): (2020, 2025, {0.998: 1.0, 1.329: 1.3}),
    ("perodua", "myvi"): (2020, 2025, {1.329: 1.3, 1.496: 1.5}),
    ("proton", "saga"): (2020, 2025, {1.332: 1.3}),
    ("honda", "city"): (2022, 2025, {1.498: 1.5}),
    ("toyota", "vios"): (2022, 2022, {1.496: 1.5}),
}


def normalize_demo_displacement(vehicle):
    key = tuple(normalize(vehicle.get(field)).casefold() for field in ("brand", "model"))
    model = DEMO_ENGINE_ALIASES.get(key)
    if model is None:
        return vehicle
    first_year, last_year, sizes = model
    try:
        year = float(vehicle.get("year"))
        nominal_size = sizes.get(float(vehicle.get("engine_litres")))
    except (TypeError, ValueError):
        return vehicle
    if first_year <= year <= last_year and nominal_size is not None:
        return {**vehicle, "engine_litres": nominal_size}
    return vehicle


def check_coverage(vehicle, coverage, minimum):
    brand, model = normalize(vehicle.get("brand")).casefold(), normalize(vehicle.get("model")).casefold()
    entry = next((row for row in coverage if row["brand"].casefold() == brand and row["model"].casefold() == model), None)
    if entry is None:
        return None, ["This vehicle model has no development-training records."]
    reasons = []
    if entry["training_listings"] < minimum:
        reasons.append(
            f"This model has {entry['training_listings']} development-training listings; "
            f"at least {minimum} are required by the experimental coverage rule."
        )
    try:
        year, mileage, engine = [float(vehicle[key]) for key in ["year", "mileage", "engine_litres"]]
    except (ValueError, TypeError, KeyError):
        return None, [*reasons, "Provide numeric year, mileage, and engine_litres."]
    if not all(math.isfinite(value) for value in [year, mileage, engine]) or not year.is_integer():
        return None, [*reasons, "Year must be an integer and all numeric values must be finite."]
    transmission = normalize(vehicle.get("transmission")).casefold()
    state_input = normalize(vehicle.get("state")).split(",", 1)[0].strip().casefold()
    state = next((name for name in entry["states"] if name.casefold() == state_input), None)
    if not entry["year_min"] <= year <= entry["year_max"]:
        reasons.append(f"Year is outside this model's training range ({entry['year_min']}–{entry['year_max']}).")
    if not entry["mileage_min_km"] <= mileage <= entry["mileage_max_km"]:
        reasons.append("Mileage is outside this model's development-training range.")
    if not any(abs(engine - size) < .001 for size in entry["engine_sizes"]):
        reasons.append("Engine size is not represented for this model in development training.")
    if transmission not in entry["transmissions"]:
        reasons.append("Transmission is not represented for this model in development training.")
    if state is None:
        reasons.append("State is not represented for this model in development training.")
    if reasons:
        return None, reasons
    return {"brand": entry["brand"], "model": entry["model"], "listing_year": int(year),
            "mileage_km": mileage, "engine_litres": engine,
            "transmission": transmission, "state": state}, []


def synthetic_coverage(vehicle, features, specs):
    if vehicle.get("fuel") and normalize(vehicle["fuel"]).casefold() != "petrol":
        return ["The synthetic demo covers petrol vehicles."]
    spec = next((row for row in specs if (
        row["brand"] == features["brand"] and row["model"] == features["model"]
        and row["year"] == features["listing_year"]
        and row["transmission"] == features["transmission"]
        and abs(row["engine_litres"] - features["engine_litres"]) < .001
    )), None)
    if spec is None:
        return ["This year, engine and transmission combination is outside the synthetic demo's coverage."]
    if not spec["mileage_min_km"] <= features["mileage_km"] <= spec["mileage_max_km"]:
        return ["Mileage is outside the synthetic demo's range for this vehicle specification."]
    return []


def predict(vehicle, model_file=HISTORICAL_MODEL_FILE):
    if not model_file.exists():
        raise FileNotFoundError("Train the experiment first with npm run ml:train.")
    # Load only the trusted artifact produced by this project's training command.
    bundle = joblib.load(model_file)
    if bundle["features"] != FEATURES:
        raise ValueError("Model feature schema does not match this version of the code.")
    specs = bundle.get("synthetic_specs")
    if specs is not None:
        vehicle = normalize_demo_displacement(vehicle)
    metadata = {"currency": "MYR", "model": bundle["model_name"],
                "source": "synthetic_demo" if specs is not None else "historical_listing_experiment",
                "dataset_last_updated": bundle["source"]["dataset_last_updated"],
                "note": ("Demo estimate trained on simulated prices." if specs is not None else
                         "Historical asking-price estimate. Not evaluated on current listings; no prediction interval is supplied.")}
    features, reasons = check_coverage(vehicle, bundle["coverage"], bundle["minimum_training_listings"])
    if not reasons and specs is not None:
        reasons = synthetic_coverage(vehicle, features, specs)
    if reasons:
        return {**metadata, "status": "insufficient_data", "estimated_price_rm": None, "reasons": reasons}
    value = float(bundle["model"].predict(pd.DataFrame([features], columns=FEATURES))[0])
    if not math.isfinite(value) or value <= 0:
        return {**metadata, "status": "unavailable", "estimated_price_rm": None, "reasons": ["The experimental model returned an invalid price."]}
    return {**metadata, "status": "experimental", "estimated_price_rm": round(value), "reasons": []}


def predict_with_demo(vehicle):
    if not HISTORICAL_MODEL_FILE.exists():
        return predict(vehicle, SYNTHETIC_MODEL_FILE)
    historical = predict(normalize_demo_displacement(vehicle))
    if historical["status"] == "insufficient_data" and SYNTHETIC_MODEL_FILE.exists():
        return predict(vehicle, SYNTHETIC_MODEL_FILE)
    return historical


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--brand", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--year", type=int, required=True)
    parser.add_argument("--mileage", type=float, required=True)
    parser.add_argument("--engine-litres", type=float, required=True)
    parser.add_argument("--transmission", default="Automatic")
    parser.add_argument("--state", required=True)
    parser.add_argument("--demo", action="store_true", help="Allow the separate synthetic fallback.")
    args = vars(parser.parse_args())
    predictor = predict_with_demo if args.pop("demo") else predict
    print(json.dumps(predictor(args), indent=2))


if __name__ == "__main__":
    main()
