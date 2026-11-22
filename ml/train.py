"""Compare fixed models with grouped CV, then evaluate the selected model once.

The final test partition never chooses hyperparameters or the winning model.
Saved models use development records only and remain offline experiments.
"""
import argparse
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path

os.environ.setdefault("MPLCONFIGDIR", str(Path(__file__).resolve().parents[1] / ".cache" / "matplotlib"))

import joblib
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from .prepare import ROOT, FEATURES, CATEGORICAL_FEATURES, NUMERIC_FEATURES, TARGET, prepare

SEED = 42
MIN_TRAINING_LISTINGS = 10  # An explicit operational heuristic, not a confidence guarantee.


def fresh_model(template):
    # CatBoost's constructor normalizes cat_features, which current sklearn.clone
    # rejects. Reconstruct its unfitted template directly for each independent fold.
    if isinstance(template, CatBoostRegressor):
        return CatBoostRegressor(**template.get_params())
    return clone(template)


def metrics(actual, predicted):
    return {
        "mae_rm": float(mean_absolute_error(actual, predicted)),
        "rmse_rm": float(np.sqrt(mean_squared_error(actual, predicted))),
        "r2": float(r2_score(actual, predicted)) if len(actual) > 1 else None,
    }


def make_models():
    def encoding(scale=False):
        return ColumnTransformer([
            ("categorical", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES),
            ("numeric", StandardScaler() if scale else "passthrough", NUMERIC_FEATURES),
        ])

    return {
        "median_baseline": DummyRegressor(strategy="median"),
        "linear_regression": Pipeline([("encoding", encoding(True)), ("model", LinearRegression())]),
        "random_forest": Pipeline([("encoding", encoding()), ("model", RandomForestRegressor(
            n_estimators=250, min_samples_leaf=3, max_features=0.8,
            random_state=SEED, n_jobs=2,
        ))]),
        "catboost": CatBoostRegressor(
            iterations=600, depth=6, learning_rate=0.05, l2_leaf_reg=5,
            loss_function="RMSE", random_seed=SEED, thread_count=2,
            cat_features=CATEGORICAL_FEATURES, verbose=False, allow_writing_files=False,
        ),
    }


def make_splits(data):
    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=SEED)
    development, test = next(splitter.split(data, groups=data["group_id"]))
    development_groups = set(data.iloc[development]["group_id"])
    if development_groups & set(data.iloc[test]["group_id"]):
        raise RuntimeError("A suspected repeat appears in development and test")
    folds = list(GroupKFold(n_splits=5, shuffle=True, random_state=SEED).split(
        data.iloc[development], groups=data.iloc[development]["group_id"],
    ))
    for training, validation in folds:
        subset = data.iloc[development]
        if set(subset.iloc[training]["group_id"]) & set(subset.iloc[validation]["group_id"]):
            raise RuntimeError("A suspected repeat crosses a CV boundary")
    return development, test, folds


def build_coverage(training):
    entries = []
    for (brand, model), rows in training.groupby(["brand", "model"], sort=True):
        entries.append({
            "brand": brand, "model": model, "training_listings": len(rows),
            "status": "experimental" if len(rows) >= MIN_TRAINING_LISTINGS else "insufficient_data",
            "year_min": int(rows.listing_year.min()), "year_max": int(rows.listing_year.max()),
            "mileage_min_km": float(rows.mileage_km.min()), "mileage_max_km": float(rows.mileage_km.max()),
            "engine_sizes": sorted(float(value) for value in rows.engine_litres.unique()),
            "transmissions": sorted(rows.transmission.unique().tolist()),
            "states": sorted(rows.state.unique().tolist()),
        })
    return entries


