import { Link, useNavigate } from "react-router"
import { useState } from "react"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { useApp } from "../hooks/useApp.js"
import { Card, Page, Title, btn, cx } from "./ui.jsx"
import { PriceEstimate } from "./PriceEstimate.jsx"
import { PaginatedList } from "./PaginatedList.jsx"
import { img, rm } from "../data/demo.js"

export function ListingReviewStatus({ car }) {
  const { t, locale } = useI18n()
  const review = car.moderation
  if (!review) return null
  return (
    <Card className="mb-6">
      <p
        className={cx(
          "font-bold",
          review.status === "rejected"
            ? "text-danger"
            : review.status === "approved"
              ? "text-fair"
              : "text-hot",
        )}
      >
        {t(
          review.status === "pending"
            ? "Pending review"
            : review.status === "approved"
              ? "Listing approved"
              : "Listing rejected",
        )}
      </p>
      {review.status === "pending" && (
        <p className="mt-2 text-sm text-slate2">
          {t(
            "Your listing is private while the admin reviews it. Bidding and Buy Now start after approval.",
          )}
        </p>
      )}
      {review.status === "rejected" && (
        <>
          <p className="mt-2 text-sm font-semibold">{t("Rejection reason")}</p>
          <p className="whitespace-pre-wrap break-words text-sm">
            {review.reason}
          </p>
          <p className="mt-2 text-sm text-slate2">
            {t("Correct the details and resubmit your listing for review.")}
          </p>
        </>
      )}
      {review.history?.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-navy">
            {t("Review history")}
          </summary>
          <PaginatedList
            key={car.id}
            items={review.history.slice().reverse()}
            label={t("Review history pages")}
          >
            {(pageEntries) => (
              <ul className="mt-3 space-y-3">
                {pageEntries.map((entry) => (
                  <li
                    key={entry.id}
                    className="border-t border-line pt-3 text-sm"
                  >
                    <p className="font-semibold">
                      {t(
                        entry.decision === "approved" ? "Approved" : "Rejected",
                      )}{" "}
                      · {new Date(entry.reviewedAt).toLocaleString(locale)}
                    </p>
                    <p className="text-xs text-slate2">
                      {t("Revision {0}").replace("{0}", entry.revision)} ·{" "}
                      {entry.reviewedBy.name}
                    </p>
                    {entry.reason && (
                      <p className="mt-1 whitespace-pre-wrap break-words">
                        {entry.reason}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </PaginatedList>
        </details>
      )}
    </Card>
  )
}
export function SellerPendingListing({ car }) {
  const { t } = useI18n()
  const { deleteListing, flash } = useApp()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("")
  return (
    <Page>
      <Link
        to="/seller"
        className="mb-4 inline-block text-sm font-semibold text-navy"
      >
        {t("Back to dashboard")}
      </Link>
      <Title
        title={`${car.year} ${car.brand} ${car.model}`}
        sub={car.variant}
        right={
          <Link to={`/seller/edit/${car.id}`} className={btn.primary}>
            {t("Revise and resubmit")}
          </Link>
        }
      />
      <ListingReviewStatus car={car} />
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          {car.photos.map((photo, index) => (
            <img
              key={photo}
              src={img(photo, 760, 520)}
              alt={t(`View car photo ${index + 1}`)}
              className="aspect-[3/2] w-full rounded-xl object-cover"
            />
          ))}
        </div>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          {[
            ["Asking price", rm(car.price)],
            ["Starting bid", rm(car.startBid)],
            ["Reserve", rm(car.reserve)],
            ["Auction duration (days)", car.endsIn / 86400],
            ["Mileage", `${car.mileage.toLocaleString()} km`],
            ["Location", car.location],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-slate2">{t(label)}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {car.notes && (
          <p className="mt-5 whitespace-pre-wrap break-words text-sm">
            {car.notes}
          </p>
        )}
        <PriceEstimate estimate={car.priceEstimate} className="mt-5" />
      </Card>
      {error && (
        <p role="alert" className="mt-4 text-danger">
          {t(error)}
        </p>
      )}
      <button
        className={`${btn.danger} mt-5`}
        disabled={busy}
        onClick={async () => {
          if (!window.confirm(t("Delete this listing?"))) return
          setBusy(true)
          try {
            await deleteListing(car.id)
            flash("Listing deleted")
            navigate("/seller")
          } catch (failure) {
            setError(failure.message)
          } finally {
            setBusy(false)
          }
        }}
      >
        {t("Delete listing")}
      </button>
    </Page>
  )
}
