import { useI18n } from "../i18n/LanguageProvider.jsx"
import { isPublishedListing } from "../../shared/listingReviews.js"
import { useSearchParams } from "react-router"
import { useMemo, useState } from "react"
import { SlidersHorizontal, X } from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { CarCard, Page, Title, btn, cx } from "../components/ui.jsx"
export default function Browse() {
  const { t: tr } = useI18n()

  const { cars, rooms, soldIds } = useApp()
  const [sp] = useSearchParams()
  const [f, setF] = useState({
    brand: sp.get("brand") || "",
    model: "",
    year: "",
    max: sp.get("max") || "",
    km: "",
    trans: "",
    fuel: "",
  })
  const [sort, setSort] = useState("ending")
  const [open, setOpen] = useState(false)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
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
  const S = ({ k, label, opts }) => {
    const { t: tr } = useI18n()
    return (
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-slate2">
          {tr(label)}
        </span>
        <select
          value={f[k]}
          onChange={(e) => set(k, e.target.value)}
          className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm"
        >
          <option value="">{tr("Any")}</option>
          {tr(
            opts.map(([v, l]) => (
              <option key={v} value={v}>
                {tr(l)}
              </option>
            )),
          )}
        </select>
      </label>
    )
  }
  const filters = (
    <div className="space-y-4">
      <S k="brand" label={tr("Brand")} opts={brands.map((b) => [b, b])} />
      <S k="model" label={tr("Model")} opts={models.map((b) => [b, b])} />
      <S
        k="year"
        label={tr("Year (from)")}
        opts={[2018, 2019, 2020, 2021, 2022, 2023].map((y) => [
          String(y),
          String(y),
        ])}
      />
      <S
        k="max"
        label={tr("Max price")}
        opts={[30000, 50000, 70000, 90000, 120000].map((y) => [
          String(y),
          `RM ${y.toLocaleString()}`,
        ])}
      />
      <S
        k="km"
        label={tr("Max mileage")}
        opts={[20000, 40000, 60000, 90000].map((y) => [
          String(y),
          `${y.toLocaleString()} km`,
        ])}
      />
      <S
        k="trans"
        label={tr("Transmission")}
        opts={[
          ["Auto", "Automatic"],
          ["Manual", "Manual"],
        ]}
      />
      <S
        k="fuel"
        label={tr("Fuel")}
        opts={[
          ["Petrol", "Petrol"],
          ["Hybrid", "Hybrid"],
          ["Diesel", "Diesel"],
        ]}
      />
      <button
        onClick={() =>
          setF({
            brand: "",
            model: "",
            year: "",
            max: "",
            km: "",
            trans: "",
            fuel: "",
          })
        }
        className="text-sm font-semibold text-navy hover:underline"
      >
        {tr("Clear all filters")}
      </button>
    </div>
  )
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
        <aside className="hidden h-fit rounded-2xl border border-line bg-white p-5 lg:sticky lg:top-24 lg:block">
          {tr(filters)}
        </aside>
        {tr(
          open && (
            <div className="fixed inset-0 z-50 bg-ink/50 lg:hidden">
              <div className="ml-auto h-full w-80 overflow-y-auto bg-white p-5">
                <button className="mb-4" onClick={() => setOpen(false)}>
                  <X />
                </button>
                {tr(filters)}
              </div>
            </div>
          ),
        )}
        <div>
          {tr(
            list.length ? (
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((c) => (
                  <CarCard key={c.id} car={c} />
                ))}
              </div>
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
