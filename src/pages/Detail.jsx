import { PriceEstimate } from "../components/PriceEstimate.jsx"
import { getSeller } from "../data/demo.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Link, useNavigate, useParams } from "react-router"
import { useState } from "react"
import { bidCount, canBuyNow } from "../../shared/auctions.js"
import { MarketPriceComparison } from "../components/MarketPriceComparison.jsx"
import {
  Heart,
  Scale,
  Check,
  X,
  Star,
  Gavel,
  MessageSquare,
  Calendar,
  Lock,
  Ban,
} from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import {
  Card,
  Countdown,
  Page,
  Verified,
  BuyNowButton,
  DemoPhotoCredit,
  btn,
  cx,
} from "../components/ui.jsx"
import { BiddingRules, PrivacyNote, fmtEnd } from "../components/trust.jsx"
import { condition, img, km, rm } from "../data/demo.js"
export default function Detail() {
  const { t: tr, locale } = useI18n()

  const { id } = useParams()
  const {
    cars,
    rooms,
    favs,
    toggleFav,
    toggleCompare,
    compare,
    role,
    openThread,
    restricted,
    mine: managedIds,
  } = useApp()
  const nav = useNavigate()
  const car = cars.find((c) => c.id === id)
  const [i, setI] = useState(0)
  if (!car)
    return (
      <Page>
        <p>{tr("Car not found.")}</p>
      </Page>
    )
  if (["pending_review", "rejected"].includes(car.status))
    return (
      <Page>
        <p>{tr("This listing is awaiting admin approval.")}</p>
        <Link to={`/seller/manage/${car.id}`} className={`${btn.ghost} mt-4`}>
          {tr("Manage")}
        </Link>
      </Page>
    )
  const room = rooms[car.id],
    cur = room.bids.at(-1).amount,
    s = getSeller(car)
  const isOwner = managedIds?.includes(car.id)
  const selectedPhoto = car.photos[Math.min(i, car.photos.length - 1)]
  const specs = [
    ["Year", String(car.year)],
    ["Mileage", km(car.mileage)],
    ["Condition", condition(car)],
    ["Transmission", car.transmission === "Auto" ? "Automatic" : "Manual"],
    ["Fuel", car.fuel],
    ["Colour", car.colour],
    ["Owners", String(car.owners)],
    ["Location", car.location],
    ["Variant", car.variant],
    ...(Number.isFinite(car.engineLitres)
      ? [["Engine size", `${car.engineLitres} L`]]
      : []),
    ...(car.state ? [["State", car.state]] : []),
  ]
  const docs = [
    ["Vehicle grant (geran)", car.docs.grant],
    ["Road tax (2026)", car.docs.roadTax],
    ["Insurance cover note", car.docs.insurance],
    ["Service records", car.docs.service],
  ]
  return (
    <Page wide>
      <p className="mb-4 text-sm text-slate2">
        <Link to="/browse" className="hover:text-navy">
          {tr("Browse")}
        </Link>
        {tr(" ")}/ {car.brand} / {car.model}
      </p>

      <div className="grid gap-8 lg:grid-cols-[1.45fr_1fr]">
        <div className="min-w-0 space-y-8">
          <div>
            <img
              src={img(selectedPhoto, 1200, 800)}
              alt={tr(`${car.brand} ${car.model}`)}
              className="aspect-[3/2] w-full rounded-3xl bg-navy-50 object-cover"
            />
            <div className="mt-3 grid grid-cols-4 gap-3">
              {tr(
                car.photos.map((p, n) => (
                  <button
                    key={n}
                    aria-label={tr(`View car photo ${n + 1}`)}
                    onClick={() => setI(n)}
                    className={cx(
                      "overflow-hidden rounded-xl border-2",
                      n === i
                        ? "border-navy"
                        : "border-transparent opacity-70 hover:opacity-100",
                    )}
                  >
                    <img
                      src={img(p, 300, 200)}
                      alt=""
                      className="aspect-[3/2] w-full object-cover"
                    />
                  </button>
                )),
              )}
            </div>
            {car.demoListing && (
              <div className="mt-3">
                <DemoPhotoCredit car={car} reference={selectedPhoto} />
              </div>
            )}
          </div>
          <Card>
            <h2 className="text-lg font-bold">{tr("Specifications")}</h2>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
              {tr(
                specs.map(([k, val]) => (
                  <div key={k}>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate2">
                      {tr(k)}
                    </dt>
                    <dd className="mt-1 font-semibold">{tr(val)}</dd>
                  </div>
                )),
              )}
            </dl>
          </Card>
          {car.notes && (
            <Card>
              <h2 className="text-lg font-bold">{tr("Seller notes")}</h2>
              <p className="mt-3 whitespace-pre-wrap text-sm text-slate2">
                {car.notes}
              </p>
            </Card>
          )}

          <Card>
            <h2 className="text-lg font-bold">{tr("Document verification")}</h2>
            <p className="mt-1 text-sm text-slate2">
              {tr(
                "Reviewed by Ebidcar admins. Ebidcar does not inspect the vehicle itself.",
              )}
            </p>
            <ul className="mt-4 divide-y divide-line">
              {tr(
                docs.map(([n, ok]) => (
                  <li
                    key={n}
                    className="flex items-center justify-between py-3 text-[15px]"
                  >
                    <span>{tr(n)}</span>
                    {tr(
                      ok ? (
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-fair">
                          <Check size={16} />
                          {tr("Verified")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-hot">
                          <X size={16} />
                          {tr("Pending review")}
                        </span>
                      ),
                    )}
                  </li>
                )),
              )}
            </ul>
          </Card>
        </div>

        <aside
          aria-label={tr("Vehicle prices and market comparison")}
          className="order-first lg:order-last space-y-6 lg:sticky lg:top-24 lg:h-fit"
        >
          <Card>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">
                  {tr(car.year)} {car.brand} {car.model}
                </h1>
                <p className="text-slate2">{car.variant}</p>
              </div>
              <div className="flex gap-2">
                <button
                  aria-label={tr("Save")}
                  onClick={() => toggleFav(car.id)}
                  className="grid h-10 w-10 place-items-center rounded-xl border border-line hover:border-navy"
                >
                  <Heart
                    size={18}
                    className={
                      favs.includes(car.id) ? "fill-danger text-danger" : ""
                    }
                  />
                </button>
                <button
                  aria-label={tr("Compare")}
                  onClick={() => toggleCompare(car.id)}
                  className={cx(
                    "grid h-10 w-10 place-items-center rounded-xl border hover:border-navy",
                    compare.includes(car.id)
                      ? "border-navy bg-navy-50 text-navy"
                      : "border-line",
                  )}
                >
                  <Scale size={18} />
                </button>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl bg-canvas p-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate2">
                  {tr("Current bid")}
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-navy">
                  {tr(rm(cur))}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold uppercase text-slate2">
                  {tr("Ends in")}
                </p>
                <Countdown endsAt={room.endsAt} />
              </div>
            </div>
            <p className="mt-3 flex items-center gap-2 text-sm text-slate2">
              <Calendar size={15} />
              {tr(room.ended ? "Auction ended" : "Auction ends")}
              {tr(" ")}
              <b className="text-ink">{tr(fmtEnd(room.endsAt, locale))}</b>
            </p>
            <p className="mt-2 text-sm text-slate2">
              {tr(
                canBuyNow(car, room) ? `Buy Now ${rm(car.buyNowPrice)} · ` : "",
              )}
              {tr(bidCount(room))}
              {tr(" bids")}
            </p>
            {tr(
              isOwner || role === "admin" ? (
                <p className="mt-5 rounded-xl bg-canvas px-4 py-3 text-sm text-slate2">
                  {tr("Switch to a buyer account to bid on this car.")}
                </p>
              ) : room.ended ? (
                <Link
                  to={`/auction/${car.id}`}
                  className={cx(btn.primary, "mt-5 w-full !py-3.5 text-base")}
                >
                  <Gavel size={18} />
                  {tr("View auction result")}
                </Link>
              ) : restricted ? (
                <button
                  disabled
                  className={cx(btn.primary, "mt-5 w-full !py-3.5 text-base")}
                >
                  <Ban size={18} />
                  {tr("Bidding temporarily restricted")}
                </button>
              ) : (
                <Link
                  to={`/auction/${car.id}`}
                  className={cx(btn.primary, "mt-5 w-full !py-3.5 text-base")}
                >
                  <Gavel size={18} />
                  {tr("Place Bid")}
                </Link>
              ),
            )}
            <BuyNowButton car={car} className="mt-3 w-full !py-3.5 text-base" />
            {tr(
              !isOwner && role !== "admin" && (
                <button
                  onClick={async () => {
                    if (!role) {
                      nav("/auth")
                      return
                    }
                    try {
                      nav(`/messages/${await openThread(car.id)}`)
                    } catch {
                      /* Account error is shown by the provider. */
                    }
                  }}
                  className={cx(btn.ghost, "mt-3 w-full !py-3.5 text-base")}
                >
                  <MessageSquare size={18} />
                  {tr("Contact Seller")}
                </button>
              ),
            )}
            <p className="mt-3 text-xs text-slate2">
              {tr(
                "Bids are binding: win and pay a 5% deposit within 24 hours. See the auction rules below.",
              )}
            </p>
          </Card>

          <PriceEstimate car={car} />

          <MarketPriceComparison prominent vehicle={car} />

          <BiddingRules endsAt={room.endsAt} compact />

          <Card>
            <div className="flex items-center gap-4">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-navy text-lg font-bold text-white">
                {s.name[0]}
              </span>
              <div>
                <p className="font-bold">{s.name}</p>
                <p className="text-sm text-slate2">{tr(s.city)}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Verified ok={s.verified} approved={s.approved} />
              {tr(
                s.rating > 0 && (
                  <span className="inline-flex items-center gap-1 text-sm font-semibold">
                    <Star size={14} className="fill-hot text-hot" />
                    {tr(s.rating)}
                  </span>
                ),
              )}
            </div>
            <p className="mt-3 text-sm text-slate2">
              {tr("Member since ")}
              {tr(s.since)} · {tr(s.sold)}
              {tr(" cars sold")}
            </p>
            <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate2">
              <Lock size={14} />
              {tr("Phone number private")}
            </p>
            <PrivacyNote className="mt-3" />
          </Card>
        </aside>
      </div>
    </Page>
  )
}
