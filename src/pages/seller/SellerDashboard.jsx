import { useListingDraft } from "../../hooks/useListingDraft.js"
import { needsListingReview } from "../../../shared/listingReviews.js"
import { PaginatedList } from "../../components/PaginatedList.jsx"
import { RefundHistory } from "../../components/InspectionControls.jsx"
import { useI18n } from "../../i18n/LanguageProvider.jsx"
import { Link } from "react-router"
import {
  Plus,
  Gavel,
  Car as CarIcon,
  BadgeDollarSign,
  CircleCheck,
  Users,
  MessageSquare,
  Wallet,
  ShieldCheck,
  Receipt,
  Clock,
} from "lucide-react"
import { useApp } from "../../hooks/useApp.js"
import { maskName } from "../../utils/auction.js"
import {
  Card,
  Countdown,
  DepositTimer,
  Page,
  Stat,
  Title,
  btn,
  cx,
} from "../../components/ui.jsx"
import { FeeCard } from "../../components/trust.jsx"
import { img, rm, txFee } from "../../data/demo.js"
import { FailedDepositCard } from "./FailedDepositCard.jsx"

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

function SellerAttentionItem({ order, car, unread }) {
  const { t: tr } = useI18n()
  if (!order) {
    return (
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
    )
  }
  if (order.status === "expired")
    return <FailedDepositCard order={order} car={car} />
  if (order.status === "pending") {
    return (
      <Link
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
            {tr(rm(order.amount))}
            {tr(" · deposit ")}
            {tr(rm(order.deposit))}
            {tr(" from")}
            {tr(" ")}
            {tr(maskName(order.buyer, "you").replace("You", "the buyer"))}
            {tr(
              order.techAppeal
                ? " (deadline extended after a reported payment problem)"
                : "",
            )}
          </p>
        </div>
        <span className="rounded-full bg-hot-50 px-3 py-1.5 text-sm font-bold text-hot">
          <DepositTimer dueAt={order.dueAt} />
          {tr(" left")}
        </span>
      </Link>
    )
  }
  return (
    <Link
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
          {tr(rm(order.deposit))}
          {tr(
            " received. Coordinate the viewing and next steps with the buyer.",
          )}
        </p>
      </div>
      <span className="text-sm font-semibold text-navy">
        {tr("Open transaction →")}
      </span>
    </Link>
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
  const transactions = myOrders.filter(({ o }) =>
    ["pending", "paid"].includes(o.status),
  )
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
  const attention = [
    ...failed,
    ...awaiting,
    ...confirmed.filter(({ o }) => o.step === 4),
    ...(unread ? [{ unread }] : []),
  ]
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
          attention.length > 0 && (
            <span className="rounded-full bg-hot px-2.5 py-0.5 text-xs font-bold text-white">
              {tr(attention.length)}
            </span>
          ),
        )}
      </h2>
      {tr(
        attention.length === 0 ? (
          <Card className="py-10 text-center text-slate2">
            <CircleCheck className="mx-auto mb-2 text-fair" />
            {tr(
              "You are all caught up. New deposits, messages and failed payments will appear here.",
            )}
          </Card>
        ) : (
          <PaginatedList items={attention} label={tr("Seller attention pages")}>
            {(items) => (
              <div className="space-y-3">
                {items.map(({ o, car, unread }) => (
                  <SellerAttentionItem
                    key={car ? `order:${car.id}` : "inbox"}
                    order={o}
                    car={car}
                    unread={unread}
                  />
                ))}
              </div>
            )}
          </PaginatedList>
        ),
      )}

      <h2 className="mb-4 mt-10 text-xl font-bold">{tr("My listings")}</h2>
      <PaginatedList items={list} label={tr("Seller listings pages")}>
        {(listings) => (
          <div className="space-y-3">
            {tr(
              listings.map((c) => {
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
        )}
      </PaginatedList>

      <h2 className="mb-4 mt-10 text-xl font-bold">
        {tr("Transaction progress")}
      </h2>
      {tr(
        transactions.length > 0 ? (
          <PaginatedList
            items={transactions}
            label={tr("Transaction progress pages")}
          >
            {(pageTransactions) => (
              <Card className="!p-0 overflow-hidden">
                <div className="divide-y divide-line">
                  {tr(
                    pageTransactions.map(({ o, car }) => (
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
                            {tr(
                              maskName(o.buyer, "you").replace("You", "Buyer"),
                            )}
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
            )}
          </PaginatedList>
        ) : (
          <Card className="py-10 text-center text-slate2">
            {tr(
              "No active transactions. Once an auction ends, progress is tracked here.",
            )}
          </Card>
        ),
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <h2 className="mb-4 text-xl font-bold">
            {tr("Completed sales & fees")}
          </h2>
          <PaginatedList items={completed} label={tr("Completed sales pages")}>
            {(sales) => (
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
                    {sales.map((c) => (
                      <tr key={c.id} className="border-t border-line">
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
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-line bg-canvas font-bold">
                      <td className="p-4">{tr("Total")}</td>
                      <td className="tabular-nums">
                        {tr(rm(completed.reduce((n, c) => n + c.amount, 0)))}
                      </td>
                      <td className="tabular-nums text-hot">{tr(rm(fees))}</td>
                      <td className="hidden sm:table-cell" />
                    </tr>
                  </tfoot>
                </table>
              </Card>
            )}
          </PaginatedList>
        </div>
        <div>
          <h2 className="mb-4 text-xl font-bold">{tr("Fee structure")}</h2>
          <FeeCard />
        </div>
      </div>
    </Page>
  )
}
