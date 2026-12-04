# Malaysian used-car synthetic dataset

Ebidcar's FYP demo uses a separate simulated dataset for asking-price cases that the historical estimator cannot cover. Every generated record is tagged `synthetic_market_scenario`. It represents a fictional car scenario in MYR. The dataset contains no marketplace listings, sale transactions or customer data.

## Vehicle coverage

| Make | Models |
| --- | --- |
| Perodua | Myvi, Axia, Bezza, Alza, Aruz, Ativa, Viva, Kelisa |
| Proton | Saga, X50, X70, Persona, Iriz, Exora, Wira, S70 |
| Toyota | Vios, Yaris, Corolla Altis, Corolla Cross, Camry, Harrier, Avanza |
| Honda | City, Civic, HR-V, CR-V, Jazz, Accord, BR-V |
| Nissan | Almera, X-Trail, Grand Livina |
| Mazda | Mazda2, Mazda3, CX-5 |
| Mitsubishi | ASX, Outlander, Xpander |
| Hyundai | Elantra, Tucson, Sonata |

The attached `car_models.csv` lists 354 models across eight makes. Ebidcar preserves a byte-for-byte copy and uses it for the selected 42 models' names and body types. Coverage focuses on selected passenger-car petrol versions with published price references. The simulated model years span 2000–2025, with different limits for each model. [Reference catalogue](../ml/data/car_models_reference.csv)

For example, a Wira uses older compact-car assumptions, and an Xpander uses its own MPV price profile and years. Each model's reference URL is stored with its assumptions. [Wira asking-price summary](https://carma.sg/malaysia/model/proton-wira) · [Xpander asking-price guide](https://www.paultan.org/used-cars/mitsubishi/xpander/)

## Market references and simulation assumptions

The anchor file records the sources, rounded assumed asking prices by model year, powertrains and generation windows, and the reference date of **29 November 2026**. The generator interpolates between anchors to fill other years. It uses a fixed seed and varies mileage, condition and price dispersion. Typical simulated mileage levels off at 190,000 km for the oldest vehicles while scenarios can reach 300,000 km. The adjustments and the even mix of states are modelling assumptions. The simulation cannot measure regional premiums or actual market shares. [Model assumptions](../ml/synthetic_assumptions.json)

The inputs draw on published typical asking prices and used-car specifications. The 2020 Saga illustrates why the source matters. The broad used-car guide and the West Malaysia variant research page show different asking-price summaries. Ebidcar uses a rounded RM 22,000 simulation anchor for that year. [Saga asking-price guide](https://www.paultan.org/used-cars/proton/saga/) · [Saga research table](https://paultan.org/research/proton/saga/p2-13a/)

The Proton X50 and X70 use separate year profiles. Published mileage cohorts inform the direction and size of the simulated variation. The model uses an age-related mileage distribution and a bounded mileage adjustment with wider random variation for individual cars. [X50 price guide](https://www.paultan.org/used-cars/proton/x50/) · [X70 price guide](https://www.paultan.org/used-cars/proton/x70/) · [Carvaly mileage analysis](https://www.carvaly.com/blog/high-mileage-used-car-value-malaysia)

## Build and test

```powershell
npm.cmd run ml:synthetic
npm.cmd run ml:predict -- --demo --brand Proton --model Saga --year 2020 --mileage 80000 --engine-litres 1.3 --transmission Automatic --state Selangor
```

The generator writes [the synthetic CSV](../ml/data/synthetic_malaysia_cars.csv), [the synthetic evaluation summary](../ml/reports/synthetic_metrics.json), and the local `ml/models/synthetic_price_model.joblib` bundle. The model bundle is ignored by Git and can be regenerated on this project's Python environment. The CSV includes record IDs, provenance, reference date, vehicle features, the reference catalogue's body type, simulated asking price, and the synthetic development or holdout assignment. Body type is descriptive metadata. Group matching keeps identical feature scenarios on the same side of the split. The CatBoost configuration is fixed before evaluation.

The held-out error measures how closely the model reproduces the simulated pricing rules on unseen scenarios from the same generator. Real Malaysian asking-price accuracy requires separate evaluation with permissioned vehicle records. In a project report, present the original historical experiment and the synthetic demonstration as distinct evaluations.

## Enable the optional fallback

Set `PRICE_ESTIMATION_PROVIDER=ml-demo` in the target local server's environment and restart its API. The historical model runs first. A historical refusal can use the synthetic model when its bundle is installed and its petrol specification, year and mileage checks pass. A local installation with only the synthetic bundle can also run this mode. A price from this bundle is shown as **Synthetic demo estimate** in seller and buyer views. The default `ml` provider continues to use historical records only.

Seller asking prices, starting bids and reserves are entered by the seller. Published listings display their saved estimate. The synthetic dataset belongs in the ML workflow. The buyer and seller comparison panel uses its own dated marketplace observations.
