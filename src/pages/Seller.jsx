import { useListingDraft } from "../hooks/useListingDraft.js"
import {
  ListingReviewStatus,
  SellerPendingListing,
} from "../components/ListingReviewStatus.jsx"
import { needsListingReview } from "../../shared/listingReviews.js"
import { PriceEstimate } from "../components/PriceEstimate.jsx"
import { RefundHistory, refundLink } from "../components/InspectionControls.jsx"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Link, useNavigate, useParams } from "react-router"
import { useState, useRef } from "react"
import {
  Plus,
  Gavel,
  Car as CarIcon,
  BadgeDollarSign,
  Upload,
  Check,
  Sparkles,
  FileText,
  Trash2,
  Pencil,
  CircleCheck,
  Eye,
  AlertTriangle,
  RotateCcw,
  Send,
  Smartphone,
  Users,
  MessageSquare,
  Wallet,
  ShieldCheck,
  Receipt,
  Clock,
} from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { maskName } from "../utils/auction.js"
import {
  Card,
  Countdown,
  DepositTimer,
  Page,
  Stat,
  Title,
  btn,
  cx,
} from "../components/ui.jsx"
import { FeeCard, Modal, fmtEnd } from "../components/trust.jsx"
import { img, rm, txFee, PREMIUM_FEE } from "../data/demo.js"
import { VEHICLE_MODELS, MALAYSIAN_STATES } from "../../shared/vehicles.js"
import { estimatePrice } from "../services/api.js"
import { PhotoPicker } from "../components/PhotoPicker.jsx"
import { BuyNowSettings } from "../components/BuyNowSettings.jsx"
import { bidCount } from "../../shared/auctions.js"
import { MarketPriceComparison } from "../components/MarketPriceComparison.jsx"
export function FailedDepositCard({ order, car }) {
  const { t: tr, locale } = useI18n()

  const { offers, relist, offerNext, ME } = useApp()
  const of = offers[car.id]
  return (
    <div className="pop overflow-hidden rounded-2xl border-2 border-danger bg-white">
      <div className="flex flex-wrap items-start gap-4 bg-danger-50 p-5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-danger text-white">
          <AlertTriangle size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold text-danger">
            {tr("Winning bidder did not pay the deposit")}
          </p>
          <p className="mt-0.5 text-sm text-ink/80">
            {tr(car.year)} {car.brand} {car.model}
            {tr(" · winning bid ")}
            {tr(rm(order.amount))}
            {tr(". The deposit of ")}
            {tr(rm(order.deposit))}
            {tr(" was not received by")}
            {tr(" ")}
            {tr(fmtEnd(order.dueAt, locale))}
            {tr(", so the winning bid was cancelled under the auction rules.")}
          </p>
        </div>
      </div>
      <div className="p-5">
        {tr(
          !of && (
            <>
              <p className="text-sm font-semibold">
                {tr("Choose what to do next")}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => relist(car.id)}
                  className={cx(btn.primary, btn.sm)}
                >
                  <RotateCcw size={14} />
                  {tr("Relist car")}
                </button>
                <button
                  onClick={() => offerNext(car.id)}
                  className={cx(btn.ghost, btn.sm)}
                >
                  <Send size={14} />
                  {tr("Offer to next-highest bidder")}
                </button>
              </div>
              <p className="mt-3 text-xs text-slate2">
                {tr(
                  "An offer goes to the next-highest eligible bidder only. They are not obliged to accept and must confirm first, then pay the same 5% deposit within 24 hours.",
                )}
              </p>
            </>
          ),
        )}
        {tr(
          of && (
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-sm">
                <b>{tr(maskName(of.to, ME))}</b>
                {tr(" was offered the car at")}
                {tr(" ")}
                <b>{tr(rm(of.amount))}</b>.
              </p>
              {tr(
                of.status === "sent" && (
                  <>
                    <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-hot">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-hot" />
                      {tr("Waiting for the bidder to confirm")}
                    </p>
                  </>
                ),
              )}
              {tr(
                of.status === "declined" && (
                  <>
                    <p className="mt-1 text-sm font-semibold text-danger">
                      {tr("The bidder declined the offer.")}
                    </p>
                    <button
                      onClick={() => relist(car.id)}
                      className={cx(btn.primary, btn.sm, "mt-3")}
                    >
                      <RotateCcw size={14} />
                      {tr("Relist car")}
                    </button>
                  </>
                ),
              )}
            </div>
          ),
        )}
      </div>
    </div>
  )
}
export function ListingDraftCard({ draft, onDiscard }) {
  const { t, locale } = useI18n()
  if (!draft) return null
  return (
    <Card className="mb-6 !border-navy/30">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{t("Unfinished listing")}</h2>
          <p className="mt-1 font-semibold">
            {[
              draft.form.year,
              draft.form.brand,
              draft.form.model,
              draft.form.variant,
            ]
              .filter(Boolean)
              .join(" ") || t("Your car listing")}
          </p>
          <p className="mt-1 text-sm text-slate2">
            {t("Last saved")}:{" "}
            {new Date(draft.updatedAt).toLocaleString(locale)} ·{" "}
            {t("Step {0} of 5").replace("{0}", String(draft.step + 1))}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/seller/new" className={btn.primary}>
            {t("Continue draft")}
          </Link>
          <button onClick={onDiscard} className={btn.ghost}>
            {t("Discard draft")}
          </button>
        </div>
      </div>
    </Card>
  )
}
export function SellerDashboard() {
  const { t: tr } = useI18n()

  const {
    cars,
    mine,
    rooms,
    soldIds,
    orders,
    threads,
    unreadFor,
    favs,
    user,
    offers,
  } = useApp()
  const savedDraft = useListingDraft(user?.id)
  const list = cars.filter((c) => mine.includes(c.id))
  const stage = (c) => {
    if (needsListingReview(c))
      return c.status === "rejected" ? "Listing rejected" : "Pending review"
    const o = orders[c.id]
    if (o?.status === "refunded") return "Demo refund recorded"
    if (o && o.resolution !== "relisted")
      return o.status === "expired"
        ? "Deposit failed"
        : o.status === "pending"
          ? "Awaiting deposit"
          : o.step >= 7
            ? "Sold"
            : "In transaction"
    return soldIds.includes(c.id)
      ? "Sold"
      : rooms[c.id].ended
        ? "Ended"
        : "Live"
  }
  const live = list.filter((c) => stage(c) === "Live")
  const myOrders = Object.values(orders)
    .filter((o) => mine.includes(o.carId) && o.resolution !== "relisted")
    .map((o) => ({ o, car: cars.find((c) => c.id === o.carId) }))
    .filter((x) => x.car)
  const failed = myOrders.filter(
    (x) => x.o.status === "expired" && offers[x.o.carId]?.status !== "accepted",
  )
  const awaiting = myOrders.filter((x) => x.o.status === "pending")
  const confirmed = myOrders.filter((x) => x.o.status === "paid")
  const inFlight = confirmed.filter((x) => x.o.step < 7)
  const completed = [
    ...confirmed
      .filter((x) => x.o.step >= 7)
      .map((x) => ({
        car: `${x.car.year} ${x.car.brand} ${x.car.model} ${x.car.variant}`,
        amount: x.o.amount,
        date: "Today",
        id: x.car.id,
      })),
  ]
  const fees = completed.reduce((t, c) => t + txFee(c.amount), 0)
  const unread = unreadFor("seller")
  const interested = (c) =>
    new Set(rooms[c.id].bids.filter((b) => b.kind === "bid").map((b) => b.who))
      .size +
    (favs.includes(c.id) ? 1 : 0) +
    Object.values(threads).filter((t) => t.carId === c.id).length
  const unreadFor_ = (c) =>
    Object.values(threads)
      .filter((t) => t.carId === c.id)
      .reduce((n, t) => n + t.unread.seller, 0)
  const pill = (st) =>
    st === "Sold"
      ? "bg-fair-50 text-fair"
      : st === "Deposit failed"
        ? "bg-danger-50 text-danger"
        : st === "Awaiting deposit"
          ? "bg-hot-50 text-hot"
          : st === "In transaction"
            ? "bg-navy-50 text-navy"
            : "bg-slate-100 text-slate2"
  const attention =
    failed.length +
    awaiting.length +
    confirmed.filter((x) => x.o.step === 4).length +
    (unread ? 1 : 0)
  return (
    <Page wide>
      <Title
        title={tr("Seller dashboard")}
        sub={user?.name}
        right={
          <Link to="/seller/new" className={btn.primary}>
            <Plus size={16} />
            {tr("Create listing")}
          </Link>
        }
      />
      <RefundHistory side="seller" />
      <ListingDraftCard
        draft={savedDraft.draft}
        onDiscard={() => {
          if (
            window.confirm(
              tr(
                "Discard this unfinished listing? Uploaded photos will be kept.",
              ),
            )
          )
            savedDraft.clear()
        }}
      />
      <p className="mb-6 rounded-2xl border border-line bg-white p-4 text-sm text-slate2">
        {tr(
          "Phone verification is not connected yet. New accounts do not receive a verified badge.",
        )}
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label={tr("My listings")}
          value={list.length}
          icon={<CarIcon size={18} />}
        />
        <Stat
          label={tr("Active auctions")}
          value={live.length}
          icon={<Gavel size={18} />}
          tone="hot"
          sub={tr("Closing within 3 days")}
        />
        <Stat
          label={tr("Interested buyers")}
          value={live.reduce((n, c) => n + interested(c), 0)}
          icon={<Users size={18} />}
          sub={tr("Bidders, savers and chats")}
        />
        <Link to="/messages" className="block">
          <Stat
            label={tr("Unread messages")}
            value={unread}
            icon={<MessageSquare size={18} />}
            tone={unread ? "hot" : "navy"}
            sub={tr("Open your inbox")}
          />
        </Link>
        <Stat
          label={tr("Awaiting deposit")}
          value={awaiting.length}
          icon={<Wallet size={18} />}
          tone="hot"
          sub={tr("Winning bids within 24 h")}
        />
        <Stat
          label={tr("Deposits confirmed")}
          value={confirmed.length}
          icon={<ShieldCheck size={18} />}
          tone="fair"
          sub={tr(`${inFlight.length} in progress`)}
        />
        <Stat
          label={tr("Completed sales")}
          value={completed.length}
          icon={<BadgeDollarSign size={18} />}
          tone="fair"
          sub={tr("Recent on Ebidcar")}
        />
        <Stat
          label={tr("Platform fees")}
          value={rm(fees)}
          icon={<Receipt size={18} />}
          sub={tr("Transaction fees on completed sales")}
        />
      </div>

      <h2 className="mb-4 mt-10 flex items-center gap-3 text-xl font-bold">
        {tr("Needs your attention")}
        {tr(" ")}
        {tr(
          attention > 0 && (
            <span className="rounded-full bg-hot px-2.5 py-0.5 text-xs font-bold text-white">
              {tr(attention)}
            </span>
          ),
        )}
      </h2>
      {tr(
        attention === 0 ? (
          <Card className="py-10 text-center text-slate2">
            <CircleCheck className="mx-auto mb-2 text-fair" />
            {tr(
              "You are all caught up. New deposits, messages and failed payments will appear here.",
            )}
          </Card>
        ) : (
          <div className="space-y-3">
            {tr(
              failed.map(({ o, car }) => (
                <FailedDepositCard key={car.id} order={o} car={car} />
              )),
            )}
            {tr(
              awaiting.map(({ o, car }) => (
                <Link
                  key={car.id}
                  to={`/transaction/${car.id}`}
                  className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 hover:border-navy"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-hot-50 text-hot">
                    <Clock size={20} />
                  </span>
                  <div className="min-w-[200px] flex-1">
                    <p className="font-bold">
                      {tr("Awaiting deposit · ")}
                      {tr(car.year)} {car.brand} {car.model}
                    </p>
                    <p className="text-sm text-slate2">
                      {tr("Winning bid ")}
                      {tr(rm(o.amount))}
                      {tr(" · deposit ")}
                      {tr(rm(o.deposit))}
                      {tr(" from")}
                      {tr(" ")}
                      {tr(maskName(o.buyer, "you").replace("You", "the buyer"))}
                      {tr(
                        o.techAppeal
                          ? " (deadline extended after a reported payment problem)"
                          : "",
                      )}
                    </p>
                  </div>
                  <span className="rounded-full bg-hot-50 px-3 py-1.5 text-sm font-bold text-hot">
                    <DepositTimer dueAt={o.dueAt} />
                    {tr(" left")}
                  </span>
                </Link>
              )),
            )}
            {tr(
              confirmed
                .filter((x) => x.o.step === 4)
                .map(({ o, car }) => (
                  <Link
                    key={car.id}
                    to={`/transaction/${car.id}`}
                    className="flex flex-wrap items-center gap-4 rounded-2xl border border-fair/40 bg-white p-4 hover:border-fair"
                  >
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-fair-50 text-fair">
                      <ShieldCheck size={20} />
                    </span>
                    <div className="min-w-[200px] flex-1">
                      <p className="font-bold">
                        {tr("Deposit confirmed · ")}
                        {tr(car.year)} {car.brand} {car.model}
                      </p>
                      <p className="text-sm text-slate2">
                        {tr(rm(o.deposit))}
                        {tr(
                          " received. Coordinate the viewing and next steps with the buyer.",
                        )}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-navy">
                      {tr("Open transaction →")}
                    </span>
                  </Link>
                )),
            )}
            {tr(
              unread > 0 && (
                <Link
                  to="/messages"
                  className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4 hover:border-navy"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-navy-50 text-navy">
                    <MessageSquare size={20} />
                  </span>
                  <div className="flex-1">
                    <p className="font-bold">
                      {tr(unread)}
                      {tr(" unread message")}
                      {tr(unread > 1 ? "s" : "")}
                    </p>
                    <p className="text-sm text-slate2">
                      {tr("Buyers are asking about your cars.")}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-navy">
                    {tr("Open inbox →")}
                  </span>
                </Link>
              ),
            )}
          </div>
        ),
      )}

      <h2 className="mb-4 mt-10 text-xl font-bold">{tr("My listings")}</h2>
      <div className="space-y-3">
        {tr(
          list.map((c) => {
            const r = rooms[c.id]
            const st = stage(c)
            const un = unreadFor_(c)
            return (
              <div
                key={c.id}
                className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 sm:flex-nowrap"
              >
                <img
                  src={img(c.photos[0], 240, 160)}
                  alt=""
                  className="h-20 w-28 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {tr(c.year)} {c.brand} {c.model}
                  </p>
                  <p className="text-sm text-slate2">
                    {c.variant}
                    {tr(" · Asking ")}
                    {tr(rm(c.price))}
                  </p>
                  {c.status === "rejected" && (
                    <p className="mt-1 whitespace-pre-wrap text-sm text-danger">
                      {c.moderation.reason}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate2">
                    {tr(interested(c))}
                    {tr(" interested buyers")}
                    {tr(
                      un > 0 && (
                        <span className="ml-2 rounded-full bg-hot px-2 py-0.5 font-bold text-white">
                          {tr(un)}
                          {tr(" unread")}
                        </span>
                      ),
                    )}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate2">{tr("Highest bid")}</p>
                  <p className="font-extrabold tabular-nums text-navy">
                    {tr(rm(r.bids.at(-1).amount))}
                  </p>
                </div>
                <div className="hidden w-20 text-center sm:block">
                  <p className="text-xs text-slate2">{tr("Bids")}</p>
                  <p className="font-bold">{tr(c.bids)}</p>
                </div>
                <div className="w-32 text-center">
                  {tr(
                    st === "Live" ? (
                      <Countdown endsAt={r.endsAt} />
                    ) : (
                      <span
                        className={cx(
                          "inline-block rounded-full px-3 py-1 text-xs font-bold",
                          pill(st),
                        )}
                      >
                        {tr(st)}
                      </span>
                    ),
                  )}
                </div>
                <Link
                  to={`/seller/manage/${c.id}`}
                  className={cx(btn.ghost, btn.sm)}
                >
                  {tr("Manage")}
                </Link>
              </div>
            )
          }),
        )}
      </div>

      <h2 className="mb-4 mt-10 text-xl font-bold">
        {tr("Transaction progress")}
      </h2>
      {tr(
        myOrders.some(({ o }) => ["pending", "paid"].includes(o.status)) ? (
          <Card className="!p-0 overflow-hidden">
            <div className="divide-y divide-line">
              {tr(
                myOrders
                  .filter(({ o }) => ["pending", "paid"].includes(o.status))
                  .map(({ o, car }) => (
                    <Link
                      key={car.id}
                      to={`/transaction/${car.id}`}
                      className="flex flex-wrap items-center gap-4 p-4 hover:bg-canvas"
                    >
                      <div className="min-w-[180px] flex-1">
                        <p className="font-bold">
                          {tr(car.year)} {car.brand} {car.model}
                        </p>
                        <p className="text-sm text-slate2">
                          {tr(rm(o.amount))}
                          {tr(" · buyer")}
                          {tr(" ")}
                          {tr(maskName(o.buyer, "you").replace("You", "Buyer"))}
                        </p>
                      </div>
                      <div className="w-full sm:w-64">
                        <div className="flex justify-between text-xs font-semibold text-slate2">
                          <span>
                            {tr(
                              o.status === "pending"
                                ? "Deposit pending"
                                : o.step >= 7
                                  ? "Completed"
                                  : [
                                      "",
                                      "",
                                      "",
                                      "",
                                      "Coordinating",
                                      "Inspection & documents",
                                      "Final payment & transfer",
                                    ][o.step],
                            )}
                          </span>
                          <span>
                            {tr("Step ")}
                            {tr(o.step)}/7
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
                          <div
                            className={cx(
                              "h-full rounded-full",
                              o.step >= 7 ? "bg-fair" : "bg-navy",
                            )}
                            style={{ width: `${(o.step / 7) * 100}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-sm font-semibold text-navy">
                        {tr("View →")}
                      </span>
                    </Link>
                  )),
              )}
            </div>
          </Card>
        ) : (
          <Card className="py-10 text-center text-slate2">
            {tr(
              "No active transactions. Once an auction ends, progress is tracked here.",
            )}
          </Card>
        ),
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="mb-4 text-xl font-bold">
            {tr("Completed sales & fees")}
          </h2>
          <Card className="!p-0 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="bg-canvas text-xs uppercase text-slate2">
                <tr>
                  <th className="p-4">{tr("Car")}</th>
                  <th>{tr("Sale price")}</th>
                  <th>{tr("Fee")}</th>
                  <th className="hidden sm:table-cell">{tr("Date")}</th>
                </tr>
              </thead>
              <tbody>
                {completed.map((c) => (
                  <tr key={c.car} className="border-t border-line">
                    <td className="p-4 font-semibold">{c.car}</td>
                    <td className="tabular-nums">{tr(rm(c.amount))}</td>
                    <td className="tabular-nums text-hot">
                      {tr(rm(txFee(c.amount)))}
                    </td>
                    <td className="hidden text-slate2 sm:table-cell">
                      {tr(c.date)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-line bg-canvas font-bold">
                  <td className="p-4">{tr("Total")}</td>
                  <td className="tabular-nums">
                    {tr(rm(completed.reduce((n, c) => n + c.amount, 0)))}
                  </td>
                  <td className="tabular-nums text-hot">{tr(rm(fees))}</td>
                  <td className="hidden sm:table-cell" />
                </tr>
              </tbody>
            </table>
          </Card>
        </div>
        <div>
          <h2 className="mb-4 text-xl font-bold">{tr("Fee structure")}</h2>
          <FeeCard />
        </div>
      </div>
    </Page>
  )
}
const LISTING_INPUT =
  "h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px]"

function ListingInput({
  k,
  label,
  type = "text",
  values,
  onChange,
  step,
  min,
  max,
}) {
  const { t: tr } = useI18n()

  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{tr(label)}</span>
      <input
        type={type}
        step={step}
        min={min}
        max={max}
        className={LISTING_INPUT}
        value={values[k]}
        onChange={(e) => onChange(k, e.target.value)}
      />
    </label>
  )
}

function ListingSelect({ k, label, opts, values, onChange, placeholder }) {
  const { t: tr } = useI18n()

  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{tr(label)}</span>
      <select
        className={LISTING_INPUT}
        value={values[k]}
        onChange={(e) => onChange(k, e.target.value)}
      >
        {placeholder && <option value="">{tr(placeholder)}</option>}
        {tr(
          opts.map((option) => (
            <option key={option} value={option}>
              {tr(option)}
            </option>
          )),
        )}
      </select>
    </label>
  )
}
export function EditListing() {
  const { id } = useParams()
  const { cars, rooms, mine, orders } = useApp()
  const { t } = useI18n()
  const listing = cars.find((car) => car.id === id)
  if (!listing?.moderation || !mine.includes(id))
    return <Page>{t("Listing not found.")}</Page>
  if (
    rooms[id]?.genuineBidCount > 0 ||
    ["pending", "paid"].includes(orders[id]?.status)
  )
    return (
      <Page>
        <p>
          {t(
            "A listing with customer bids or an active purchase cannot be revised for review.",
          )}
        </p>
        <Link to={`/seller/manage/${id}`} className={`${btn.ghost} mt-4`}>
          {t("Manage")}
        </Link>
      </Page>
    )
  return <CreateListing key={id} listing={listing} />
}
export function CreateListing({ listing: initialListing } = {}) {
  const { t: tr } = useI18n()
  const [listing] = useState(initialListing)

  const { publish, resubmit, flash, user } = useApp()
  const nav = useNavigate()
  const persistedDraft = useListingDraft(
    listing
      ? `${user?.id}:review:${listing.id}:${listing.moderation.revision}`
      : user?.id,
  )
  const defaults = {
    brand: "Perodua",
    model: "Myvi",
    variant: "1.5 AV",
    year: "2021",
    mileage: "38000",
    engine: "",
    state: "",
    trans: "Auto",
    fuel: "Petrol",
    location: "Shah Alam, Selangor",
    colour: "Ivory White",
    cond: "Excellent",
    accident: true,
    notes: "",
    dur: "3",
    start: "",
    reserve: "",
    ask: "",
    buyNowEnabled: false,
    buyNowPrice: "",
  }
  const initialForm = listing
    ? {
        brand: listing.brand,
        model: listing.model,
        variant: listing.variant,
        year: String(listing.year),
        mileage: String(listing.mileage),
        engine: String(listing.engineLitres ?? ""),
        state: listing.state ?? "",
        trans: listing.transmission,
        fuel: listing.fuel,
        location: listing.location,
        colour: listing.colour,
        cond: listing.condition,
        accident: listing.accidentFree,
        notes: listing.notes,
        dur: String(listing.endsIn / 86400),
        start: String(listing.startBid),
        reserve: String(listing.reserve),
        ask: String(listing.price),
        buyNowEnabled: listing.buyNowEnabled,
        buyNowPrice: String(listing.buyNowPrice ?? ""),
      }
    : {}
  const initialDraft = {
    form: initialForm,
    photos: listing?.photos ?? [],
    docs: {
      grant: listing?.docs.grant ?? false,
      tax: listing?.docs.roadTax ?? false,
      svc: listing?.docs.service ?? false,
    },
    step: 0,
    premium: false,
  }
  const savedDraft = {
    ...persistedDraft,
    update: (patch) =>
      persistedDraft.update((previous) => {
        const base = previous.updatedAt ? previous : initialDraft
        return {
          ...base,
          ...(typeof patch === "function" ? patch(base) : patch),
        }
      }),
  }
  const formDefaults = { ...defaults, ...initialForm }
  const f = { ...formDefaults, ...savedDraft.draft?.form }
  const step = savedDraft.draft?.step ?? 0
  const photos = savedDraft.draft?.photos ?? initialDraft.photos
  const setF = (value) =>
    savedDraft.update((previous) => ({
      form:
        typeof value === "function"
          ? value({ ...formDefaults, ...previous.form })
          : value,
    }))
  const setStep = (value) => savedDraft.update({ step: value })
  const setPhotos = (value) =>
    savedDraft.update((previous) => ({
      photos: typeof value === "function" ? value(previous.photos) : value,
    }))
  const [photosUploading, setPhotosUploading] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [submissionError, setSubmissionError] = useState("")
  const premium = savedDraft.draft?.premium ?? false
  const docs = savedDraft.draft?.docs ?? initialDraft.docs
  const setPremium = (value) =>
    savedDraft.update((previous) => ({
      premium: typeof value === "function" ? value(previous.premium) : value,
    }))
  const setDocs = (value) =>
    savedDraft.update((previous) => ({
      docs: typeof value === "function" ? value(previous.docs) : value,
    }))
  const [ai, setAi] = useState(null)
  const [loading, setLoading] = useState(false)
  const [estimateError, setEstimateError] = useState("")
  const estimateRequest = useRef(0)
  const set = (k, v) => {
    if (
      [
        "brand",
        "model",
        "year",
        "mileage",
        "engine",
        "state",
        "variant",
        "trans",
        "fuel",
        "location",
        "cond",
        "accident",
      ].includes(k)
    ) {
      estimateRequest.current++
      setAi(null)
      setLoading(false)
      setEstimateError("")
    }
    setF((p) => ({
      ...p,
      [k]: v,
      ...(k === "brand" ? { model: VEHICLE_MODELS[v][0] } : {}),
    }))
  }
  const steps = ["Car details", "Photos", "Condition", "Documents", "Pricing"]
  const suggest = async () => {
    const request = ++estimateRequest.current
    setLoading(true)
    setAi(null)
    setEstimateError("")
    try {
      const e = await estimatePrice({
        brand: f.brand,
        model: f.model,
        variant: f.variant,
        year: Number(f.year),
        mileage: Number(f.mileage),
        engineLitres: f.engine.trim() ? Number(f.engine) : undefined,
        state: f.state || undefined,
        transmission: f.trans,
        fuel: f.fuel,
        location: f.location,
        condition: f.cond,
        accidentFree: f.accident,
      })
      if (request === estimateRequest.current) setAi(e)
    } catch (error) {
      if (request === estimateRequest.current) setEstimateError(error.message)
    } finally {
      if (request === estimateRequest.current) setLoading(false)
    }
  }
  const doPublish = async () => {
    setSubmissionError("")
    if (!photos.length) {
      setSubmissionError("Add at least one car photo or choose sample photos.")
      return
    }
    if (
      !f.engine.trim() ||
      !Number.isFinite(Number(f.engine)) ||
      Number(f.engine) <= 0 ||
      Number(f.engine) > 10
    ) {
      setSubmissionError(
        "Enter an engine size greater than 0 and at most 10 litres.",
      )
      return
    }
    if (!MALAYSIAN_STATES.includes(f.state)) {
      setSubmissionError("Choose a Malaysian state or federal territory.")
      return
    }
    if (
      [f.ask, f.start, f.reserve].some(
        (value) =>
          !value.trim() ||
          !Number.isFinite(Number(value)) ||
          Number(value) <= 0,
      )
    ) {
      setSubmissionError(
        "Enter your asking price, starting bid and reserve price.",
      )
      return
    }
    const car = {
      brand: f.brand,
      model: f.model,
      variant: f.variant,
      year: +f.year,
      price: Number(f.ask),
      buyNowEnabled: f.buyNowEnabled,
      buyNowPrice: f.buyNowEnabled ? Number(f.buyNowPrice) : null,
      startBid: Number(f.start),
      reserve: Number(f.reserve),
      mileage: +f.mileage,
      engineLitres: Number(f.engine),
      state: f.state,
      transmission: f.trans,
      fuel: f.fuel,
      location: f.location,
      endsIn: +f.dur * 86400,
      photos,
      colour: f.colour,
      owners: 1,
      condition: f.cond,
      accidentFree: f.accident,
      notes: f.notes,
      docs: {
        grant: docs.grant,
        roadTax: docs.tax,
        insurance: listing?.docs.insurance === true,
        service: docs.svc,
      },
    }
    const submittedDraft = savedDraft.draft
    setPublishing(true)
    try {
      const saved = listing
        ? await resubmit(listing.id, {
            ...car,
            expectedRevision: listing.moderation.revision,
          })
        : await publish(car)
      savedDraft.clear(submittedDraft)
      flash("Listing submitted for admin review.")
      nav(`/seller/manage/${saved.id}`)
    } catch (error) {
      setSubmissionError(error.message)
    } finally {
      setPublishing(false)
    }
  }
  return (
    <Page>
      <Title
        title={tr(listing ? "Revise listing" : "Create listing")}
        sub={tr(
          "Submit your car details and photos for admin review. The auction starts after approval.",
        )}
      />
      <p role="status" className="mb-5 text-sm text-slate2">
        {tr(
          !savedDraft.saved
            ? "Draft could not be saved on this browser. Keep this page open to avoid losing changes."
            : savedDraft.draft
              ? "Draft saved on this browser. You can leave and continue later."
              : "Your changes will be saved automatically on this browser.",
        )}
      </p>
      {tr(
        submissionError && (
          <p
            role="alert"
            className="mb-5 rounded-xl bg-danger-50 p-4 text-sm text-danger"
          >
            {tr(submissionError)}
          </p>
        ),
      )}
      <ol className="mb-8 flex gap-2 overflow-x-auto">
        {tr(
          steps.map((s, i) => (
            <li
              key={s}
              className="flex flex-1 min-w-[110px] items-center gap-2.5"
            >
              <span
                className={cx(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold",
                  i < step
                    ? "bg-fair text-white"
                    : i === step
                      ? "bg-navy text-white"
                      : "bg-white text-slate2 border border-line",
                )}
              >
                {tr(i < step ? <Check size={15} /> : i + 1)}
              </span>
              <span
                className={cx(
                  "text-sm font-semibold",
                  i === step ? "text-ink" : "text-slate2",
                )}
              >
                {tr(s)}
              </span>
            </li>
          )),
        )}
      </ol>
      <Card className="!p-6 sm:!p-8">
        {step === 0 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <ListingSelect
              values={f}
              onChange={set}
              k="brand"
              label={tr("Brand")}
              opts={["Perodua", "Proton", "Honda", "Toyota"]}
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="model"
              label={tr("Model")}
              opts={VEHICLE_MODELS[f.brand]}
            />
            <ListingInput
              values={f}
              onChange={set}
              k="variant"
              label={tr("Variant")}
            />
            <ListingInput
              values={f}
              onChange={set}
              k="year"
              label={tr("Year")}
              type="number"
            />
            <ListingInput
              values={f}
              onChange={set}
              k="mileage"
              label={tr("Mileage (km)")}
              type="number"
            />
            <ListingInput
              values={f}
              onChange={set}
              k="engine"
              label={tr("Engine size (litres)")}
              type="number"
              step="0.1"
              min="0.1"
              max="10"
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="state"
              label={tr("State / federal territory")}
              opts={MALAYSIAN_STATES}
              placeholder="Select a state"
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="trans"
              label={tr("Transmission")}
              opts={["Auto", "Manual"]}
            />
            <ListingSelect
              values={f}
              onChange={set}
              k="fuel"
              label={tr("Fuel")}
              opts={["Petrol", "Hybrid", "Diesel"]}
            />
            <ListingInput
              values={f}
              onChange={set}
              k="colour"
              label={tr("Colour")}
            />
            <div className="sm:col-span-2">
              <ListingInput
                values={f}
                onChange={set}
                k="location"
                label={tr("Location")}
              />
            </div>
          </div>
        )}
        {tr(
          step === 1 && (
            <PhotoPicker
              photos={photos}
              onChange={setPhotos}
              onBusyChange={setPhotosUploading}
              disabled={publishing}
              allowSamples
            />
          ),
        )}
        {tr(
          step === 2 && (
            <div className="space-y-6">
              <div>
                <p className="mb-2 text-sm font-semibold">
                  {tr("Overall condition")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {tr(
                    ["Excellent", "Good", "Fair", "Needs work"].map((c) => (
                      <button
                        key={c}
                        onClick={() => set("cond", c)}
                        className={cx(
                          "rounded-xl border-2 px-5 py-2.5 text-sm font-semibold",
                          f.cond === c
                            ? "border-navy bg-navy-50 text-navy"
                            : "border-line",
                        )}
                      >
                        {tr(c)}
                      </button>
                    )),
                  )}
                </div>
              </div>
              <label className="flex items-center gap-3 font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[#0b2a6b]"
                  checked={f.accident}
                  onChange={(e) => set("accident", e.target.checked)}
                />
                {tr("No accident or flood history")}
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold">
                  {tr("Notes for buyers")}
                </span>
                <textarea
                  rows={4}
                  value={f.notes}
                  onChange={(e) => set("notes", e.target.value)}
                  placeholder={tr(
                    "Service history, modifications, known issues…",
                  )}
                  className="w-full rounded-xl border border-line p-4 text-[15px]"
                />
              </label>
            </div>
          ),
        )}
        {tr(
          step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-slate2">
                {tr(
                  "Upload documents so buyers see a verification status. Ebidcar admins review within 24 hours.",
                )}
              </p>
              {tr(
                [
                  ["grant", "Vehicle grant (geran)"],
                  ["tax", "Road tax"],
                  ["svc", "Service records (optional)"],
                ].map(([k, l]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between rounded-2xl border border-line p-4"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid h-11 w-11 place-items-center rounded-xl bg-navy-50 text-navy">
                        <FileText size={20} />
                      </span>
                      <div>
                        <p className="font-semibold">{tr(l)}</p>
                        <p className="text-xs text-slate2">
                          {tr(
                            docs[k]
                              ? `${k}-document.pdf · Pending review`
                              : "PDF or JPG, max 10 MB",
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setDocs((p) => ({ ...p, [k]: !p[k] }))}
                      className={cx(
                        btn.ghost,
                        btn.sm,
                        docs[k] && "!border-fair !text-fair",
                      )}
                    >
                      {tr(
                        docs[k] ? (
                          <>
                            <Check size={14} />
                            {tr("Uploaded")}
                          </>
                        ) : (
                          <>
                            <Upload size={14} />
                            {tr("Upload")}
                          </>
                        ),
                      )}
                    </button>
                  </div>
                )),
              )}
            </div>
          ),
        )}
        {tr(
          step === 4 && (
            <div>
              <div className="rounded-2xl bg-navy-50 p-6">
                <button
                  onClick={suggest}
                  disabled={loading}
                  className={btn.primary}
                >
                  <Sparkles size={16} />
                  {tr(loading ? "Getting estimate…" : "Get price estimate")}
                </button>
                {tr(
                  estimateError && (
                    <p role="alert" className="mt-3 text-sm text-danger">
                      {tr(estimateError)}
                    </p>
                  ),
                )}
                {ai && <PriceEstimate estimate={ai} className="mt-5" />}
                <p className="mt-3 text-xs text-slate2">
                  {tr(
                    "Set your own asking price, starting bid and reserve. Estimates do not fill in or change these prices.",
                  )}
                </p>
              </div>
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <ListingInput
                  values={f}
                  onChange={set}
                  k="start"
                  label={tr("Starting bid (RM)")}
                  type="number"
                />
                <ListingInput
                  values={f}
                  onChange={set}
                  k="reserve"
                  label={tr("Reserve price (RM) — hidden from buyers")}
                  type="number"
                />
                <ListingInput
                  values={f}
                  onChange={set}
                  k="ask"
                  label={tr("Asking price (RM)")}
                  type="number"
                />
                <ListingSelect
                  values={f}
                  onChange={set}
                  k="dur"
                  label={tr("Auction duration (days)")}
                  opts={["1", "3", "5", "7"]}
                />
              </div>
              <MarketPriceComparison
                className="mt-6"
                seller
                vehicle={{
                  brand: f.brand,
                  model: f.model,
                  year: Number(f.year),
                  variant: f.variant,
                  mileage: f.mileage === "" ? null : Number(f.mileage),
                  transmission: f.trans,
                  fuel: f.fuel,
                }}
                prices={[
                  {
                    id: "ask",
                    label: "Your asking price",
                    amount: Number(f.ask),
                  },
                  ...(f.buyNowEnabled
                    ? [
                        {
                          id: "buyNow",
                          label: "Your Buy Now price",
                          amount: Number(f.buyNowPrice),
                        },
                      ]
                    : []),
                  {
                    id: "start",
                    label: "Your starting price",
                    amount: Number(f.start),
                  },
                ]}
              />
              <BuyNowSettings
                enabled={f.buyNowEnabled}
                price={f.buyNowPrice}
                onEnabledChange={(enabled) =>
                  setF((previous) => ({ ...previous, buyNowEnabled: enabled }))
                }
                onPriceChange={(price) =>
                  setF((previous) => ({ ...previous, buyNowPrice: price }))
                }
                disabled={publishing}
              />
              <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-line p-4 has-[:checked]:border-navy has-[:checked]:bg-navy-50">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 accent-[#0b2a6b]"
                  checked={premium}
                  onChange={(e) => setPremium(e.target.checked)}
                />
                <span>
                  <span className="block font-semibold">
                    {tr("Add premium promotion (")}
                    {tr(rm(PREMIUM_FEE))}
                    {tr(", optional)")}
                  </span>
                  <span className="text-sm text-slate2">
                    {tr(
                      "Featured placement for 7 days. Your basic listing stays free without it.",
                    )}
                  </span>
                </span>
              </label>
              <div className="mt-6">
                <FeeCard premium={premium} />
              </div>
              <p className="mt-3 text-sm font-semibold">
                {tr("Due when you publish: ")}
                {tr(premium ? rm(PREMIUM_FEE) : "RM 0")}
              </p>
            </div>
          ),
        )}
      </Card>
      <div className="mt-6 flex justify-between">
        <button
          disabled={!step || loading || photosUploading || publishing}
          onClick={() => setStep(step - 1)}
          className={btn.ghost}
        >
          {tr("Back")}
        </button>
        {tr(
          step < 4 ? (
            <button
              disabled={photosUploading || publishing}
              onClick={() => {
                if (step === 1 && !photos.length) {
                  setSubmissionError(
                    "Add at least one car photo or choose sample photos.",
                  )
                  return
                }
                setSubmissionError("")
                setStep(step + 1)
              }}
              className={btn.primary}
            >
              {tr("Continue")}
            </button>
          ) : (
            <button
              disabled={loading || photosUploading || publishing}
              onClick={doPublish}
              className={btn.green}
            >
              <CircleCheck size={17} />
              {tr(
                publishing
                  ? "Saving listing…"
                  : listing
                    ? "Resubmit for review"
                    : "Submit for review",
              )}
            </button>
          ),
        )}
      </div>
    </Page>
  )
}
export function ManageAuction() {
  const { t: tr, locale } = useI18n()

  const { id } = useParams()
  const {
    orders,
    threads,
    ME,
    cars,
    rooms,
    soldIds,
    markSold,
    deleteListing,
    updateCar,
    setReserve,
    relist,
    extend,
    flash,
    mine,
    fastForward,
  } = useApp()
  const nav = useNavigate()
  const car = cars.find((c) => c.id === id)
  const [confirm, setConfirm] = useState(null)
  const [editing, setEditing] = useState(false)
  const [ask, setAsk] = useState("")
  const [photoDraft, setPhotoDraft] = useState([])
  const [photosUploading, setPhotosUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState("")
  const [reserveDraft, setReserveDraft] = useState(null)
  const [buyNowDraft, setBuyNowDraft] = useState({ enabled: false, price: "" })
  const perform = async (action, message) => {
    setActionError("")
    setSaving(true)
    try {
      await action()
      if (message) flash(message)
    } catch (error) {
      setActionError(error.message)
    } finally {
      setSaving(false)
    }
  }
  const carThreads = Object.values(threads).filter((t) => t.carId === id)
  if (!car || !mine?.includes(id))
    return (
      <Page>
        <p>
          {tr("Listing not found.")}
          {tr(" ")}
          <Link className="font-semibold text-navy" to="/seller">
            {tr("Back to dashboard")}
          </Link>
        </p>
      </Page>
    )
  if (needsListingReview(car)) return <SellerPendingListing car={car} />
  const r = rooms[car.id],
    cur = r.bids.at(-1).amount,
    order =
      orders[car.id]?.resolution === "relisted" ? undefined : orders[car.id],
    failedDeposit = order?.status === "expired",
    refunded = order?.status === "refunded",
    sold = (soldIds.includes(car.id) || !!order) && !failedDeposit && !refunded
  const reserveMet = cur >= r.reserve
  const inp = "h-11 w-full rounded-xl border border-line px-3 tabular-nums"
  return (
    <Page wide>
      <Link
        to="/seller"
        className="text-sm font-semibold text-navy hover:underline"
      >
        {tr("← Dashboard")}
      </Link>
      {r.status === "live" && (
        <button
          onClick={() => fastForward(car.id)}
          className={`${btn.ghost} mb-4`}
        >
          {tr("Demo: end auction now")}
        </button>
      )}
      <Title
        title={tr(`${car.year} ${car.brand} ${car.model}`)}
        sub={car.variant + " · " + car.location}
        right={
          <div className="flex flex-wrap gap-2">
            <button
              disabled={
                saving ||
                photosUploading ||
                (!!car.moderation && (r.genuineBidCount > 0 || !!order))
              }
              onClick={() => {
                if (car.moderation) {
                  nav(`/seller/edit/${car.id}`)
                  return
                }
                setEditing(!editing)
                setAsk(String(car.price))
                setPhotoDraft([...car.photos])
                setBuyNowDraft({
                  enabled: car.buyNowEnabled === true,
                  price: car.buyNowPrice == null ? "" : String(car.buyNowPrice),
                })
                setActionError("")
              }}
              className={btn.ghost}
            >
              <Pencil size={15} />
              {tr(editing ? "Cancel editing" : "Edit listing")}
            </button>
            <button
              disabled={
                saving ||
                photosUploading ||
                (r.genuineBidCount ?? 0) > 0 ||
                !!order
              }
              onClick={() => setConfirm("delete")}
              className={btn.danger}
            >
              <Trash2 size={15} />
              {tr("Delete")}
            </button>
            {tr(
              !car.moderation &&
                !sold &&
                !failedDeposit &&
                !r.ended &&
                !(r.genuineBidCount > 0) && (
                  <button
                    disabled={saving || photosUploading}
                    onClick={() => setConfirm("sold")}
                    className={btn.green}
                  >
                    <Check size={16} />
                    {tr("Mark as sold")}
                  </button>
                ),
            )}
          </div>
        }
      />
      <ListingReviewStatus car={car} />
      {refunded && (
        <Card className="mb-6">
          <p className="font-bold">
            {tr("Full demo refund recorded")} · {rm(order.refund.amount)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to={refundLink(car.id, order.id)} className={btn.ghost}>
              {tr("View refund")}
            </Link>
            <button
              type="button"
              className={btn.primary}
              disabled={saving}
              onClick={() => perform(() => relist(car.id))}
            >
              {tr("Relist car")}
            </button>
          </div>
        </Card>
      )}
      {tr(
        actionError && (
          <p
            role="alert"
            className="mb-5 rounded-xl bg-danger-50 p-4 text-sm text-danger"
          >
            {tr(actionError)}
          </p>
        ),
      )}
      {tr(
        failedDeposit && order && (
          <div className="mb-6">
            <FailedDepositCard order={order} car={car} />
          </div>
        ),
      )}
      {tr(
        sold && (
          <div className="pop mb-6 flex items-center gap-3 rounded-2xl bg-fair p-5 font-bold text-white">
            <CircleCheck />
            {tr(
              order?.status === "pending"
                ? "Reserved — deposit pending"
                : order?.status === "paid" && order.step < 7
                  ? "This car is reserved while the transaction is in progress."
                  : `Sold for ${rm(order?.amount ?? cur)}.`,
            )}
            {tr(" ")}
            {tr(
              order
                ? order.status === "paid"
                  ? `Deposit of ${rm(order.deposit)} received — arrange the balance and ownership transfer directly with the buyer.`
                  : order.status === "expired"
                    ? "The buyer did not pay the deposit in time, so you may relist the car."
                    : `The buyer has 24 hours to pay the ${rm(order.deposit)} deposit.`
                : "Arrange the balance and ownership transfer directly with the buyer.",
            )}
          </div>
        ),
      )}
      {tr(
        editing && (
          <Card className="mb-6">
            <div className="flex flex-wrap items-end gap-3">
              <label className="block flex-1">
                <span className="mb-1.5 block text-sm font-semibold">
                  {tr("Asking price (RM)")}
                </span>
                <input
                  className={inp}
                  disabled={sold}
                  value={ask}
                  onChange={(e) => setAsk(e.target.value)}
                />
              </label>
              <button
                className={btn.primary}
                disabled={saving || photosUploading || !photoDraft.length}
                onClick={() =>
                  perform(async () => {
                    await updateCar(car.id, {
                      ...(!sold ? { price: Number(ask) } : {}),
                      photos: photoDraft,
                      ...(!r.ended && !(r.genuineBidCount > 0)
                        ? {
                            buyNowEnabled: buyNowDraft.enabled,
                            buyNowPrice: buyNowDraft.enabled
                              ? Number(buyNowDraft.price)
                              : null,
                          }
                        : {}),
                    })
                    setEditing(false)
                  }, "Listing and photos updated")
                }
              >
                {tr(saving ? "Saving…" : "Save changes")}
              </button>
            </div>
            <BuyNowSettings
              enabled={buyNowDraft.enabled}
              price={buyNowDraft.price}
              onEnabledChange={(enabled) =>
                setBuyNowDraft((previous) => ({ ...previous, enabled }))
              }
              onPriceChange={(price) =>
                setBuyNowDraft((previous) => ({ ...previous, price }))
              }
              disabled={saving}
              locked={r.ended || r.genuineBidCount > 0}
            />
            <div className="mt-6 border-t border-line pt-5">
              <h2 className="mb-3 text-lg font-bold">{tr("Listing photos")}</h2>
              <PhotoPicker
                photos={photoDraft}
                onChange={setPhotoDraft}
                onBusyChange={setPhotosUploading}
                disabled={saving}
              />
            </div>
          </Card>
        ),
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label={tr("Highest bid")}
          value={rm(cur)}
          sub={tr(r.highBidder)}
          icon={<Gavel size={18} />}
        />
        <Card className="!p-5">
          <p className="text-[13px] font-medium text-slate2">
            {tr("Time remaining")}
          </p>
          <div className="mt-3">
            {tr(
              sold || r.ended ? (
                <span className="text-xl font-extrabold">{tr("Ended")}</span>
              ) : (
                <Countdown endsAt={r.endsAt} big />
              ),
            )}
          </div>
        </Card>
        <Stat
          label={tr("Total bids")}
          value={bidCount(r)}
          icon={<Eye size={18} />}
          sub={tr(
            `${new Set(r.bids.filter((b) => b.kind === "bid").map((b) => b.who)).size} customer bidders`,
          )}
        />
        <Stat
          label={tr("Reserve")}
          value={reserveMet ? "Met" : "Not met"}
          tone={reserveMet ? "fair" : "hot"}
          sub={tr(`Reserve ${rm(r.reserve)}`)}
          icon={<BadgeDollarSign size={18} />}
        />
      </div>
      <MarketPriceComparison
        className="mt-8"
        seller
        vehicle={car}
        prices={[
          {
            id: "ask",
            label: "Your asking price",
            amount: editing ? Number(ask) : car.price,
          },
          ...((editing ? buyNowDraft.enabled : car.buyNowEnabled)
            ? [
                {
                  id: "buyNow",
                  label: "Your Buy Now price",
                  amount: editing ? Number(buyNowDraft.price) : car.buyNowPrice,
                },
              ]
            : []),
          { id: "bid", label: "Current bid / opening price", amount: cur },
        ]}
      />
      <div className="mt-8 grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">{tr("Live bid monitor")}</h2>
            {tr(
              !sold && !r.ended && (
                <span className="flex items-center gap-2 text-xs font-semibold text-fair">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-fair" />
                  {tr("Live")}
                </span>
              ),
            )}
          </div>
          <ul className="mt-3 max-h-[380px] divide-y divide-line overflow-y-auto">
            {tr(
              r.bids.filter((b) => b.kind !== "opening").length === 0 && (
                <li className="py-3 text-sm text-slate2">
                  {tr("No customer bids yet.")}
                </li>
              ),
            )}
            {tr(
              r.bids
                .filter((b) => b.kind !== "opening")
                .reverse()
                .map((b, n) => (
                  <li
                    key={b.id}
                    className={cx(
                      "flex items-center justify-between py-3",
                      n === 0 && "pop",
                    )}
                  >
                    <div>
                      <p className="text-sm font-semibold">
                        {tr(b.kind === "sample" ? "Sample bid history" : b.who)}
                      </p>
                      <p className="text-xs text-slate2">
                        {tr(new Date(b.at).toLocaleTimeString(locale))}
                      </p>
                    </div>
                    <p className="font-bold tabular-nums">{tr(rm(b.amount))}</p>
                  </li>
                )),
            )}
          </ul>
        </Card>
        <div className="space-y-6">
          <Card>
            <h2 className="text-lg font-bold">{tr("Auction settings")}</h2>
            {car.moderation ? (
              <p className="mt-3 text-sm text-slate2">
                {tr(
                  "Changes to listing details require a new review before bidding starts.",
                )}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">
                    {tr("Starting price")}
                  </span>
                  <input
                    disabled
                    className={cx(inp, "bg-canvas text-slate2")}
                    value={rm(car.startBid)}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-semibold">
                    {tr("Reserve price (RM)")}
                  </span>
                  <input
                    className={inp}
                    type="number"
                    disabled={saving || r.ended || r.genuineBidCount > 0}
                    value={reserveDraft ?? r.reserve}
                    onChange={(e) => setReserveDraft(e.target.value)}
                  />
                  <button
                    disabled={
                      saving ||
                      reserveDraft === null ||
                      r.ended ||
                      r.genuineBidCount > 0
                    }
                    className={cx(btn.ghost, btn.sm, "mt-2")}
                    onClick={() =>
                      perform(async () => {
                        await setReserve(car.id, Number(reserveDraft))
                        setReserveDraft(null)
                      }, "Reserve price saved")
                    }
                  >
                    {tr("Save reserve")}
                  </button>
                </label>
                <div>
                  <span className="mb-1.5 block text-sm font-semibold">
                    {tr("Duration")}
                  </span>
                  <div className="flex gap-2">
                    {tr(
                      [1, 24, 72].map((h) => (
                        <button
                          key={h}
                          disabled={saving || r.ended}
                          onClick={() =>
                            perform(
                              () => extend(car.id, h),
                              `Extended by ${
                                h < 24 ? h + " hour" : h / 24 + " day(s)"
                              }`,
                            )
                          }
                          className={cx(btn.ghost, btn.sm)}
                        >
                          +
                          {tr(
                            h < 24
                              ? "1 hour"
                              : h / 24 + " day" + (h > 24 ? "s" : ""),
                          )}
                        </button>
                      )),
                    )}
                  </div>
                </div>
              </div>
            )}
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{tr("Buyer messages")}</h2>
              <Link
                to="/messages"
                className="text-sm font-semibold text-navy hover:underline"
              >
                {tr("Inbox")}
              </Link>
            </div>
            <ul className="mt-3 divide-y divide-line">
              {tr(
                carThreads.length ? (
                  carThreads.map((t) => (
                    <li key={t.id}>
                      <Link
                        to={`/messages/${t.id}`}
                        className="flex items-center gap-3 py-3 hover:text-navy"
                      >
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-navy-50 text-sm font-bold text-navy">
                          {tr(maskName(t.buyer, ME)[0].toUpperCase())}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold">
                            {tr(maskName(t.buyer, ME).replace("You", "Buyer"))}
                          </p>
                          <p className="truncate text-sm text-slate2">
                            {t.msgs.at(-1).text}
                          </p>
                        </div>
                        {tr(
                          t.unread.seller > 0 && (
                            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-hot px-1.5 text-[11px] font-bold text-white">
                              {tr(t.unread.seller)}
                            </span>
                          ),
                        )}
                      </Link>
                    </li>
                  ))
                ) : (
                  <li className="py-3 text-sm text-slate2">
                    {tr(
                      "No buyer messages yet. Buyers can contact you from your listing.",
                    )}
                  </li>
                ),
              )}
            </ul>
          </Card>
          {tr(
            order && !failedDeposit && !refunded && (
              <Card>
                <h2 className="text-lg font-bold">{tr("Transaction")}</h2>
                <p className="mt-1 text-sm text-slate2">
                  {tr("Step ")}
                  {tr(order.step)}
                  {tr(" of 7 ·")}
                  {tr(" ")}
                  {tr(
                    order.status === "pending"
                      ? "Deposit pending"
                      : "Deposit paid",
                  )}
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-navy"
                    style={{ width: `${(order.step / 7) * 100}%` }}
                  />
                </div>
                <Link
                  to={`/transaction/${car.id}`}
                  className={cx(btn.ghost, btn.sm, "mt-4")}
                >
                  {tr("View progress")}
                </Link>
              </Card>
            ),
          )}
          <FeeCard amount={cur} />
        </div>
      </div>
      {tr(
        confirm && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4">
            <div className="pop w-full max-w-md rounded-3xl bg-white p-7">
              <h3 className="text-xl font-extrabold">
                {tr(
                  confirm === "sold" ? "Mark as sold?" : "Delete this listing?",
                )}
              </h3>
              <p className="mt-2 text-slate2">
                {tr(
                  confirm === "sold"
                    ? `This closes bidding at ${rm(cur)}. Listing is free, and a transaction fee of ${rm(txFee(cur))} applies only if the sale completes. Ebidcar does not guarantee that the sale will complete.`
                    : "The auction and its bid history will be removed. This cannot be undone.",
                )}
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  disabled={saving}
                  onClick={() => setConfirm(null)}
                  className={btn.ghost}
                >
                  {tr("Cancel")}
                </button>
                {tr(
                  confirm === "sold" ? (
                    <button
                      className={btn.green}
                      disabled={saving}
                      onClick={() =>
                        perform(async () => {
                          await markSold(car.id)
                          setConfirm(null)
                        })
                      }
                    >
                      {tr("Confirm sale")}
                    </button>
                  ) : (
                    <button
                      className={btn.danger + " !bg-danger !text-white"}
                      disabled={saving}
                      onClick={() =>
                        perform(async () => {
                          await deleteListing(car.id)
                          nav("/seller")
                        })
                      }
                    >
                      {tr("Delete")}
                    </button>
                  ),
                )}
              </div>
              {tr(
                actionError && (
                  <p role="alert" className="mt-3 text-sm text-danger">
                    {tr(actionError)}
                  </p>
                ),
              )}
            </div>
          </div>
        ),
      )}
    </Page>
  )
}
