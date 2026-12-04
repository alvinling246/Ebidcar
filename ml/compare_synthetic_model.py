"""Fixed experiment that learns a mileage residual around synthetic anchors."""

import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error

from .predict import SYNTHETIC_MODEL_FILE, check_coverage, normalize_demo_displacement, synthetic_coverage
from .prepare import ROOT, FEATURES, TARGET
from .synthetic import ASSUMPTIONS_FILE, anchor_price

RESIDUAL_FEATURE = "mileage_from_year_typical_km"
MODEL_NAME = "anchored_catboost_residual"
KEYS = ["brand", "model", "listing_year", "engine_litres", "transmission"]


def anchor_table(assumptions):
    prices = {}
    for model in assumptions["models"]:
        anchors = sorted((int(year), price) for year, price in model["price_anchors_rm"].items())
        for year in range(anchors[0][0], anchors[-1][0] + 1):
            for specification in model["powertrains"]:
                if not specification.get("year_min", year) <= year <= specification.get("year_max", year):
                    continue
                key = (model["brand"], model["model"].casefold(), year, specification["engine_litres"], specification["transmission"])
                if key in prices:
                    raise ValueError(f"Duplicate synthetic anchor specification: {key}")
                prices[key] = anchor_price(anchors, year) * specification["price_factor"]
    return prices


def features(data, reference_year):
    age = reference_year - data.listing_year.to_numpy()
    typical_mileage = np.minimum(190_000, 5_000 + 13_500 * age)
    return pd.DataFrame({RESIDUAL_FEATURE: data.mileage_km.to_numpy() - typical_mileage})


def base_prices(data, prices):
    return np.array([prices[key] for key in data[KEYS].itertuples(index=False, name=None)])


def challenger_predict(model, data, reference_year, prices):
    return base_prices(data, prices) * np.exp(model.predict(features(data, reference_year)))


def metrics(actual, predicted):
    actual = np.asarray(actual)
    predicted = np.asarray(predicted)
    return {
        "count": len(actual),
        "mae_rm": round(mean_absolute_error(actual, predicted), 2),
        "rmse_rm": round(root_mean_squared_error(actual, predicted), 2),
        "bias_rm": round(float(np.mean(predicted - actual)), 2),
    }


def fit_and_evaluate():
    training_data = ROOT / "ml" / "data" / "synthetic_malaysia_cars.csv"
    assumptions = json.loads(ASSUMPTIONS_FILE.read_text(encoding="utf-8"))
    prices = anchor_table(assumptions)
    reference_year = int(assumptions["anchor_snapshot_date"][:4])
    data = pd.read_csv(training_data)
    if set(data.partition.unique()) != {"synthetic_development", "synthetic_holdout"}:
        raise ValueError("Expected the original synthetic split assignments.")
    if set(data.record_source.unique()) != {"synthetic_market_scenario"}:
        raise ValueError("Only simulated labels may be used in this experiment.")
    if set(data.anchor_snapshot_date.unique()) != {assumptions["anchor_snapshot_date"]}:
        raise ValueError("Data and assumption snapshots differ.")
    development = data[data.partition == "synthetic_development"]
    holdout = data[data.partition == "synthetic_holdout"]
    if set(development.group_id) & set(holdout.group_id):
        raise ValueError("Synthetic groups cross split boundaries.")

    model = CatBoostRegressor(
        iterations=120,
        depth=4,
        learning_rate=0.1,
        monotone_constraints={RESIDUAL_FEATURE: -1},
        thread_count=2,
        random_seed=assumptions["seed"],
        allow_writing_files=False,
        verbose=False,
    )
    target = np.log(development[TARGET].to_numpy() / base_prices(development, prices))
    model.fit(features(development, reference_year), target)
    frozen = joblib.load(SYNTHETIC_MODEL_FILE)
    if frozen["source"]["dataset_last_updated"] != assumptions["anchor_snapshot_date"]:
        raise ValueError("The frozen synthetic model uses a different assumptions snapshot.")
    current = frozen["model"].predict(holdout[FEATURES])
    challenger = challenger_predict(model, holdout, reference_year, prices)
    probe_mileage = pd.DataFrame({RESIDUAL_FEATURE: np.arange(-190_000, 300_001, 100)})
    if np.any(np.diff(model.predict(probe_mileage)) > 1e-10):
        raise ValueError("The challenger must never increase an assumption-based estimate with mileage alone.")
    report = {
        "model": MODEL_NAME,
        "train_labels": "simulated prices only",
        "development_count": len(development),
        "holdout_count": len(holdout),
        "original": metrics(holdout[TARGET].to_numpy(), current),
        "challenger": metrics(holdout[TARGET].to_numpy(), challenger),
        "by_brand": {},
    }
    for brand in sorted(holdout.brand.unique()):
        mask = holdout.brand == brand
        actual = holdout.loc[mask, TARGET].to_numpy()
        report["by_brand"][brand] = {
            "original": metrics(actual, current[mask]),
            "challenger": metrics(actual, challenger[mask]),
        }
    return model, frozen, reference_year, prices, report