def plot_results(comparison, predictions, output):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import FuncFormatter

    labels = {"median_baseline": "Median baseline", "linear_regression": "Linear Regression", "random_forest": "Random Forest", "catboost": "CatBoost"}
    ordered = sorted(comparison, key=lambda row: row["cv_mae_rm_mean"], reverse=True)
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.8), constrained_layout=True)
    fig.suptitle("Historical Malaysian used-car asking prices", fontsize=14)
    axes[0].barh([labels[row["model"]] for row in ordered], [row["cv_mae_rm_mean"] for row in ordered],
                 xerr=[row["cv_mae_rm_sd"] for row in ordered], color="#0b2a6b", capsize=3)
    axes[0].set(title="Model selection: grouped 5-fold CV", xlabel="Mean absolute error (RM); error bars = fold SD")
    axes[0].xaxis.set_major_formatter(FuncFormatter(lambda value, _: f"{value:,.0f}"))
    axes[1].scatter(predictions.actual_price_rm, predictions.predicted_price_rm, s=20, alpha=.65, color="#12935a")
    minimum = min(predictions.actual_price_rm.min(), predictions.predicted_price_rm.min())
    maximum = max(predictions.actual_price_rm.max(), predictions.predicted_price_rm.max())
    axes[1].plot([minimum, maximum], [minimum, maximum], "--", color="#5a6785", linewidth=1)
    axes[1].set(title="Selected model: untouched test partition", xlabel="Advertised price (RM)", ylabel="Predicted price (RM)")
    for axis in [axes[1].xaxis, axes[1].yaxis]:
        axis.set_major_formatter(FuncFormatter(lambda value, _: f"{value / 1000:,.0f}k"))
    for axis in axes:
        axis.spines[["top", "right"]].set_visible(False)
        axis.grid(axis="x", alpha=.15)
    fig.savefig(output / "evaluation.png", dpi=180)
    fig.savefig(output / "evaluation.pdf")
    plt.close(fig)


def write_report(result, output):
    prep, split = result["preparation"], result["split"]
    selected, baseline = result["selected_test_metrics"], result["baseline_test_metrics"]
    lines = [
        "# Ebidcar ML experiment", "",
        "This experiment predicts historical advertised prices in RM. It does not estimate completed sales, auction outcomes, or independently verified current market values.", "",
        "## Results", "",
        f"Selected model: **{result['selected_model']}**, chosen only by mean development cross-validation MAE.", "",
        "| Model | CV MAE (RM) | Fold SD (RM) | CV RMSE (RM) |",
        "| --- | ---: | ---: | ---: |",
    ]
    for row in sorted(result["comparison"], key=lambda row: row["cv_mae_rm_mean"]):
        lines.append(f"| {row['model']} | {row['cv_mae_rm_mean']:,.0f} | {row['cv_mae_rm_sd']:,.0f} | {row['cv_rmse_rm_mean']:,.0f} |")
    lines.extend([
        "", "The fold standard deviation is variability across folds, not a confidence interval.", "",
        f"Final test: **{split['test_records']} listings** in {split['test_groups']} groups. Selected-model MAE **RM {selected['mae_rm']:,.0f}**, RMSE **RM {selected['rmse_rm']:,.0f}**, R² **{selected['r2']:.3f}**.",
        f"The training-median baseline has test MAE RM {baseline['mae_rm']:,.0f} and RMSE RM {baseline['rmse_rm']:,.0f}.",
        f"Median absolute percentage error is {result['test_median_absolute_percentage_error']:.1f}%. This is not a guaranteed error bound.", "",
        f"Test listings with a model absent from development: {result['unseen_model_test_records']}. Test listings with fewer than {MIN_TRAINING_LISTINGS} development examples for their model: {result['sparse_model_test_records']}.",
        "All test records are evaluated, including sparse/unseen models. The offline prediction command applies stricter eligibility checks.", "",
        "![Cross-validation comparison and final test predictions](evaluation.png)", "",
        "## Data preparation", "",
        f"- Raw records: {prep['raw_records']}. Cleaned records: {prep['cleaned_records']}. Excluded: {prep['excluded_records']} ({json.dumps(prep['excluded_reasons'])}).",
        f"- Recovered model labels: {prep['recovered_model_records']}; dual-year descriptions retained for review: {prep['dual_year_records']}.",
        f"- Vehicle-model labels after recovery: {prep['unique_vehicle_models']}. Candidate repeat groups: {prep['multi_listing_groups']}.",
        "- Price is the label only. Instalments, raw description, source IDs, and grouping/provenance columns are never model inputs.",
        "- Mileage ranges use midpoints; bounds and exact/range flags are preserved in the data. No unknown condition, fuel, or accident history is invented.",
        "- The first description year is a listing-year proxy; its manufacture/registration meaning is not independently established. No current-year age adjustment is applied.",
        "- Luxury listings are retained. Large prices alone are not classified as data errors.", "",
        "## Evaluation protocol", "",
        f"- Fixed random seed {SEED}; approximately 20% of groups held out before model selection. Development: {split['development_records']} records; test: {split['test_records']} records.",
        "- Similar descriptions or matching vehicle signatures are grouped conservatively. Such matches do not prove the same physical car; missing listing/VIN identifiers limit verification.",
        "- Five grouped folds on development data compare fixed configurations. All learned preprocessing is fitted independently inside each fold.",
        "- The lowest mean CV MAE selects the winner, which is fitted on development data only. Final test results do not drive model selection or a further tuning round.",
        "- No foreign prices, synthetic labels, or duplicated observations are added. This split evaluates historical ads, not future-price forecasting.", "",
        "## Coverage and use", "",
        f"The offline prediction gate requires at least {MIN_TRAINING_LISTINGS} development listings for the model, a year and mileage inside that model's training bounds, and observed engine/transmission/state values. This count is a transparent engineering heuristic, not proof of statistical reliability.",
        "The trained bundle is experimental and remains disconnected from the marketplace. Neither price intervals nor suggested auction starting bids have been validated.",
        "No current listing test set is available. Dataset last-updated metadata is 6 May 2024; the actual collection dates are unknown. Additional recent Malaysian records and evaluation by supported segment are needed before current-market claims.", "",
        "## Reproducibility", "",
        f"Raw CSV SHA-256: `{prep['raw_sha256']}`.",
        f"Cleaned CSV SHA-256: `{result['cleaned_sha256']}`.",
        "Source: [Malaysia_Resale_Carlist on Kaggle](https://www.kaggle.com/datasets/tanshihjen/malaysia-resale-carlist). Licence label: Apache 2.0; see `ml/source.json`.",
        "Run `npm run ml:train` to prepare and reproduce this experiment. Package versions, configuration, all fold metrics and split counts are in `metrics.json`; exact environment versions are in `ml/requirements-lock.txt`.",
        "Inspect `split_assignments.csv`, `test_predictions.csv`, `segment_errors.csv`, `coverage.json`, and `ml/data/review_rows.csv` for the underlying evidence.",
        "The saved joblib bundle must only be loaded from this trusted project; model deserialization is not safe for arbitrary downloaded files.", "",
    ])
    (output / "report.md").write_text("\n".join(lines), encoding="utf-8")


