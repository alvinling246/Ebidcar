"""Summarize coverage from the saved grouped experiment without fitting a model."""
import argparse
import json

import pandas as pd

from .prepare import ROOT, normalize


def audit_coverage(data, splits, brand, model, minimum, year=None):
    records = data.merge(
        splits[["record_id", "group_id", "partition"]],
        on=["record_id", "group_id"],
        how="outer",
        validate="one_to_one",
        indicator=True,
    )
    if not records["_merge"].eq("both").all():
        raise ValueError("The cleaned records do not match the saved split assignments.")
    if (
        not records.partition.isin(["development", "test"]).all()
        or records.groupby("group_id", dropna=False).partition.nunique().gt(1).any()
    ):
        raise ValueError("The saved split assigns invalid or overlapping candidate groups.")

    selected = records[
        records.brand.str.casefold().eq(normalize(brand).casefold())
        & records.model.str.casefold().eq(normalize(model).casefold())
    ]
    development = selected[selected.partition == "development"]
    test = selected[selected.partition == "test"]

    def summarize(rows):
        return {
            "listings": len(rows),
            "candidate_vehicle_groups": rows.group_id.nunique(),
            "by_listing_year": {
                int(listing_year): int(count)
                for listing_year, count in rows.listing_year.value_counts().sort_index().items()
            },
        }

    result = {
        "brand": normalize(brand),
        "model": normalize(model),
        "development": summarize(development),
        "held_out_test": summarize(test),
        "minimum_development_listings": minimum,
        "development_listing_shortfall": max(0, minimum - len(development)),
        "development_listing_year_bounds": (
            [int(development.listing_year.min()), int(development.listing_year.max())]
            if not development.empty else None
        ),
    }
    if year is not None:
        result["requested_listing_year"] = {
            "year": year,
            "development_listings": int(development.listing_year.eq(year).sum()),
            "held_out_test_listings": int(test.listing_year.eq(year).sum()),
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--brand", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--year", type=int)
    args = parser.parse_args()
    reports = ROOT / "ml" / "reports"
    try:
        data = pd.read_csv(
            ROOT / "ml" / "data" / "cleaned_cars.csv",
            usecols=["record_id", "group_id", "brand", "model", "listing_year"],
        )
        splits = pd.read_csv(reports / "split_assignments.csv")
        metrics = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        minimum = metrics["minimum_training_listings_for_offline_prediction"]
        result = audit_coverage(data, splits, args.brand, args.model, minimum, args.year)
    except (OSError, KeyError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
