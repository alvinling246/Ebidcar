import { useI18n } from "../i18n/LanguageProvider.jsx"
import { useEffect, useId, useState } from "react"
import { ExternalLink, LoaderCircle, RefreshCw, Scale } from "lucide-react"
import { Card, btn, cx } from "./primitives.jsx"
import { PaginatedList } from "./PaginatedList.jsx"
import { getMarketComparisons } from "../services/api.js"
import { MARKET_SOURCES, marketSearchUrl } from "../../shared/marketSources.js"

const money = (value) =>
  `RM ${value.toLocaleString("en-MY", { maximumFractionDigits: 2 })}`
const date = (value, locale = "en-MY") =>
  new Date(value).toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  })
const external = { target: "_blank", rel: "noopener noreferrer" }
const range = (min, max) =>
  min === max ? money(min) : `${money(min)} – ${money(max)}`
const availability = {
  listed: "Listed when recorded",
  pending: "Pending sale when recorded",
  sold: "Sold when recorded",
  unknown: "Availability unknown",
}

export function MarketComparisonOverview({
  data,
  prices = [],
  vehicle,
  loading,
  error,
}) {
  const { t: tr, locale } = useI18n()

  const baseline = prices.find(
    (price) => Number.isFinite(price.amount) && price.amount > 0,
  )
  const highest = Math.max(
    baseline?.amount ?? 0,
    ...(data?.sources.map((source) => source.max ?? 0) ?? []),
    1,
  )
  const widthFor = (amount) => `${Math.min(100, (amount / highest) * 100)}%`
  return (
    <div className="mt-4 space-y-2.5">
      <div className="relative isolate overflow-hidden rounded-xl bg-navy p-3 text-white">
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 -z-10 bg-white/15 transition-[width] duration-300"
          style={{ width: baseline ? widthFor(baseline.amount) : "0%" }}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="text-sm font-bold">{tr("Ebidcar")}</p>
          <p className="text-lg font-extrabold tabular-nums tracking-tight">
            {tr(baseline ? money(baseline.amount) : "Price not set")}
          </p>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-white/80">
          {tr(baseline?.label ?? "This car")}
        </p>
      </div>
      {tr(
        MARKET_SOURCES.map((market) => {
          const source = data?.sources.find((source) => source.id === market.id)
          const rows =
            data?.listings.filter((row) => row.source === market.id) ?? []
          const statuses = new Set(rows.map((row) => row.availability))
          const excludedStatus =
            source?.count > 0 && source.comparableCount === 0
          const status =
            excludedStatus && statuses.size === 1 && !statuses.has("listed")
              ? availability[rows[0].availability]
              : excludedStatus
                ? "Excluded from comparable summary"
                : null
          const captured = rows
            .map((row) => row.recordedAt)
            .sort()
            .at(-1)
          const includesSimilar = rows.some((row) => row.differences?.length)
          return (
            <div
              key={market.id}
              className="relative isolate overflow-hidden rounded-xl border border-navy/15 bg-white p-3"
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 -z-10 bg-navy-50 transition-[width] duration-300"
                style={{
                  width:
                    !loading && !error && source?.count
                      ? widthFor(source.median)
                      : "0%",
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <a
                  {...external}
                  href={
                    source?.searchUrl ?? marketSearchUrl(market.id, vehicle)
                  }
                  className="inline-flex items-center gap-1 text-sm font-bold text-navy hover:underline"
                >
                  {market.name}
                  <ExternalLink size={12} />
                </a>
                <p className="text-lg font-extrabold tabular-nums tracking-tight text-ink">
                  {tr(
                    loading ? (
                      <span
                        aria-hidden="true"
                        className="inline-block h-4 w-19 rounded bg-navy-50 align-middle motion-safe:animate-pulse"
                      />
                    ) : error ? (
                      <span className="text-sm text-slate2">
                        {tr("Unavailable")}
                      </span>
                    ) : source?.count ? (
                      range(source.min, source.max)
                    ) : (
                      <span className="text-sm text-slate2">
                        {tr(
                          data?.feedStatus === "checked"
                            ? "No matching reference"
                            : "No saved match",
                        )}
                      </span>
                    ),
                  )}
                </p>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate2">
                {tr(
                  source?.count
                    ? `Recorded asking ${
                        source.min === source.max ? "price" : "range"
                      }`
                    : "Source asking prices",
                )}
                {tr(captured ? ` · ${date(captured, locale)}` : "")}
              </p>
              {includesSimilar && (
                <p className="mt-1 text-[11px] font-medium text-navy">
                  {tr("Includes similar cars")}
                </p>
              )}
              {tr(
                status && (
                  <p className="mt-1 text-[11px] font-semibold leading-snug text-hot">
                    {tr(status)}
                  </p>
                ),
              )}
              {tr(
                rows.some((row) => row.stale) && (
                  <p className="mt-1 text-[11px] font-semibold text-hot">
                    {tr("Older reference · see details")}
                  </p>
                ),
              )}
            </div>
          )
        }),
      )}
      <p className="text-[10px] leading-relaxed text-slate2">
        {tr(
          "Bar lengths compare source medians with the Ebidcar price. Open details for the individual listings.",
        )}
      </p>
    </div>
  )
}

function ComparisonSources({ sources }) {
  const { t: tr } = useI18n()

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {tr(
        sources.map((source) => (
          <div
            key={source.id}
            className="rounded-2xl border border-line bg-canvas p-4"
          >
            <p className="font-bold text-navy">{source.name}</p>
            <p className="mt-2 text-xs text-slate2">
              {tr("Recorded asking range")}
            </p>
            <p className="mt-1 font-extrabold tabular-nums">
              {tr(
                source.count
                  ? range(source.min, source.max)
                  : "No matching reference",
              )}
            </p>
            <p className="mt-1 text-xs text-slate2">
              {tr(source.count ?? 0)}
              {tr(" saved listing")}
              {tr(source.count === 1 ? "" : "s")}
            </p>
            <a
              {...external}
              href={source.searchUrl}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-navy hover:underline"
            >
              {tr("Search ")}
              {source.name}
              <ExternalLink size={12} />
            </a>
          </div>
        )),
      )}
    </div>
  )
}

export function MarketComparisonResults({ data, prices = [] }) {
  const { t: tr, locale } = useI18n()

  const [selected, setSelected] = useState("")
  const selectId = useId()
  const choices = prices.filter(
    (price) => Number.isFinite(price.amount) && price.amount > 0,
  )
  const baseline = choices.find((price) => price.id === selected) ?? choices[0]
  const summary = data.summary
  const delta =
    baseline && summary.count ? baseline.amount - summary.median : null
  return (
    <div className="mt-5 space-y-5">
      <ComparisonSources sources={data.sources} />
      <div className="rounded-2xl border border-navy/15 bg-navy-50/50 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate2">
          {tr("Comparable reference prices")}
        </p>
        {tr(
          summary.count ? (
            <>
              <p className="mt-1 text-xl font-extrabold tabular-nums text-navy">
                {tr(range(summary.min, summary.max))}
              </p>
              <p className="mt-1 text-sm text-slate2">
                {tr("Median ")}
                {tr(money(summary.median))} · {tr(summary.count)}
                {tr(" reference")}
                {tr(summary.count === 1 ? "" : "s")}
                {tr(
                  " with the same year and specified variant, transmission and fuel.",
                )}
              </p>
              {tr(
                summary.count < 3 && (
                  <p className="mt-1 text-xs font-semibold text-hot">
                    {tr("Small sample: use these prices as a starting point.")}
                  </p>
                ),
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-slate2">
              {tr(
                "No directly comparable recent references. Try the broader filters or check the source websites. Prices are never filled in when records are missing.",
              )}
            </p>
          ),
        )}
        {tr(
          choices.length > 0 && (
            <div className="mt-4 border-t border-navy/10 pt-4">
              <label
                htmlFor={selectId}
                className="block text-xs font-semibold text-slate2"
              >
                {tr("Compare with this Ebidcar price")}
              </label>
              <select
                id={selectId}
                value={baseline.id}
                onChange={(event) => setSelected(event.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-semibold"
              >
                {tr(
                  choices.map((price) => (
                    <option key={price.id} value={price.id}>
                      {tr(price.label)} · {tr(money(price.amount))}
                    </option>
                  )),
                )}
              </select>
              {tr(
                delta !== null && (
                  <p className="mt-2 text-sm text-navy">
                    {tr(baseline.label)}
                    {tr(" ")}
                    {tr(
                      delta === 0
                        ? "matches the reference median."
                        : `is ${money(Math.abs(delta))} (${((Math.abs(delta) / summary.median) * 100).toFixed(1)}%) ${
                            delta > 0 ? "above" : "below"
                          } the reference median.`,
                    )}
                  </p>
                ),
              )}
            </div>
          ),
        )}
        {tr(
          !choices.length && (
            <p className="mt-3 text-xs text-slate2">
              {tr(
                "Enter your asking price to see how it compares. Your price will not be changed automatically.",
              )}
            </p>
          ),
        )}
        <p className="mt-3 text-xs leading-relaxed text-slate2">
          {tr(
            "Only listed references recorded within 30 days and matching the specified vehicle details enter this summary. Broader matches, sold and pending listings are excluded. Mileage, condition, warranty and fees are not adjusted.",
          )}
        </p>
      </div>
      {tr(
        data.listings.length > 0 && (
          <div>
            <h3 className="font-bold">{tr("Source listing details")}</h3>
            <PaginatedList
              items={data.listings}
              label={tr("Source listing pages")}
            >
              {(pageListings) => (
                <ul className="mt-3 divide-y divide-line">
                  {pageListings.map((row) => (
                    <li key={row.id} className="py-4 first:pt-0">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">
                            {tr(row.year)} {row.brand} {row.model} {row.variant}
                          </p>
                          <p className="mt-1 text-xs text-slate2">
                            {tr(
                              MARKET_SOURCES.find(
                                (source) => source.id === row.source,
                              )?.name,
                            )}
                            {tr(" ")}·{" "}
                            {tr(row.transmission || "Transmission unknown")} ·
                            {tr(" ")}
                            {tr(row.fuel || "Fuel unknown")}
                          </p>
                          <p className="mt-1 text-xs text-slate2">
                            {tr(
                              row.mileageMin === null
                                ? "Mileage not recorded"
                                : row.mileageMin === row.mileageMax
                                  ? `${row.mileageMin.toLocaleString("en-MY")} km`
                                  : `${row.mileageMin.toLocaleString("en-MY")}–${row.mileageMax.toLocaleString("en-MY")} km`,
                            )}
                            {tr(row.location ? ` · ${row.location}` : "")}
                          </p>
                          {tr(
                            row.mileageDistance !== null &&
                              row.mileageDistance > 0 && (
                                <p className="mt-1 text-xs text-slate2">
                                  {tr("At least ")}
                                  {tr(
                                    row.mileageDistance.toLocaleString("en-MY"),
                                  )}
                                  {tr(" ")}
                                  {tr("km difference from this car")}
                                </p>
                              ),
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-extrabold tabular-nums text-navy">
                            {tr(money(row.price))}
                          </p>
                          <p className="text-[11px] text-slate2">
                            {tr("Advertised asking price")}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                        <span
                          className={cx(
                            "rounded-full px-2 py-1",
                            row.availability === "listed"
                              ? "bg-canvas text-slate2"
                              : "bg-hot-50 text-hot",
                          )}
                        >
                          {tr(availability[row.availability])}
                        </span>
                        {tr(
                          row.eligible && (
                            <span className="rounded-full bg-navy-50 px-2 py-1 text-navy">
                              {tr("Included in comparable summary")}
                            </span>
                          ),
                        )}
                        {tr(
                          row.differences.map((difference) => (
                            <span
                              key={difference}
                              className="rounded-full bg-hot-50 px-2 py-1 text-hot"
                            >
                              {tr(difference)}
                            </span>
                          )),
                        )}
                        {tr(
                          row.stale && (
                            <span className="rounded-full bg-hot-50 px-2 py-1 text-hot">
                              {tr("Over 30 days old · excluded")}
                            </span>
                          ),
                        )}
                      </div>
                      {row.notes && (
                        <p className="mt-2 text-xs leading-relaxed text-slate2">
                          {row.notes}
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-slate2">
                          {tr("Recorded ")}
                          {tr(date(row.recordedAt, locale))}
                          {tr(
                            row.sourceUpdatedAt
                              ? ` · Source updated ${date(row.sourceUpdatedAt, locale)}`
                              : "",
                          )}
                        </p>
                        <a
                          {...external}
                          href={row.url}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-navy hover:underline"
                        >
                          {tr("View original listing")}
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </PaginatedList>
            {tr(
              data.truncated && (
                <p className="text-xs text-slate2">
                  {tr("Showing the closest 60 of ")}
                  {tr(data.total)}
                  {tr(
                    " saved matches. Summary figures use all eligible matches.",
                  )}
                </p>
              ),
            )}
          </div>
        ),
      )}
    </div>
  )
}

export function MarketPriceComparison({
  vehicle,
  prices = [],
  className,
  seller = false,
  prominent = false,
}) {
  const { t: tr } = useI18n()
  const comparisonPrices = seller
    ? prices
    : [{ id: "ask", label: "Ebidcar asking price", amount: vehicle.price }]

  const [includeNearbyYears, setNearby] = useState(false)
  const [includeOtherVariants, setOther] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ key: "", data: null, error: "" })
  const titleId = useId()
  const query = {
    brand: vehicle.brand,
    model: vehicle.model,
    year: Number(vehicle.year),
    variant: vehicle.variant || "",
    mileage: vehicle.mileage === "" ? null : (vehicle.mileage ?? null),
    transmission: vehicle.transmission || "",
    fuel: vehicle.fuel || "",
    includeNearbyYears,
    includeOtherVariants,
  }
  const key = JSON.stringify(query)
  const valid = Boolean(
    query.brand &&
      query.model &&
      Number.isInteger(query.year) &&
      query.year >= 1980 &&
      (query.mileage === null ||
        (Number.isFinite(query.mileage) && query.mileage >= 0)),
  )
  useEffect(() => {
    if (!valid) return
    const controller = new AbortController()
    setState({ key, data: null, error: "" })
    function load() {
      getMarketComparisons(JSON.parse(key), { signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) setState({ key, data, error: "" })
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setState({ key, data: null, error: error.message })
        })
    }
    // Buyer pages already have the complete vehicle. Debounce seller form edits.
    const timer = prominent ? undefined : setTimeout(load, 250)
    if (prominent) load()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, attempt, valid, prominent])
  const current = state.key === key ? state : { data: null, error: "" }
  const loading = valid && !current.data && !current.error
  const feedChecked = current.data?.feedStatus === "checked"
  const referenceBadge = feedChecked ? "Price feed checked" : "Dated references"
  const loadingStatus = (
    <p
      role="status"
      className="mt-3 flex items-center gap-2 text-xs text-slate2"
    >
      <LoaderCircle
        size={16}
        aria-hidden="true"
        className="text-navy motion-safe:animate-spin"
      />
      {tr("Checking price references…")}
    </p>
  )
  const feedStatus = current.data?.feedStatus === "unavailable" && (
    <p role="status" className="mt-3 text-xs text-slate2">
      {tr("Price feed unavailable. Showing saved references when available.")}
    </p>
  )
  const controls = (
    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-xs text-slate2">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={includeNearbyYears}
          onChange={(event) => setNearby(event.target.checked)}
          className="h-4 w-4 accent-[#0b2a6b]"
        />
        {tr("Include nearby years (±1)")}
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={includeOtherVariants}
          onChange={(event) => setOther(event.target.checked)}
          className="h-4 w-4 accent-[#0b2a6b]"
        />
        {tr("Include other variants / specifications")}
      </label>
      <button
        type="button"
        disabled={!valid || loading}
        onClick={() => setAttempt((value) => value + 1)}
        className={cx(btn.ghost, btn.sm)}
        title={tr("Reload price references")}
      >
        <RefreshCw size={13} />
        {tr("Reload references")}
      </button>
    </div>
  )
  const results = !valid ? (
    <p role="status" className="mt-5 text-sm text-slate2">
      {tr(
        "Enter a valid car model, manufacture year and mileage to compare prices.",
      )}
    </p>
  ) : current.error ? (
    <div className="mt-5 space-y-4">
      <p role="alert" className="text-sm text-danger">
        {tr("Comparison references are unavailable. ")}
        {tr(current.error)}
      </p>
      <ComparisonSources
        sources={MARKET_SOURCES.map((source) => ({
          ...source,
          searchUrl: marketSearchUrl(source.id, query),
          count: 0,
        }))}
      />
    </div>
  ) : current.data ? (
    <MarketComparisonResults
      key={key}
      data={current.data}
      prices={comparisonPrices}
    />
  ) : prominent ? null : (
    loadingStatus
  )
  if (prominent)
    return (
      <section aria-labelledby={titleId} className={className}>
        <Card className="!border-2 !border-navy/20 !bg-navy-50/40 !p-4 shadow-sm sm:!p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id={titleId}
                className="flex items-center gap-2 text-lg font-extrabold text-navy sm:text-xl"
              >
                <Scale size={21} />
                {tr("Compare other website prices")}
              </h2>
              <p className="mt-1 text-xs text-slate2">
                {tr(query.year)} {query.brand} {query.model}
                {tr(query.variant ? ` · ${query.variant}` : "")}
              </p>
            </div>
            <span className="rounded-full border border-navy/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy">
              {tr(referenceBadge)}
            </span>
          </div>
          {loading && loadingStatus}
          {feedStatus}
          <MarketComparisonOverview
            data={current.data}
            prices={comparisonPrices}
            vehicle={query}
            loading={loading}
            error={current.error}
          />
          <p className="mt-3 text-[11px] leading-relaxed text-slate2">
            {tr(
              feedChecked
                ? "Dated asking prices from the feed and saved references. Check the source for availability and fees."
                : "Saved asking prices, not a live feed. Mileage, condition, availability and fees may differ.",
            )}
          </p>
          {current.data?.total === 0 && (
            <div className="mt-3 rounded-xl border border-navy/10 bg-white p-3 text-xs text-slate2">
              <p>
                {tr(
                  "No reference prices match these filters. Open a marketplace link to check current listings.",
                )}
              </p>
              {!(includeNearbyYears && includeOtherVariants) && (
                <button
                  type="button"
                  className="mt-2 font-bold text-navy hover:underline"
                  onClick={() => {
                    setNearby(true)
                    setOther(true)
                  }}
                >
                  {tr("Check similar cars")}
                </button>
              )}
            </div>
          )}
          {tr(
            current.error && (
              <p role="alert" className="mt-2 text-xs text-danger">
                {tr(
                  "Saved prices are unavailable. Expand the comparison to retry or open a source website.",
                )}
              </p>
            ),
          )}
          <details className="mt-3 border-t border-navy/10 pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-navy hover:underline">
              {tr("View comparison details, dates and filters")}
            </summary>
            {tr(controls)}
            {tr(results)}
          </details>
        </Card>
      </section>
    )
  return (
    <section aria-labelledby={titleId} className={className}>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2
              id={titleId}
              className="flex items-center gap-2 text-lg font-bold"
            >
              <Scale size={20} className="text-navy" />
              {tr("Compare other website prices")}
            </h2>
            <p className="mt-1 text-sm text-slate2">
              {tr(
                seller
                  ? "Use other sellers’ asking prices to plan your price."
                  : "See what similar cars are advertised for elsewhere.",
              )}
            </p>
            <p className="mt-1 text-xs font-semibold text-navy">
              {tr(query.year || "Year needed")} {query.brand} {query.model}
              {tr(
                query.variant
                  ? ` · ${query.variant}`
                  : " · Variant not specified",
              )}
            </p>
          </div>
          <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-slate2">
            {tr(referenceBadge)}
          </span>
        </div>
        <p className="mt-3 rounded-xl bg-canvas px-3 py-2 text-xs leading-relaxed text-slate2">
          {tr(
            feedChecked
              ? "Dated asking prices from the feed and saved references. Check the source for availability and fees."
              : "Saved Malaysian listing snapshots, not a live feed or completed sale prices. Open the source to check the latest price and availability. Current bids can rise; fees and on-road totals may differ.",
          )}
        </p>
        {feedStatus}
        {tr(controls)}
        {tr(results)}
      </Card>
    </section>
  )
}
