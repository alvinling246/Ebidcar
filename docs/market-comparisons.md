# Other website price comparisons

The comparison feature uses dated reference listings. It can also read an authorized feed configured by the server operator. The comparison uses recorded asking prices and leaves Ebidcar asking prices under the seller’s control.

## Where to use it

- On **Vehicle details**, buyers see **Compare other website prices** below the AI price estimate. On **Live auction**, the comparison appears below the bidding panel. The Ebidcar row and the comparison calculations use the asking price saved on the listing. Four horizontal bars show Ebidcar and the three source prices, with dates and status notes. On phones the pricing sidebar appears above the gallery. Prices load on open with a loading indicator. Expand **View comparison details, dates and filters** for full records, median and filters. **Check similar cars** is available when the default filters return no result.
- Sellers: **Create listing → Pricing**, after entering car details, and **Manage listing**. Draft asking/Buy Now prices update the difference immediately without saving a listing or changing the price automatically.
- Choose the Ebidcar price to compare: asking price, eligible Buy Now price, or current/opening bid. Bids can rise and are not fixed purchase quotes.
- Every source card links to a search on Mudah.my, Carlist.my, or Carro. Each stored listing has its own direct link, recorded date, mileage/range, status and fee notes where recorded.

## Matching and interpretation

Brand and model must always match. By default the manufacture year and all specified variant, transmission and fuel fields must also match. The panel supports a few explicit aliases: Perodua Advance/AV, Honda Civic TC Premium/TC-P, City V/i-VTEC descriptive naming, and X50 Flagship/TGDI Flagship. Unknown or different engine/trim names are not silently treated as equivalent. An unspecified target variant is labelled as such; provide the full variant for a narrower comparison.

**Include nearby years (±1)** and **Include other variants / specifications** show broader references with difference badges. They stay outside the comparable summary. For example, the prototype's Corolla Altis Hybrid does not match a petrol G listing, and its Saga Premium manual does not match a Standard manual. These references can be viewed with the broader specification filter. Missing references produce an empty state and source-search links, never generated external prices.

The comparable range and median use only matching records marked **listed when recorded**, captured within the past 30 days. Sold, pending, unknown and old references can still be viewed with their status/age labels, but do not enter that summary. Source cards show the recorded range of all displayed references, which can include those excluded records. Summary counts use the whole matching set; detail results are capped at the closest 60 records. Known mileage ranges are sorted by distance from the Ebidcar car after matching/eligibility.

These are advertised asking prices, not confirmed sold prices, guaranteed availability, a valuation, or a trained model result. No adjustment is made for condition, generation/facelift, mileage, seller/dealer warranty, location, processing fees, tax, insurance or financing. The panel keeps vehicle prices separate from monthly instalments, and shows recorded fee notes. Users should open the original source for current details and total on-road cost. Small samples are labelled.

## Included references

`server/data/marketReferences.js` contains 14 reference records for the eight existing sample models. The records were transcribed from public listing pages and indexed listing snapshots on **18 November 2026**. Some source snapshots have an older advertised update date, prices can differ across cached versions, and no continuous freshness or availability check is implied. A source's original update date is stored separately where available. No listing photos, descriptions or contact information are copied.

For the 2021 Myvi 1.5 AV, the initial stored records are:

