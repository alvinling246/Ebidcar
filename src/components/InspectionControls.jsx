import { useState } from "react"
import { Link } from "react-router"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Card, btn } from "./primitives.jsx"
import { PaginatedList } from "./PaginatedList.jsx"
import { Modal, fmtEnd } from "./trust.jsx"
import { inspectionEvidenceUrl } from "../services/api.js"
import { rm } from "../data/demo.js"

export const inspectionTerms =
  "The 72-hour inspection window starts after the demo deposit is paid. Before accepting the car, you can cancel for a full demo refund. If there is no decision by the deadline, the reservation closes with a full demo refund. An open inspection dispute pauses the deadline."

export const refundLink = (carId, orderId) =>
  `/transaction/${carId}?refund=${orderId}`

export function EvidenceLinks({ orderId, files }) {
  const { t } = useI18n()
  if (!files?.length) return null
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((file, i) => (
        <li key={file.id}>
          <a
            className={`${btn.ghost} ${btn.sm}`}
            href={inspectionEvidenceUrl(orderId, file.id)}
          >
            {t(`Download evidence ${i + 1}`)} ({file.type.toUpperCase()})
          </a>
        </li>
      ))}
    </ul>
  )
}

export function RefundHistory({ side }) {
  const { t, locale } = useI18n()
  const { refunds = [], ME } = useApp()
  const list = refunds.filter((refund) =>
    side === "seller" ? refund.seller === ME : refund.seller !== ME,
  )
  if (!list.length) return null
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-xl font-bold">{t("Demo refund history")}</h2>
      <Card>
        <PaginatedList
          key={side}
          items={list}
          label={t("Refund history pages")}
        >
          {(pageRefunds) => (
            <ul className="divide-y divide-line">
              {pageRefunds.map((refund) => (
                <li key={refund.id}>
                  <Link
                    to={refundLink(refund.carId, refund.id)}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-navy"
                  >
                    <span>
                      <span className="block font-bold">{refund.vehicle}</span>
                      <span className="text-sm text-slate2">
                        {fmtEnd(refund.at, locale)}
                      </span>
                    </span>
                    <b className="text-fair">{rm(refund.amount)}</b>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </PaginatedList>
      </Card>
    </section>
  )
}

export function RefundSummary({ refund }) {
  const { t, locale } = useI18n()
  const reason = {
    buyer_cancelled: "The buyer cancelled during the inspection window.",
    inspection_timeout: "The inspection window ended without a decision.",
    inspection_problem: "An admin upheld the inspection dispute.",
    payment_after_deadline:
      "The sandbox payment arrived after the reservation expired.",
  }[refund.reason]
  return (
    <Card className="space-y-3">
      <h2 className="text-xl font-bold">
        {t(
          refund.provider === "stripe-sandbox"
            ? "Stripe Sandbox refund confirmed"
            : "Full demo refund recorded",
        )}
      </h2>
      <p>
        {refund.vehicle} · <b>{rm(refund.amount)}</b>
      </p>
      <p>{t(reason)}</p>
      <p className="text-sm text-slate2">
        {fmtEnd(refund.at, locale)}
        {refund.reason !== "payment_after_deadline" && (
          <> · {t("The seller can relist the car.")}</>
        )}
      </p>
    </Card>
  )
}

export function InspectionControls({ order, as }) {
  const { t, locale } = useI18n()
  const { inspect, reportInspection, now } = useApp()
  const [selection, setSelection] = useState(null)
  const [description, setDescription] = useState("")
  const [files, setFiles] = useState([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const { inspection, dispute, handover } = order
  const paused = dispute?.status === "open"
  const canCancel =
    inspection &&
    inspection.acceptedAt == null &&
    now < inspection.deadlineAt &&
    order.step < 6
  const confirmed = handover?.[as === "buyer" ? "buyerAt" : "sellerAt"] != null
  const submit = async (event) => {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      if (selection === "report")
        await reportInspection(order.carId, order.id, description, files)
      else await inspect(order.carId, order.id, selection)
      setSelection(null)
      setDescription("")
      setFiles([])
    } catch (failure) {
      setError(failure.message)
    } finally {
      setPending(false)
    }
  }
  if (order.status !== "paid" || order.sample || order.step >= 7) return null
  if (order.refundStatus)
    return (
      <Card className="mb-6" role="status">
        {t(
          order.refundStatus === "failed"
            ? "The Stripe Sandbox refund needs review."
            : "Waiting for Stripe Sandbox to confirm the refund.",
        )}
      </Card>
    )
  return (
    <Card className="mb-6 space-y-3">
      <h2 className="text-lg font-bold">
        {t(
          paused
            ? "Inspection dispute under review"
            : order.step < 6
              ? "Inspection decision"
              : "Handover confirmation",
        )}
      </h2>
      {dispute && (
        <div className="space-y-2 rounded-xl bg-canvas p-4 text-sm">
          <p>
            {t(
              paused
                ? "Handover and the inspection deadline are paused while an admin reviews this dispute."
                : "The admin dismissed the inspection dispute. The transaction can continue.",
            )}
          </p>
          {dispute.reason && (
            <p className="whitespace-pre-wrap break-words">{dispute.reason}</p>
          )}
          <EvidenceLinks orderId={order.id} files={dispute.evidence} />
        </div>
      )}
      {!paused && order.step < 6 && (
        <>
          {inspection && (
            <p className="text-sm text-slate2">
              {t("Inspection decision due")}{" "}
              <b>{fmtEnd(inspection.deadlineAt, locale)}</b>
            </p>
          )}
          <p className="text-sm text-slate2">
            {t(
              as === "buyer"
                ? "Choose how to proceed after inspecting the car."
                : "Waiting for the buyer’s inspection decision.",
            )}
          </p>
        </>
      )}
      {!paused && order.step === 6 && (
        <>
          <p className="text-sm text-slate2">
            {t(
              "Confirm after the car is handed over, the balance is paid, and ownership is transferred.",
            )}
          </p>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ["Buyer", handover?.buyerAt],
              ["Seller", handover?.sellerAt],
            ].map(([label, date]) => (
              <div key={label} className="rounded-xl bg-canvas p-3">
                <dt className="font-semibold">{t(label)}</dt>
                <dd>
                  {date == null
                    ? t("Awaiting confirmation")
                    : fmtEnd(date, locale)}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {!paused && (
        <div className="flex flex-wrap gap-2">
          {as === "buyer" && order.step < 6 && (
            <button
              className={btn.primary}
              onClick={() => {
                setError("")
                setSelection("continue")
              }}
            >
              {t("Accept inspection and continue")}
            </button>
          )}
          {as === "buyer" && canCancel && (
            <button
              className={btn.ghost}
              onClick={() => {
                setError("")
                setSelection("cancel")
              }}
            >
              {t("Cancel after inspection")}
            </button>
          )}
          {order.step === 6 && !confirmed && (
            <button
              className={btn.primary}
              onClick={() => {
                setError("")
                setSelection("confirm")
              }}
            >
              {t("Confirm handover")}
            </button>
          )}
          {as === "buyer" && !dispute && (
            <button
              className={btn.ghost}
              onClick={() => {
                setError("")
                setSelection("report")
              }}
            >
              {t("Report an inspection problem")}
            </button>
          )}
        </div>
      )}
      {selection && (
        <Modal onClose={pending ? undefined : () => setSelection(null)}>
          <form className="space-y-4" onSubmit={submit}>
            <h3 className="text-lg font-bold">
              {t(
                {
                  cancel: "Cancel after inspection",
                  continue: "Accept inspection and continue",
                  confirm: "Confirm handover",
                  report: "Report an inspection problem",
                }[selection],
              )}
            </h3>
            {selection === "report" ? (
              <>
                <p className="text-sm text-slate2">
                  {t(
                    "Describe the undisclosed problem. Your explanation and evidence are visible to you and the admin.",
                  )}
                </p>
                <label className="block text-sm font-semibold">
                  {t("Inspection problem")}
                  <textarea
                    required
                    rows={4}
                    maxLength={2000}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    className="mt-2 w-full rounded-xl border border-line p-3"
                  />
                </label>
                <label className="block text-sm font-semibold">
                  {t("Inspection evidence")}
                  <input
                    type="file"
                    required
                    multiple
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(event) =>
                      setFiles(Array.from(event.target.files))
                    }
                    className="mt-2 block max-w-full text-sm"
                  />
                </label>
                <p className="text-xs text-slate2">
                  {t("Attach up to 3 photos or PDF reports, 5 MB each.")}
                </p>
              </>
            ) : (
              <p className="text-sm text-slate2">
                {t(
                  {
                    cancel:
                      "Cancellation records a full demo refund and releases the car. This ends the reservation.",
                    continue:
                      "Accepting the inspection closes the change-of-mind refund window and opens handover confirmation.",
                    confirm:
                      "Both parties must confirm before the transaction is complete.",
                  }[selection],
                )}
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-danger">
                {t(error)}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={pending}
                className={btn.ghost}
                onClick={() => setSelection(null)}
              >
                {t("Back")}
              </button>
              <button
                type="submit"
                disabled={
                  pending ||
                  (selection === "report" &&
                    (files.length < 1 || files.length > 3))
                }
                className={btn.primary}
              >
                {t(
                  pending
                    ? "Saving…"
                    : selection === "report"
                      ? "Submit inspection report"
                      : "Confirm",
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  )
}
