# Ebidcar offline ML workflow

This folder evaluates whether the available Malaysian listing dataset can support an asking-price estimator. The marketplace frontend and API stay JavaScript; preparation, training and local model inference use the isolated Python environment. Training does not modify `.env`, switch the live price provider, or start another server.

## Run the experiment

The project-local `.venv` has been created for this workspace. From the project root:

```sh
npm run ml:prepare
npm run ml:test
npm run ml:train
```

On PowerShell systems that block `npm.ps1`, use `npm.cmd` instead. Training automatically repeats deterministic preparation, compares fixed models on five grouped development folds, selects by mean validation MAE, and evaluates the winner on the held-out test partition. Expect training to take several minutes depending on CPU capacity. No paid API or GPU is required.

To recreate the environment on another computer with Python 3.12 installed:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r ml/requirements-lock.txt
npm.cmd run ml:test
npm.cmd run ml:train
```

On macOS/Linux, use `python3.12 -m venv .venv` and `.venv/bin/python -m pip install -r ml/requirements-lock.txt`. The lock records the versions used on Windows/Python 3.12; package availability can vary by platform. `requirements.txt` contains broader compatible ranges for a deliberate future upgrade. Re-evaluate after dependency changes.

The npm launcher resolves the project-local interpreter automatically. It does not depend on a Codex-specific Python path. No PowerShell execution-policy changes or virtual-environment activation scripts are needed.

## Files to read

| File | Purpose |
| --- | --- |
| [`reports/report.md`](reports/report.md) | Results, selection method, limitations, and chart |
| [`data/cleaned_cars.csv`](data/cleaned_cars.csv) | Prepared data, target, and traceable provenance |
| [`data/excluded_rows.csv`](data/excluded_rows.csv) | Each excluded source record and reason |
| [`data/review_rows.csv`](data/review_rows.csv) | Recovered labels, dual years, and possible repeated listings |
| [`data/preparation_summary.json`](data/preparation_summary.json) | Cleaning counts, rules, source metadata, and raw file hash |
| [`reports/metrics.json`](reports/metrics.json) | All fold scores, selection, final test scores, settings, and versions |
| [`reports/split_assignments.csv`](reports/split_assignments.csv) | Development/test membership and validation fold for every retained row |
| [`reports/test_predictions.csv`](reports/test_predictions.csv) | Actual prices, predictions, errors, and training support |
| [`reports/segment_errors.csv`](reports/segment_errors.csv) | Errors by model, brand, transmission, and state, with sample counts |
| [`reports/coverage.json`](reports/coverage.json) | Model counts and observed ranges in development training |
| `models/price_model.joblib` | Local experimental model fitted on development records only; ignored by Git |

Source record numbers count logical CSV records after the header. Embedded newlines mean they are not physical file-line numbers. `source_line_end` records the physical line ending each original record. Keep the original root `resale_car.csv` unchanged.

## Feature definitions

The only training inputs are `brand`, `model`, `transmission`, `state`, `listing_year`, `mileage_km`, and `engine_litres`. `price_rm` is the label only. Raw advertising text, monthly instalments, source IDs, grouping keys, and review flags are excluded from model inputs.

- Models are case-normalized. Missing model labels are recovered from the description prefix before a decimal engine-size token, only when both brand and model can be identified. An ad saying only `MINI 2.0` cannot establish a model and is excluded.
- `listing_year` is the first year in the description. It is a proxy, not a verified manufacture year. A second year is retained and flagged; no registration-year meaning or collection date is invented.
- Range mileage uses the midpoint, while exact readings and lower/upper bounds are retained separately.
- Engine litres are parsed from description specifications. Numerical model names such as Mazda 6 and MINI 3 Door are not treated as engine sizes.
- No automatic assumption is made about accident history, condition, fuel, or ownership. Extreme luxury prices are retained unless independently shown to be errors.

Models share information across the full training table. A separate model is not fitted for every vehicle label because many labels have very few examples.

## Evaluation rules

Approximate 80/20 development/test separation is performed by candidate vehicle groups, with seed 42. Connected groups share a normalized description or a vehicle signature consisting of brand, model, first year, engine size, mileage bounds, transmission, and full location. Grouping is conservative and does not use price; it can combine different cars with similar ads. Missing listing IDs/VINs prevent definitive vehicle identification.

Five grouped folds compare the median baseline, Linear Regression, Random Forest, and CatBoost using fixed configurations. Category encoders and scalers are fitted only inside each training fold. The selected model is fitted on development data only. Final test results do not select the winner or its parameters.

MAE is the average absolute error in RM, not a percentage accuracy score or a per-car error guarantee. Fold standard deviation describes variability between folds. Small segment samples cannot establish dependable segment performance. Historical validation does not establish accuracy on current listings or final auction prices.

Underlying APIs: [scikit-learn grouped splitting](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.GroupShuffleSplit.html), [preprocessing and leakage](https://scikit-learn.org/stable/common_pitfalls.html), [CatBoostRegressor](https://catboost.ai/docs/en/concepts/python-reference_catboostregressor).

## Try an offline prediction

After training:

```sh
npm run ml:predict -- --brand Honda --model City --year 2016 --mileage 80000 --engine-litres 1.5 --transmission Automatic --state Selangor
```

The command either returns an experimental point estimate or `insufficient_data` with reasons. It requires at least ten development listings for the model, year/mileage within that model's development bounds, and an observed engine, transmission, and state. Ten records is an explicit engineering heuristic, not a validated confidence threshold. Checks on individual features do not establish that every combination is well represented.

Models missing from development data, including an absent Proton X50 or Toyota Yaris, receive no estimate. Sparse models also receive no estimate. Do not convert these refusals into formula values labelled as ML predictions.

### Audit a coverage gap

```powershell
npm.cmd run ml:coverage -- --brand Proton --model Saga --year 2020
```

This reads the saved cleaned records, grouped split assignments and recorded model minimum. It reports listings and candidate vehicle groups by partition, counts by listing year, and the development listing shortfall. It works without a joblib file. Counts for an exact year are diagnostic; eligibility still uses the model's existing year bounds and other vehicle checks.

For the 2020 Saga, the saved split has four development listings from 2013, 2014 and 2019, two held-out listings, and zero 2020 listings across both partitions. The development partition needs at least six more qualifying listings just to reach the model-wide minimum. To address this case, prioritize distinct 2020 Malaysian Saga listings with verifiable dates and a range of mileages and relevant engine, transmission and state combinations. Keep the source URL or stable listing ID and permission to use the data for training. Record the advertised MYR price and vehicle specifications. Use a separate file for new observations. Preserve the original dataset and the existing held-out test groups when evaluating an expanded model.

The model uses historical advertised prices. It supplies neither validated price intervals nor starting/reserve bid recommendations. The Node.js ML provider now accepts these point estimates and coverage refusals directly. It does not invent ranges or bid recommendations, and sellers retain control of their prices. See [the integration guide](../docs/price-estimation.md). Review the report and collect/evaluate recent records before making current-market claims or adding calibrated intervals.

Only load the joblib bundle produced by this trusted project. Loading arbitrary downloaded joblib/pickle models can execute code. Re-run training to regenerate the model instead of sharing executable model files from untrusted sources.

For the FYP demonstration, run `npm.cmd run ml:synthetic` to generate the separate simulated dataset and model. See [Synthetic price data](../docs/synthetic-price-data.md) for the research, evaluation and opt-in server settings.
