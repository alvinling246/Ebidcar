import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { CheckCircle, Clock, Store } from "lucide-react"
import { useApp } from "../hooks/useApp.js"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { canSell } from "../../shared/accounts.js"
import {
  getSellerApplication,
  getSellerApplications,
  submitSellerApplication,
  reviewSellerApplication,
} from "../services/api.js"
import { subscribeToMarketplace } from "../services/realtime.js"
import { PaginatedList } from "../components/PaginatedList.jsx"
import { btn, cx, Card } from "../components/primitives.jsx"

function useApplications(read, userId) {
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const version = useRef(0)
  const reload = useCallback(
    async (signal) => {
      const current = ++version.current
      try {
        const result = await read({ signal })
        if (current === version.current && !signal?.aborted) {
          setData(result)
          setError("")
        }
      } catch (failure) {
        if (current === version.current && !signal?.aborted)
          setError(failure.message)
      } finally {
        if (current === version.current && !signal?.aborted) setLoading(false)
      }
    },
    [read, userId],
  )
  useEffect(() => {
    const controller = new AbortController()
    const sync = () => void reload(controller.signal)
    sync()
    const interval = setInterval(sync, 5000)
    const unsubscribe = subscribeToMarketplace(sync)
    return () => {
      controller.abort()
      ++version.current
      clearInterval(interval)
      unsubscribe()
    }
  }, [reload])
  return { data, error, loading, reload }
}

const inputClass =
  "mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-3 font-normal"
const statusLabel = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
}

export function ApplicationStatus({ application }) {
  const { t, locale } = useI18n()
  if (!application) return null
  return (
    <div className="mb-6 rounded-2xl border border-line bg-white p-5">
      <p
        className={cx(
          "font-bold",
          application.status === "approved"
            ? "text-fair"
            : application.status === "rejected"
              ? "text-danger"
              : "text-hot",
        )}
      >
        {t(statusLabel[application.status])}
      </p>
      <p className="mt-1 text-sm text-slate2">
        {t("Submitted")}:{" "}
        {new Date(application.submittedAt).toLocaleString(locale)}
      </p>
      {application.reviewedAt && (
        <p className="mt-1 text-sm text-slate2">
          {t("Reviewed")}:{" "}
          {new Date(application.reviewedAt).toLocaleString(locale)}
        </p>
      )}
      {application.status === "pending" && (
        <p className="mt-3 text-sm">
          {t(
            "Your application is awaiting admin review. You can keep buying and bidding while you wait.",
          )}
        </p>
      )}
      {application.status === "rejected" && (
        <>
          <p className="mt-3 text-sm font-semibold">
            {t("Reason for rejection")}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm">
            {application.reason}
          </p>
          <p className="mt-3 text-sm text-slate2">
            {t("Update your details below and submit a new application.")}
          </p>
        </>
      )}
    </div>
  )
}

export function SellerApplicationForm({ user, application, onSubmit, busy }) {
  const { t } = useI18n()
  return (
    <form
      key={application?.id ?? "new"}
      onSubmit={onSubmit}
      className="space-y-5 rounded-2xl border border-line bg-white p-6"
      aria-busy={busy}
    >
      <fieldset disabled={busy} className="space-y-5">
        <legend className="mb-3 text-xl font-bold">
          {t("Seller profile details")}
        </legend>
        <label className="block text-sm font-semibold">
          {t("Seller display name")}
          <input
            name="name"
            required
            maxLength={100}
            defaultValue={application?.name ?? user.name}
            className={inputClass}
          />
        </label>
        <label className="block text-sm font-semibold">
          {t("Seller type")}
          <select
            name="type"
            defaultValue={application?.type ?? "individual"}
            className={inputClass}
          >
            <option value="individual">{t("Individual owner")}</option>
            <option value="dealer">{t("Car dealer")}</option>
          </select>
        </label>
        <label className="block text-sm font-semibold">
          {t("City and state")}
          <input
            name="city"
            required
            maxLength={150}
            autoComplete="address-level2"
            defaultValue={application?.city ?? ""}
            className={inputClass}
          />
        </label>
        <label className="block text-sm font-semibold">
          {t("Contact phone (+60)")}
          <input
            name="phone"
            type="tel"
            required
            maxLength={30}
            autoComplete="tel"
            placeholder="+60 12 345 6789"
            defaultValue={application?.phone ?? ""}
            className={inputClass}
          />
        </label>
        <p className="text-xs text-slate2">
          {t("Your contact number is visible only to you and the review team.")}
        </p>
        <label className="block text-sm font-semibold">
          {t("Tell us about your selling plans")}
          <textarea
            name="description"
            required
            maxLength={1500}
            rows={4}
            defaultValue={application?.description ?? ""}
            className={inputClass}
          />
          <span className="mt-1 block text-xs font-normal text-slate2">
            {t(
              "Describe the car you own or your dealership. Do not include identity card numbers or banking details.",
            )}
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="confirmed" required className="mt-1" />
          <span>
            {t(
              "I confirm that these details are accurate and that I am authorised to sell the vehicles I list.",
            )}
          </span>
        </label>
        <button disabled={busy} className={btn.primary}>
          {t(
            busy
              ? "Submitting…"
              : application?.status === "rejected"
                ? "Resubmit application"
                : "Submit application",
          )}
        </button>
      </fieldset>
    </form>
  )
}

