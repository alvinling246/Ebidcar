import { getPriceEstimate } from "../../shared/priceEstimates.js"
import { getSeller } from "../data/demo.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Link, NavLink, Outlet, useNavigate, useLocation } from "react-router"
import { canSell } from "../../shared/accounts.js"
import { useEffect, useState } from "react"
import { AdminNavigation } from "./AdminNavigation.jsx"
import { LanguageSelector } from "./LanguageSelector.jsx"
import { inspectionTerms, refundLink } from "./InspectionControls.jsx"
import { startDepositCheckout } from "../services/api.js"
import {
  Bell,
  ShieldCheck,
  Heart,
  Timer,
  Gauge,
  MapPin,
  Fuel,
  Settings2,
  Scale,
  CheckCircle2,
  LogOut,
  Check,
  ShoppingCart,
  Wallet,
  Landmark,
  CreditCard,
  X as XIcon,
  Trophy,
  AlertTriangle,
  Info,
  ArrowRight,
} from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { useCountdown } from "../hooks/useCountdown.js"
import { depositFor } from "../utils/auction.js"
import { Modal, fmtEnd } from "./trust.jsx"
import { img, km, rm, sellers } from "../data/demo.js"
import { canBuyNow, bidCount } from "../../shared/auctions.js"
import { btn, cx, Card } from "./primitives.jsx"
export { btn, cx, Card } from "./primitives.jsx"
export const Page = ({ children, wide }) => {
  const { t: tr } = useI18n()
  return (
    <main
      className={cx(
        "mx-auto w-full px-4 py-8 sm:px-8 sm:py-10",
        wide ? "max-w-[1360px]" : "max-w-[1200px]",
      )}
    >
      {tr(children)}
    </main>
  )
}
export const Title = ({ title, sub, right }) => {
  const { t: tr } = useI18n()
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-extrabold tracking-tight text-ink sm:text-[34px]">
          {tr(title)}
        </h1>
        {tr(
          sub && (
            <p className="mt-1.5 max-w-2xl text-[15px] text-slate2">
              {tr(sub)}
            </p>
          ),
        )}
      </div>
      {tr(right)}
    </div>
  )
}
export function Countdown({ endsAt, big }) {
  const { t: tr } = useI18n()

  const { label, urgent, over } = useCountdown(endsAt)
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full font-bold tabular-nums",
        big ? "px-4 py-2 text-xl" : "px-2.5 py-1 text-xs",
        over
          ? "bg-slate-100 text-slate2"
          : urgent
            ? "urgent bg-hot-50 text-hot"
            : "bg-navy-50 text-navy",
      )}
    >
      <Timer size={big ? 20 : 13} />
      {tr(
        over ? (
          "Ended"
        ) : big ? (
          <span key={label} className="tick inline-block">
            {tr(label)}
          </span>
        ) : (
          label
        ),
      )}
    </span>
  )
}
export function VerdictBadge({ car, lg }) {
  const { t } = useI18n()
  const estimate = getPriceEstimate(car)
  const label =
    estimate.kind === "point"
      ? "Experimental AI"
      : estimate.kind === "range"
        ? estimate.source === "legacy"
          ? "Legacy range"
          : estimate.source === "baseline"
            ? "Formula range"
            : "Provider range"
        : estimate.kind === "insufficient_data"
          ? "Insufficient data"
          : "Estimate unavailable"
  return (
    <span
      className={cx(
        "inline-flex max-w-[150px] items-center gap-1 rounded-full font-semibold",
        lg ? "px-3.5 py-1.5 text-sm" : "px-2.5 py-1 text-xs",
        estimate.kind === "point"
          ? "bg-navy-50 text-navy"
          : "bg-slate-100 text-slate2",
      )}
    >
      <Info size={lg ? 16 : 13} className="shrink-0" />
      {t(label)}
    </span>
  )
}
export const Verified = ({ ok = true, approved = false }) => {
  const { t: tr } = useI18n()
  return ok || approved ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-fair-50 px-2.5 py-1 text-xs font-semibold text-fair">
      <ShieldCheck size={13} />
      {tr(ok ? "Verified seller" : "Approved seller profile")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate2">
      {tr("Unverified seller")}
    </span>
  )
}
export function CarCard({ car, compact }) {
  const { t: tr } = useI18n()

  const { favs, toggleFav, rooms, toggleCompare, compare } = useApp()
  const room = rooms[car.id]
  const fav = favs.includes(car.id)
  if (["pending_review", "rejected"].includes(car.status)) return null
  return (
    <div className="group overflow-hidden rounded-2xl border border-line bg-white transition hover:-translate-y-0.5 hover:shadow-[0_14px_40px_-16px_rgba(11,42,107,.35)]">
      <div className="relative">
        <Link to={`/car/${car.id}`}>
          <img
            src={img(car.photos[0], 760, 520)}
            alt={tr(`${car.year} ${car.brand} ${car.model}`)}
            className="aspect-[4/3] w-full bg-navy-50 object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        </Link>
        <div className="absolute left-3 top-3">
          <Countdown endsAt={room.endsAt} />
        </div>
        {tr(
          (getSeller(car).verified || getSeller(car).approved) && (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-fair shadow">
              <ShieldCheck size={12} />
              {tr(
                getSeller(car).verified
                  ? "Verified seller"
                  : "Approved seller profile",
              )}
            </span>
          ),
        )}
        <button
          aria-label={tr("Save")}
          onClick={() => toggleFav(car.id)}
          className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white/95 shadow hover:scale-110"
        >
          <Heart
            size={17}
            className={fav ? "fill-danger text-danger" : "text-slate2"}
          />
        </button>
      </div>
      <div className="p-4 sm:p-5">
        <Link
          to={`/car/${car.id}`}
          className="block text-[17px] font-bold leading-snug text-ink hover:text-navy"
        >
          {tr(car.year)} {car.brand} {car.model}
        </Link>
        <p className="text-[13px] text-slate2">{car.variant}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate2">
          <span className="inline-flex items-center gap-1">
            <Gauge size={14} />
            {tr(km(car.mileage))}
          </span>
          <span className="inline-flex items-center gap-1">
            <Settings2 size={14} />
            {tr(car.transmission)}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin size={14} />
            {tr(car.location.split(",")[1]?.trim() ?? car.location)}
          </span>
        </div>
        <div className="mt-4 flex items-end justify-between border-t border-line pt-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate2">
              {tr("Current bid")}
            </p>
            <p className="text-[22px] font-extrabold tabular-nums text-navy">
              {tr(rm(room.bids[room.bids.length - 1].amount))}
            </p>
            <p className="text-xs text-slate2">
              {tr(
                canBuyNow(car, room)
                  ? `Buy Now ${rm(car.buyNowPrice)}`
                  : `Asking ${rm(car.price)}`,
              )}
              {tr(" ")}· {tr(bidCount(room))}
              {tr(" bids")}
            </p>
          </div>
          <VerdictBadge car={car} />
        </div>
        {tr(
          !compact && (
            <div className="mt-4 flex gap-2">
              <Link
                to={`/auction/${car.id}`}
                className={cx(btn.primary, btn.sm, "flex-1")}
              >
                {tr("Bid now")}
              </Link>
              <button
                onClick={() => toggleCompare(car.id)}
                className={cx(
                  btn.ghost,
                  btn.sm,
                  compare.includes(car.id) &&
                    "!border-navy !bg-navy-50 !text-navy",
                )}
                title={tr("Compare")}
              >
                <Scale size={15} />
                {compare.includes(car.id) ? <Check size={14} /> : null}
              </button>
            </div>
          ),
        )}
      </div>
    </div>
  )
}
export const SellerChip = ({ id }) => <span>{sellers[id].name}</span>
export function Stat({ label, value, sub, tone = "navy", icon }) {
  const { t: tr } = useI18n()

  const t = {
    navy: "bg-navy-50 text-navy",
    fair: "bg-fair-50 text-fair",
    hot: "bg-hot-50 text-hot",
  }[tone]
  return (
    <Card className="!p-5">
      <div className="flex items-start justify-between">
        <p className="text-[13px] font-medium text-slate2">{tr(label)}</p>
        {tr(
          icon && (
            <span
              className={cx("grid h-9 w-9 place-items-center rounded-xl", t)}
            >
              {tr(icon)}
            </span>
          ),
        )}
      </div>
      <p className="mt-3 text-[30px] font-extrabold tabular-nums tracking-tight">
        {tr(value)}
      </p>
      {sub && <p className="mt-1 text-xs text-slate2">{tr(sub)}</p>}
    </Card>
  )
}
export function DepositTimer({ dueAt }) {
  const { t: tr } = useI18n()

  const { now } = useApp()
  const s = Math.max(0, Math.floor((dueAt - now) / 1000))
  const p = (n) => String(n).padStart(2, "0")
  return (
    <span className="tabular-nums">
      {tr(p(Math.floor(s / 3600)))}:{tr(p(Math.floor((s % 3600) / 60)))}:
      {tr(p(s % 60))}
    </span>
  )
}
export function BuyNowButton({ car, className }) {
  const { t: tr } = useI18n()

  const { buyNow, role, mine, rooms, now } = useApp()
  const nav = useNavigate()
  const [quote, setQuote] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const eligible = canBuyNow(car, rooms[car.id], now ?? Date.now())
  useEffect(() => {
    if (!eligible) setQuote(null)
  }, [eligible])
  if (!eligible || mine?.includes(car.id) || role === "admin") return null
  const price = quote?.price ?? car.buyNowPrice
  const dep = depositFor(price)
  return (
    <>
      <button
        onClick={() => {
          if (!role) nav("/auth")
          else {
            setError("")
            setQuote({ price: car.buyNowPrice })
          }
        }}
        className={cx(btn.green, className)}
      >
        <ShoppingCart size={18} />
        {tr("Buy now · ")}
        {tr(rm(car.buyNowPrice))}
      </button>
      {tr(
        quote && (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4"
            onClick={() => {
              if (!pending) setQuote(null)
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={`buy-now-title-${car.id}`}
              className="pop w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-fair-50 text-fair">
                  <ShoppingCart size={22} />
                </span>
                <button
                  aria-label={tr("Close")}
                  disabled={pending}
                  onClick={() => setQuote(null)}
                  className="grid h-9 w-9 place-items-center rounded-full hover:bg-canvas"
                >
                  <XIcon size={18} />
                </button>
              </div>
              <h2
                id={`buy-now-title-${car.id}`}
                className="mt-4 text-xl font-extrabold"
              >
                {tr("Buy ")}
                {tr(car.year)} {car.brand} {car.model}
                {tr(" now?")}
              </h2>
              <p className="mt-1 text-sm text-slate2">
                {tr(
                  "Confirming reserves the car for you and blocks further bidding. Your deposit will be due within 24 hours.",
                )}
              </p>
              <dl className="mt-5 divide-y divide-line rounded-2xl bg-canvas px-4 text-sm">
                <div className="flex justify-between py-3">
                  <dt className="text-slate2">{tr("Buy now price")}</dt>
                  <dd className="font-bold tabular-nums">{tr(rm(price))}</dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-slate2">{tr("Deposit due (5%)")}</dt>
                  <dd className="font-bold tabular-nums text-hot">
                    {tr(rm(dep))}
                  </dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-slate2">{tr("Pay deposit within")}</dt>
                  <dd className="font-bold">{tr("24 hours")}</dd>
                </div>
              </dl>
              <p className="mt-4 text-xs leading-relaxed text-slate2">
                {tr(
                  "If the deposit is not paid within 24 hours, the purchase expires and the seller may relist the car. The balance, financing, inspection and ownership transfer are arranged directly with the seller.",
                )}
              </p>
              <div className="mt-6 flex gap-3">
                <button
                  disabled={pending}
                  onClick={() => setQuote(null)}
                  className={cx(btn.ghost, "flex-1")}
                >
                  {tr("Cancel")}
                </button>
                <button
                  disabled={pending}
                  onClick={async () => {
                    setPending(true)
                    setError("")
                    try {
                      await buyNow(car.id, quote.price)
                      setQuote(null)
                      nav(`/auction/${car.id}`)
                    } catch (failure) {
                      setError(failure.message)
                    } finally {
                      setPending(false)
                    }
                  }}
                  className={cx(btn.green, "flex-1")}
                >
                  {tr(pending ? "Reserving…" : "Confirm reservation")}
                </button>
              </div>
              {tr(
                error && (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {tr(error)}
                  </p>
                ),
              )}
            </div>
          </div>
        ),
      )}
    </>
  )
}
export function DepositPanel({ order, car }) {
  const { t: tr, locale } = useI18n()
  const { search } = useLocation()

  const {
    payDeposit,
    paymentProvider,
    shortenDeposit,
    appealTech,
    warnings,
    restrictedUntil,
    now,
    clearRestriction,
  } = useApp()
  const [open, setOpen] = useState(false)
  const [method, setMethod] = useState("FPX online banking")
  const [failNext, setFailNext] = useState(false)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState(false)
  const [checkoutError, setCheckoutError] = useState("")
  const sandbox =
    paymentProvider === "stripe-sandbox" ||
    order.paymentProvider === "stripe-sandbox"
  const awaitingConfirmation =
    sandbox && new URLSearchParams(search).get("checkout") === "complete"
  const name = `${car.year} ${car.brand} ${car.model}`
  const openPayment = async () => {
    if (!sandbox) {
      setOpen(true)
      setError(false)
      return
    }
    setCheckoutError("")
    setPaying(true)
    try {
      if (paymentProvider !== "stripe-sandbox")
        throw new Error(
          "Stripe Sandbox checkout is unavailable. Please try again.",
        )
      const { url } = await startDepositCheckout(car.id, order.id)
      window.location.assign(url)
    } catch (failure) {
      setCheckoutError(failure.message)
      setPaying(false)
    }
  }
  const pay = async () => {
    setPaying(true)
    setError(false)
    try {
      const ok = await payDeposit(order.carId, method, failNext, order.id)
      setPaying(false)
      if (ok) setOpen(false)
      else setError(true)
    } catch {
      setError(true)
      setPaying(false)
    }
  }
  if (order.status === "refunded")
    return (
      <Card className="mb-6">
        <p className="text-lg font-bold">
          {tr(
            order.refund.provider === "stripe-sandbox"
              ? "Stripe Sandbox refund confirmed"
              : "Full demo refund recorded",
          )}{" "}
          · {rm(order.refund.amount)}
        </p>
        <Link to={refundLink(car.id, order.id)} className={`${btn.ghost} mt-3`}>
          {tr("View refund")}
        </Link>
      </Card>
    )
  if (order.status === "paid")
    return (
      <div className="pop mb-6 rounded-3xl bg-fair p-7 text-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15">
            <Check size={28} />
          </span>
          <div className="flex-1">
            <p className="text-2xl font-extrabold">
              {tr("Deposit paid — payment confirmed")}
            </p>
            <p className="mt-1 text-white/85">
              {tr(rm(order.deposit))}
              {tr(" paid via ")}
              {tr(order.method)}
              {tr(order.paidAt ? ` on ${fmtEnd(order.paidAt, locale)}` : "")}.{" "}
              {tr(name)}
              {tr(
                " is reserved for you and the seller has been notified. The remaining",
              )}
              {tr(" ")}
              {tr(rm(order.amount - order.deposit))}
              {tr(
                ", inspection and ownership transfer are arranged with the seller.",
              )}
            </p>
          </div>
          <Link
            to={`/transaction/${order.carId}`}
            className={cx(
              btn.ghost,
              "!border-white/30 !bg-white/10 !text-white hover:!bg-white hover:!text-ink",
            )}
          >
            {tr("View transaction ")}
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    )
  if (order.status === "expired")
    return (
      <div className="pop mb-6 overflow-hidden rounded-3xl border-2 border-danger bg-white">
        <div className="flex flex-col gap-4 bg-danger-50 p-6 sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-danger text-white">
            <AlertTriangle size={26} />
          </span>
          <div className="flex-1">
            <p className="text-xl font-extrabold text-danger">
              {tr(
                order.kind === "buynow"
                  ? "Reservation expired"
                  : "Winning bid cancelled",
              )}
            </p>
            <p className="mt-1 text-sm text-ink/75">
              {tr(name)} · {tr(rm(order.amount))}
              {tr(". The seller has been told the deposit was not paid.")}
            </p>
          </div>
        </div>
        <div className="grid gap-4 p-6 md:grid-cols-2">
          <div className="rounded-2xl bg-canvas p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-slate2">
              {tr("Reason")}
            </p>
            <p className="mt-1.5 text-sm">
              {tr("The ")}
              {tr(rm(order.deposit))}
              {tr(" deposit was not received by")}
              {tr(" ")}
              {tr(fmtEnd(order.dueAt, locale))}
              {tr(
                ". The reservation expires when the deposit is not paid before the deadline.",
              )}
            </p>
          </div>
          <div className="rounded-2xl bg-canvas p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-slate2">
              {tr("Account notice")}
            </p>
            <p className="mt-1.5 text-sm">
              {tr(
                warnings > 0 || restrictedUntil > now ? (
                  <>
                    {tr("Warning ")}
                    {tr(Math.max(1, warnings))}
                    {tr(" recorded. Bidding and Buy Now are paused until")}
                    {tr(" ")}
                    <b>
                      {tr(
                        fmtEnd(restrictedUntil, locale)
                          .split(",")
                          .slice(0, 2)
                          .join(","),
                      )}
                    </b>
                    {tr(". Browsing and messaging stay available.")}
                  </>
                ) : (
                  "No penalty is applied to your account."
                ),
              )}
            </p>
            {tr(
              restrictedUntil > now && (
                <button
                  hidden
                  onClick={clearRestriction}
                  className="mt-2 text-xs font-semibold text-slate2 hover:text-navy"
                >
                  {tr("Demo: lift restriction")}
                </button>
              ),
            )}
          </div>
          {!sandbox && (
            <div className="rounded-2xl border border-line p-4 md:col-span-2">
              <p className="font-semibold">
                {tr("Was this caused by a technical problem?")}
              </p>
              <p className="mt-1 text-sm text-slate2">
                {tr(
                  "If your payment failed because of a gateway or app error, tell us. We will extend the deadline by 12 hours and remove the penalty while we review.",
                )}
              </p>
              <button
                onClick={() => appealTech(order.carId)}
                className={cx(btn.ghost, btn.sm, "mt-3")}
              >
                {tr("Report a technical payment problem")}
              </button>
            </div>
          )}
          <Link to="/browse" className={cx(btn.primary, "md:col-span-2")}>
            {tr("View other available cars")}
          </Link>
        </div>
      </div>
    )
  return (
    <>
      <div className="pop mb-6 overflow-hidden rounded-3xl border-2 border-hot bg-white">
        <div className="flex flex-col gap-4 bg-hot-50 p-6 sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-hot text-white">
            <Trophy size={26} />
          </span>
          <div className="flex-1">
            <p className="text-2xl font-extrabold text-ink">
              {tr(
                order.kind === "buynow"
                  ? "Reserved — deposit pending"
                  : "You Won the Auction",
              )}
            </p>
            <p className="mt-1 text-sm text-ink/70">
              {tr(name)}
              {tr(". Pay the deposit before the deadline to secure the car.")}
            </p>
          </div>
          <div className="rounded-2xl bg-white px-5 py-3 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate2">
              {tr("Time left to pay")}
            </p>
            <p className="text-2xl font-extrabold text-hot">
              <DepositTimer dueAt={order.dueAt} />
            </p>
          </div>
        </div>
        <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
          {tr(
            [
              [
                order.kind === "buynow" ? "Buy Now price" : "Winning bid",
                rm(order.amount),
              ],
              ["Deposit due (5%)", rm(order.deposit)],
              [
                "Pay by",
                fmtEnd(order.dueAt, locale).replace(/,? (\d+:\d+)/, " · $1"),
              ],
              [
                "Payment status",
                order.payError ? "Failed — retry" : "Awaiting payment",
              ],
            ].map(([k, v], i) => (
              <div key={k}>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate2">
                  {tr(k)}
                </p>
                <p
                  className={cx(
                    "mt-1 font-extrabold",
                    i === 1 ? "text-2xl text-navy" : "text-[17px]",
                    i === 3 && (order.payError ? "text-danger" : "text-hot"),
                  )}
                >
                  {tr(v)}
                </p>
              </div>
            )),
          )}
        </div>
        {tr(
          order.payError && (
            <p className="mx-6 mb-4 flex gap-2 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              {tr(
                "Your last payment could not be processed and you were not charged. Because this looks like a technical problem, your deadline was extended by 6 hours.",
              )}
            </p>
          ),
        )}
        {tr(
          order.techAppeal && (
            <p className="mx-6 mb-4 flex gap-2 rounded-xl bg-navy-50 px-4 py-3 text-sm text-navy">
              <Info size={16} className="mt-0.5 shrink-0" />
              {tr(
                "Your report was accepted. The deadline was extended and no penalty applies.",
              )}
            </p>
          ),
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-6">
          {sandbox && (
            <p className="w-full text-sm font-semibold text-navy">
              {tr(
                "Stripe Sandbox checkout uses test cards to simulate a deposit.",
              )}
            </p>
          )}
          {awaitingConfirmation && (
            <p className="w-full text-sm" role="status">
              {tr("Waiting for Stripe Sandbox to confirm your deposit.")}
            </p>
          )}
          {checkoutError && (
            <p className="w-full text-sm text-danger" role="alert">
              {tr(checkoutError)}
            </p>
          )}
          <p className="w-full rounded-xl bg-navy-50 p-3 text-sm text-navy">
            {tr(inspectionTerms)}
          </p>
          <p className="max-w-xl text-xs leading-relaxed text-slate2">
            {tr(
              "If the deposit is not paid by the deadline, the reservation is cancelled and your account may receive a warning and temporary bidding restriction. Payment problems caused by technical faults are reviewed without penalty.",
            )}
          </p>
          <div className="flex items-center gap-3">
            {!sandbox && (
              <button
                onClick={() => shortenDeposit(order.carId)}
                className="text-xs font-semibold text-slate2 hover:text-navy"
              >
                {tr("Demo: last 8 seconds")}
              </button>
            )}
            <button
              onClick={openPayment}
              disabled={paying}
              className={cx(btn.primary, "!px-7 !py-3.5")}
            >
              <Wallet size={17} />
              {tr(
                sandbox && paying ? "Opening Stripe Sandbox…" : "Pay Deposit",
              )}
            </button>
          </div>
        </div>
      </div>
      {tr(
        open && (
          <Modal onClose={paying ? undefined : () => setOpen(false)}>
            <h2 className="text-xl font-extrabold">{tr("Pay deposit")}</h2>
            <p className="mt-1 text-sm text-slate2">
              {tr(name)} ·{" "}
              {tr(order.kind === "buynow" ? "Buy Now price" : "winning bid")}
              {tr(" ")}
              {tr(rm(order.amount))}
            </p>
            <div className="mt-5 grid gap-2">
              {tr(
                [
                  ["FPX online banking", Landmark],
                  ["Debit / credit card", CreditCard],
                ].map(([m, I]) => (
                  <button
                    key={m}
                    onClick={() => setMethod(m)}
                    className={cx(
                      "flex items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm font-semibold",
                      method === m
                        ? "border-navy bg-navy-50 text-navy"
                        : "border-line",
                    )}
                  >
                    <I size={18} />
                    {tr(m)}
                  </button>
                )),
              )}
            </div>
            <p className="mt-4 text-sm text-slate2">{tr(inspectionTerms)}</p>
            <div className="mt-5 flex items-baseline justify-between rounded-2xl bg-canvas px-4 py-3">
              <span className="text-sm text-slate2">
                {tr("Deposit amount")}
              </span>
              <span className="text-2xl font-extrabold tabular-nums text-navy">
                {tr(rm(order.deposit))}
              </span>
            </div>
            {tr(
              error && (
                <p className="mt-4 flex gap-2 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  {tr(
                    "Payment could not be processed (gateway error). You have not been charged. Please try again.",
                  )}
                </p>
              ),
            )}
            <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate2">
              <input
                type="checkbox"
                className="accent-[#0b2a6b]"
                checked={failNext}
                onChange={(e) => setFailNext(e.target.checked)}
              />
              {tr("Demo: simulate a payment gateway error")}
            </label>
            <button
              disabled={paying}
              onClick={pay}
              className={cx(btn.primary, "mt-5 w-full !py-3.5")}
            >
              {tr(
                paying
                  ? "Processing payment…"
                  : error
                    ? "Try again"
                    : `Pay ${rm(order.deposit)}`,
              )}
            </button>
          </Modal>
        ),
      )}
    </>
  )
}
export function BrandLogo({ className }) {
  return (
    <img
      src="/images/ebidcar-logo.webp"
      alt="Ebidcar"
      width={642}
      height={214}
      className={cx("block h-auto rounded-md", className)}
    />
  )
}

