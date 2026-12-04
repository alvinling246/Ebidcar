import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Lock, Gavel, X, Check, Info, Receipt } from "lucide-react"
import { cx, Card } from "./primitives.jsx"
import { rm, LISTING_FEE, PREMIUM_FEE, txFee } from "../data/demo.js"
export const fmtEnd = (ts, locale = "en-MY") =>
  new Date(ts).toLocaleString(locale, {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }) + " MYT"
export const fmtTime = (ts, locale = "en-MY") =>
  new Date(ts).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
export function Modal({ children, onClose, wide }) {
  const { t: tr } = useI18n()

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/50 p-4"
      onClick={onClose}
    >
      <div
        className={cx(
          "pop w-full rounded-3xl bg-white p-7 shadow-2xl",
          wide ? "max-w-lg" : "max-w-md",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {tr(
          onClose && (
            <button
              aria-label={tr("Close")}
              onClick={onClose}
              className="float-right grid h-9 w-9 place-items-center rounded-full hover:bg-canvas"
            >
              <X size={18} />
            </button>
          ),
        )}
        {tr(children)}
      </div>
    </div>
  )
}
export function BiddingRules({ endsAt, compact }) {
  const { t: tr, locale } = useI18n()

  const rules = [
    "Placing a bid is a binding commitment. If you hold the highest bid when the auction ends, you are the winning bidder.",
    "The minimum bid increment is RM 100. Bids cannot be withdrawn once confirmed.",
    "The winner must pay a 5% deposit (minimum RM 500) within 24 hours of the auction ending.",
    "If the deposit is not paid in time, the winning bid is cancelled, the seller may relist or offer the car to the next bidder, and your account may receive a warning and a temporary bidding restriction.",
    "The seller\u2019s phone number is never shown publicly. Contact details can only be shared after the deposit is paid and both sides consent.",
  ]
  return (
    <Card className={cx(compact && "!p-5")}>
      <div className="flex items-center gap-2 text-navy">
        <Gavel size={18} />
        <h2 className="text-lg font-bold text-ink">{tr("Auction rules")}</h2>
      </div>
      {tr(
        endsAt && (
          <p className="mt-2 text-sm">
            <span className="text-slate2">{tr("Auction ends ")}</span>
            <b>{tr(fmtEnd(endsAt, locale))}</b>
          </p>
        ),
      )}
      <ul className="mt-3 space-y-2.5">
        {tr(
          rules.map((r) => (
            <li
              key={r}
              className="flex gap-2.5 text-sm leading-relaxed text-slate2"
            >
              <Check size={15} className="mt-1 shrink-0 text-fair" />
              {tr(r)}
            </li>
          )),
        )}
      </ul>
      <p className="mt-3 text-xs text-slate2">
        {tr(
          "Ebidcar is a marketplace and does not guarantee that any sale will complete.",
        )}
      </p>
    </Card>
  )
}
export function PrivacyNote({ className }) {
  const { t: tr } = useI18n()

  return (
    <p
      className={cx(
        "flex gap-2.5 rounded-xl bg-navy-50 px-4 py-3 text-[13px] leading-relaxed text-navy",
        className,
      )}
    >
      <Lock size={15} className="mt-0.5 shrink-0" />
      {tr(
        "Seller phone numbers stay private. Use Contact Seller to chat on Ebidcar; contact details can be shared after the deposit is paid, with both sides’ consent.",
      )}
    </p>
  )
}
export function FeeCard({ amount, premium }) {
  const { t: tr } = useI18n()

  const rows = [
    [
      "Basic listing",
      rm(LISTING_FEE) === "RM 0" ? "Free" : rm(LISTING_FEE),
      "Photos, AI estimate and live auction",
    ],
    [
      "Premium promotion (optional)",
      rm(PREMIUM_FEE),
      "Featured placement for 7 days",
    ],
    [
      "Transaction fee",
      amount ? rm(txFee(amount)) : "0.5% (RM 50 – RM 250)",
      "Charged to the seller only when a sale is completed",
    ],
  ]
  return (
    <Card>
      <div className="flex items-center gap-2 text-navy">
        <Receipt size={18} />
        <h2 className="text-lg font-bold text-ink">{tr("Platform fees")}</h2>
      </div>
      <dl className="mt-3 divide-y divide-line text-sm">
        {tr(
          rows.map(([k, v, d]) => (
            <div
              key={k}
              className="flex items-start justify-between gap-4 py-3"
            >
              <div>
                <dt className="font-semibold">{tr(k)}</dt>
                <dd className="text-xs text-slate2">{tr(d)}</dd>
              </div>
              <dd
                className={cx(
                  "font-bold tabular-nums",
                  k.startsWith("Premium") && !premium && "text-slate2",
                )}
              >
                {tr(v)}
              </dd>
            </div>
          )),
        )}
      </dl>
      <p className="mt-2 flex gap-2 text-xs text-slate2">
        <Info size={14} className="mt-0.5 shrink-0" />
        {tr(
          "Fees are shown before you confirm. Ebidcar does not guarantee that a listing will sell.",
        )}
      </p>
    </Card>
  )
}
