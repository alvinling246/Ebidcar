const positive = (value) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
export const SYNTHETIC_ESTIMATE_SOURCE = "synthetic_demo"

// Presentation accepts point estimates and provider ranges as different shapes.
// Explicit missing/unsupported results never recover a legacy range accidentally.
export function normalizePriceEstimate(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return {
      kind: "unavailable",
      status: "unavailable",
      estimatedPrice: null,
      reasons: [],
    }
  if (value.currency !== undefined && value.currency !== "MYR")
    return {
      kind: "unavailable",
      status: "unavailable",
      estimatedPrice: null,
      reasons: [],
    }
  const reasons = Array.isArray(value.reasons)
    ? value.reasons.filter((reason) => typeof reason === "string")
    : []
  if (
    value.source === "historical_listing_experiment" ||
    value.source === SYNTHETIC_ESTIMATE_SOURCE
  ) {
    if (value.status === "experimental" && positive(value.estimatedPrice))
      return {
        kind: "point",
        status: "experimental",
        source: value.source,
        estimatedPrice: value.estimatedPrice,
        currency: "MYR",
        model: typeof value.model === "string" ? value.model : "",
        datasetLastUpdated:
          typeof value.datasetLastUpdated === "string"
            ? value.datasetLastUpdated
            : null,
        reasons: [],
      }
    return {
      kind:
        value.status === "insufficient_data"
          ? "insufficient_data"
          : "unavailable",
      status:
        value.status === "insufficient_data"
          ? "insufficient_data"
          : "unavailable",
      source: value.source,
      estimatedPrice: null,
      reasons,
    }
  }
  if (
    ["baseline", "api", "legacy"].includes(value.source) &&
    positive(value.low) &&
    positive(value.high) &&
    value.low <= value.high
  )
    return {
      kind: "range",
      source: value.source,
      low: value.low,
      high: value.high,
      currency: "MYR",
    }
  return {
    kind:
      value.status === "insufficient_data"
        ? "insufficient_data"
        : "unavailable",
    status:
      value.status === "insufficient_data"
        ? "insufficient_data"
        : "unavailable",
    estimatedPrice: null,
    reasons,
  }
}

export function getPriceEstimate(car) {
  if (!car || typeof car !== "object") return normalizePriceEstimate(null)
  if (Object.hasOwn(car, "priceEstimate"))
    return normalizePriceEstimate(car.priceEstimate)
  return normalizePriceEstimate({
    source: "legacy",
    low: car.aiLow,
    high: car.aiHigh,
  })
}

export function estimateLabel(estimate) {
  if (estimate.kind === "point")
    return estimate.source === SYNTHETIC_ESTIMATE_SOURCE
      ? "Synthetic demo estimate"
      : "Experimental AI estimate"
  if (estimate.kind === "range")
    return estimate.source === "legacy"
      ? "Sample or legacy price range"
      : estimate.source === "baseline"
        ? "Formula price range"
        : "External price range"
  return estimate.kind === "insufficient_data"
    ? "Insufficient data"
    : "Estimate unavailable"
}
