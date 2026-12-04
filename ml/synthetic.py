"""Build and train a separate asking-price simulation for the FYP demo."""
import argparse
import hashlib
import json
import math
import random
from pathlib import Path

import joblib
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.model_selection import GroupShuffleSplit

from .predict import SYNTHETIC_MODEL_FILE
from .prepare import ROOT, CATEGORICAL_FEATURES, FEATURES, TARGET
from .train import MIN_TRAINING_LISTINGS, build_coverage

ASSUMPTIONS_FILE = ROOT / "ml" / "synthetic_assumptions.json"
REFERENCE_CATALOG = ROOT / "ml" / "data" / "car_models_reference.csv"


def read_body_types(catalog_file):
    rows = pd.read_csv(catalog_file, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    body_types = {}
    for raw_brand, raw_model, raw_body_type in rows[["Make", "Model", "Body Type"]].itertuples(index=False, name=None):
        brand, model, body_type = raw_brand.strip(), raw_model.strip(), raw_body_type.strip()
        key = (brand.casefold(), model.casefold())
        if not (brand and model and body_type):
            raise ValueError("Each catalogue row requires a make, model and body type.")
        if key in body_types:
            raise ValueError(f"Duplicate model in the vehicle catalogue: {brand} {model}.")
        body_types[key] = body_type
    return body_types


def anchor_price(anchors, year):
    for (lower, low), (upper, high) in zip(anchors, anchors[1:]):
        if lower <= year <= upper:
            return low + (high - low) * (year - lower) / (upper - lower)
    raise ValueError("The requested year has no surrounding synthetic price anchors.")


def generate(assumptions, catalog, body_types):
    generator = random.Random(assumptions["seed"])
    reference_year = int(assumptions["anchor_snapshot_date"][:4])
    configured = {(row["brand"], row["model"]) for row in assumptions["models"]}
    canonical = {(brand, model) for brand, models in catalog["models"].items() for model in models}
    if configured != canonical:
        raise ValueError("Synthetic assumptions must cover the marketplace vehicle catalog.")
    missing = [(brand, model) for brand, model in sorted(configured)
               if (brand.casefold(), model.casefold()) not in body_types]
    if missing:
        raise ValueError(f"Models absent from the reference catalogue: {missing}")
    rows = []
    for entry in assumptions["models"]:
        body_type = body_types[(entry["brand"].casefold(), entry["model"].casefold())]
        anchors = sorted((int(year), price) for year, price in entry["price_anchors_rm"].items())
        for year in range(anchors[0][0], anchors[-1][0] + 1):
            age = reference_year - year
            typical_mileage = min(190_000, 5_000 + 13_500 * age)
            mean_ask = anchor_price(anchors, year)
            for spec in entry["powertrains"]:
                if not spec.get("year_min", year) <= year <= spec.get("year_max", year):
                    continue
                states = catalog["states"] * assumptions["rows_per_state_and_spec"]
                generator.shuffle(states)
                for index, state in enumerate(states):
                    low = age * 2_000
                    high = min(300_000, max(40_000, age * 28_000))
                    mileage = generator.gauss(typical_mileage, max(8_000, age * 4_500))
                    if index == 0:
                        mileage = low
                    elif index == 1:
                        mileage = high
                    mileage = round(min(high, max(low, mileage)) / 100) * 100
                    condition, condition_factor = generator.choice([
                        ("Good", 1.0), ("Good", 1.0), ("Good", 1.0),
                        ("Fair", .91), ("Excellent", 1.06),
                    ])
                    mileage_factor = min(1.16, max(.72, 1 - (mileage - typical_mileage) * .0000014))
                    variation = math.exp(min(.18, max(-.18, generator.gauss(0, .085))))
                    raw_price = mean_ask * spec["price_factor"] * mileage_factor * condition_factor * variation
                    row = {
                        "record_id": f"SYN-{len(rows) + 1:05d}",
                        "record_source": "synthetic_market_scenario",
                        "anchor_snapshot_date": assumptions["anchor_snapshot_date"],
                        "brand": entry["brand"],
                        "model": entry["model"].casefold(),
                        "body_type": body_type,
                        "transmission": spec["transmission"],
                        "state": state,
                        "listing_year": year,
                        "mileage_km": mileage,
                        "engine_litres": spec["engine_litres"],
                        "fuel": "Petrol",
                        "condition_scenario": condition,
                        TARGET: round(raw_price / 100) * 100,
                    }
                    signature = json.dumps([row[field] for field in FEATURES], separators=(",", ":"))
                    row["group_id"] = hashlib.sha256(signature.encode()).hexdigest()[:16]
                    rows.append(row)
    return pd.DataFrame(rows)


def train(assumptions, catalog, catalog_file, data_directory, reports_directory, model_path):
    body_types = read_body_types(catalog_file)
    data = generate(assumptions, catalog, body_types)
    split = GroupShuffleSplit(n_splits=1, test_size=.2, random_state=assumptions["seed"])
    development_rows, test_rows = next(split.split(data, groups=data.group_id))
    data["partition"] = "synthetic_development"
    data.loc[test_rows, "partition"] = "synthetic_holdout"
    development, test = data.iloc[development_rows], data.iloc[test_rows]
    model = CatBoostRegressor(
        cat_features=CATEGORICAL_FEATURES, iterations=280, depth=6,
        learning_rate=.12, thread_count=2, random_seed=assumptions["seed"],
        allow_writing_files=False, verbose=False,
    )
    model.fit(development[FEATURES], development[TARGET])
    prediction = model.predict(test[FEATURES])
    specs = []
    for (brand, model_name, year, engine, transmission), matches in development.groupby(
        ["brand", "model", "listing_year", "engine_litres", "transmission"]
    ):
        specs.append({
            "brand": brand, "model": model_name, "year": int(year),
            "engine_litres": float(engine), "transmission": transmission,
            "mileage_min_km": int(matches.mileage_km.min()),
            "mileage_max_km": int(matches.mileage_km.max()),
        })

    data_directory.mkdir(parents=True, exist_ok=True)
    reports_directory.mkdir(parents=True, exist_ok=True)
    model_path.parent.mkdir(parents=True, exist_ok=True)
    data.to_csv(data_directory / "synthetic_malaysia_cars.csv", index=False, lineterminator="\n")
    report = {
        "evaluation": "simulated_labels_only",
        "anchor_snapshot_date": assumptions["anchor_snapshot_date"],
        "reference_catalog_models": len(body_types),
        "reference_catalog_sha256": hashlib.sha256(catalog_file.read_bytes()).hexdigest(),
        "seed": assumptions["seed"],
        "rows": len(data),
        "development_rows": len(development),
        "holdout_rows": len(test),
        "holdout_mae_rm": round(mean_absolute_error(test[TARGET], prediction), 2),
        "holdout_rmse_rm": round(root_mean_squared_error(test[TARGET], prediction), 2),
        "models": data.model.nunique(),
        "models_by_make": data.groupby("brand").model.nunique().to_dict(),
        "model_years": sorted(int(year) for year in data.listing_year.unique()),
        "states": data.state.nunique(),
    }
    (reports_directory / "synthetic_metrics.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8",
    )
    bundle = {
        "model": model,
        "model_name": "catboost",
        "features": FEATURES,
        "source": {"dataset_last_updated": assumptions["anchor_snapshot_date"]},
        "coverage": build_coverage(development),
        "minimum_training_listings": MIN_TRAINING_LISTINGS,
        "synthetic_specs": specs,
    }
    temp_model = model_path.with_suffix(".tmp")
    joblib.dump(bundle, temp_model)
    temp_model.replace(model_path)
    print(json.dumps(report, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", required=True)
    parser.add_argument("--models-csv", type=Path, default=REFERENCE_CATALOG)
    parser.add_argument("--data-directory", type=Path, default=ROOT / "ml" / "data")
    parser.add_argument("--reports-directory", type=Path, default=ROOT / "ml" / "reports")
    parser.add_argument("--model-path", type=Path, default=SYNTHETIC_MODEL_FILE)
    args = parser.parse_args()
    assumptions = json.loads(ASSUMPTIONS_FILE.read_text(encoding="utf-8"))
    train(assumptions, json.loads(args.catalog), args.models_csv,
          args.data_directory, args.reports_directory, args.model_path)


if __name__ == "__main__":
    main()
