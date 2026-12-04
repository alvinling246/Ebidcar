import { useI18n } from "../i18n/LanguageProvider.jsx"
import { isPublishedListing } from "../../shared/listingReviews.js"
import { useSearchParams } from "react-router"
import { useId, useMemo, useState } from "react"
import { ChevronDown, SlidersHorizontal, X } from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { PaginatedList } from "../components/PaginatedList.jsx"
import { CarCard, Page, Title, btn, cx } from "../components/ui.jsx"

const emptyFilters = {
  brand: "",
  model: "",
  year: "",
  max: "",
  km: "",
  trans: "",
  fuel: "",
}

function BrowseFilters({ values, brands, models, onChange, onClear, onClose }) {
  const { t: tr, locale } = useI18n()
  const id = useId()
  const fields = [
    ["brand", "Brand", brands.map((brand) => [brand, brand])],
    ["model", "Model", models.map((model) => [model, model])],
    [
      "year",
      "Year (from)",
      [2018, 2019, 2020, 2021, 2022, 2023].map((year) => [
        String(year),
        String(year),
      ]),
    ],
    [
      "max",
      "Max price",
      [30000, 50000, 70000, 90000, 120000].map((price) => [
        String(price),
        `RM ${price.toLocaleString(locale)}`,
      ]),
    ],
    [
      "km",
      "Max mileage",
      [20000, 40000, 60000, 90000].map((mileage) => [
        String(mileage),
        `${mileage.toLocaleString(locale)} km`,
      ]),
    ],
    [
      "trans",
      "Transmission",
      [
        ["Auto", "Automatic"],
        ["Manual", "Manual"],
      ],
    ],
    [
      "fuel",
      "Fuel",
      [
        ["Petrol", "Petrol"],
        ["Hybrid", "Hybrid"],
        ["Diesel", "Diesel"],
      ],
    ],
  ]

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-line pb-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
          <SlidersHorizontal
            size={16}
            className="text-navy"
            aria-hidden="true"
          />
          {tr("Filters")}
        </h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={tr("Close")}
            className="grid size-9 place-items-center rounded-lg text-slate2 hover:bg-canvas hover:text-ink"
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="space-y-4">
        {fields.map(([key, label, options]) => (
          <div key={key}>
            <label
              htmlFor={`${id}-${key}`}
              className="mb-1.5 block text-xs font-semibold text-slate2"
            >
              {tr(label)}
            </label>
            <div className="relative">
              <select
                id={`${id}-${key}`}
                value={values[key]}
                onChange={(event) => onChange(key, event.target.value)}
                className={cx(
                  "h-11 w-full cursor-pointer appearance-none rounded-xl border px-3 pr-9 text-sm transition-colors hover:border-navy/50",
                  values[key]
                    ? "border-navy/30 bg-navy-50 font-medium text-navy"
                    : "border-line bg-white text-ink",
                )}
              >
                <option value="">{tr("Any")}</option>
                {options.map(([value, text]) => (
                  <option key={value} value={value}>
                    {tr(text)}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate2"
              />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 border-t border-line pt-3">
        <button
          type="button"
          onClick={onClear}
          disabled={!Object.values(values).some(Boolean)}
          className="rounded-md py-1 text-sm font-semibold text-navy enabled:hover:underline disabled:text-slate2"
        >
          {tr("Clear all filters")}
        </button>
      </div>
    </>
  )
}

export default function Browse() {
  const { t: tr } = useI18n()

  const { cars, rooms, soldIds } = useApp()
  const [sp] = useSearchParams()
  const [f, setF] = useState({
    ...emptyFilters,
    brand: sp.get("brand") || "",
    max: sp.get("max") || "",
  })
  const [sort, setSort] = useState("ending")
  const [open, setOpen] = useState(false)
  function setFilter(key, value) {
    setF((previous) => {
      const next = { ...previous, [key]: value }
      if (
        key === "brand" &&
        next.brand &&
        next.model &&
        !cars.some(
          (car) => car.brand === next.brand && car.model === next.model,
        )
      ) {
        next.model = ""
      }
      return next
    })
  }
  const brands = [...new Set(cars.map((c) => c.brand))]
  const models = [
    ...new Set(
      cars.filter((c) => !f.brand || c.brand === f.brand).map((c) => c.model),
    ),
  ]
  const list = useMemo(() => {
    const l = cars.filter(
      (c) =>
        isPublishedListing(c) &&
        !soldIds.includes(c.id) &&
        !rooms[c.id]?.ended &&
        (!f.brand || c.brand === f.brand) &&
        (!f.model || c.model === f.model) &&
        (!f.year || c.year >= +f.year) &&
        (!f.max || c.price <= +f.max) &&
        (!f.km || c.mileage <= +f.km) &&
        (!f.trans || c.transmission === f.trans) &&
        (!f.fuel || c.fuel === f.fuel),
    )
    const cur = (id) => rooms[id].bids.at(-1).amount
    return l.sort((a, b) =>
      sort === "ending"
        ? rooms[a.id].endsAt - rooms[b.id].endsAt
        : sort === "low"
          ? cur(a.id) - cur(b.id)
          : sort === "high"
            ? cur(b.id) - cur(a.id)
            : sort === "bids"
              ? b.bids - a.bids
              : b.year - a.year,
    )
  }, [cars, f, sort, rooms, soldIds])
  const filterProps = {
    values: f,
    brands,
    models,
    onChange: setFilter,
    onClear: () => setF(emptyFilters),
  }
  return (
    <Page wide>
      <Title
        title={tr("Browse live auctions")}
        sub={tr(
          `${list.length} passenger cars across Malaysia, ordered by what's closing first.`,
        )}
        right={
          <div className="flex gap-2">
            <button
              onClick={() => setOpen(true)}
              className={cx(btn.ghost, btn.sm, "lg:hidden")}
            >
              <SlidersHorizontal size={15} />
              {tr("Filters")}
            </button>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="h-10 rounded-xl border border-line bg-white px-3 text-sm font-medium"
              aria-label={tr("Sort")}
            >
              <option value="ending">{tr("Ending soonest")}</option>
              <option value="low">{tr("Price: low to high")}</option>
              <option value="high">{tr("Price: high to low")}</option>
              <option value="bids">{tr("Most bids")}</option>
              <option value="year">{tr("Newest year")}</option>
            </select>
          </div>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside
          aria-label={tr("Filters")}
          className="hidden h-fit rounded-2xl border border-line bg-white p-5 lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"
        >
          <BrowseFilters {...filterProps} />
        </aside>
        {tr(
          open && (
            <div className="fixed inset-0 z-50 bg-ink/50 lg:hidden">
              <div className="ml-auto h-full w-full max-w-80 overflow-y-auto bg-white p-5">
                <BrowseFilters
                  {...filterProps}
                  onClose={() => setOpen(false)}
                />
              </div>
            </div>
          ),
        )}
        <div>
          {tr(
            list.length ? (
              <PaginatedList
                key={JSON.stringify([f, sort])}
                items={list}
                label={tr("Browse results pages")}
                pageSize={12}
              >
                {(pageItems) => (
                  <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {pageItems.map((c) => (
                      <CarCard key={c.id} car={c} />
                    ))}
                  </div>
                )}
              </PaginatedList>
            ) : (
              <div className="rounded-2xl border border-dashed border-line bg-white p-16 text-center text-slate2">
                {tr("No cars match these filters. Try widening your search.")}
              </div>
            ),
          )}
        </div>
      </div>
    </Page>
  )
}
