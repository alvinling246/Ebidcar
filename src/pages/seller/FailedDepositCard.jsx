import { useI18n } from "../../i18n/LanguageProvider.jsx"
import { AlertTriangle, RotateCcw, Send } from "lucide-react"
import { useApp } from "../../hooks/useApp.js"
import { maskName } from "../../utils/auction.js"
import { btn, cx } from "../../components/ui.jsx"
import { fmtEnd } from "../../components/trust.jsx"
import { rm } from "../../data/demo.js"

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
