import csv
import hashlib
import tempfile
import unittest
from pathlib import Path

import pandas as pd

from ml.prepare import FEATURES, RAW_COLUMNS, assign_groups, clean_record, parse_description, parse_mileage, prepare
from ml.predict import check_coverage
from ml.train import fresh_model, make_models, make_splits


def raw_record(**overrides):
    return {"Description": "2016 Honda City 1.5 V Sedan - Service record", "Monthly_Installment": "RM 600 / month",
            "List_Price": "RM 45,000", "Model": "Honda City", "Milleage": "80 - 85K KM",
            "Gear_Type": "Automatic", "Location": "Selangor, Puchong", **overrides}


class PreparationTests(unittest.TestCase):
    def test_exact_and_interval_mileage_preserve_bounds(self):
        self.assertEqual(parse_mileage("145 - 150K KM"), (145000, 150000, "range_midpoint"))
        self.assertEqual(parse_mileage("118777 KM"), (118777, 118777, "exact"))
        with self.assertRaises(ValueError):
            parse_mileage("150 - 145K KM")

    def test_numeric_model_names_do_not_become_engine_sizes(self):
        self.assertEqual(parse_description("2016 Mazda 6 2.5 Sedan")[2:], ("Mazda 6", 2.5))
        self.assertEqual(parse_description("2018 MINI 3 Door 2.0 Hatchback")[2:], ("MINI 3 Door", 2.0))

    def test_model_recovery_and_year_ambiguity_are_explicit(self):
        row = clean_record(raw_record(Model="N/A", Description="2016/2018 Honda City 1.5 V Sedan"), 1, 2)
        self.assertEqual(row["model"], "city")
        self.assertEqual(row["listing_year"], 2016)
        self.assertEqual(row["secondary_year"], 2018)
        self.assertIn("dual_year_meaning_unverified", row["review_flags"])
        self.assertEqual(row["model_basis"], "description_recovery")
        self.assertNotIn("Monthly_Installment", FEATURES)
        self.assertNotIn("Description", FEATURES)
        self.assertNotIn("price_rm", FEATURES)

    def test_preparation_preserves_raw_and_logs_exclusions(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / "raw.csv"
            with source.open("w", newline="", encoding="utf-8") as stream:
                writer = csv.DictWriter(stream, fieldnames=RAW_COLUMNS)
                writer.writeheader()
                writer.writerows([raw_record(Description="2016 Honda City 1.5 Sedan\nMultiline ad"),
                                  raw_record(), raw_record(), raw_record(List_Price="N/A"),
                                  raw_record(Model="N/A", Description="2017 MINI 2.0 Convertible")])
            before = hashlib.sha256(source.read_bytes()).hexdigest()
            summary = prepare(source, root / "prepared")
            self.assertEqual(summary["raw_records"], 5)
            self.assertEqual(summary["cleaned_records"], 2)
            self.assertEqual(summary["excluded_reasons"], {"exact_duplicate": 1, "missing_or_invalid_price": 1, "unrecognized_brand_or_model": 1})
            self.assertEqual(before, hashlib.sha256(source.read_bytes()).hexdigest())
            cleaned = pd.read_csv(root / "prepared" / "cleaned_cars.csv")
            self.assertNotIn("Monthly_Installment", cleaned.columns)
            self.assertEqual(cleaned.group_id.nunique(), 1)

    def test_grouping_is_transitive_and_does_not_use_target_price(self):
        rows = [clean_record(raw_record(), i + 1, i + 2) for i in range(3)]
        rows[1]["_description"] = "different ad text"
        rows[1]["price_rm"] = 49000
        rows[2]["_description"] = "different ad text"
        rows[2]["mileage_km"] = 95000
        rows[2]["mileage_low_km"] = 90000
        rows[2]["mileage_high_km"] = 100000
        assign_groups(rows)
        self.assertEqual(len({row["group_id"] for row in rows}), 1)


class EvaluationTests(unittest.TestCase):
    def test_holdout_and_folds_keep_groups_disjoint(self):
        data = pd.DataFrame({"group_id": [f"group-{i // 2}" for i in range(50)], "price_rm": range(50)})
        development, test, folds = make_splits(data)
        self.assertFalse(set(data.iloc[development].group_id) & set(data.iloc[test].group_id))
        seen_validation = []
        for training, validation in folds:
            subset = data.iloc[development]
            self.assertFalse(set(subset.iloc[training].group_id) & set(subset.iloc[validation].group_id))
            seen_validation.extend(validation.tolist())
        self.assertEqual(sorted(seen_validation), list(range(len(development))))

    def test_every_fold_receives_independent_unfitted_estimators(self):
        for template in make_models().values():
            first, second = fresh_model(template), fresh_model(template)
            self.assertIsNot(first, second)
            self.assertIsNot(first, template)

    def test_coverage_rejects_unseen_sparse_and_out_of_range_requests(self):
        entry = {"brand": "Honda", "model": "city", "training_listings": 20, "year_min": 2013, "year_max": 2020,
                 "mileage_min_km": 20000, "mileage_max_km": 150000, "engine_sizes": [1.5],
                 "transmissions": ["automatic"], "states": ["Selangor"]}
        request = {"brand": "Honda", "model": "City", "year": 2016, "mileage": 80000, "engine_litres": 1.5,
                   "transmission": "Automatic", "state": "Selangor"}
        features, reasons = check_coverage(request, [entry], 10)
        self.assertFalse(reasons)
        self.assertEqual(set(features), set(FEATURES))
        for change in [{"model": "Unknown"}, {"year": 2026}, {"mileage": float("nan")},
                       {"engine_litres": 2}, {"transmission": "Manual"}, {"state": "Sabah"}]:
            features, reasons = check_coverage({**request, **change}, [entry], 10)
            self.assertIsNone(features)
            self.assertTrue(reasons)
        self.assertTrue(check_coverage(request, [{**entry, "training_listings": 3}], 10)[1])


if __name__ == "__main__":
    unittest.main()
