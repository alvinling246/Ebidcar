import { useI18n } from "../i18n/LanguageProvider.jsx"
import { useState } from "react"
import {
  Lock,
  ShieldCheck,
  Gavel,
  X,
  Smartphone,
  Check,
  Info,
  Receipt,
} from "lucide-react"
import { btn, cx, Card } from "./primitives.jsx"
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
// Phone verification for sellers: number entry, one-time code, privacy-by-default confirmation.
export function VerifyPhone({ phone: initial, onDone, onSkip }) {
  const { t: tr } = useI18n()

  const [phone, setPhone] = useState(initial)
  const [step, setStep] = useState("phone")
  const [code, setCode] = useState("")
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const inp =
    "h-12 w-full rounded-xl border border-line bg-white px-4 text-[15px] placeholder:text-slate-400"
  const wait = (f) => {
    setBusy(true)
    setTimeout(() => {
      setBusy(false)
      f()
    }, 900)
  }
  return (
    <div>
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-navy-50 text-navy">
        {tr(
          step === "done" ? (
            <ShieldCheck size={22} />
          ) : (
            <Smartphone size={22} />
          ),
        )}
      </span>
      {tr(
        step === "phone" && (
          <>
            <h2 className="mt-4 text-xl font-extrabold">
              {tr("Verify your phone number")}
            </h2>
            <p className="mt-1 text-sm text-slate2">
              {tr(
                "We send a one-time code to confirm you are a real seller. Verified sellers get a badge on every listing.",
              )}
            </p>
            <input
              className={cx(inp, "mt-5")}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              placeholder="+60 12-345 6789"
              aria-label={tr("Mobile number")}
            />
            <PrivacyNote className="mt-4" />
            <button
              disabled={busy || phone.replace(/\D/g, "").length < 9}
              onClick={() => wait(() => setStep("code"))}
              className={cx(btn.primary, "mt-5 w-full")}
            >
              {tr(busy ? "Sending code…" : "Send verification code")}
            </button>
          </>
        ),
      )}
      {tr(
        step === "code" && (
          <>
            <h2 className="mt-4 text-xl font-extrabold">
              {tr("Enter the 6-digit code")}
            </h2>
            <p className="mt-1 text-sm text-slate2">
              {tr("Sent to ")}
              {tr(phone)}
              {tr(". Prototype demo code:")}
              {tr(" ")}
              <b className="text-navy">482913</b>
            </p>
            <input
              className={cx(
                inp,
                "mt-5 text-center text-2xl font-bold tracking-[.5em]",
                err && "!border-danger",
              )}
              value={code}
              maxLength={6}
              inputMode="numeric"
              aria-label={tr("Verification code")}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ""))
                setErr("")
              }}
              placeholder="······"
            />
            {tr(
              err && (
                <p className="mt-2 text-sm font-semibold text-danger">
                  {tr(err)}
                </p>
              ),
            )}
            <button
              disabled={busy || code.length < 6}
              onClick={() =>
                wait(() =>
                  code === "482913"
                    ? setStep("done")
                    : setErr("That code is not correct. Please try again."),
                )
              }
              className={cx(btn.primary, "mt-5 w-full")}
            >
              {tr(busy ? "Checking…" : "Verify")}
            </button>
            <button
              onClick={() => {
                setStep("phone")
                setCode("")
              }}
              className="mt-3 w-full text-sm font-semibold text-slate2 hover:text-navy"
            >
              {tr("Use a different number")}
            </button>
          </>
        ),
      )}
      {tr(
        step === "done" && (
          <>
            <h2 className="mt-4 text-xl font-extrabold">
              {tr("You are verified")}
            </h2>
            <p className="mt-1 text-sm text-slate2">
              {tr("The Verified seller badge now appears on your listings.")}
            </p>
            <div className="mt-5 flex items-center justify-between rounded-2xl border border-line p-4">
              <div>
                <p className="text-sm font-semibold">
                  {tr("Keep my phone number private")}
                </p>
                <p className="text-xs text-slate2">
                  {tr(
                    "Default. Shared only after a deposit is paid, with your consent.",
                  )}
                </p>
              </div>
              <span
                className="inline-flex h-7 w-12 items-center justify-end rounded-full bg-fair px-1"
                aria-label={tr("Private, on")}
              >
                <span className="h-5 w-5 rounded-full bg-white" />
              </span>
            </div>
            <button onClick={onDone} className={cx(btn.primary, "mt-5 w-full")}>
              {tr("Continue")}
            </button>
          </>
        ),
      )}
      {tr(
        onSkip && step !== "done" && (
          <button
            onClick={onSkip}
            className="mt-3 w-full text-sm font-semibold text-slate2 hover:text-navy"
          >
            {tr("Verify later")}
          </button>
        ),
      )}
    </div>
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
