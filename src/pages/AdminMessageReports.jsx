import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { PaginatedList } from "../components/PaginatedList.jsx"
import { Card, Page, Title, btn } from "../components/ui.jsx"
import { getMessageReports, reviewMessageReport } from "../services/api.js"
import { subscribeToMarketplace } from "../services/realtime.js"

export default function AdminMessageReports() {
  const { t: tr, locale } = useI18n()
  const [reports, setReports] = useState([])
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)
  const refresh = useCallback(async (signal) => {
    try {
      const result = await getMessageReports({ signal })
      if (!signal?.aborted) {
        setReports(result.reports)
        setError("")
      }
    } catch (failure) {
      if (!signal?.aborted) setError(failure.message)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const sync = () => {
      void refresh(controller.signal)
    }
    sync()
    const unsubscribe = subscribeToMarketplace(sync)
    const interval = setInterval(sync, 5000)
    return () => {
      controller.abort()
      unsubscribe()
      clearInterval(interval)
    }
  }, [refresh])
  const review = async (id, status) => {
    setBusy(id)
    try {
      await reviewMessageReport(id, status)
      await refresh()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <Page>
      <Title
        title={tr("Message reports")}
        sub={tr(
          "Review reported messages. Only the reported message is shown.",
        )}
        right={
          <button
            onClick={() => {
              void refresh()
            }}
            className={btn.ghost}
          >
            {tr("Refresh")}
          </button>
        }
      />
      {error && (
        <p role="alert" className="mb-4 text-danger">
          {tr(error)}
        </p>
      )}
      {loading ? (
        <Card>{tr("Loading reports...")}</Card>
      ) : reports.length ? (
        <PaginatedList
          items={[...reports].sort((a, b) => b.at - a.at)}
          label={tr("Message reports pages")}
        >
          {(pageReports) => (
            <div className="space-y-4">
              {pageReports.map((report) => (
                <Card key={report.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">{tr(report.reason)}</p>
                    <span className="rounded-full bg-canvas px-3 py-1 text-sm">
                      {tr(
                        report.status === "open"
                          ? "Open"
                          : report.status === "resolved"
                            ? "Resolved"
                            : "Dismissed",
                      )}
                    </span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-canvas p-3">
                    {report.message}
                  </p>
                  <p className="mt-3 text-sm text-slate2">
                    {new Date(report.at).toLocaleString(locale)}
                  </p>
                  <Link
                    to={`/car/${report.carId}`}
                    className="mt-2 inline-block text-sm font-semibold text-navy"
                  >
                    {tr("View listing")}
                  </Link>
                  {report.status === "open" && (
                    <div className="mt-4 flex gap-2">
                      <button
                        disabled={busy !== null}
                        onClick={() => {
                          void review(report.id, "resolved")
                        }}
                        className={btn.primary}
                      >
                        {tr("Mark resolved")}
                      </button>
                      <button
                        disabled={busy !== null}
                        onClick={() => {
                          void review(report.id, "dismissed")
                        }}
                        className={btn.ghost}
                      >
                        {tr("Dismiss report")}
                      </button>
                    </div>
                  )}
                  {report.reviewedAt && (
                    <p className="mt-2 text-xs text-slate2">
                      {tr("Reviewed")}:{" "}
                      {new Date(report.reviewedAt).toLocaleString(locale)}
                    </p>
                  )}
                </Card>
              ))}
            </div>
          )}
        </PaginatedList>
      ) : (
        <Card className="py-12 text-center text-slate2">
          {tr("No message reports.")}
        </Card>
      )}
    </Page>
  )
}