export default function SellerApplication() {
  const { user, refreshAccount } = useApp()
  const { t } = useI18n()
  const { data, loading, error, reload } = useApplications(
    getSellerApplication,
    user.id,
  )
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const application = data?.application
  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setSubmitError("")
    try {
      await submitSellerApplication({
        ...Object.fromEntries(fields),
        confirmed: fields.get("confirmed") === "on",
      })
      await reload()
      await refreshAccount()
    } catch (failure) {
      setSubmitError(failure.message)
      await reload()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-8">
      <Link to="/account" className="text-sm font-semibold text-navy">
        {t("Account settings")}
      </Link>
      <div className="mb-7 mt-4 flex items-start gap-4">
        <Store className="mt-1 text-navy" size={28} />
        <div>
          <h1 className="text-3xl font-extrabold">{t("Become a seller")}</h1>
          <p className="mt-2 text-slate2">
            {t(
              "Submit your seller profile for admin approval. Your existing account will keep its buying access.",
            )}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="mb-4 text-danger">
          {t(error)}{" "}
          <button onClick={() => reload()} className="font-semibold underline">
            {t("Try again")}
          </button>
        </p>
      )}
      {submitError && (
        <p role="alert" className="mb-4 text-danger">
          {t(submitError)}
        </p>
      )}
      {loading ? (
        <p role="status">{t("Loading application…")}</p>
      ) : canSell(user) ? (
        <Card>
          <CheckCircle className="text-fair" />
          <h2 className="mt-3 text-xl font-bold">
            {t("Your seller access is active")}
          </h2>
          <p className="mt-2 text-slate2">
            {t(
              "You can list cars in the seller workspace and continue buying with this account.",
            )}
          </p>
          <Link to="/seller" className={`${btn.primary} mt-5`}>
            {t("Open seller dashboard")}
          </Link>
        </Card>
      ) : data ? (
        <>
          <ApplicationStatus application={application} />
          {application?.status === "pending" ? (
            <Card>
              <Clock className="text-hot" />
              <p className="mt-3 font-semibold">{application.name}</p>
              <p className="mt-1 text-sm text-slate2">
                {application.city} · {application.phone}
              </p>
              <Link to="/browse" className={`${btn.ghost} mt-4`}>
                {t("Continue browsing")}
              </Link>
            </Card>
          ) : (
            <SellerApplicationForm
              user={user}
              application={application}
              busy={busy}
              onSubmit={submit}
            />
          )}
        </>
      ) : null}
      <p className="mt-5 text-xs text-slate2">
        {t(
          "Seller approval covers profile access. Vehicle checks and phone verification are separate.",
        )}
      </p>
    </div>
  )
}