def train(input_path=ROOT / "resale_car.csv", output=ROOT / "ml" / "reports"):
    preparation = prepare(input_path)
    clean_path = ROOT / "ml" / "data" / "cleaned_cars.csv"
    data = pd.read_csv(clean_path, keep_default_na=False)
    if any(column not in data for column in FEATURES + [TARGET, "group_id", "record_id"]):
        raise ValueError("Prepared data is missing expected columns")
    for column in NUMERIC_FEATURES + [TARGET]:
        data[column] = pd.to_numeric(data[column], errors="raise")
    if not np.isfinite(data[NUMERIC_FEATURES + [TARGET]].to_numpy()).all():
        raise ValueError("Non-finite training values")
    development_idx, test_idx, folds = make_splits(data)
    development, test = data.iloc[development_idx], data.iloc[test_idx]
    x, y = development[FEATURES], development[TARGET]
    models, comparison, fold_metrics = make_models(), [], []
    for name, template in models.items():
        scores = []
        print(f"Evaluating {name}: grouped 5-fold CV", flush=True)
        for fold, (training_idx, validation_idx) in enumerate(folds, 1):
            model = fresh_model(template)
            model.fit(x.iloc[training_idx], y.iloc[training_idx])
            score = metrics(y.iloc[validation_idx], model.predict(x.iloc[validation_idx]))
            fold_metrics.append({"model": name, "fold": fold, **score})
            scores.append(score)
        comparison.append({
            "model": name,
            "cv_mae_rm_mean": float(np.mean([s["mae_rm"] for s in scores])),
            "cv_mae_rm_sd": float(np.std([s["mae_rm"] for s in scores], ddof=1)),
            "cv_rmse_rm_mean": float(np.mean([s["rmse_rm"] for s in scores])),
        })
    selected_name = min(comparison, key=lambda row: row["cv_mae_rm_mean"])["model"]
    print(f"Selected {selected_name}; fitting development records and evaluating final test once", flush=True)
    selected = fresh_model(models[selected_name]).fit(x, y)
    baseline = fresh_model(models["median_baseline"]).fit(x, y)
    prediction = selected.predict(test[FEATURES])
    baseline_prediction = baseline.predict(test[FEATURES])
    coverage = build_coverage(development)
    training_counts = development.groupby(["brand", "model"]).size().to_dict()
    test_support = [int(training_counts.get((row.brand, row.model), 0)) for row in test.itertuples()]
    result = {
        "selected_model": selected_name, "selection_rule": "lowest mean development 5-fold grouped CV MAE",
        "seed": SEED, "preparation": preparation,
        "cleaned_sha256": hashlib.sha256(clean_path.read_bytes()).hexdigest(),
        "split": {"development_records": len(development), "test_records": len(test),
                  "development_groups": development.group_id.nunique(), "test_groups": test.group_id.nunique(), "cv_folds": 5},
        "comparison": comparison, "fold_metrics": fold_metrics,
        "selected_test_metrics": metrics(test[TARGET], prediction),
        "baseline_test_metrics": metrics(test[TARGET], baseline_prediction),
        "test_median_absolute_percentage_error": float(np.median(np.abs(prediction - test[TARGET].to_numpy()) / test[TARGET].to_numpy()) * 100),
        "unseen_model_test_records": sum(n == 0 for n in test_support),
        "sparse_model_test_records": sum(n < MIN_TRAINING_LISTINGS for n in test_support),
        "features": FEATURES, "minimum_training_listings_for_offline_prediction": MIN_TRAINING_LISTINGS,
        "versions": {name: importlib.metadata.version(name) for name in ["numpy", "pandas", "scikit-learn", "catboost", "matplotlib", "joblib"]},
        "model_parameters": {
            "linear_regression": "OneHotEncoder(handle_unknown=ignore) + training-fitted StandardScaler + ordinary least squares",
            "random_forest": {"n_estimators": 250, "min_samples_leaf": 3, "max_features": .8},
            "catboost": {"iterations": 600, "depth": 6, "learning_rate": .05, "l2_leaf_reg": 5, "loss_function": "RMSE"},
        },
    }
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    (output / "metrics.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    (output / "coverage.json").write_text(json.dumps(coverage, indent=2) + "\n", encoding="utf-8")
    pd.DataFrame(comparison).to_csv(output / "model_comparison.csv", index=False)
    assignments = data[["record_id", "group_id"]].copy()
    assignments["partition"] = "test"
    assignments["cv_validation_fold"] = ""
    assignments.loc[development_idx, "partition"] = "development"
    for fold, (_, validation_idx) in enumerate(folds, 1):
        assignments.loc[development_idx[validation_idx], "cv_validation_fold"] = str(fold)
    assignments.to_csv(output / "split_assignments.csv", index=False)
    predictions = test[["record_id", "group_id", "brand", "model", "listing_year", "transmission", "state"]].copy()
    predictions["actual_price_rm"] = test[TARGET]
    predictions["predicted_price_rm"] = prediction
    predictions["baseline_price_rm"] = baseline_prediction
    predictions["absolute_error_rm"] = np.abs(prediction - test[TARGET].to_numpy())
    predictions["development_examples_for_model"] = test_support
    predictions.to_csv(output / "test_predictions.csv", index=False)
    segments = []
    for dimension in ["brand", "model", "transmission", "state"]:
        for label, subset in predictions.groupby(dimension):
            segments.append({"dimension": dimension, "label": label, "test_records": len(subset),
                             "mae_rm": subset.absolute_error_rm.mean(), "interpretation": "small sample" if len(subset) < 10 else "historical test subset"})
    pd.DataFrame(segments).to_csv(output / "segment_errors.csv", index=False)
    models_dir = ROOT / "ml" / "models"
    models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": selected, "model_name": selected_name, "features": FEATURES,
                 "coverage": coverage, "minimum_training_listings": MIN_TRAINING_LISTINGS,
                 "raw_sha256": preparation["raw_sha256"], "cleaned_sha256": result["cleaned_sha256"],
                 "source": preparation["source"], "trained_on": "development partition only",
                 "versions": result["versions"]}, models_dir / "price_model.joblib")
    plot_results(comparison, predictions, output)
    write_report(result, output)
    print(json.dumps({"selected_model": selected_name, "test_metrics": result["selected_test_metrics"], "report": str(output / "report.md")}, indent=2), flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=ROOT / "resale_car.csv")
    parser.add_argument("--output", type=Path, default=ROOT / "ml" / "reports")
    args = parser.parse_args()
    train(args.input, args.output)


if __name__ == "__main__":
    main()
