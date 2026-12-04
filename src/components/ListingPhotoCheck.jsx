import { useEffect, useRef, useState } from "react"
import { Camera } from "lucide-react"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { checkListingPhotos } from "../services/api.js"
import { btn, cx } from "./primitives.jsx"

const statusLabels = {
  mismatch: "Photo mismatch found",
  possible_mismatch: "Possible photo mismatch",
  no_mismatch_detected: "No obvious mismatch found",
  manual_review: "Admin photo review needed",
}

export function DeclaredPhotoDetails({ brand, model, colour }) {
  const { t } = useI18n()
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2 rounded-xl bg-canvas px-4 py-3 text-sm">
      <div>
        <dt className="text-slate2">{t("Declared make and model")}</dt>
        <dd className="font-semibold">
          {brand} {model}
        </dd>
      </div>
      <div>
        <dt className="text-slate2">{t("Declared colour")}</dt>
        <dd className="font-semibold">{colour || "—"}</dd>
      </div>
    </dl>
  )
}

export function ListingPhotoCheckResult({ check, seller = false }) {
  const { t } = useI18n()
  const status = check?.status ?? "manual_review"
  return (
    <div
      className={cx(
        "space-y-2 rounded-xl border p-4 text-sm",
        status === "mismatch"
          ? "border-danger/30 bg-danger-50"
          : status === "possible_mismatch"
            ? "border-amber-300 bg-amber-50"
            : "border-line bg-canvas",
      )}
    >
      <p className="font-semibold">
        {t(statusLabels[status] ?? statusLabels.manual_review)}
      </p>
      {check?.findings?.length > 0 && (
        <ul className="list-disc space-y-1 pl-5">
          {check.findings.map(({ photoIndex, field, observed, evidence }) => {
            const number = photoIndex + 1
            const finding =
              field === "colour"
                ? evidence === "reference"
                  ? `Photo ${number} matches a reference with ${t(observed.toLowerCase())} body paint.`
                  : `Photo ${number} appears to have ${t(observed.toLowerCase())} body paint.`
                : evidence === "reference"
                  ? `Photo ${number} matches a reference for ${observed}.`
                  : `Photo ${number} appears to show ${observed}.`
            return <li key={`${photoIndex}:${field}`}>{t(finding)}</li>
          })}
        </ul>
      )}
      {seller && (
        <p>
          {t(
            status === "mismatch"
              ? "Correct the listed details or replace the photo before submitting."
              : status === "possible_mismatch"
                ? "Review the flagged photos and correct any differences before submitting."
                : "An admin will compare your photos and vehicle details before approval.",
          )}
        </p>
      )}
    </div>
  )
}

export function SellerPhotoCheck({
  brand,
  model,
  colour,
  photos,
  listingId,
  disabled,
}) {
  const { t } = useI18n()
  const [check, setCheck] = useState(null)
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)
  const activeRequest = useRef(null)

  // The wizard keys this component to the exact details and ordered gallery.
  useEffect(() => () => activeRequest.current?.abort(), [])

  async function runCheck() {
    if (activeRequest.current) return
    const request = new AbortController()
    activeRequest.current = request
    setCheck(null)
    setError("")
    setChecking(true)
    try {
      const result = await checkListingPhotos(
        { brand, model, colour, photos, ...(listingId && { listingId }) },
        { signal: request.signal },
      )
      if (!request.signal.aborted) setCheck(result)
    } catch (failure) {
      if (!request.signal.aborted) setError(failure.message)
    } finally {
      activeRequest.current = null
      if (!request.signal.aborted) setChecking(false)
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        className={cx(btn.ghost, btn.sm)}
        disabled={disabled || checking || !photos.length || !colour?.trim()}
        onClick={runCheck}
      >
        <Camera size={16} aria-hidden="true" />
        {t(checking ? "Checking photo details…" : "Check photo details")}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(error)}
        </p>
      )}
      <div role="status" aria-live="polite" aria-busy={checking}>
        {check && <ListingPhotoCheckResult check={check} seller />}
      </div>
    </div>
  )
}
