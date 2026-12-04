import {
  ListingReviewStatus,
  SellerPendingListing,
} from "../../components/ListingReviewStatus.jsx"
import { needsListingReview } from "../../../shared/listingReviews.js"
import { PaginatedList } from "../../components/PaginatedList.jsx"
import { refundLink } from "../../components/InspectionControls.jsx"
import { useI18n } from "../../i18n/LanguageProvider.jsx"
import { Link, useNavigate, useParams } from "react-router"
import { useState } from "react"
import {
  Gavel,
  BadgeDollarSign,
  Check,
  Trash2,
  Pencil,
  CircleCheck,
  Eye,
} from "lucide-react"
import { useApp } from "../../hooks/useApp.js"
import { maskName } from "../../utils/auction.js"
import {
  Card,
  Countdown,
  Page,
  Stat,
  Title,
  btn,
  cx,
} from "../../components/ui.jsx"
import { FeeCard } from "../../components/trust.jsx"
import { rm, txFee } from "../../data/demo.js"
import { PhotoPicker } from "../../components/PhotoPicker.jsx"
import { BuyNowSettings } from "../../components/BuyNowSettings.jsx"
import { bidCount } from "../../../shared/auctions.js"
import { MarketPriceComparison } from "../../components/MarketPriceComparison.jsx"
import { FailedDepositCard } from "./FailedDepositCard.jsx"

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
  const bidHistory = r.bids.filter((bid) => bid.kind !== "opening").reverse()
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
          <PaginatedList
            key={car.id}
            items={bidHistory}
            label={tr("Live bid monitor pages")}
          >
            {(bids) => (
              <ul className="mt-3 divide-y divide-line">
                {bids.length === 0 && (
                  <li className="py-3 text-sm text-slate2">
                    {tr("No customer bids yet.")}
                  </li>
                )}
                {bids.map((bid) => (
                  <li
                    key={bid.id}
                    className={cx(
                      "flex items-center justify-between py-3",
                      bid === bidHistory[0] && "pop",
                    )}
                  >
                    <div>
                      <p className="text-sm font-semibold">
                        {tr(
                          bid.kind === "sample"
                            ? "Sample bid history"
                            : bid.who,
                        )}
                      </p>
                      <p className="text-xs text-slate2">
                        {tr(new Date(bid.at).toLocaleTimeString(locale))}
                      </p>
                    </div>
                    <p className="font-bold tabular-nums">
                      {tr(rm(bid.amount))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </PaginatedList>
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
            <PaginatedList
              key={car.id}
              items={carThreads}
              label={tr("Buyer messages pages")}
            >
              {(threads) => (
                <ul className="mt-3 divide-y divide-line">
                  {tr(
                    threads.length ? (
                      threads.map((t) => (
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
                                {tr(
                                  maskName(t.buyer, ME).replace("You", "Buyer"),
                                )}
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
              )}
            </PaginatedList>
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
