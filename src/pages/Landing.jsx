import { PriceEstimate } from "../components/PriceEstimate.jsx"
import { isPublishedListing } from "../../shared/listingReviews.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Link, useNavigate } from "react-router"
import { useState } from "react"
import {
  Search,
  ClipboardList,
  Sparkles,
  Gavel,
  ShieldCheck,
  FileCheck2,
  BadgeCheck,
  Ban,
} from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { CarCard, VerdictBadge, btn, cx } from "../components/ui.jsx"
import { img } from "../data/demo.js"
import { canSell } from "../../shared/accounts.js"
export default function Landing() {
  const { t: tr } = useI18n()

  const { cars, rooms, user } = useApp()
  const nav = useNavigate()
  const [brand, setBrand] = useState("")
  const [budget, setBudget] = useState("")
  const liveCars = cars.filter(
    (car) =>
      isPublishedListing(car) &&
      rooms[car.id] &&
      !rooms[car.id].ended &&
      rooms[car.id].endsAt > Date.now(),
  )
  const featured = [...liveCars]
    .sort((a, b) => rooms[a.id].endsAt - rooms[b.id].endsAt)
    .slice(0, 3)
  const steps = [
    [
      ClipboardList,
      "List",
      "Sellers add photos, specs and grant / road tax documents in a few minutes.",
    ],
    [
      Sparkles,
      "Review price estimate",
      "Review an indicative price estimate before setting your asking and starting prices.",
    ],
    [
      Gavel,
      "Bid",
      "Buyers bid live with a transparent history. Highest bid at the countdown wins the right to deal.",
    ],
  ]
  const sel =
    "h-12 w-full rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink"
  return (
    <>
      <section className="relative overflow-hidden bg-navy">
        <img
          src={img("b", 1800, 900)}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/90 to-navy/30" />
        <div className="relative mx-auto grid max-w-[1360px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:py-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-semibold text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-hot" />
              {tr(liveCars.length)}
              {tr(" auctions live right now")}
            </span>
            <h1 className="mt-6 text-[40px] font-extrabold leading-[1.05] tracking-tight text-white sm:text-[60px]">
              {tr("Bid on used cars")}
              <br />
              {tr("at a ")}
              <span className="text-[#5be3a5]">{tr("fair price.")}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-white/80">
              {tr(
                "Explore Malaysian car auctions, compare asking prices and view experimental estimates from historical listings.",
              )}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                nav(`/browse?brand=${brand}&max=${budget}`)
              }}
              className="mt-9 grid gap-3 rounded-2xl bg-white p-3 shadow-2xl sm:grid-cols-[1fr_1fr_auto]"
            >
              <select
                aria-label={tr("Brand")}
                className={sel}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              >
                <option value="">{tr("All brands")}</option>
                {tr(
                  ["Perodua", "Proton", "Honda", "Toyota"].map((b) => (
                    <option key={b} value={b}>
                      {tr(b)}
                    </option>
                  )),
                )}
              </select>
              <select
                aria-label={tr("Budget")}
                className={sel}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              >
                <option value="">{tr("Any budget")}</option>
                {tr(
                  [40000, 60000, 80000, 100000, 150000].map((b) => (
                    <option key={b} value={b}>
                      {tr("Up to RM ")}
                      {tr(b.toLocaleString())}
                    </option>
                  )),
                )}
              </select>
              <button className={cx(btn.primary, "h-12 px-7")}>
                <Search size={17} />
                {tr("Search cars")}
              </button>
            </form>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/75">
              {tr(
                ["Perodua Myvi", "Proton X50", "Honda City", "Toyota Vios"].map(
                  (m) => (
                    <Link
                      key={m}
                      to={`/browse?brand=${m.split(" ")[0]}`}
                      className="underline-offset-4 hover:text-white hover:underline"
                    >
                      {tr(m)}
                    </Link>
                  ),
                ),
              )}
            </div>
          </div>
          <div className="hidden items-center lg:flex">
            {tr(
              featured[0] ? (
                <div className="w-full rounded-3xl bg-white p-5 shadow-2xl">
                  <img
                    src={img(featured[0].photos[0], 700, 420)}
                    alt=""
                    className="aspect-[5/3] w-full rounded-2xl object-cover"
                  />
                  <div className="mt-4 flex items-center justify-between">
                    <div>
                      <p className="font-bold">
                        {tr(featured[0].year)} {featured[0].brand}{" "}
                        {featured[0].model}
                      </p>
                      <PriceEstimate
                        car={featured[0]}
                        compact
                        className="mt-2"
                      />
                    </div>
                    <VerdictBadge car={featured[0]} />
                  </div>
                </div>
              ) : (
                <div className="w-full rounded-3xl bg-white/10 p-8 text-white">
                  <h2 className="text-2xl font-bold">
                    {tr("No live auctions yet")}
                  </h2>
                  <p className="mt-2 text-white/80">
                    {tr(
                      "New listings will appear here when they are published.",
                    )}
                  </p>
                </div>
              ),
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1360px] px-4 py-16 sm:px-8">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-hot">
              {tr("Ending soon")}
            </p>
            <h2 className="mt-1 text-3xl font-extrabold tracking-tight">
              {tr("Featured live auctions")}
            </h2>
          </div>
          <Link to="/browse" className={cx(btn.ghost, btn.sm)}>
            {tr("View all")}
          </Link>
        </div>
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {tr(
            !featured.length && (
              <p className="text-slate2 md:col-span-2 xl:col-span-3">
                {tr(
                  "No live auctions are available. Check back for new listings.",
                )}
              </p>
            ),
          )}
          {featured.map((c) => (
            <CarCard key={c.id} car={c} />
          ))}
        </div>
      </section>

      <section id="how" className="bg-white py-16">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <h2 className="text-3xl font-extrabold tracking-tight">
            {tr("How Ebidcar works")}
          </h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {tr(
              steps.map(([I, t, d], i) => (
                <div key={t} className="rounded-2xl bg-canvas p-7">
                  <div className="flex items-center justify-between">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-navy text-white">
                      <I size={22} />
                    </span>
                    <span className="text-5xl font-extrabold text-navy/10">
                      0{tr(i + 1)}
                    </span>
                  </div>
                  <h3 className="mt-6 text-xl font-bold">{tr(t)}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-slate2">
                    {tr(d)}
                  </p>
                </div>
              )),
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1360px] px-4 py-16 sm:px-8">
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {tr(
            [
              [
                ShieldCheck,
                "Verified sellers",
                "Identity and business checks before listing.",
              ],
              [
                FileCheck2,
                "Document checks",
                "Grant and road tax reviewed by our team.",
              ],
              [
                BadgeCheck,
                "Historical price guide",
                "View an experimental asking-price estimate when training data supports your car.",
              ],
              [
                Ban,
                "Deposit-secured deals",
                "Bid or buy now, then pay a deposit within 24 hours. Financing, inspection and transfer stay with you.",
              ],
            ].map(([I, t, d]) => (
              <div
                key={t}
                className="flex gap-4 rounded-2xl border border-line bg-white p-6"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-fair-50 text-fair">
                  <I size={20} />
                </span>
                <div>
                  <p className="font-bold">{tr(t)}</p>
                  <p className="mt-1 text-sm text-slate2">{tr(d)}</p>
                </div>
              </div>
            )),
          )}
        </div>
        <div className="mt-10 flex flex-col items-start justify-between gap-5 rounded-3xl bg-navy p-8 text-white sm:flex-row sm:items-center sm:p-12">
          <div>
            <h3 className="text-2xl font-extrabold sm:text-3xl">
              {tr("Selling a car? Set your own price.")}
            </h3>
            <p className="mt-2 text-white/75">
              {tr(
                "Create a listing, review available historical estimates and choose your own sale prices.",
              )}
            </p>
          </div>
          <Link
            to={
              user
                ? canSell(user)
                  ? "/seller/new"
                  : "/seller/apply"
                : "/auth?mode=register&from=%2Fseller%2Fapply"
            }
            className={cx(
              btn.primary,
              "!bg-white !text-navy hover:!bg-navy-50",
            )}
          >
            {tr("List your car")}
          </Link>
        </div>
      </section>
    </>
  )
}
