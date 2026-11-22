# Ebidcar ML experiment

This experiment predicts historical advertised prices in RM. It does not estimate completed sales, auction outcomes, or independently verified current market values.

## Results

Selected model: **catboost**, chosen only by mean development cross-validation MAE.

| Model | CV MAE (RM) | Fold SD (RM) | CV RMSE (RM) |
| --- | ---: | ---: | ---: |
| catboost | 21,141 | 3,464 | 41,598 |
| random_forest | 23,794 | 4,495 | 43,300 |
| linear_regression | 27,389 | 2,667 | 59,126 |
| median_baseline | 57,932 | 10,299 | 105,001 |

The fold standard deviation is variability across folds, not a confidence interval.

Final test: **192 listings** in 187 groups. Selected-model MAE **RM 16,348**, RMSE **RM 23,356**, R² **0.927**.
The training-median baseline has test MAE RM 55,633 and RMSE RM 94,304.
Median absolute percentage error is 13.6%. This is not a guaranteed error bound.

Test listings with a model absent from development: 16. Test listings with fewer than 10 development examples for their model: 138.
All test records are evaluated, including sparse/unseen models. The offline prediction command applies stricter eligibility checks.

![Cross-validation comparison and final test predictions](evaluation.png)

## Data preparation

- Raw records: 974. Cleaned records: 967. Excluded: 7 ({"missing_or_invalid_price": 5, "exact_duplicate": 1, "unrecognized_brand_or_model": 1}).
- Recovered model labels: 79; dual-year descriptions retained for review: 97.
- Vehicle-model labels after recovery: 203. Candidate repeat groups: 25.
- Price is the label only. Instalments, raw description, source IDs, and grouping/provenance columns are never model inputs.
- Mileage ranges use midpoints; bounds and exact/range flags are preserved in the data. No unknown condition, fuel, or accident history is invented.
- The first description year is a listing-year proxy; its manufacture/registration meaning is not independently established. No current-year age adjustment is applied.
- Luxury listings are retained. Large prices alone are not classified as data errors.

## Evaluation protocol

- Fixed random seed 42; approximately 20% of groups held out before model selection. Development: 775 records; test: 192 records.
- Similar descriptions or matching vehicle signatures are grouped conservatively. Such matches do not prove the same physical car; missing listing/VIN identifiers limit verification.
- Five grouped folds on development data compare fixed configurations. All learned preprocessing is fitted independently inside each fold.
- The lowest mean CV MAE selects the winner, which is fitted on development data only. Final test results do not drive model selection or a further tuning round.
- No foreign prices, synthetic labels, or duplicated observations are added. This split evaluates historical ads, not future-price forecasting.

## Coverage and use

The offline prediction gate requires at least 10 development listings for the model, a year and mileage inside that model's training bounds, and observed engine/transmission/state values. This count is a transparent engineering heuristic, not proof of statistical reliability.
The trained bundle is experimental and remains disconnected from the marketplace. Neither price intervals nor suggested auction starting bids have been validated.
No current listing test set is available. Dataset last-updated metadata is 6 May 2024; the actual collection dates are unknown. Additional recent Malaysian records and evaluation by supported segment are needed before current-market claims.

## Reproducibility

Raw CSV SHA-256: `a8825e4cc5cfd3b394790b5855ce425edf6a6ca40cf9e01d952691bb6546a6c8`.
Cleaned CSV SHA-256: `5e49e846fe750e8d3db7b3b4a10b3a211b61aa9c000753f338174b69e07da6fd`.
Source: [Malaysia_Resale_Carlist on Kaggle](https://www.kaggle.com/datasets/tanshihjen/malaysia-resale-carlist). Licence label: Apache 2.0; see `ml/source.json`.
Run `npm run ml:train` to prepare and reproduce this experiment. Package versions, configuration, all fold metrics and split counts are in `metrics.json`; exact environment versions are in `ml/requirements-lock.txt`.
Inspect `split_assignments.csv`, `test_predictions.csv`, `segment_errors.csv`, `coverage.json`, and `ml/data/review_rows.csv` for the underlying evidence.
The saved joblib bundle must only be loaded from this trusted project; model deserialization is not safe for arbitrary downloaded files.