| Source | Recorded advertised price | Status at the recorded snapshot |
| --- | ---: | --- |
| [Mudah.my](https://www.mudah.my/2021-perodua-myvi-1-5-av-a-115092102.htm) | RM 36,700 | Listed; additional processing/insurance costs noted |
| [Carlist.my](https://www.carlist.my/used-cars/2021-perodua-myvi-1-5-av-hatchback-facelift-low-mileage-tiptop-condition-1-careful-owner-clean-interior-full-leather-seats-accident-free-warranty/19473109) | RM 38,800 | Listed in the recorded page version; source update 15 October 2026 |
| [Carro](https://carro.co/my/en/buy/perodua/myvi/2021-perodua-myvi-av-1-5-at/OPZ260GD9Z) | RM 39,800 | Pending sale in the English page snapshot; excluded from the median |

The initial matching median for the two listed records is RM 37,750 while they remain within the age window. This is a small reference sample, not a claim about the Malaysian market as a whole. Prices and observation dates are literal stored values: restarting the server does not refresh their dates.

## Update or add references locally

Check an individual listing and record its current asking price, manufacture year, variant, transmission, fuel, mileage, status and observation timestamp. Put the observations in a JSON array, for example:

```json
[
  {
    "source": "mudah",
    "url": "https://www.mudah.my/2021-perodua-myvi-1-5-av-a-115092102.htm",
    "brand": "Perodua",
    "model": "Myvi",
    "year": 2021,
    "variant": "1.5 AV",
    "transmission": "Auto",
    "fuel": "Petrol",
    "mileageMin": 50000,
    "mileageMax": 54999,
    "location": "Kajang, Selangor",
    "price": 36700,
    "priceType": "asking",
    "currency": "MYR",
    "recordedAt": "2026-11-18T05:50:00.000Z",
    "availability": "listed",
    "notes": "Cash processing fee RM 2,500; insurance and road tax excluded."
  }
]
```

This example repeats an existing observation. When updating it, use only the price/status actually seen and the time you observed them. `sourceUpdatedAt` is an optional `YYYY-MM-DD` date advertised by the source; it does not replace `recordedAt`. Unknown mileage uses `null` for both range fields. Available status values are `listed`, `pending`, `sold` and `unknown`. A sold listing's advertised price is still an asking price, not proof of its transaction price.

Run from the project root:

```powershell
npm.cmd run market:import -- "C:\path\to\references.json"
```

The importer validates all rows before writing, merges by source/listing ID, and saves to **`data/local/market-references.json`**, or the selected `LOCAL_DATA_DIRECTORY`. A version 1 object with a `listings` array is also accepted. Existing IDs are updated only with an equal/newer observation timestamp. Tracking URL variants cannot create duplicate records. Imports require HTTPS individual-listing links from the selected marketplace, positive whole-RM asking prices, MYR currency, valid mileage/date fields, and explicit availability. Monthly-payment records and future/invalid dates are rejected.

Run one import at a time. The complete reference file is replaced through a temporary file and atomic rename. An invalid batch or older observation leaves the existing file intact. Use **Reload references** to request the comparison again. A data import takes effect without an API restart.

Until a local override exists, the backend uses the bundled reference records. A valid empty override stays empty. Malformed/invalid overrides return a service error and are never silently replaced by seed prices. Import storage remains independent of `marketplace.json` and does not require an auction schema migration.

## Connect an authorized price feed

Set `MARKET_REFERENCE_FEED_URL` in the API environment to an HTTPS endpoint permitted to supply the listing data. If the endpoint requires bearer authentication, set `MARKET_REFERENCE_FEED_API_KEY` in the same server environment. Restart the API to apply the configuration.

The endpoint responds to a GET request with `{ "version": 1, "listings": [...] }` using the reference fields documented above. Each row needs its actual `recordedAt`, source listing URL, and availability. The API validates the response, keeps newer observations for duplicate listings, and matches it alongside saved references. Responses are capped at 4 MiB and 5,000 observations. The API waits up to three seconds and shares successful feed results for one minute. On failure it shows saved references and retries after at least 15 seconds. Feed results are held in memory.

Marketplace feed access and permission to display prices must come from the data provider. Public listing pages serve as search links in the comparison panel. A provider with a different response format needs an adapter to this observation format.

## API and future integration

`POST /api/market-comparisons` accepts `brand`, `model`, numeric `year`, optional `variant`, `transmission`, `fuel`, numeric/null `mileage`, and boolean `includeNearbyYears`/`includeOtherVariants`. It works before publishing a seller listing and does not accept a client asking price as authoritative data. Results contain the matched vehicle/filters, source ranges and searches, comparable summary, dated listing rows, eligibility/exclusion details, and generation time. Responses use `Cache-Control: no-store`; response generation time never replaces an observation timestamp.

`MarketComparisonService` reads through `MarketReferenceRepository`. For MySQL, replace the repository with a reference/observation table using a unique source/external-listing ID and explicit observation timestamps, statuses and asking-price fields. Keep imported market references independent of seller-owned auction prices and AI estimates. A later authorized data feed can write this contract with its actual observation time. No public API access, marketplace partnership, or automated collection permission has been established by this feature.

## Verification

Tests cover strict and broader matching, known variant aliases, mileage sorting, missing/stale/sold/pending data, invalid and duplicate URLs, asking-price/currency/date checks, bounded detail results, import persistence and rollback, the import CLI, HTTP comparisons before publishing, unchanged auction storage, and buyer/seller rendered panels. All tests use isolated temporary stores. Interactive browser verification is separate from these HTTP and rendered-component checks.