export function SellerApplicationQueue({
  applications,
  onReview,
  busyId,
  status,
}) {
  const { t, locale } = useI18n()
  const [rejectId, setRejectId] = useState(null)
  const [rejectReason, setRejectReason] = useState("")
  return (
    <PaginatedList
      key={status}
      items={applications}
      label={t("Seller applications pages")}
    >
      {(pageApplications) => (
        <div className="space-y-5">
          {!pageApplications.length && (
            <Card className="py-10 text-center text-slate2">
              {t("No applications in this view.")}
            </Card>
          )}
          {pageApplications.map((row) => (
            <article
              key={row.id}
              className="rounded-2xl border border-line bg-white p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">{row.name}</h2>
                  <p className="mt-1 text-sm text-slate2">
                    {row.applicant.name} · {row.applicant.email}
                  </p>
                </div>
                <span className="rounded-full bg-canvas px-3 py-1 text-sm font-semibold">
                  {t(statusLabel[row.status])}
                </span>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                {[
                  [
                    "Seller type",
                    t(
                      row.type === "dealer" ? "Car dealer" : "Individual owner",
                    ),
                  ],
                  ["City and state", row.city],
                  ["Contact phone (+60)", row.phone],
                  [
                    "Submitted",
                    new Date(row.submittedAt).toLocaleString(locale),
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-slate2">{t(label)}</dt>
                    <dd className="mt-0.5 font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 whitespace-pre-wrap rounded-xl bg-canvas p-4 text-sm">
                {row.description}
              </p>
              {row.status === "pending" ? (
                <div className="mt-5">
                  <div className="flex flex-wrap gap-3">
                    <button
                      disabled={!!busyId}
                      onClick={() => onReview(row.id, "approved")}
                      className={btn.green}
                    >
                      {t(
                        busyId === row.id
                          ? "Please wait…"
                          : "Approve seller profile",
                      )}
                    </button>
                    <button
                      disabled={!!busyId}
                      onClick={() => {
                        setRejectId(rejectId === row.id ? null : row.id)
                        setRejectReason("")
                      }}
                      className={btn.ghost}
                    >
                      {t("Reject application")}
                    </button>
                  </div>
                  {rejectId === row.id && (
                    <form
                      className="mt-4"
                      onSubmit={(event) => {
                        event.preventDefault()
                        onReview(row.id, "rejected", rejectReason)
                      }}
                    >
                      <label className="block text-sm font-semibold">
                        {t("Reason for rejection")}
                        <textarea
                          name="reason"
                          required
                          maxLength={1000}
                          rows={3}
                          value={rejectReason}
                          onChange={(event) =>
                            setRejectReason(event.target.value)
                          }
                          className={inputClass}
                        />
                      </label>
                      <button
                        disabled={!!busyId}
                        className={`${btn.primary} mt-3`}
                      >
                        {t("Confirm rejection")}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="mt-4 text-sm text-slate2">
                  <p>
                    {t("Reviewed")}:{" "}
                    {new Date(row.reviewedAt).toLocaleString(locale)} ·{" "}
                    {row.reviewedBy?.name}
                  </p>
                  {row.reason && (
                    <p className="mt-2 whitespace-pre-wrap text-danger">
                      {row.reason}
                    </p>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </PaginatedList>
  )
}

export function AdminSellerApplications() {
  const { user } = useApp()
  const { t } = useI18n()
  const { data, loading, error, reload } = useApplications(
    getSellerApplications,
    user.id,
  )
  const [status, setStatus] = useState("pending")
  const [busyId, setBusyId] = useState(null)
  const [reviewError, setReviewError] = useState("")
  const [notice, setNotice] = useState("")
  const review = async (id, decision, reason = "") => {
    if (busyId) return
    setBusyId(id)
    setReviewError("")
    setNotice("")
    try {
      await reviewSellerApplication(id, { decision, reason })
      setNotice(
        decision === "approved"
          ? "Seller profile approved."
          : "Application rejected.",
      )
    } catch (failure) {
      setReviewError(failure.message)
    } finally {
      await reload()
      setBusyId(null)
    }
  }
  const applications = data?.applications ?? []
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <h1 className="text-3xl font-extrabold">{t("Seller applications")}</h1>
      <p className="mt-2 text-slate2">
        {t(
          "Review submitted profile details before granting access to sell cars.",
        )}
      </p>
      <p className="mt-2 text-xs text-slate2">
        {t(
          "Seller approval covers profile access. Vehicle checks and phone verification are separate.",
        )}
      </p>
      <div className="my-6 flex flex-wrap gap-2">
        {[
          ["pending", "Pending review"],
          ["approved", "Approved"],
          ["rejected", "Rejected"],
          ["all", "All"],
        ].map(([value, label]) => (
          <button
            key={value}
            onClick={() => setStatus(value)}
            className={cx(status === value ? btn.primary : btn.ghost, btn.sm)}
          >
            {t(label)} (
            {
              applications.filter(
                (row) => value === "all" || row.status === value,
              ).length
            }
            )
          </button>
        ))}
      </div>
      {(error || reviewError) && (
        <p role="alert" className="mb-4 text-danger">
          {t(reviewError || error)}{" "}
          <button className="underline" onClick={() => reload()}>
            {t("Try again")}
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className="mb-4 text-fair">
          {t(notice)}
        </p>
      )}
      {loading ? (
        <p role="status">{t("Loading application…")}</p>
      ) : (
        <SellerApplicationQueue
          applications={applications.filter(
            (row) => status === "all" || row.status === status,
          )}
          onReview={review}
          busyId={busyId}
          status={status}
        />
      )}
    </div>
  )
}
