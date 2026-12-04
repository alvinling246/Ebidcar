import { PriceEstimate } from "../components/PriceEstimate.jsx"
import { PaginatedList } from "../components/PaginatedList.jsx"
import { RefundHistory } from "../components/InspectionControls.jsx"
import { isPublishedListing } from "../../shared/listingReviews.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Link, useNavigate } from "react-router"
import {
  Plus,
  X,
  Bell,
  Gavel,
  TrendingUp,
  Timer,
  Trophy,
  Heart,
  CheckCheck,
  User,
  Wallet,
  MessageSquare,
  Ban,
} from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import {
  Card,
  CarCard,
  Page,
  Title,
  VerdictBadge,
  Verified,
  btn,
  cx,
  Countdown,
  Stat,
  DepositTimer,
} from "../components/ui.jsx"
import { getSeller, img, km, rm } from "../data/demo.js"
export function Compare() {
  const { t: tr } = useI18n()

  const { cars, compare, toggleCompare, rooms } = useApp()
  const list = compare
    .map((id) => cars.find((c) => c.id === id))
    .filter(isPublishedListing)
  const rows = [
    [
      "Current bid",
      (c) => (
        <b className="text-lg text-navy">
          {tr(rm(rooms[c.id].bids.at(-1).amount))}
        </b>
      ),
    ],
    ["Asking price", (c) => rm(c.price)],
    ["Price estimate", (c) => <PriceEstimate car={c} compact />],
    ["Estimate source", (c) => <VerdictBadge car={c} />],
    ["Year", (c) => c.year],
    ["Mileage", (c) => km(c.mileage)],
    ["Transmission", (c) => c.transmission],
    ["Fuel", (c) => c.fuel],
    ["Location", (c) => c.location],
    ["Owners", (c) => c.owners],
    [
      "Seller",
      (c) => (
        <Verified ok={getSeller(c).verified} approved={getSeller(c).approved} />
      ),
    ],
    ["Time left", (c) => <Countdown endsAt={rooms[c.id].endsAt} />],
  ]
  const best = list.length
    ? list.reduce((a, b) =>
        rooms[a.id].bids.at(-1).amount < rooms[b.id].bids.at(-1).amount ? a : b,
      )
    : null
  return (
    <Page wide>
      <Title
        title={tr("Compare vehicles")}
        sub={tr(
          "Put up to three cars side by side — price, AI estimate and key specs.",
        )}
        right={
          <Link to="/browse" className={btn.ghost}>
            <Plus size={16} />
            {tr("Add a car")}
          </Link>
        }
      />
      {tr(
        !list.length ? (
          <Card className="py-16 text-center text-slate2">
            {tr("Nothing to compare yet. Use the scale icon on any car.")}
          </Card>
        ) : (
          <div className="overflow-x-auto rounded-3xl border border-line bg-white">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr>
                  <th className="w-44 p-5" />
                  {tr(
                    list.map((c) => (
                      <th key={c.id} className="p-5 align-top font-normal">
                        <div className="relative">
                          <button
                            aria-label={tr("Remove")}
                            onClick={() => toggleCompare(c.id)}
                            className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white shadow"
                          >
                            <X size={15} />
                          </button>
                          <img
                            src={img(c.photos[0], 500, 340)}
                            alt=""
                            className="aspect-[3/2] w-full rounded-2xl object-cover"
                          />
                        </div>
                        <Link
                          to={`/car/${c.id}`}
                          className="mt-3 block text-lg font-bold hover:text-navy"
                        >
                          {tr(c.year)} {c.brand} {c.model}
                        </Link>
                        <p className="text-sm text-slate2">{c.variant}</p>
                        {tr(
                          best?.id === c.id && list.length > 1 && (
                            <span className="mt-2 inline-block rounded-full bg-fair-50 px-2.5 py-1 text-xs font-bold text-fair">
                              {tr("Lowest bid")}
                            </span>
                          ),
                        )}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {tr(
                  rows.map(([l, f]) => (
                    <tr key={l} className="border-t border-line">
                      <td className="p-5 text-sm font-semibold text-slate2">
                        {tr(l)}
                      </td>
                      {tr(
                        list.map((c) => (
                          <td key={c.id} className="p-5 text-[15px]">
                            {tr(f(c))}
                          </td>
                        )),
                      )}
                    </tr>
                  )),
                )}
                <tr className="border-t border-line">
                  <td />
                  {tr(
                    list.map((c) => (
                      <td key={c.id} className="p-5">
                        <Link
                          to={`/auction/${c.id}`}
                          className={cx(btn.primary, btn.sm)}
                        >
                          {tr("Open auction")}
                        </Link>
                      </td>
                    )),
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        ),
      )}
    </Page>
  )
}
export function Favourites() {
  const { t: tr } = useI18n()

  const { cars, favs } = useApp()
  const list = cars.filter((c) => isPublishedListing(c) && favs.includes(c.id))
  return (
    <Page wide>
      <Title
        title={tr("Saved cars")}
        sub={tr(
          "Cars you're watching. We'll alert you when they're about to close.",
        )}
      />
      {tr(
        list.length ? (
          <PaginatedList items={list} label={tr("Saved cars pages")}>
            {(pageItems) => (
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {pageItems.map((c) => (
                  <CarCard key={c.id} car={c} />
                ))}
              </div>
            )}
          </PaginatedList>
        ) : (
          <Card className="py-16 text-center">
            <Heart className="mx-auto text-slate2" />
            <p className="mt-3 text-slate2">{tr("No saved cars yet.")}</p>
            <Link to="/browse" className={cx(btn.primary, "mt-5")}>
              {tr("Browse cars")}
            </Link>
          </Card>
        ),
      )}
    </Page>
  )
}
export function Notifications() {
  const { t: tr } = useI18n()

  const { notifs, markNotificationsRead, role } = useApp()
  const nav = useNavigate()
  const aud = role === "seller" ? "seller" : "buyer"
  const list = notifs.filter(
    (n) => n.audience === aud || n.audience === "account",
  )
  const meta = {
    outbid: ["bg-danger-50 text-danger", Gavel, "Outbid"],
    new_bid: ["bg-navy-50 text-navy", TrendingUp, "New bid"],
    ending: ["bg-hot-50 text-hot", Timer, "Ending soon"],
    result: ["bg-fair-50 text-fair", Trophy, "Result"],
    deposit: ["bg-hot-50 text-hot", Wallet, "Deposit"],
    message: ["bg-navy-50 text-navy", MessageSquare, "Message"],
    account: ["bg-navy-50 text-navy", User, "Account"],
  }
  const ago = (t) => {
    const m = Math.max(1, Math.round((Date.now() - t) / 60000))
    return m < 60
      ? `${m} min ago`
      : m < 1440
        ? `${Math.round(m / 60)} h ago`
        : `${Math.round(m / 1440)} d ago`
  }
  return (
    <Page>
      <Title
        title={tr("Notifications")}
        sub={tr(
          role === "seller"
            ? "Bids and results on your listings."
            : "Outbid alerts, new bids, closing auctions and results.",
        )}
        right={
          <button
            onClick={() => {
              void markNotificationsRead("all", aud).catch(() => {})
            }}
            className={cx(btn.ghost, btn.sm)}
          >
            <CheckCheck size={15} />
            {tr("Mark all read")}
          </button>
        }
      />
      {tr(
        list.length ? (
          <PaginatedList
            key={aud}
            items={list}
            label={tr("Notifications pages")}
          >
            {(pageItems) => (
              <div className="space-y-3">
                {tr(
                  pageItems.map((n) => {
                    const [c, I, l] =
                      meta[n.audience === "account" ? "account" : n.type]
                    return (
                      <button
                        key={n.id}
                        onClick={() => {
                          void markNotificationsRead(n.id).catch(() => {})
                          nav(
                            n.to ??
                              (aud === "seller"
                                ? `/seller/manage/${n.carId}`
                                : `/auction/${n.carId}`),
                          )
                        }}
                        className={cx(
                          "flex w-full items-center gap-4 rounded-2xl border bg-white p-4 text-left hover:border-navy sm:p-5",
                          n.read ? "border-line" : "border-navy/30 shadow-sm",
                          !n.read && n.type === "outbid" && "pop",
                        )}
                      >
                        <span
                          className={cx(
                            "grid h-12 w-12 shrink-0 place-items-center rounded-2xl",
                            c,
                          )}
                        >
                          <I size={22} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={cx(
                              "text-[15px]",
                              !n.read && "font-semibold",
                            )}
                          >
                            {tr(n.text)}
                          </p>
                          {n.audience === "account" && n.detail && (
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate2">
                              {n.detail}
                            </p>
                          )}
                          <p className="mt-0.5 text-xs text-slate2">
                            {tr(l)} · {tr(ago(n.at))}
                          </p>
                        </div>
                        {tr(
                          !n.read && (
                            <span className="h-2.5 w-2.5 rounded-full bg-hot" />
                          ),
                        )}
                      </button>
                    )
                  }),
                )}
              </div>
            )}
          </PaginatedList>
        ) : (
          <Card className="py-16 text-center text-slate2">
            <Bell className="mx-auto mb-3" />
            {tr("You're all caught up.")}
          </Card>
        ),
      )}
    </Page>
  )
}
export function Profile() {
  const { t: tr, locale } = useI18n()

  const {
    role,
    favs,
    mine,
    cars,
    myBids,
    rooms,
    ME,
    orders,
    restricted,
    restrictedUntil,
    warnings,
    clearRestriction,
  } = useApp()
  const orderList = Object.values(orders)
    .filter((o) => o.buyer === ME && o.status !== "refunded")
    .map((o) => ({ o, car: cars.find((c) => c.id === o.carId) }))
    .filter((x) => x.car)
  const allBids = Object.entries(myBids)
    .map(([id, amt]) => ({
      car: cars.find((c) => c.id === id),
      amt,
      room: rooms[id],
    }))
    .filter((b) => b.car)
  const bids = allBids.filter(({ room }) => !room.ended)
  const history = allBids
    .filter(({ room }) => room.ended)
    .map(({ car, amt, room }) => ({
      id: car.id,
      car: `${car.year} ${car.brand} ${car.model} ${car.variant}`,
      amt,
      res:
        orders[car.id]?.buyer === ME && orders[car.id]?.kind === "won"
          ? "Won"
          : "Lost",
      date: new Date(room.endsAt).toLocaleDateString(locale),
    }))
  return (
    <Page>
      <Title title="My bids" />
      <RefundHistory side="buyer" />
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {tr(
          role === "seller" ? (
            <>
              <Stat
                label={tr("Cars sold")}
                value={
                  mine.filter(
                    (id) =>
                      orders[id]?.status === "paid" && orders[id]?.step >= 7,
                  ).length
                }
                icon={<Trophy size={18} />}
                tone="fair"
              />
              <Stat
                label={tr("Seller rating")}
                value="—"
                icon={<User size={18} />}
              />
              <Stat
                label={tr("Response time")}
                value="—"
                icon={<Timer size={18} />}
                tone="hot"
              />
            </>
          ) : (
            <>
              <Stat
                label={tr("Active bids")}
                value={bids.length}
                icon={<Gavel size={18} />}
              />
              <Stat
                label={tr("Auctions won")}
                value={orderList.filter(({ o }) => o.kind === "won").length}
                icon={<Trophy size={18} />}
                tone="fair"
              />
              <Stat
                label={tr("Saved cars")}
                value={favs.length}
                icon={<Heart size={18} />}
                tone="hot"
              />
            </>
          ),
        )}
      </div>
      {tr(
        role !== "seller" && restricted && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-danger bg-danger-50 p-4 text-sm">
            <Ban className="text-danger" size={20} />
            <p className="min-w-[200px] flex-1 font-semibold text-danger">
              {tr("Account warning ")}
              {tr(warnings)}
              {tr(": bidding is paused until")}
              {tr(" ")}
              {tr(
                restrictedUntil
                  ? new Date(restrictedUntil).toLocaleDateString(locale, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "",
              )}
              {tr(" ")}
              {tr("because a winning bid was not paid.")}
            </p>
            <button
              hidden={role !== "admin"}
              onClick={clearRestriction}
              className="text-xs font-semibold text-slate2 hover:text-navy"
            >
              {tr("Demo: lift restriction")}
            </button>
          </div>
        ),
      )}
      {tr(
        role !== "seller" && (
          <>
            {tr(
              orderList.length > 0 && (
                <>
                  <h2 className="mb-4 mt-10 text-xl font-bold">
                    {tr("Purchases & deposits")}
                  </h2>
                  <PaginatedList
                    items={orderList}
                    label={tr("Purchases and deposits pages")}
                  >
                    {(pageItems) => (
                      <div className="space-y-3">
                        {tr(
                          pageItems.map(({ o, car }) => (
                            <Link
                              key={o.carId}
                              to={
                                o.status === "paid"
                                  ? `/transaction/${car.id}`
                                  : `/auction/${car.id}`
                              }
                              className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 hover:border-navy"
                            >
                              <img
                                src={img(car.photos[0], 200, 140)}
                                alt=""
                                className="h-16 w-24 rounded-xl object-cover"
                              />
                              <div className="min-w-[180px] flex-1">
                                <p className="font-bold">
                                  {tr(car.year)} {car.brand} {car.model}
                                </p>
                                <p className="text-sm text-slate2">
                                  {tr(
                                    o.kind === "buynow"
                                      ? "Buy Now reservation"
                                      : "Won auction",
                                  )}
                                  {tr(" ")}
                                  {tr("at ")}
                                  {tr(rm(o.amount))}
                                  {tr(" · Deposit ")}
                                  {tr(rm(o.deposit))}
                                </p>
                              </div>
                              {tr(
                                o.status === "pending" && (
                                  <span className="text-sm font-semibold text-hot">
                                    {tr("Due in ")}
                                    <DepositTimer dueAt={o.dueAt} />
                                  </span>
                                ),
                              )}
                              <span
                                className={cx(
                                  "rounded-full px-3 py-1 text-xs font-bold",
                                  o.status === "paid"
                                    ? "bg-fair-50 text-fair"
                                    : o.status === "pending"
                                      ? "bg-hot-50 text-hot"
                                      : "bg-slate-100 text-slate2",
                                )}
                              >
                                {tr(
                                  o.status === "paid"
                                    ? o.step >= 7
                                      ? "Completed"
                                      : "Deposit paid"
                                    : o.status === "pending"
                                      ? "Pay deposit"
                                      : o.kind === "buynow"
                                        ? "Reservation expired"
                                        : "Bid cancelled",
                                )}
                              </span>
                            </Link>
                          )),
                        )}
                      </div>
                    )}
                  </PaginatedList>
                </>
              ),
            )}
            <h2 className="mb-4 mt-10 text-xl font-bold">
              {tr("Active bids")}
            </h2>
            {tr(
              bids.length ? (
                <PaginatedList items={bids} label={tr("Active bids pages")}>
                  {(pageItems) => (
                    <div className="space-y-3">
                      {tr(
                        pageItems.map(({ car, amt, room }) => (
                          <Link
                            key={car.id}
                            to={`/auction/${car.id}`}
                            className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4 hover:border-navy"
                          >
                            <img
                              src={img(car.photos[0], 200, 140)}
                              alt=""
                              className="h-16 w-24 rounded-xl object-cover"
                            />
                            <div className="flex-1">
                              <p className="font-bold">
                                {tr(car.year)} {car.brand} {car.model}
                              </p>
                              <p className="text-sm text-slate2">
                                {tr("Your bid ")}
                                {tr(rm(amt))}
                                {tr(" · Top ")}
                                {tr(rm(room.bids.at(-1).amount))}
                              </p>
                            </div>
                            <span
                              className={cx(
                                "rounded-full px-3 py-1 text-xs font-bold",
                                room.highBidder === ME
                                  ? "bg-fair-50 text-fair"
                                  : "bg-danger-50 text-danger",
                              )}
                            >
                              {tr(
                                room.highBidder === ME ? "Leading" : "Outbid",
                              )}
                            </span>
                          </Link>
                        )),
                      )}
                    </div>
                  )}
                </PaginatedList>
              ) : (
                <Card className="text-slate2">
                  {tr("You haven't placed any bids in this session.")}
                  {tr(" ")}
                  <Link className="font-semibold text-navy" to="/browse">
                    {tr("Find a car")}
                  </Link>
                </Card>
              ),
            )}
            <h2 className="mb-4 mt-10 text-xl font-bold">
              {tr("Bidding history")}
            </h2>
            <PaginatedList items={history} label={tr("Bidding history pages")}>
              {(pageItems) => (
                <Card className="!p-0 overflow-hidden">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-canvas text-xs uppercase text-slate2">
                      <tr>
                        <th className="p-4">{tr("Car")}</th>
                        <th>{tr("Your bid")}</th>
                        <th>{tr("Result")}</th>
                        <th className="hidden sm:table-cell">{tr("Date")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tr(
                        pageItems.map((h) => (
                          <tr key={h.id} className="border-t border-line">
                            <td className="p-4 font-semibold">{h.car}</td>
                            <td className="tabular-nums">{tr(rm(h.amt))}</td>
                            <td>
                              <span
                                className={cx(
                                  "rounded-full px-2.5 py-1 text-xs font-bold",
                                  h.res === "Won"
                                    ? "bg-fair-50 text-fair"
                                    : "bg-slate-100 text-slate2",
                                )}
                              >
                                {tr(h.res)}
                              </span>
                            </td>
                            <td className="hidden text-slate2 sm:table-cell">
                              {tr(h.date)}
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </Card>
              )}
            </PaginatedList>
          </>
        ),
      )}
    </Page>
  )
}
