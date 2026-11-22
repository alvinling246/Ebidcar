"""Offline point predictions with conservative data-coverage checks.

No intervals, auction starting bids, or current-market validation are claimed.
"""
import argparse
import json
import math

import joblib
import pandas as pd

from .prepare import ROOT, FEATURES, normalize


def check_coverage(vehicle, coverage, minimum):
    brand, model = normalize(vehicle.get("brand")).casefold(), normalize(vehicle.get("model")).casefold()
    entry = next((row for row in coverage if row["brand"].casefold() == brand and row["model"].casefold() == model), None)
    if entry is None:
        return None, ["This vehicle model has no development-training records."]
    if entry["training_listings"] < minimum:
        return None, [f"This model has {entry['training_listings']} development-training listings; at least {minimum} are required by the experimental coverage rule."]
    try:
        year, mileage, engine = [float(vehicle[key]) for key in ["year", "mileage", "engine_litres"]]
    except (ValueError, TypeError, KeyError):
        return None, ["Provide numeric year, mileage, and engine_litres."]
    if not all(math.isfinite(value) for value in [year, mileage, engine]) or not year.is_integer():
        return None, ["Year must be an integer and all numeric values must be finite."]
    transmission = normalize(vehicle.get("transmission")).casefold()
    state_input = normalize(vehicle.get("state")).split(",", 1)[0].strip().casefold()
    state = next((name for name in entry["states"] if name.casefold() == state_input), None)
    reasons = []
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


def predict(vehicle, model_file=ROOT / "ml" / "models" / "price_model.joblib"):
    if not model_file.exists():
        raise FileNotFoundError("Train the experiment first with npm run ml:train.")
    # Load only the trusted artifact produced by this project's training command.
    bundle = joblib.load(model_file)
    if bundle["features"] != FEATURES:
        raise ValueError("Model feature schema does not match this version of the code.")
    metadata = {"currency": "MYR", "model": bundle["model_name"],
                "source": "historical_listing_experiment",
                "dataset_last_updated": bundle["source"]["dataset_last_updated"],
                "note": "Historical asking-price estimate. Not evaluated on current listings; no prediction interval is supplied."}
    features, reasons = check_coverage(vehicle, bundle["coverage"], bundle["minimum_training_listings"])
    if reasons:
        return {**metadata, "status": "insufficient_data", "estimated_price_rm": None, "reasons": reasons}
    value = float(bundle["model"].predict(pd.DataFrame([features], columns=FEATURES))[0])
    if not math.isfinite(value) or value <= 0:
        return {**metadata, "status": "unavailable", "estimated_price_rm": None, "reasons": ["The experimental model returned an invalid price."]}
    return {**metadata, "status": "experimental", "estimated_price_rm": round(value), "reasons": []}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--brand", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--year", type=int, required=True)
    parser.add_argument("--mileage", type=float, required=True)
    parser.add_argument("--engine-litres", type=float, required=True)
    parser.add_argument("--transmission", default="Automatic")
    parser.add_argument("--state", required=True)
    args = vars(parser.parse_args())
    print(json.dumps(predict(args), indent=2))


if __name__ == "__main__":
    main()
