import { getSeller } from "../data/demo.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Link, useParams, useNavigate, useSearchParams } from "react-router"
import {
  Check,
  Lock,
  ShieldCheck,
  Phone,
  MessageSquare,
  Clock,
  X,
  FileCheck2,
  Handshake,
  Flag,
  Wallet,
  Gavel,
  Receipt,
} from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { maskName } from "../utils/auction.js"
import { Card, DepositTimer, Page, Title, btn, cx } from "../components/ui.jsx"
import { fmtEnd } from "../components/trust.jsx"
import { InspectionAppointment } from "../components/InspectionAppointment.jsx"
import {
  InspectionControls,
  RefundSummary,
} from "../components/InspectionControls.jsx"
import { img, rm, sellers, txFee } from "../data/demo.js"
const STEPS = [
  [
    "Auction completed",
    "Bidding closed and the winning bid was recorded.",
    Gavel,
  ],
  [
    "Deposit payment pending",
    "The winning buyer pays the 5% deposit within 24 hours.",
    Wallet,
  ],
  [
    "Deposit paid",
    "The deposit is confirmed and the car is reserved.",
    ShieldCheck,
  ],
  [
    "Buyer and seller coordinating next steps",
    "Agree a time and place. Share contact details only if you both consent.",
    Handshake,
  ],
  [
    "Vehicle inspection and documentation",
    "The buyer inspects the car and both sides check the grant, road tax and insurance.",
    FileCheck2,
  ],
  [
    "Final payment and ownership transfer",
    "The balance and JPJ transfer are completed directly between buyer and seller.",
    Receipt,
  ],
  ["Transaction completed", "Both sides confirmed the handover.", Flag],
]
const DEMO_PHONE = { seller: "+60 12-345 6789", buyer: "+60 11-2345 6789" }
export default function Transaction() {
  const { t: tr, locale } = useI18n()

  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const {
    orders,
    cars,
    refunds = [],
    listingsLoading,
    mine: managedIds,
    ME,
    setConsent,
    advance,
    openThread,
    threads,
  } = useApp()
  const car = cars.find((c) => c.id === id)
  const order = id ? orders[id] : undefined
  const as = managedIds?.includes(id) ? "seller" : "buyer"
  const refundId = params.get("refund")
  const refund = refunds.find(
    (record) => record.carId === id && record.id === (refundId ?? order?.id),
  )
  if (refund || refundId)
    return (
      <Page>
        <Link
          to={refund?.seller === ME ? "/seller" : "/profile"}
          className="mb-4 inline-block text-sm font-semibold text-navy"
        >
          {tr(refund?.seller === ME ? "Back to dashboard" : "My bids")}
        </Link>
        {refund ? (
          <RefundSummary refund={refund} />
        ) : (
          <Card>
            {tr(
              listingsLoading
                ? "Loading transaction…"
                : "Refund record unavailable.",
            )}
          </Card>
        )}
      </Page>
    )
  if (!car || !order)
    return (
      <Page>
        <Card className="py-16 text-center text-slate2">
          <Clock className="mx-auto mb-3" />
          {tr(
            "No transaction for this car yet. It appears once an auction ends or a car is bought.",
          )}
          <br />
          <Link
            to={as === "seller" ? "/seller" : "/browse"}
            className={cx(btn.primary, "mt-5")}
          >
            {tr(as === "seller" ? "Back to dashboard" : "Browse cars")}
          </Link>
        </Card>
      </Page>
    )
  if (as === "buyer" && order.buyer !== ME)
    return (
      <Page>
        <Card className="py-16 text-center text-slate2">
          <Lock className="mx-auto mb-3" />
          {tr("This transaction belongs to another buyer.")}
          <br />
          <Link to="/browse" className={cx(btn.primary, "mt-5")}>
            {tr("Browse cars")}
          </Link>
        </Card>
      </Page>
    )
  const name = `${car.year} ${car.brand} ${car.model}`
  const steps =
    order.kind === "buynow"
      ? [
          [
            "Buy Now reservation created",
            "The car is reserved and further bidding is closed.",
            Gavel,
          ],
          [
            "Deposit payment pending",
            "Pay the deposit within 24 hours to secure the reservation.",
            Wallet,
          ],
          ...STEPS.slice(2),
        ]
      : STEPS
  const cur = order.step
  const failed = order.status === "expired"
  const done = cur >= 7
  const unlocked =
    order.status === "paid" && order.buyerConsent && order.sellerConsent
  const mine = as === "seller" ? order.sellerConsent : order.buyerConsent
  const theirs = as === "seller" ? order.buyerConsent : order.sellerConsent
  const otherName =
    as === "seller"
      ? maskName(order.buyer, ME).replace("You", "the buyer")
      : getSeller(car).name
  const stateOf = (i) =>
    failed
      ? i === 1
        ? "done"
        : i === 2
          ? "failed"
          : "todo"
      : done
        ? "done"
        : i < cur
          ? "done"
          : i === cur
            ? "current"
            : "todo"
  const tid = `${car.id}:${order.buyer}`
  const chatTo =
    as === "buyer"
      ? `/messages/${car.id}:${ME}`
      : threads[tid]
        ? `/messages/${tid}`
        : "/messages"
  const fee = txFee(order.amount)
  return (
    <Page wide>
      <Link
        to={as === "seller" ? "/seller" : "/profile"}
        className="text-sm font-semibold text-navy hover:underline"
      >
        ← {tr(as === "seller" ? "Dashboard" : "My bids")}
      </Link>
      <div className="mt-3">
        <Title
          title={tr("Transaction progress")}
          sub={tr(`${name} · ${rm(order.amount)}`)}
          right={
            <span
              className={cx(
                "rounded-full px-3.5 py-1.5 text-sm font-bold",
                done
                  ? "bg-fair-50 text-fair"
                  : failed
                    ? "bg-danger-50 text-danger"
                    : "bg-hot-50 text-hot",
              )}
            >
              {tr(
                done
                  ? "Completed"
                  : failed
                    ? "Deposit not paid"
                    : `Step ${cur} of 7`,
              )}
            </span>
          }
        />
      </div>

      <InspectionAppointment
        key={`appointment:${order.id}`}
        order={order}
        as={as}
      />
      <InspectionControls key={order.id} order={order} as={as} />
      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <Card className="!p-6 sm:!p-8">
          <ol>
            {tr(
              steps.map(([title, desc, I], n) => {
                const i = n + 1,
                  st = stateOf(i)
                return (
                  <li
                    key={title}
                    className="relative flex gap-4 pb-8 last:pb-0"
                  >
                    {tr(
                      i < 7 && (
                        <span
                          className={cx(
                            "absolute left-[19px] top-10 h-[calc(100%-2.5rem)] w-0.5",
                            st === "done" ? "bg-fair" : "bg-line",
                          )}
                        />
                      ),
                    )}
                    <span
                      className={cx(
                        "z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 text-sm font-bold",
                        st === "done" && "border-fair bg-fair text-white",
                        st === "current" &&
                          "border-navy bg-navy text-white ring-4 ring-navy-50",
                        st === "failed" && "border-danger bg-danger text-white",
                        st === "todo" && "border-line bg-white text-slate2",
                      )}
                    >
                      {tr(
                        st === "done" ? (
                          <Check size={18} />
                        ) : st === "failed" ? (
                          <X size={18} />
                        ) : (
                          <I size={17} />
                        ),
                      )}
                    </span>
                    <div className="min-w-0 flex-1 pt-1.5">
                      <p
                        className={cx(
                          "font-bold",
                          st === "todo" && "text-slate2",
                        )}
                      >
                        {tr(i)}. {tr(title)}
                      </p>
                      <p className="mt-0.5 text-sm text-slate2">{tr(desc)}</p>
                      {tr(
                        i === 1 && st === "done" && (
                          <p className="mt-1 text-xs font-semibold text-fair">
                            {tr(
                              order.kind === "buynow"
                                ? "Buy Now price"
                                : "Winning bid",
                            )}
                            {tr(" ")}
                            {tr(rm(order.amount))} ·{" "}
                            {tr(fmtEnd(order.createdAt, locale))}
                          </p>
                        ),
                      )}
                      {tr(
                        i === 2 && st === "current" && (
                          <div className="pop mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-hot-50 p-4">
                            <span className="text-sm text-slate2">
                              {tr("Deposit ")}
                              {tr(rm(order.deposit))}
                              {tr(" due in")}
                            </span>
                            <b className="text-xl text-hot">
                              <DepositTimer dueAt={order.dueAt} />
                            </b>
                            {tr(
                              as === "buyer" ? (
                                <Link
                                  to={`/auction/${car.id}`}
                                  className={cx(btn.primary, btn.sm, "ml-auto")}
                                >
                                  {tr("Pay Deposit")}
                                </Link>
                              ) : (
                                <span className="ml-auto text-xs font-semibold text-slate2">
                                  {tr("Waiting for the buyer")}
                                </span>
                              ),
                            )}
                          </div>
                        ),
                      )}
                      {tr(
                        i === 2 && st === "failed" && (
                          <p className="mt-2 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger">
                            {tr("The deposit was not paid by ")}
                            {tr(fmtEnd(order.dueAt, locale))}
                            {tr(", so the reservation expired.")}
                            {tr(
                              as === "seller" && (
                                <>
                                  {tr(" ")}
                                  <Link
                                    to={`/seller/manage/${car.id}`}
                                    className="font-bold underline"
                                  >
                                    {tr("Relist or offer to the next bidder")}
                                  </Link>
                                </>
                              ),
                            )}
                          </p>
                        ),
                      )}
                      {tr(
                        i === 3 && st === "done" && order.paidAt && (
                          <p className="mt-1 text-xs font-semibold text-fair">
                            {tr(rm(order.deposit))}
                            {tr(" via")}
                            {tr(" ")}
                            {tr(order.method ?? "FPX online banking")} ·
                            {tr(" ")}
                            {tr(fmtEnd(order.paidAt, locale))}
                          </p>
                        ),
                      )}
                      {tr(
                        i === 4 && st === "current" && (
                          <div className="pop mt-3 space-y-3 rounded-2xl bg-canvas p-4">
                            <p className="text-sm">
                              {tr(
                                "Keep chatting on Ebidcar to agree a viewing time and place.",
                              )}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Link
                                to={chatTo}
                                onClick={async (event) => {
                                  if (as !== "buyer") return
                                  event.preventDefault()
                                  try {
                                    navigate(
                                      `/messages/${await openThread(car.id)}`,
                                    )
                                  } catch {
                                    /* Account error is shown by the provider. */
                                  }
                                }}
                                className={cx(btn.ghost, btn.sm)}
                              >
                                <MessageSquare size={14} />
                                {tr("Open chat")}
                              </Link>
                              <button
                                disabled={
                                  as !== "seller" ||
                                  Boolean(order.refundStatus) ||
                                  order.dispute?.status === "open"
                                }
                                onClick={() => advance(car.id)}
                                className={cx(btn.primary, btn.sm)}
                              >
                                {tr("Move to inspection")}
                              </button>
                            </div>
                          </div>
                        ),
                      )}
                      {tr(
                        i === 5 && st === "current" && (
                          <div className="pop mt-3 space-y-3 rounded-2xl bg-canvas p-4">
                            <ul className="space-y-1.5 text-sm">
                              {tr(
                                [
                                  "Buyer inspects the car in person (independent workshop recommended)",
                                  "Check the vehicle grant matches the seller and chassis number",
                                  "Confirm road tax, insurance and service records",
                                  "Agree the final price for the remaining balance",
                                ].map((t) => (
                                  <li key={t} className="flex gap-2">
                                    <Check
                                      size={15}
                                      className="mt-0.5 shrink-0 text-fair"
                                    />
                                    {tr(t)}
                                  </li>
                                )),
                              )}
                            </ul>
                            {order.sample && (
                              <button
                                disabled={as !== "seller"}
                                onClick={() => advance(car.id)}
                                className={cx(btn.primary, btn.sm)}
                              >
                                {tr("Inspection and documents completed")}
                              </button>
                            )}
                          </div>
                        ),
                      )}
                      {tr(
                        i === 6 && st === "current" && as === "seller" && (
                          <div className="pop mt-3 space-y-3 rounded-2xl bg-canvas p-4">
                            <p className="text-sm">
                              {tr("Balance due to the seller:")}
                              {tr(" ")}
                              <b className="text-navy">
                                {tr(rm(order.amount - order.deposit))}
                              </b>
                              {tr(
                                ". Pay it and complete the JPJ ownership transfer directly with each other, outside Ebidcar.",
                              )}
                            </p>
                            {order.sample && (
                              <button
                                onClick={() => advance(car.id)}
                                className={cx(btn.green, btn.sm)}
                              >
                                {tr("Confirm payment and transfer completed")}
                              </button>
                            )}
                          </div>
                        ),
                      )}
                      {tr(
                        i === 7 && done && (
                          <div className="pop mt-3 rounded-2xl bg-fair-50 p-4 text-sm text-fair">
                            <b>{tr("Transaction completed.")}</b>
                            {tr(" ")}
                            {tr(
                              as === "seller"
                                ? `A transaction fee of ${rm(fee)} applies to this completed sale.`
                                : "Thank you for buying on Ebidcar.",
                            )}
                          </div>
                        ),
                      )}
                    </div>
                  </li>
                )
              }),
            )}
          </ol>
        </Card>

        <div className="space-y-6 lg:sticky lg:top-24 lg:h-fit">
          <Card className="!p-0 overflow-hidden">
            <img
              src={img(car.photos[0], 700, 360)}
              alt=""
              className="aspect-[2/1] w-full object-cover"
            />
            <div className="p-5">
              <p className="font-bold">{tr(name)}</p>
              <p className="text-sm text-slate2">
                {car.variant} · {car.location}
              </p>
              <dl className="mt-4 divide-y divide-line text-sm">
                {tr(
                  [
                    [
                      order.kind === "buynow" ? "Buy Now price" : "Winning bid",
                      rm(order.amount),
                    ],
                    ["Deposit (5%)", rm(order.deposit)],
                    ["Balance", rm(order.amount - order.deposit)],
                    ...(as === "seller"
                      ? [["Transaction fee (seller)", rm(fee)]]
                      : []),
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between py-2.5">
                      <dt className="text-slate2">{tr(k)}</dt>
                      <dd className="font-bold tabular-nums">{tr(v)}</dd>
                    </div>
                  )),
                )}
              </dl>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2">
              <Phone size={18} className="text-navy" />
              <h2 className="text-lg font-bold">{tr("Contact details")}</h2>
            </div>
            {tr(
              unlocked ? (
                <div className="pop mt-3 space-y-3">
                  <p className="text-xs text-slate2">
                    {tr(
                      "These are sample contact numbers. Phone verification is not connected yet.",
                    )}
                  </p>
                  <p className="flex gap-2 rounded-xl bg-fair-50 px-3.5 py-2.5 text-sm text-fair">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                    {tr(
                      "Both sides agreed. Details are visible only to the two of you.",
                    )}
                  </p>
                  <div className="rounded-xl border border-line p-3.5 text-sm">
                    <p className="text-xs font-semibold uppercase text-slate2">
                      {tr(as === "seller" ? "Buyer" : getSeller(car).name)}
                    </p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums">
                      {tr(
                        as === "seller" ? DEMO_PHONE.buyer : DEMO_PHONE.seller,
                      )}
                    </p>
                  </div>
                </div>
              ) : order.status !== "paid" ? (
                <p className="mt-3 flex gap-2 text-sm text-slate2">
                  <Lock size={16} className="mt-0.5 shrink-0" />
                  {tr(
                    "Phone numbers stay private. Sharing becomes available after the deposit is paid.",
                  )}
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  <p className="flex gap-2 text-sm text-slate2">
                    <Lock size={16} className="mt-0.5 shrink-0" />
                    {tr(
                      "Numbers are hidden. They are revealed only when both of you agree.",
                    )}
                  </p>
                  <button
                    onClick={() => setConsent(car.id, as, !mine)}
                    role="switch"
                    aria-checked={mine}
                    className={cx(
                      "flex w-full items-center justify-between gap-3 rounded-xl border-2 p-3.5 text-left",
                      mine ? "border-fair bg-fair-50" : "border-line",
                    )}
                  >
                    <span className="text-sm font-semibold">
                      {tr("I agree to share my phone number with ")}
                      {tr(otherName)}
                    </span>
                    <span
                      className={cx(
                        "inline-flex h-6 w-11 shrink-0 items-center rounded-full px-0.5",
                        mine
                          ? "justify-end bg-fair"
                          : "justify-start bg-slate-300",
                      )}
                    >
                      <span className="h-5 w-5 rounded-full bg-white" />
                    </span>
                  </button>
                  <p className="flex items-center gap-2 text-sm">
                    <span
                      className={cx(
                        "h-2 w-2 rounded-full",
                        theirs ? "bg-fair" : "animate-pulse bg-hot",
                      )}
                    />
                    {tr(
                      theirs
                        ? `${otherName} has agreed`
                        : `Waiting for ${otherName} to agree`,
                    )}
                  </p>
                  <p className="text-xs text-slate2">
                    {tr(
                      "You can withdraw consent at any time before details are revealed.",
                    )}
                  </p>
                </div>
              ),
            )}
          </Card>
        </div>
      </div>
    </Page>
  )
}
