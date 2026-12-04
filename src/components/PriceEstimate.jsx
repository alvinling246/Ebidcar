import { Sparkles } from "lucide-react"
import { useI18n } from "../i18n/LanguageProvider.jsx"
import { Card, cx } from "./primitives.jsx"
import {
  estimateLabel,
  getPriceEstimate,
  normalizePriceEstimate,
  SYNTHETIC_ESTIMATE_SOURCE,
} from "../../shared/priceEstimates.js"

const money = (value) => `RM ${value.toLocaleString("en-MY")}`

export function PriceEstimate({ car, estimate, compact = false, className }) {
  const { t, locale } = useI18n()
  const result =
    estimate === undefined
      ? getPriceEstimate(car)
      : normalizePriceEstimate(estimate)
  const label = estimateLabel(result)
  const range = result.kind === "range"
  const point = result.kind === "point"
  const synthetic = result.source === SYNTHETIC_ESTIMATE_SOURCE
  const value = point
    ? money(result.estimatedPrice)
    : range
      ? `${money(result.low)} – ${money(result.high).slice(3)}`
      : null
  const date =
    typeof result.datasetLastUpdated === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(result.datasetLastUpdated)
      ? new Date(`${result.datasetLastUpdated}T00:00:00Z`)
      : null
  const content = (
    <>
      <div
        className={cx(
          "flex items-center gap-2 font-semibold",
          compact ? "text-xs text-slate2" : "text-navy",
        )}
      >
        {!compact && <Sparkles size={18} />}
        {compact ? <span>{t(label)}</span> : <h2>{t(label)}</h2>}
      </div>
      {value && (
        <p
          className={cx(
            "mt-2 font-extrabold tabular-nums",
            compact ? "text-base" : "text-3xl",
          )}
        >
          {value}
        </p>
      )}
      {point ? (
        <>
          <p
            className={cx("mt-2 text-slate2", compact ? "text-xs" : "text-sm")}
          >
            {t(
              synthetic
                ? "Trained on simulated asking prices for demonstration."
                : "Historical asking-price estimate, not a current valuation.",
            )}
          </p>
          {!compact && (
            <>
              <dl className="mt-4 space-y-1 text-xs text-slate2">
                {result.model && (
                  <div className="flex flex-wrap gap-1">
                    <dt>{t("Pricing model")}:</dt>
                    <dd className="font-semibold">
                      {result.model === "catboost" ? "CatBoost" : result.model}
                    </dd>
                  </div>
                )}
                {date && !Number.isNaN(date.getTime()) && (
                  <div className="flex flex-wrap gap-1">
                    <dt>
                      {t(
                        synthetic
                          ? "Assumptions dated"
                          : "Dataset last updated",
                      )}
                      :
                    </dt>
                    <dd>
                      {date.toLocaleDateString(locale, {
                        timeZone: "UTC",
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </dd>
                  </div>
                )}
              </dl>
              <p className="mt-3 text-xs text-slate2">
                {t(
                  synthetic
                    ? "Performance on real Malaysian listings has not been verified."
                    : "Collection dates are unknown. Not validated on current listings or completed sales.",
                )}
              </p>
              <p className="mt-2 text-xs text-slate2">
                {t(
                  "No prediction interval or auction starting-bid recommendation is supplied.",
                )}
              </p>
            </>
          )}
        </>
      ) : range ? (
        <p className={cx("mt-2 text-slate2", compact ? "text-xs" : "text-sm")}>
          {t(
            result.source === "legacy"
              ? "Saved sample or legacy range. This is not a trained-model prediction."
              : result.source === "baseline"
                ? "Illustrative formula output, not a trained-model prediction."
                : "Range from the configured price service; not independently validated by Ebidcar.",
          )}
        </p>
      ) : (
        <>
          <p
            className={cx("mt-2 text-slate2", compact ? "text-xs" : "text-sm")}
          >
            {t(
              result.kind === "insufficient_data"
                ? synthetic
                  ? "This vehicle is outside the simulated dataset's coverage."
                  : "The model does not have enough suitable training data for these vehicle details."
                : "An estimate is unavailable for this listing.",
            )}
          </p>
          {!compact && result.reasons.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate2">
              {result.reasons.map((reason, index) => (
                <li key={`${index}:${reason}`}>{t(reason)}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  )
  return compact ? (
    <div className={className}>{content}</div>
  ) : (
    <Card
      className={cx(
        "!border-navy/15 bg-gradient-to-b from-navy-50/60 to-white",
        className,
      )}
    >
      {content}
    </Card>
  )
}
