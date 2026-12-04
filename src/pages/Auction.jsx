import { PriceEstimate } from "../components/PriceEstimate.jsx"
import { BuyerOffer } from "../components/BuyerOffer.jsx"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Link, useNavigate, useParams } from "react-router"
import { useState } from "react"
import {
  Trophy,
  AlertTriangle,
  Crown,
  FastForward,
  Bell,
  MessageSquare,
  Calendar,
  Ban,
  Gavel,
} from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { useCountdown } from "../hooks/useCountdown.js"
import { maskName } from "../utils/auction.js"
import {
  bidCount,
  canBuyNow,
  depositFor,
  minimumBid,
} from "../../shared/auctions.js"
import { MarketPriceComparison } from "../components/MarketPriceComparison.jsx"
import { PaginatedList } from "../components/PaginatedList.jsx"
import {
  Card,
  Countdown,
  Page,
  VerdictBadge,
  BuyNowButton,
  DepositPanel,
  DemoPhotoCredit,
  btn,
  cx,
} from "../components/ui.jsx"
import { BiddingRules, Modal, fmtEnd } from "../components/trust.jsx"
import { img, rm } from "../data/demo.js"
export default function Auction() {
  const { t: tr, locale } = useI18n()

  const { id } = useParams()
  const {
    cars,
    rooms,
    myBids,
    placeBid,
    fastForward,
    mine: managedIds,
    ME,
    now,
    orders,
    role,
    openThread,
    restricted,
    restrictedUntil,
  } = useApp()
  const nav = useNavigate()
  const [confirm, setConfirm] = useState(null)
  const [agree, setAgree] = useState(false)
  const [custom, setCustom] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const car = cars.find((c) => c.id === id)
  const room = rooms[id]
  const cd = useCountdown(room?.endsAt ?? 0)
  if (!car || !room) return <Page>{tr("Not found")}</Page>
  if (["pending_review", "rejected"].includes(car.status))
    return <Page>{tr("This listing is awaiting admin approval.")}</Page>
  const cur = room.bids.at(-1).amount
  const mine = myBids[car.id]
  const leading = room.highBidder === ME
  const outbid = mine != null && !leading && !room.ended
  const ended = room.ended || cd.over
  const order = orders[car.id]?.buyer === ME ? orders[car.id] : undefined
  const purchase = orders[car.id]
  const history = room.bids.filter((bid) => bid.kind !== "opening").reverse()
  const ask = (amt) => {
    setError("")
    if (managedIds?.includes(car.id)) {
      setError("You cannot bid on your own listing.")
      return
    }
    if (role !== "buyer" && role !== "seller") {
      if (!role) nav("/auth")
      else setError("Switch to a buyer account to place a bid.")
      return
    }
    if (restricted) {
      setError("Bidding is temporarily restricted on your account.")
      return
    }
    if (!Number.isSafeInteger(amt) || amt < minimumBid(car, room)) {
      setError(`Enter a whole-RM bid of at least ${rm(minimumBid(car, room))}.`)
      return
    }
    setAgree(false)
    setConfirm(amt)
  }
  const quick = (n) => ask(cur + n)
  const contact = async () => {
    if (!role) {
      nav("/auth")
      return
    }
    try {
      nav(`/messages/${await openThread(car.id)}`)
    } catch {
      /* Account error is shown by the provider. */
    }
  }
  return (
    <Page wide>
      <div className="mb-5 flex items-center justify-between">
        <Link
          to={`/car/${car.id}`}
          className="text-sm font-semibold text-navy hover:underline"
        >
          {tr("← Vehicle details")}
        </Link>
        {tr(
          !ended && managedIds?.includes(car.id) && (
            <button
              onClick={() => fastForward(car.id)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate2 hover:text-navy"
            >
              <FastForward size={14} />
              {tr("Demo: end auction now")}
            </button>
          ),
        )}
      </div>

      <BuyerOffer car={car} />
      {ended && order && <DepositPanel order={order} car={car} />}
      {tr(
        ended && !order && (
          <div
            className={cx(
              "mb-6 flex flex-col items-start gap-4 rounded-3xl p-7 sm:flex-row sm:items-center",
              "bg-ink text-white",
            )}
          >
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15">
              <Trophy size={28} />
            </span>
            <div className="flex-1">
              <p className="text-2xl font-extrabold">
                {tr(
                  room.status === "reserved" && purchase?.status !== "pending"
                    ? "Reserved"
                    : purchase?.status === "pending"
                      ? "Reserved — deposit pending"
                      : "Auction ended",
                )}
              </p>
              <p className="mt-1 text-white/80">
                {tr(
                  room.status === "reserved" && purchase?.status !== "pending"
                    ? "This car is reserved while the transaction is in progress."
                    : purchase?.status === "pending"
                      ? `Another customer reserved this car for ${rm(purchase.amount)}.`
                      : purchase?.status === "paid"
                        ? `The car was sold for ${rm(purchase.amount)}.`
                        : room.result === "reserve_not_met"
                          ? "The reserve price was not met. No purchase was created."
                          : room.result === "deposit_expired"
                            ? "The deposit deadline passed. The seller can relist the car."
                            : room.result === "deposit_refunded"
                              ? "The reservation closed. The seller can relist the car."
                              : "This auction closed without a customer purchase.",
                )}
              </p>
            </div>
            <Link
              to="/browse"
              className={cx(
                btn.ghost,
                "!border-white/30 !bg-white/10 !text-white hover:!bg-white hover:!text-ink",
              )}
            >
              {tr("Browse more cars")}
            </Link>
          </div>
        ),
      )}
      {tr(
        outbid && (
          <div className="pop mb-6 flex flex-col gap-4 rounded-3xl border-2 border-danger bg-danger-50 p-5 sm:flex-row sm:items-center">
            <AlertTriangle className="text-danger" size={28} />
            <div className="flex-1">
              <p className="text-lg font-extrabold text-danger">
                {tr("You've been outbid")}
              </p>
              <p className="text-sm text-ink/80">
                {tr("Another bidder leads with ")}
                {tr(rm(cur))}
                {tr(". Your last bid was ")}
                {tr(rm(mine))}.
              </p>
            </div>
            <button
              onClick={() => quick(100)}
              className={btn.danger + " !bg-danger !text-white"}
            >
              {tr("Bid ")}
              {tr(rm(cur + 100))}
            </button>
          </div>
        ),
      )}
      {tr(
        restricted && !ended && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border-2 border-danger bg-danger-50 px-5 py-3.5 text-sm font-semibold text-danger">
            <Ban size={20} />
            {tr("Bidding is paused on your account until ")}
            {tr(fmtEnd(restrictedUntil, locale))}
            {tr(" ")}
            {tr("because a previous winning bid was not paid.")}
          </div>
        ),
      )}
      {tr(
        !ended && leading && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl bg-fair-50 px-5 py-3.5 font-semibold text-fair">
            <Crown size={20} />
            {tr("You're the highest bidder at ")}
            {tr(rm(cur))}
          </div>
        ),
      )}

      <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Card className="!p-0 overflow-hidden">
            <img
              src={img(car.photos[0], 1200, 560)}
              alt=""
              className="aspect-[21/9] w-full object-cover"
            />
            {car.demoListing && (
              <div className="px-6 pt-3">
                <DemoPhotoCredit car={car} reference={car.photos[0]} />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 p-6">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">
                  {tr(car.year)} {car.brand} {car.model}
                </h1>
                <p className="text-slate2">
                  {car.variant} · {tr(car.mileage.toLocaleString())}
                  {tr(" km ·")}
                  {tr(" ")}
                  {car.location}
                </p>
              </div>
              <VerdictBadge car={car} price={cur} lg />
            </div>
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{tr("Live bid history")}</h2>
              <span className="flex items-center gap-2 text-xs font-semibold text-fair">
                <span className="h-2 w-2 animate-pulse rounded-full bg-fair" />
                {tr("Live")}
              </span>
            </div>
            <PaginatedList
              key={car.id}
              items={history}
              label={tr("Live bid history pages")}
            >
              {(pageBids) => (
                <ul className="mt-4 divide-y divide-line">
                  {pageBids.length === 0 && (
                    <li className="py-4 text-sm text-slate2">
                      {tr("No customer bids yet. Opening price: ")}
                      {tr(rm(car.startBid))}.
                    </li>
                  )}
                  {pageBids.map((b) => (
                    <li
                      key={b.id}
                      className={cx(
                        "flex items-center justify-between py-3.5",
                        b === history[0] && "rounded-xl px-3 -mx-3",
                        now - b.at < 6000 && "bid-new rounded-xl px-3 -mx-3",
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cx(
                            "grid h-9 w-9 place-items-center rounded-full text-sm font-bold",
                            b.who === ME
                              ? "bg-navy text-white"
                              : "bg-navy-50 text-navy",
                          )}
                        >
                          {tr((b.who === ME ? "Y" : b.who[0]).toUpperCase())}
                        </span>
                        <div>
                          <p className="text-sm font-semibold">
                            {tr(
                              b.kind === "sample"
                                ? "Sample bid history"
                                : maskName(b.who, ME),
                            )}
                            {tr(
                              b === history[0] && (
                                <span className="ml-2 rounded-full bg-fair-50 px-2 py-0.5 text-[11px] font-bold text-fair">
                                  {tr("HIGHEST")}
                                </span>
                              ),
                            )}
                            {tr(
                              now - b.at < 6000 && (
                                <span className="ml-2 rounded-full bg-hot px-2 py-0.5 text-[11px] font-bold text-white">
                                  {tr("NEW")}
                                </span>
                              ),
                            )}
                          </p>
                          <p className="text-xs text-slate2">
                            {tr(
                              new Date(b.at).toLocaleTimeString(locale, {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              }),
                            )}
                          </p>
                        </div>
                      </div>
                      <p className="font-bold tabular-nums">
                        {tr(rm(b.amount))}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </PaginatedList>
          </Card>
        </div>

        <aside
          aria-label={tr("Vehicle prices and market comparison")}
          className="order-first lg:order-last lg:sticky lg:top-24 lg:h-fit"
        >
          <Card className="!p-7">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate2">
                {tr(
                  purchase
                    ? "Purchase price"
                    : bidCount(room)
                      ? "Highest bid"
                      : "Starting price",
                )}
              </p>
              <Countdown endsAt={room.endsAt} big />
            </div>
            <p
              key={cur}
              className="price-flash mt-3 -mx-2 rounded-xl px-2 text-[44px] font-extrabold leading-none tabular-nums tracking-tight text-navy"
            >
              {tr(rm(purchase?.amount ?? cur))}
            </p>
            <PriceEstimate car={car} compact className="mt-4" />
            <p className="mt-3 text-sm text-slate2">
              {tr(bidCount(room))} {tr("bids")}
            </p>
            <p className="mt-2 flex items-center gap-2 text-sm text-slate2">
              <Calendar size={15} />
              {tr(ended ? "Ended" : "Ends")} {tr(fmtEnd(room.endsAt, locale))}
            </p>
            {tr(
              !ended && (
                <>
                  <div className="mt-7 grid grid-cols-2 gap-3">
                    <button
                      onClick={() => quick(100)}
                      disabled={restricted}
                      className={cx(btn.primary, "!py-4 text-base")}
                    >
                      {tr("+ RM 100")}
                    </button>
                    <button
                      onClick={() => quick(500)}
                      disabled={restricted}
                      className={cx(btn.primary, "!py-4 text-base")}
                    >
                      {tr("+ RM 500")}
                    </button>
                  </div>
                  {tr(
                    canBuyNow(car, room, now) && (
                      <div className="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-slate2">
                        <span className="h-px flex-1 bg-line" />
                        {tr("or reserve at the fixed price")}
                        <span className="h-px flex-1 bg-line" />
                      </div>
                    ),
                  )}
                  <BuyNowButton car={car} className="w-full !py-4 text-base" />
                  <form
                    className="mt-3 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      ask(+custom)
                    }}
                  >
                    <div className="relative flex-1">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate2">
                        {tr("RM")}
                      </span>
                      <input
                        value={custom}
                        onChange={(e) =>
                          setCustom(e.target.value.replace(/\D/g, ""))
                        }
                        placeholder={tr(String(cur + 1000))}
                        inputMode="numeric"
                        className="h-12 w-full rounded-xl border border-line pl-12 pr-3 font-semibold tabular-nums"
                      />
                    </div>
                    <button
                      className={btn.ghost}
                      disabled={!custom || restricted}
                    >
                      {tr("Custom bid")}
                    </button>
                  </form>
                  <p className="mt-4 text-xs leading-relaxed text-slate2">
                    <b>{tr("Placing a bid creates an obligation.")}</b>
                    {tr(
                      " Bids are binding. If you win, pay a 5% deposit within 24 hours to secure the car. Balance, inspection and ownership transfer are arranged directly with the seller.",
                    )}
                  </p>
                </>
              ),
            )}
            {tr(
              error && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {tr(error)}
                </p>
              ),
            )}
            <button onClick={contact} className={cx(btn.ghost, "mt-4 w-full")}>
              <MessageSquare size={16} />
              {tr("Contact Seller")}
            </button>
            {tr(
              mine != null && (
                <Link
                  to="/notifications"
                  className="mt-5 flex items-center gap-2 text-sm font-semibold text-navy hover:underline"
                >
                  <Bell size={15} />
                  {tr("Get notified when you're outbid")}
                </Link>
              ),
            )}
          </Card>
          <MarketPriceComparison prominent className="mt-6" vehicle={car} />
          <div className="mt-6">
            <BiddingRules compact />
          </div>
        </aside>
      </div>
      {tr(
        confirm !== null && (
          <Modal
            onClose={() => {
              if (!pending) setConfirm(null)
            }}
          >
            <h2 className="text-xl font-extrabold">{tr("Confirm your bid")}</h2>
            <p className="mt-1 text-sm text-slate2">
              {tr(car.year)} {car.brand} {car.model}
            </p>
            <dl className="mt-5 divide-y divide-line rounded-2xl bg-canvas px-4 text-sm">
              <div className="flex justify-between py-3">
                <dt className="text-slate2">{tr("Your bid")}</dt>
                <dd className="text-xl font-extrabold tabular-nums text-navy">
                  {tr(rm(confirm))}
                </dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-slate2">{tr("Current highest bid")}</dt>
                <dd className="font-bold tabular-nums">{tr(rm(cur))}</dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-slate2">{tr("Deposit if you win (5%)")}</dt>
                <dd className="font-bold tabular-nums text-hot">
                  {tr(rm(depositFor(confirm)))}
                </dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-slate2">{tr("Deposit deadline")}</dt>
                <dd className="font-bold">
                  {tr("24 hours after the auction ends")}
                </dd>
              </div>
            </dl>
            <label className="mt-4 flex cursor-pointer gap-3 rounded-xl border-2 border-line p-3.5 text-sm leading-relaxed has-[:checked]:border-navy has-[:checked]:bg-navy-50">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 accent-[#0b2a6b]"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
              />
              {tr(
                "I understand that placing this bid creates an obligation under the auction rules. If I win and do not pay the deposit within 24 hours, my bid is cancelled and my account may be warned or restricted.",
              )}
            </label>
            <div className="mt-5 flex gap-3">
              <button
                disabled={pending}
                onClick={() => setConfirm(null)}
                className={cx(btn.ghost, "flex-1")}
              >
                {tr("Cancel")}
              </button>
              <button
                disabled={!agree || pending}
                onClick={async () => {
                  setPending(true)
                  setError("")
                  try {
                    await placeBid(car.id, confirm)
                    setCustom("")
                    setConfirm(null)
                  } catch (failure) {
                    setError(failure.message)
                  } finally {
                    setPending(false)
                  }
                }}
                className={cx(btn.primary, "flex-1")}
              >
                <Gavel size={16} />
                {tr(pending ? "Submitting…" : "Confirm bid")}
              </button>
            </div>
            {tr(
              error && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {tr(error)}
                </p>
              ),
            )}
          </Modal>
        ),
      )}
    </Page>
  )
}
