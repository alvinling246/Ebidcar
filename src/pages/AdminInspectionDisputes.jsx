import { useEffect, useState } from "react"
import { Card, Page, Title, btn } from "../components/ui.jsx"
import { EvidenceLinks } from "../components/InspectionControls.jsx"
import { PaginatedList } from "../components/PaginatedList.jsx"
import { fmtEnd } from "../components/trust.jsx"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { getInspectionCases, reviewInspectionCase } from "../services/api.js"
import { subscribeToMarketplace } from "../services/realtime.js"
import { rm } from "../data/demo.js"

export default function AdminInspectionDisputes() {
  const { t } = useI18n()
  const [cases, setCases] = useState(null)
  const [error, setError] = useState("")
  const [reviewStates, setReviewStates] = useState({})
  const updateReview = (id, changes) => {
    setReviewStates((previous) => ({
      ...previous,
      [id]: { ...previous[id], ...changes },
    }))
  }
  useEffect(() => {
    let current
    const refresh = async () => {
      current?.abort()
      const controller = new AbortController()
      current = controller
      try {
        const data = await getInspectionCases({
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        })
        if (!controller.signal.aborted) {
          setCases(data.cases)
          setError("")
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message)
      }
    }
    const unsubscribe = subscribeToMarketplace(refresh)
    void refresh()
    const timer = setInterval(refresh, 5000)
    return () => {
      clearInterval(timer)
      current?.abort()
      unsubscribe()
    }
  }, [])
  return (
    <Page wide>
      <Title
        title={t("Inspection disputes")}
        sub={t("Review the buyer’s evidence and record a decision.")}
      />
      {error && (
        <p role="alert" className="mb-4 text-danger">
          {t(error)}
        </p>
      )}
      {!cases && !error && <p role="status">{t("Loading disputes…")}</p>}
      {cases?.length === 0 && <Card>{t("No inspection disputes.")}</Card>}
      {cases?.length > 0 && (
        <PaginatedList items={cases} label={t("Inspection disputes pages")}>
          {(pageCases) => (
            <div className="space-y-4">
              {pageCases.map((entry) => (
                <DisputeCard
                  key={entry.id}
                  entry={entry}
                  reviewState={reviewStates[entry.id]}
                  onReviewChange={(changes) => updateReview(entry.id, changes)}
                  onReviewed={setCases}
                />
              ))}
            </div>
          )}
        </PaginatedList>
      )}
    </Page>
  )
}

function DisputeCard({ entry, reviewState = {}, onReviewChange, onReviewed }) {
  const { t, locale } = useI18n()
  const { reason = "", pending = false, error = "" } = reviewState
  const { dispute } = entry
  const review = async (decision) => {
    onReviewChange({ pending: true, error: "" })
    try {
      const data = await reviewInspectionCase(entry.carId, {
        orderId: entry.id,
        decision,
        reason,
      })
      onReviewed(data.cases)
      onReviewChange({ reason: "" })
    } catch (failure) {
      onReviewChange({ error: failure.message })
    } finally {
      onReviewChange({ pending: false })
    }
  }
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{entry.vehicle}</h2>
        <span className="rounded-full bg-canvas px-3 py-1 text-sm font-semibold">
          {t(
            {
              open: "Pending review",
              upheld: "Upheld",
              dismissed: "Dismissed",
            }[dispute.status],
          )}
        </span>
      </div>
      <p className="text-sm text-slate2">
        {fmtEnd(dispute.openedAt, locale)} · {t("Deposit amount")}{" "}
        {rm(entry.deposit)}
      </p>
      <p className="whitespace-pre-wrap break-words">{dispute.description}</p>
      <EvidenceLinks orderId={entry.id} files={dispute.evidence} />
      {dispute.status === "open" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const decision = event.nativeEvent.submitter?.value
            if (decision) void review(decision)
          }}
          className="space-y-3"
        >
          <label className="block text-sm font-semibold">
            {t("Reason")}
            <textarea
              required
              rows={3}
              maxLength={2000}
              value={reason}
              onChange={(event) =>
                onReviewChange({ reason: event.target.value })
              }
              className="mt-2 w-full rounded-xl border border-line p-3"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {t(error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              value="dismissed"
              disabled={pending || !reason.trim()}
              className={btn.ghost}
            >
              {t("Dismiss and resume transaction")}
            </button>
            <button
              type="submit"
              value="upheld"
              disabled={pending || !reason.trim()}
              className={btn.primary}
            >
              {t("Uphold and record full demo refund")}
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-xl bg-canvas p-4 text-sm">
          <p className="font-semibold">
            {dispute.reviewedBy.name} · {fmtEnd(dispute.resolvedAt, locale)}
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words">
            {dispute.reason}
          </p>
        </div>
      )}
    </Card>
  )
}