def candidate_price(vehicle, model, frozen, reference_year, prices):
    vehicle = normalize_demo_displacement(vehicle)
    columns, reasons = check_coverage(vehicle, frozen["coverage"], frozen["minimum_training_listings"])
    if not reasons:
        reasons = synthetic_coverage(vehicle, columns, frozen["synthetic_specs"])
    if reasons:
        return None
    row = pd.DataFrame([columns])
    key = tuple(columns[name] for name in KEYS)
    if key not in prices:
        closest = {
            option: abs(option[3] - key[3])
            for option in prices
            if option[:3] == key[:3] and option[4] == key[4] and abs(option[3] - key[3]) < .001
        }
        row.loc[0, "engine_litres"] = min(closest, key=closest.get)[3]
    return round(float(challenger_predict(model, row, reference_year, prices)[0]))


def evaluate_market(market, model, frozen, reference_year, prices):
    observations = []
    for row in market["observations"]:
        vehicle = dict(row["vehicle"])
        vehicle["engine_litres"] = vehicle.pop("engineLitres")
        if vehicle["transmission"] == "Auto":
            vehicle["transmission"] = "Automatic"
        original = row["estimates"]["ml-demo"]
        if original["source"] == "historical_listing_experiment" and original["status"] != "insufficient_data":
            candidate = original["estimatedPrice"]
        else:
            candidate = candidate_price(vehicle, model, frozen, reference_year, prices)
        observations.append({
            "url": row["url"],
            "partition": row["partition"],
            "brand": vehicle["brand"],
            "asking_price_rm": row["askingPriceRM"],
            "original_price_rm": original["estimatedPrice"],
            "candidate_price_rm": candidate,
        })

    def compare(rows):
        paired = [row for row in rows if None not in (row["original_price_rm"], row["candidate_price_rm"])]
        actual = [row["asking_price_rm"] for row in paired]
        return {
            "observations": len(rows),
            "original_covered": sum(row["original_price_rm"] is not None for row in rows),
            "candidate_covered": sum(row["candidate_price_rm"] is not None for row in rows),
            "paired_count": len(paired),
            "original": metrics(actual, [row["original_price_rm"] for row in paired]) if paired else None,
            "candidate": metrics(actual, [row["candidate_price_rm"] for row in paired]) if paired else None,
        }

    summaries = {}
    for partition in sorted({row["partition"] for row in observations}):
        rows = [row for row in observations if row["partition"] == partition]
        summaries[partition] = compare(rows)
        summaries[partition]["by_brand"] = {
            brand: compare([row for row in rows if row["brand"] == brand])
            for brand in sorted({row["brand"] for row in rows})
        }
    return {"observed_on": market["observedOn"], "summaries": summaries, "observations": observations}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--market-report", type=Path, help="Output of npm run ml:validate for the same observations.")
    parser.add_argument("--output", type=Path, help="Write results to a JSON file.")
    args = parser.parse_args()
    model, frozen, reference_year, prices, simulated = fit_and_evaluate()
    report = {"synthetic_holdout": simulated}
    if args.market_report:
        market = json.loads(args.market_report.read_text(encoding="utf-8"))
        report["independent_asking_prices"] = evaluate_market(market, model, frozen, reference_year, prices)
    content = json.dumps(report, indent=2) + "\n"
    if args.output:
        args.output.write_text(content, encoding="utf-8")
    else:
        print(content, end="")


if __name__ == "__main__":
    main()
