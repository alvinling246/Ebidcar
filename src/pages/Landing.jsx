import { useState } from "react"
import { Link, useNavigate } from "react-router"
import { ArrowRight, ArrowUpRight, CarFront, Scale, Search } from "lucide-react"
import { canSell } from "../../shared/accounts.js"
import { isPublishedListing } from "../../shared/listingReviews.js"
import { VEHICLE_MODELS } from "../../shared/vehicles.js"
import { PriceEstimate } from "../components/PriceEstimate.jsx"
import { CarCard, Countdown, btn, cx } from "../components/ui.jsx"
import { img, rm } from "../data/demo.js"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"

const brands = Object.keys(VEHICLE_MODELS)
const priceLimits = [30000, 50000, 70000, 90000, 120000]

export default function Landing() {
  const { t } = useI18n()
  const { cars, rooms, user, now = Date.now(), listingsLoading } = useApp()
  const navigate = useNavigate()
  const [brand, setBrand] = useState("")
  const [budget, setBudget] = useState("")
  const liveCars = cars.filter((car) => {
    const room = rooms[car.id]
    return isPublishedListing(car) && room && !room.ended && room.endsAt > now
  })
  const featured = liveCars
    .sort((a, b) => rooms[a.id].endsAt - rooms[b.id].endsAt)
    .slice(0, 3)
  const singleAuction = featured.length === 1
  const featuredCar = featured[0]
  const featuredRoom = featuredCar && rooms[featuredCar.id]
  const latestBid = featuredRoom?.bids.at(-1)
  const auctionCount = t(
    liveCars.length === 1
      ? `${liveCars.length} auction live right now`
      : `${liveCars.length} auctions live right now`,
  )
  const sellerPath = user
    ? canSell(user)
      ? "/seller/new"
      : "/seller/apply"
    : "/auth?mode=register&from=%2Fseller%2Fapply"
  const sellerAction =
    user && !canSell(user) ? "Become a seller" : "List your car"
  const showSeller = user?.role !== "admin"
  const selectClass =
    "h-10 min-w-0 w-full rounded-lg border border-line bg-white px-2.5 text-sm font-semibold text-ink sm:px-3"

  function searchCars(event) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (brand) params.set("brand", brand)
    if (budget) params.set("max", budget)
    navigate({ pathname: "/browse", search: params.toString() })
  }

  return (
    <main>
      <section
        aria-labelledby="home-hero-title"
        className="relative isolate overflow-hidden bg-[#091625] text-white"
      >
        <img
          src="/images/ebidcar-marketplace-hero.webp"
          alt=""
          fetchPriority="high"
          className="absolute inset-x-0 top-0 h-56 w-full object-cover object-[82%_55%] sm:h-72 lg:inset-0 lg:h-full lg:object-[center_53%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-b from-[#091625]/5 via-[#091625] via-[14rem] to-[#091625] sm:via-[18rem] lg:bg-linear-to-r lg:from-[#091625] lg:via-[#091625]/72 lg:via-40% lg:to-[#091625]/0"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 hidden bg-linear-to-t from-[#091625]/65 to-transparent to-42% lg:block"
        />
        <div className="relative mx-auto grid max-w-[1360px] items-end gap-6 px-4 pb-9 pt-44 sm:px-8 sm:pb-12 sm:pt-58 lg:min-h-[28rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,.8fr)] lg:items-center lg:pb-19 lg:pt-16">
          <div>
            <p className="text-sm font-semibold text-[#a8cffa]">
              {t("Malaysia’s used car marketplace")}
            </p>
            <h1
              id="home-hero-title"
              className="mt-3 text-[clamp(2.35rem,5.1vw,4.6rem)] leading-[1.06] font-extrabold tracking-[-.045em]"
            >
              {t("Find your next car.")}
              <br />
              <span className="text-[#65b6ff]">{t("Bid live.")}</span>
            </h1>
            <p className="mt-4 max-w-[32rem] text-base leading-relaxed text-slate-200 sm:text-lg">
              {t(
                "Follow live auctions, compare asking prices, and bid on used cars across Malaysia.",
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/browse"
                className={cx(
                  btn.primary,
                  "!bg-[#1264d7] hover:!bg-[#0d54ba] focus-visible:!outline-[#65b6ff]",
                )}
              >
                {t("Browse live auctions")}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {showSeller && (
                <Link
                  to={sellerPath}
                  className={cx(
                    btn.ghost,
                    "!border-white/35 !bg-white/8 !text-white hover:!border-white/65 hover:!bg-white/15 focus-visible:!outline-[#65b6ff]",
                  )}
                >
                  {t("Sell a car")}
                </Link>
              )}
            </div>
          </div>
          {featuredCar && (
            <Link
              to={`/auction/${featuredCar.id}`}
              className="hidden w-full max-w-[338px] self-end justify-self-end rounded-2xl border border-white/20 bg-[#091625]/90 p-4 text-white shadow-xl backdrop-blur-sm hover:border-[#65b6ff] focus-visible:!outline-[#65b6ff] lg:block"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  {t("Live auction")}
                </span>
                <Countdown endsAt={featuredRoom.endsAt} />
              </div>
              <div className="mt-2.5 flex items-center gap-3">
                <img
                  src={img(featuredCar.photos[0], 140, 100)}
                  alt=""
                  className="h-11 w-14 shrink-0 rounded-md bg-navy-50 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-bold leading-snug">
                    {featuredCar.year} {featuredCar.brand} {featuredCar.model}
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    {t(
                      latestBid && latestBid.kind !== "opening"
                        ? "Current bid"
                        : "Starting bid",
                    )}
                    {" · "}
                    <span className="font-semibold text-white">
                      {rm(latestBid?.amount ?? featuredCar.startBid)}
                    </span>
                  </p>
                </div>
                <ArrowUpRight
                  size={18}
                  aria-hidden="true"
                  className="shrink-0 text-[#65b6ff]"
                />
              </div>
            </Link>
          )}
        </div>
      </section>

      <div className="relative z-10 mx-auto -mt-4 max-w-[1360px] px-4 sm:-mt-7 sm:px-8">
        <form
          aria-label={t("Search cars")}
          onSubmit={searchCars}
          className="grid grid-cols-2 items-end gap-3 rounded-2xl border border-line bg-white p-4 shadow-[0_12px_32px_-22px_#0b2a6b] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:gap-4"
        >
          <label className="block min-w-0">
            <span className="mb-1 block text-xs font-semibold text-slate2">
              {t("Brand")}
            </span>
            <select
              className={selectClass}
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
            >
              <option value="">{t("All brands")}</option>
              {brands.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-0">
            <span className="mb-1 block text-xs font-semibold text-slate2">
              {t("Max price")}
            </span>
            <select
              className={selectClass}
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
            >
              <option value="">{t("Any budget")}</option>
              {priceLimits.map((limit) => (
                <option key={limit} value={limit}>
                  {t(`Up to ${rm(limit)}`)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className={cx(btn.primary, "col-span-2 h-10 !py-0 sm:col-span-1")}
          >
            <Search size={17} aria-hidden="true" />
            {t("Search cars")}
          </button>
        </form>
        <nav
          aria-label={t("Browse by brand")}
          className="mt-5 flex flex-wrap items-center gap-2 sm:gap-2.5"
        >
          <span className="mr-1 basis-full text-xs font-semibold text-slate2 sm:basis-auto">
            {t("Browse by brand")}
          </span>
          {brands.map((name) => (
            <Link
              key={name}
              to={`/browse?brand=${name}`}
              className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:border-navy/30 hover:bg-navy-50"
            >
              {name}
            </Link>
          ))}
        </nav>
      </div>

      <div className="mx-auto max-w-[1360px] px-4 pt-9 pb-12 sm:px-8 sm:pt-12 sm:pb-16">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
          <div>
            <h2
              id="home-auctions-title"
              className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl"
            >
              {t("Featured live auctions")}
            </h2>
            {!listingsLoading && (
              <p className="mt-1.5 text-sm text-slate2">
                {auctionCount}
                {featured.length > 1 && <> · {t("Ending soonest first")}</>}
              </p>
            )}
          </div>
          <Link to="/browse" className={cx(btn.ghost, btn.sm)}>
            {t("View all")}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <div
          className={cx(
            "grid items-start gap-6",
            singleAuction && "lg:grid-cols-3",
          )}
        >
          <section aria-labelledby="home-auctions-title">
            {featuredCar ? (
              <div
                className={cx(
                  "grid gap-5",
                  singleAuction
                    ? "sm:max-w-md lg:max-w-none"
                    : "sm:grid-cols-2",
                  featured.length === 3 && "lg:grid-cols-3",
                )}
              >
                {featured.map((car) => (
                  <CarCard key={car.id} car={car} />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-line bg-white px-5 py-8 sm:px-7">
                {listingsLoading ? (
                  <p role="status" className="text-sm text-slate2">
                    {t("Loading listings...")}
                  </p>
                ) : (
                  <>
                    <p className="font-bold text-ink">
                      {t("No live auctions yet")}
                    </p>
                    <p className="mt-1 text-sm text-slate2">
                      {t(
                        "New listings will appear here when they are published.",
                      )}
                    </p>
                  </>
                )}
              </div>
            )}
          </section>
          <section
            aria-label={t("Price guidance and selling")}
            className={cx(
              "grid gap-5",
              showSeller && "md:grid-cols-2",
              singleAuction && "lg:col-span-2",
            )}
          >
            <article className="rounded-2xl border border-line bg-white p-6 sm:p-8">
              <Scale size={25} className="mb-3 text-navy" aria-hidden="true" />
              <h2 className="text-2xl font-extrabold tracking-tight">
                {t("Compare prices before you bid")}
              </h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate2">
                {t(
                  "Check dated asking prices from other Malaysian marketplaces and see an experimental AI estimate when historical data supports it.",
                )}
              </p>
              {featuredCar && (
                <>
                  <div className="mt-4 rounded-xl bg-navy-50 px-4 py-3">
                    <p className="mb-1 text-sm font-semibold">
                      {featuredCar.year} {featuredCar.brand} {featuredCar.model}
                    </p>
                    <PriceEstimate car={featuredCar} compact />
                  </div>
                  <Link
                    to={`/car/${featuredCar.id}`}
                    className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-navy hover:underline"
                  >
                    {t("See vehicle price details")}
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </>
              )}
            </article>
            {showSeller && (
              <article className="flex flex-col items-start rounded-2xl bg-navy p-6 text-white sm:p-8">
                <CarFront
                  size={25}
                  className="mb-3 text-[#96c9ff]"
                  aria-hidden="true"
                />
                <h2 className="text-2xl font-extrabold tracking-tight">
                  {t("Sell your car on Ebidcar")}
                </h2>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-200">
                  {t(
                    "Add your car’s details and photos, set your asking and auction prices, and submit it for review.",
                  )}
                </p>
                <Link
                  to={sellerPath}
                  className={cx(
                    btn.ghost,
                    "mt-5 !border-white !text-navy hover:!bg-navy-50",
                  )}
                >
                  {t(sellerAction)}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </article>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}
