# Local experimental price estimation

The default `ml` provider connects the project's saved CatBoost model to the Node.js API. React and the marketplace backend remain JavaScript. Inference runs in the existing isolated Python environment through a bounded child process; no additional HTTP server, paid provider, or MySQL connection is needed.

## Run and try it

This workspace already contains `.venv` and `ml/models/price_model.joblib`. Start the usual `npm.cmd run dev` command, or refresh the existing development server. A configured `PRICE_ESTIMATION_PROVIDER` overrides the default; use `ml` for the trained model.

To recreate the Python environment or model on another computer, follow [ml/README.md](../ml/README.md). `npm.cmd run ml:train` reproduces the existing experiment. The original CSV, training splits, model-selection rules, and recorded evaluation are unchanged by this integration.

1. Register a normal account and obtain seller approval through the admin queue; see [accounts](accounts.md).
2. Open **Create listing**. Enter the vehicle's year, mileage, **engine size in litres**, transmission, and **state / federal territory**. Engine size is entered explicitly; it is not guessed from the variant. Select state separately from the free-text listing location.
3. In **Pricing**, select **Get price estimate**. A covered example is Honda City, 2016, 80,000 km, 1.5 litres, Auto, Selangor.
4. Enter your own asking price, starting bid, and reserve. An estimate never fills or changes these fields. Buy Now remains an explicit optional seller setting.
5. Publish. The server recomputes the estimate from the submitted vehicle features and saves its own result. Buyer detail, auction, cards, comparison and landing screens handle point estimates and missing data safely.

Unsupported vehicles show **Insufficient data** with reasons. For example, a 2020 Proton Saga falls outside the 2013–2019 training bounds and the model has four development listings against a minimum of ten. The seller can submit their own prices and review dated comparable asking prices when available. A temporary inference failure saves **Estimate unavailable**. See the [coverage audit command](../ml/README.md#audit-a-coverage-gap) for counts by model and listing year.

Existing listings and galleries are preserved. Stored ranges on older listings are labelled **Sample or legacy price range**. They are not silently recalculated, relabelled as trained predictions, or used as a fallback when a new model result is unavailable. The external marketplace comparison panel remains directly below the estimate card on the vehicle detail page.

## API contract

`POST /api/price-estimates` accepts the existing canonical vehicle fields plus `engineLitres` and `state`:

```json
{
  "brand": "Honda",
  "model": "City",
  "year": 2016,
  "mileage": 80000,
  "engineLitres": 1.5,
  "transmission": "Auto",
  "state": "Selangor"
}
```

A supported response contains `status: "experimental"`, a numeric `estimatedPrice` in MYR, `source: "historical_listing_experiment"`, the fitted `model`, the original `datasetLastUpdated`, and an empty `reasons` array. It contains no invented lower/upper bounds or suggested bid. `insufficient_data` returns `estimatedPrice: null` and reasons, without silently using a formula. Missing ML features on older API calls receive this explicit refusal; malformed supplied values return 400. Process/model failures return 503.

New listing creation requires numeric `engineLitres` greater than zero and at most ten litres, and a canonical state from `shared/vehicles.js`. The price estimator retains the marketplace's existing brand/model choices. The server maps `Auto` to the model's `Automatic` input and reuses the trained model and its existing preprocessing/coverage checks. Variant, fuel, condition and accident declarations do not create learned adjustments that the training data did not support.

Listing creation ignores submitted `priceEstimate`, `aiLow`, and `aiHigh`. It stores a server-computed `priceEstimate`; the deprecated range fields are null for new listings. Listing edits cannot replace the prediction or change the vehicle features. Changing sale prices does not change the historical estimate.

## Interpretation and coverage

This is an **experimental historical advertised asking-price estimate**. It has not been evaluated against current listings, completed sales or auction outcomes. The dataset's last-updated metadata is 6 May 2024; actual collection dates are unknown. No current-year depreciation correction or calibrated prediction interval is invented.

The unchanged coverage rule requires at least ten development listings for the model, year/mileage within observed bounds, and observed engine, transmission and state values. This is an operational heuristic, not a statistical confidence guarantee, and does not prove every feature combination is represented. Point estimates do not produce "fair market", "below market" or "above market" verdicts.

The recorded overall test MAE is RM 16,348; it is neither an error guarantee for an individual car nor a current-market accuracy measure. See the original [evaluation report](../ml/reports/report.md), coverage and segment results before making broader accuracy claims. Additional recent Malaysian observations and independent evaluation are needed for current-market use.

The December 2026 asking-price spot check covers recent Perodua, Proton, Toyota and Honda listings. It records current coverage and error, compares an offline candidate, and documents verified engine-displacement inputs for the demo provider. [Malaysian asking-price validation](../ml/reports/price-validation-2026-12-03.md)

## Providers and operation

`PRICE_ESTIMATION_PROVIDER=ml` is the default. Explicit `baseline` and `api` configurations remain supported. Their ranges are labelled formula/external output, and their suggested `start` field is not applied automatically to a seller's prices. API credentials remain server-side.

For local FYP demonstrations, the opt-in `ml-demo` provider uses the separate synthetic model when the historical model returns an insufficient-coverage result. These estimates carry the `synthetic_demo` source and show a **Synthetic demo estimate** label. See the [synthetic dataset and research notes](synthetic-price-data.md).

The local bridge uses a fixed module and project-local interpreter, JSON on stdin, no shell, hidden process windows on Windows, a 12-second timeout, bounded output and at most two concurrent predictions. A busy model asks the caller to retry. Only the trusted model bundle produced by this project's training workflow is loaded. Never load arbitrary downloaded joblib/pickle files.

`npm test` covers input validation, trusted response parsing, subprocess failures/timeouts/limits, supported real inference, insufficient coverage, seller approval through publish/bid, forged browser estimates, manual price preservation, outages, persistence and translated rendering. Tests use isolated repositories, preserving developer listings and uploaded photos. `npm run ml:test`, build and formatting checks remain separate commands.
