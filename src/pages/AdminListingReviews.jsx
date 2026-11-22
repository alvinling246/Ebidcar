import { useCallback, useEffect, useState } from "react"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { useApp } from "../hooks/useApp.js"
import { getListingReviews, reviewListing } from "../services/api.js"
import { subscribeToMarketplace } from "../services/realtime.js"
import { Card, Page, Title, btn, cx } from "../components/ui.jsx"
import { PriceEstimate } from "../components/PriceEstimate.jsx"
import { img, rm, getSeller } from "../data/demo.js"

export default function AdminListingReviews() {
  const { t } = useI18n()
  const { refreshAccount } = useApp()
  const [data, setData] = useState({ listings: [], history: [] }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(null)
  const refresh = useCallback(async (signal) => {
    try {
      const result = await getListingReviews({ signal })
      if (!signal?.aborted) setData(result)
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
    const unsubscribe = subscribeToMarketplace(sync),
      interval = setInterval(sync, 5000)
    return () => {
      controller.abort()
      unsubscribe()
      clearInterval(interval)
    }
  }, [refresh])
  const review = async (car, decision, reason) => {
    setBusy(car.id)
    setError("")
    try {
      await reviewListing(car.id, {
        expectedRevision: car.moderation.revision,
        decision,
        reason,
      })
      await refreshAccount()
    } catch (failure) {
      setError(failure.message)
    } finally {
      await refresh()
      setBusy(null)
    }
  }
  return (
    <Page wide>
      <Title
        title={t("Listing moderation")}
        sub={t(
          "Review submitted car details, photos and prices before the auction starts.",
        )}
        right={
          <button
            onClick={() => {
              setError("")
              void refresh()
            }}
            className={btn.ghost}
          >
            {t("Refresh")}
          </button>
        }
      />
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-danger-50 p-4 text-danger"
        >
          {t(error)}
        </p>
      )}
      {loading ? (
        <Card>{t("Loading listings...")}</Card>
      ) : (
        <ListingReviewQueue {...data} onReview={review} busy={busy} />
      )}
    </Page>
  )
}
export function ListingReviewQueue({ listings, history, onReview, busy }) {
  const { t, locale } = useI18n()
  const [tab, setTab] = useState("pending")
  const visible = listings.filter(
    (car) => tab === "all" || car.moderation.status === tab,
  )
  return (
    <>
      <div
        className="mb-5 flex flex-wrap gap-2"
        role="group"
        aria-label={t("Review status")}
      >
        {[
          ["pending", "Pending review"],
          ["approved", "Approved"],
          ["rejected", "Rejected"],
          ["all", "All"],
        ].map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            aria-pressed={tab === value}
            className={cx(btn.ghost, tab === value && "!bg-navy !text-white")}
          >
            {t(label)} (
            {value === "all"
              ? listings.length
              : listings.filter((car) => car.moderation.status === value)
                  .length}
            )
          </button>
        ))}
      </div>
      <div className="space-y-5">
        {visible.length ? (
          visible.map((car) => (
            <ListingReviewCard
              key={`${car.id}:${car.moderation.revision}`}
              car={car}
              onReview={onReview}
              busy={busy}
            />
          ))
        ) : (
          <Card className="py-12 text-center text-slate2">
            {t("No listings in this review queue.")}
          </Card>
        )}
      </div>
      <h2 className="mb-4 mt-10 text-xl font-bold">{t("Review history")}</h2>
      <Card>
        {history.length ? (
          <ul className="divide-y divide-line">
            {[...history].reverse().map((row) => (
              <li key={row.id} className="py-4">
                <p className="font-bold">{row.vehicle}</p>
                <p className="mt-1 text-sm">
                  {t(row.decision === "approved" ? "Approved" : "Rejected")} ·{" "}
                  {new Date(row.reviewedAt).toLocaleString(locale)} ·{" "}
                  {row.reviewedBy.name}
                </p>
                <p className="text-xs text-slate2">
                  {t(`Revision ${row.revision}`)}
                  {!listings.some((car) => car.id === row.listingId) &&
                    ` · ${t("Listing deleted")}`}
                </p>
                {row.reason && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                    {row.reason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate2">{t("No listing decisions yet.")}</p>
        )}
      </Card>
    </>
  )
}
function ListingReviewCard({ car, onReview, busy }) {
  const { t, locale } = useI18n()
  const [reason, setReason] = useState("")
  const pending = car.moderation.status === "pending"
  return (
    <Card>
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">
            {car.year} {car.brand} {car.model} {car.variant}
          </h2>
          <p className="mt-1 text-sm text-slate2">
            {getSeller(car).name} ·{" "}
            {new Date(car.moderation.submittedAt).toLocaleString(locale)} ·{" "}
            {t(`Revision ${car.moderation.revision}`)}
          </p>
        </div>
        <span className="h-fit rounded-full bg-navy-50 px-3 py-1 text-sm font-bold text-navy">
          {t(
            pending
              ? "Pending review"
              : car.moderation.status === "approved"
                ? "Approved"
                : "Rejected",
          )}
        </span>
      </div>
      <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
        {car.photos.map((photo, index) => (
          <a
            key={photo}
            href={img(photo, 1600, 1200)}
            target="_blank"
            rel="noreferrer"
            aria-label={t(`View car photo ${index + 1}`)}
          >
            <img
              src={img(photo, 500, 360)}
              alt={t(`View car photo ${index + 1}`)}
              className="h-40 w-56 max-w-none rounded-xl object-cover"
            />
          </a>
        ))}
      </div>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Asking price", rm(car.price)],
          ["Starting bid", rm(car.startBid)],
          ["Reserve", rm(car.reserve)],
          ["Buy Now price", car.buyNowEnabled ? rm(car.buyNowPrice) : t("Off")],
          ["Auction duration (days)", car.endsIn / 86400],
          ["Mileage", `${car.mileage.toLocaleString()} km`],
          ["Transmission", t(car.transmission)],
          ["Fuel", t(car.fuel)],
          ["Engine size", `${car.engineLitres} L`],
          ["State", car.state],
          ["Location", car.location],
          ["Colour", car.colour],
          ["Condition", t(car.condition)],
          ["Accident-free", t(car.accidentFree ? "Yes" : "No")],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate2">{t(label)}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {car.notes && (
        <div className="mt-4">
          <p className="text-sm font-semibold">{t("Seller notes")}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">
            {car.notes}
          </p>
        </div>
      )}
      <p className="mt-4 text-sm text-slate2">
        {t("Seller-declared documents are not verified by listing approval.")}
      </p>
      <ul className="mt-2 flex flex-wrap gap-3 text-sm">
        {[
          ["Vehicle grant", "grant"],
          ["Road tax", "roadTax"],
          ["Insurance", "insurance"],
          ["Service records", "service"],
        ].map(([label, key]) => (
          <li key={key}>
            {t(label)}: {t(car.docs?.[key] ? "Yes" : "No")}
          </li>
        ))}
      </ul>
      <PriceEstimate estimate={car.priceEstimate} className="mt-5" />
      {pending ? (
        <div className="mt-5 border-t border-line pt-4">
          <label
            className="block text-sm font-semibold"
            htmlFor={`reason-${car.id}`}
          >
            {t("Rejection reason (required to reject)")}
          </label>
          <textarea
            id={`reason-${car.id}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={busy !== null}
            maxLength={1000}
            rows={3}
            className="mt-2 w-full rounded-xl border border-line p-3 text-sm"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              disabled={busy !== null}
              className={btn.green}
              onClick={() => {
                void onReview(car, "approved", "")
              }}
            >
              {t(busy === car.id ? "Saving..." : "Approve and start auction")}
            </button>
            <button
              disabled={busy !== null || !reason.trim()}
              className={btn.danger}
              onClick={() => {
                void onReview(car, "rejected", reason)
              }}
            >
              {t("Reject listing")}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate2">
            {t(
              "Approval starts the full selected auction duration. Listing approval does not verify vehicle ownership or condition.",
            )}
          </p>
        </div>
      ) : (
        car.moderation.reason && (
          <p className="mt-4 whitespace-pre-wrap text-sm text-danger">
            {car.moderation.reason}
          </p>
        )
      )}
    </Card>
  )
}
