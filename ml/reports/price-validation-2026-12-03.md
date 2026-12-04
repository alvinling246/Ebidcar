# Malaysian asking-price validation

On 3 December 2026, we recorded 28 individual asking prices from public Malaysian used-car listings. Eight records were set aside for diagnosis and 20 for evaluation, with five evaluation cars each from Perodua, Proton, Toyota and Honda. All 28 asking prices were reserved for model assessment. [Observations and source links](../data/price-validation-2026-12-03.json)

| Provider | Evaluation cars estimated | Mean absolute error | Mean signed error |
| --- | ---: | ---: | ---: |
| Historical model (`ml`) | 0 of 20 | — | — |
| Current demo model (`ml-demo`) | 18 of 20 | RM 5,485.11 | +RM 1,282.56 |
| Experimental demo model | 18 of 20 | RM 4,990.22 | +RM 710.33 |

Mean absolute error averages the size of each estimate's difference from the advertised price. Mean signed error uses estimate minus asking price. Both use cases with an estimate. The current demo model returned a price within 10% of the ask on 10 of the 18 rated cars. Both demo versions refused the two hybrid vehicles under the petrol-only synthetic coverage rule. The historical model returned insufficient coverage for all 20 evaluation cars, which span model years 2020–2024.

## Results by make

| Make | Evaluation cars estimated | Current MAE | Experimental MAE |
| --- | ---: | ---: | ---: |
| Perodua | 5 of 5 | RM 4,985.80 | RM 4,835.40 |
| Proton | 5 of 5 | RM 5,836.80 | RM 6,272.20 |
| Toyota | 4 of 5 | RM 4,576.00 | RM 4,285.50 |
| Honda | 4 of 5 | RM 6,578.75 | RM 4,286.00 |

Three of the largest errors in the current demo model show how the direction varies by car.

| Vehicle | Advertised ask | Current estimate | Estimate minus ask |
| --- | ---: | ---: | ---: |
| [2023 Honda City 1.5 V](https://www.mudah.my/2023-honda-city-1-5-v-a-full-spec-one-owner-115032706.htm) | RM 57,800 | RM 70,881 | +RM 13,081 |
| [2023 Proton Persona Premium](https://www.carsome.my/buy-car/proton/persona/2023-proton-persona-premium-1.6/c6t7800) | RM 44,200 | RM 32,346 | −RM 11,854 |
| [2023 Perodua Ativa X](https://www.mudah.my/2023-perodua-ativa-1-0-x-full-perodua-service-115864225.htm) | RM 42,800 | RM 52,666 | +RM 9,866 |

## What changed

The experimental model learns a mileage adjustment around the existing synthetic price anchors. It uses the original synthetic split and holds the predicted price flat or lowers it as mileage increases for the same vehicle specification. On the 5,394 simulated holdout rows, its MAE fell from RM 3,594.61 to RM 3,374.02. On the independent asking prices, its paired MAE fell 9.0%. It missed the 10% threshold set for switching models, and Proton's error increased. We retained the current demo model for marketplace inference.

The demo estimator now accepts verified engine displacements entered in litres for defined model years of the Axia, Bezza, Myvi, Saga, City and Vios. A 2021 Myvi can be entered as 1.496 L or 1.5 L. The estimator applies its coverage checks to the equivalent specification. [Axia brochure](https://www.perodua.com.my/files/brochure_axia.pdf) · [Bezza brochure](https://www.perodua.com.my/files/brochure_bezza.pdf) · [Myvi brochure](https://www.perodua.com.my/files/Myvi_Brochure.pdf) · [Proton Saga brochure](https://www.proton.com/assets/pdf/proton-saga-brochure-2023.pdf) · [Honda City specifications](https://www.honda.com.my/index.php/model/city/spec) · [2022 Toyota Vios specifications](https://www.toyota.com.my/content/dam/malaysia/price-list-maintenance-packages/vios/peninsular-my/toyota-my-vios-1-5j-at-pm-ip.pdf)

## How to reproduce

From the project root with the local model bundles installed:

```powershell
npm.cmd run ml:validate -- ml/data/price-validation-2026-12-03.json price-validation-results.json
.venv\Scripts\python.exe -m ml.compare_synthetic_model --market-report price-validation-results.json --output price-validation-model-comparison.json
```

The listing fields were transcribed from individual public pages or their available search snapshots. The source date is the date of observation for this study. Displayed model years and marketplace asking prices are used as published. A mileage band is preserved in the data and its midpoint is sent to the model. Engine specifications use the advertised nominal litre sizes. The sample excludes known Ebidcar comparison references and duplicate source listing IDs. The observations are for evaluation only.

This is a small, deliberately balanced convenience sample of advertised prices. Every car uses an automatic transmission, and dealership certification, condition, trim and local pricing can affect the ask. The estimator groups trims that share the same model inputs. Report these figures as advertised-price errors within this sample. A future evaluation needs more independently observed cars across trims and locations, with special attention to the Proton and Honda errors.