export function Layout() {
  const { t: tr } = useI18n()

  const { role, user, setWorkspace, logout, flash, notifs, toast, unreadFor } =
    useApp()
  const nav = useNavigate()
  const loc = useLocation()
  useEffect(() => {
    if (
      loc.pathname.startsWith("/seller") &&
      loc.pathname !== "/seller/apply" &&
      canSell(user)
    )
      setWorkspace?.("seller")
    else if (
      /^\/(browse|car|auction|profile|compare|favourites)(\/|$)/.test(
        loc.pathname,
      ) ||
      loc.pathname === "/seller/apply"
    )
      setWorkspace?.("buyer")
  }, [loc.pathname, user?.id, user?.sellerApproved])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [loc.pathname])
  const isAdmin = role === "admin"
  const audience = role === "seller" ? "seller" : "buyer"
  const unread = notifs.filter(
    (n) => !n.read && (n.audience === audience || n.audience === "account"),
  ).length
  const links =
    role === "buyer"
      ? [
          ["/browse", "Browse"],
          ["/compare", "Compare"],
          ["/favourites", "Saved"],
          ["/messages", "Messages"],
          ["/profile", "My bids"],
          [
            canSell(user) ? "/seller" : "/seller/apply",
            canSell(user) ? "Seller dashboard" : "Become a seller",
          ],
        ]
      : role === "seller"
        ? [
            ["/seller", "Dashboard"],
            ["/seller/new", "Create listing"],
            ["/messages", "Messages"],
            ["/profile", "Profile"],
            ["/browse", "Buy cars"],
          ]
        : [
            ["/browse", "Browse cars"],
            ["/#how", "How it works"],
          ]
  const mu = role === "buyer" || role === "seller" ? unreadFor(role) : 0
  const lc = ({ isActive }) =>
    cx(
      "whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold",
      isActive ? "bg-navy-50 text-navy" : "text-slate2 hover:text-navy",
    )
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center gap-2 px-3 sm:gap-3 sm:px-8">
          <Link
            to={role === "seller" ? "/seller" : isAdmin ? "/admin" : "/"}
            className="w-[27vw] min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy sm:w-40"
          >
            <BrandLogo className="w-full" />
          </Link>
          {tr(
            isAdmin && (
              <span className="hidden shrink-0 rounded-md bg-ink px-2 py-0.5 text-[11px] font-bold text-white sm:inline">
                {tr("ADMIN")}
              </span>
            ),
          )}
          {isAdmin ? (
            <AdminNavigation key={loc.pathname} />
          ) : (
            <nav className="ml-3 hidden min-w-0 gap-1 overflow-x-auto xl:flex">
              {tr(
                links.map(([to, l]) =>
                  to.includes("#") ? (
                    <a
                      key={to}
                      href="#/"
                      onClick={() =>
                        setTimeout(
                          () =>
                            document
                              .getElementById("how")
                              ?.scrollIntoView({ behavior: "smooth" }),
                          50,
                        )
                      }
                      className={lc({ isActive: false })}
                    >
                      {tr(l)}
                    </a>
                  ) : (
                    <NavLink
                      key={to}
                      to={to}
                      end={to === "/seller"}
                      className={lc}
                    >
                      {tr(l)}
                      {tr(
                        to === "/messages" && mu > 0 && (
                          <span className="ml-1.5 rounded-full bg-hot px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {tr(mu)}
                          </span>
                        ),
                      )}
                    </NavLink>
                  ),
                ),
              )}
            </nav>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <LanguageSelector />
            {tr(
              role && !isAdmin && (
                <Link
                  to="/notifications"
                  aria-label={tr("Notifications")}
                  className="relative grid h-10 w-10 place-items-center rounded-xl hover:bg-navy-50"
                >
                  <Bell size={20} className="text-ink" />
                  {tr(
                    unread > 0 && (
                      <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-hot px-1 text-[10px] font-bold text-white">
                        {tr(unread)}
                      </span>
                    ),
                  )}
                </Link>
              ),
            )}
            {tr(
              role ? (
                <button
                  type="button"
                  aria-label={tr("Log out")}
                  title={tr("Log out")}
                  onClick={async () => {
                    try {
                      await logout()
                      nav("/")
                    } catch (error) {
                      flash(error.message)
                    }
                  }}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-white text-ink hover:bg-navy-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
                >
                  <LogOut size={20} aria-hidden="true" />
                </button>
              ) : (
                <>
                  <Link
                    to="/auth"
                    className={cx(btn.ghost, btn.sm, "hidden sm:inline-flex")}
                  >
                    {tr("Log in")}
                  </Link>
                  <Link
                    to="/auth?mode=register"
                    className={cx(btn.primary, btn.sm)}
                  >
                    {tr("Register")}
                  </Link>
                </>
              ),
            )}
          </div>
        </div>
        {!isAdmin && (
          <nav className="flex gap-1 overflow-x-auto border-t border-line px-3 py-1.5 xl:hidden">
            {tr(
              links
                .filter((l) => !l[0].includes("#"))
                .map(([to, l]) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === "/seller"}
                    className={lc}
                  >
                    {tr(l)}
                    {tr(
                      to === "/messages" && mu > 0 && (
                        <span className="ml-1.5 rounded-full bg-hot px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {tr(mu)}
                        </span>
                      ),
                    )}
                  </NavLink>
                )),
            )}
          </nav>
        )}
      </header>
      {user?.suspension && (role === "buyer" || role === "seller") && (
        <div className="mx-auto max-w-[1360px] px-4 pt-5 sm:px-8">
          <section
            aria-labelledby="account-suspension-title"
            className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-danger/30 bg-danger-50 px-4 py-3"
          >
            <div
              role="status"
              className="flex min-w-0 basis-full items-start gap-3 sm:flex-1"
            >
              <AlertTriangle
                size={19}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-danger"
              />
              <div className="min-w-0 text-sm">
                <h2
                  id="account-suspension-title"
                  className="font-bold text-danger"
                >
                  {tr("Your account is suspended")}
                </h2>
                <p className="mt-1 text-ink">
                  {tr(
                    "New bids, purchases, listing changes, and messages are paused. You can still manage existing transactions and view your history.",
                  )}
                </p>
                <dl className="mt-2 text-ink">
                  <dt className="font-semibold">{tr("Reason")}</dt>
                  <dd className="whitespace-pre-wrap break-words">
                    {user.suspension.reason}
                  </dd>
                </dl>
              </div>
            </div>
            <Link
              to={role === "seller" ? "/seller" : "/profile"}
              className={cx(btn.ghost, btn.sm)}
            >
              {tr("View transactions")}
            </Link>
          </section>
        </div>
      )}
      {role === "admin" && (
        <p className="mx-auto max-w-[1360px] px-4 pt-4 text-sm text-slate2">
          {tr("The overview charts and auction reports use sample data.")}
        </p>
      )}
      <Outlet />
      <footer className="mt-16 border-t border-line bg-white">
        <div className="mx-auto max-w-[1360px] px-4 py-10 text-[13px] leading-relaxed text-slate2 sm:px-8">
          <p className="font-bold text-ink">
            {tr(
              "Ebidcar — decision support for used-car buyers and sellers in Malaysia",
            )}
          </p>
          <p className="mt-2 max-w-3xl">
            {tr(
              "Ebidcar helps you discover cars, estimate fair prices and bid transparently. Winning bidders and direct buyers secure a car with a deposit paid within 24 hours. Ebidcar does not handle full payment of the balance, financing, insurance, vehicle inspection or ownership transfer — please arrange these directly with the seller. AI estimates are guidance only. Passenger cars only.",
            )}
          </p>
        </div>
      </footer>
      {tr(
        toast && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-white shadow-2xl pop">
            {tr(toast)}
          </div>
        ),
      )}
    </div>
  )
}
export { Fuel }
