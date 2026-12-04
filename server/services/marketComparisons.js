import { HttpError } from "../utils/HttpError.js"
import { VEHICLE_MODELS } from "../../shared/vehicles.js"
import { MARKET_SOURCES, marketSearchUrl } from "../../shared/marketSources.js"

export const REFERENCE_MAX_AGE = 30 * 86400000
const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "")
const invalid = (message) => {
  throw new HttpError(400, message)
}
const text = (value, name, optional = false) => {
  if (optional && (value === undefined || value === null)) return ""
  if (
    typeof value !== "string" ||
    (!optional && !value.trim()) ||
    value.length > 300
  )
    invalid(`${name} must be text of at most 300 characters.`)
  return value.trim()
}

function vehicleFields(input, now) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    invalid("Provide a vehicle object.")
  const brand = Object.keys(VEHICLE_MODELS).find(
    (key) => normalize(key) === normalize(text(input.brand, "Brand")),
  )
  const model =
    brand &&
    VEHICLE_MODELS[brand].find(
      (key) => normalize(key) === normalize(text(input.model, "Model")),
    )
  if (!model) invalid("Choose a supported brand and model for comparison.")
  if (
    !Number.isInteger(input.year) ||
    input.year < 1980 ||
    input.year > new Date(now).getUTCFullYear() + 1
  )
    invalid("Choose a valid manufacture year.")
  const variant = text(input.variant, "Variant", true)
  const transmission = text(input.transmission, "Transmission", true)
  const fuel = text(input.fuel, "Fuel", true)
  if (transmission && !["Auto", "Manual"].includes(transmission))
    invalid("Choose Auto or Manual transmission.")
  if (fuel && !["Petrol", "Diesel", "Hybrid", "Electric"].includes(fuel))
    invalid("Choose a supported fuel type.")
  return { brand, model, year: input.year, variant, transmission, fuel }
}

function variantKey(vehicle) {
  let value = vehicle.variant.toLowerCase()
  // Only known naming aliases are equated. Unknown trims remain distinct.
  if (vehicle.brand === "Perodua" && ["Myvi", "Axia"].includes(vehicle.model))
    value = value.replace(/\badvance\b/g, "av")
  if (vehicle.brand === "Honda" && vehicle.model === "Civic")
    value = value.replace(/\btc[- ]?premium\b|\btc[- ]?p\b|\btcp\b/g, "tcp")
  if (vehicle.brand === "Honda" && vehicle.model === "City")
    value = value.replace(/\bi[- ]?vtec\b/g, "")
  if (vehicle.brand === "Proton" && vehicle.model === "X50")
    value = value.replace(/(\d\.\d)t\b/g, "$1").replace(/\btgdi\b/g, "")
  value = value.replace(/\b(?:automatic|auto|at|manual|mt)\b/g, "")
  return value
    .replace(/[^a-z0-9.]+/g, " ")
    .trim()
    .split(/\s+/)
    .sort()
    .join(" ")
}

export function validateComparison(input, now = Date.now()) {
  const vehicle = vehicleFields(input, now)
  if (
    input.mileage !== undefined &&
    input.mileage !== null &&
    (!Number.isFinite(input.mileage) ||
      input.mileage < 0 ||
      input.mileage > 2000000)
  )
    invalid("Mileage must be a number from 0 to 2,000,000 km.")
  const filters = {}
  for (const name of ["includeNearbyYears", "includeOtherVariants"]) {
    if (input[name] !== undefined && typeof input[name] !== "boolean")
      invalid(`${name} must be true or false.`)
    filters[name] = input[name] === true
  }
  return { vehicle: { ...vehicle, mileage: input.mileage ?? null }, filters }
}

function referenceUrl(sourceId, value) {
  const source = MARKET_SOURCES.find((row) => row.id === sourceId)
  let url
  try {
    url = new URL(value)
  } catch {
    invalid("Provide a valid reference listing URL.")
  }
  if (
    !source ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !source.hosts.includes(url.hostname)
  )
    invalid("Reference URL must belong to the selected Malaysian marketplace.")
  const patterns = {
    mudah: /^\/[^/]+-\d+\.htm$/,
    carlist: /^\/(?:used-cars|ms\/kereta-terpakai)\/[^/]+\/\d+\/?$/,
    carro:
      /^\/my\/(?:en\/buy|ms\/beli-kereta-terpakai)\/[^/]+\/[^/]+\/[^/]+\/[a-z0-9]+\/?$/i,
  }
  if (!patterns[source.id].test(url.pathname))
    invalid("Use an individual listing URL rather than a search or home page.")
  url.search = ""
  url.hash = ""
  url.hostname = source.hosts[0]
  url.pathname = url.pathname.replace(/\/$/, "")
  return url.href
}

export function validateReferenceRecords(input, now = Date.now()) {
  if (!Array.isArray(input) || input.length > 5000)
    invalid("Reference records must be an array of at most 5,000 listings.")
  const seen = new Set()
  return input.map((row, index) => {
    const vehicle = vehicleFields(row, now)
    const source = MARKET_SOURCES.find((source) => source.id === row.source)
    if (!source) invalid(`Reference ${index + 1} has an unknown source.`)
    const url = referenceUrl(source.id, row.url)
    const externalId =
      source.id === "mudah"
        ? new URL(url).pathname.match(/-(\d+)\.htm$/)[1]
        : url.split("/").at(-1).toLowerCase()
    const key = source.id + ":" + externalId
    if (seen.has(key))
      invalid(
        "Duplicate reference listings are not allowed (including tracking URL duplicates).",
      )
    seen.add(key)
    if (
      !Number.isSafeInteger(row.price) ||
      row.price <= 0 ||
      row.price > 100000000 ||
      row.currency !== "MYR" ||
      row.priceType !== "asking"
    )
      invalid(
        "Reference prices must be positive whole-RM asking prices in MYR, with priceType set to asking.",
      )
    if (
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(row.recordedAt ?? "") ||
      !Number.isFinite(Date.parse(row.recordedAt)) ||
      new Date(row.recordedAt).toISOString() !== row.recordedAt ||
      Date.parse(row.recordedAt) > now + 300000
    )
      invalid(
        "Reference recordedAt must be a valid ISO UTC timestamp and cannot be in the future.",
      )
    if (!["listed", "pending", "sold", "unknown"].includes(row.availability))
      invalid("Record availability as listed, pending, sold, or unknown.")
    const min = row.mileageMin ?? null,
      max = row.mileageMax ?? null
    if (
      (min === null) !== (max === null) ||
      (min !== null &&
        (!Number.isSafeInteger(min) ||
          !Number.isSafeInteger(max) ||
          min < 0 ||
          max < min ||
          max > 2000000))
    )
      invalid("Provide both mileage range limits, or leave both unknown.")
    const sourceUpdatedAt = row.sourceUpdatedAt ?? null
    if (
      sourceUpdatedAt !== null &&
      (!/^\d{4}-\d\d-\d\d$/.test(sourceUpdatedAt) ||
        !Number.isFinite(Date.parse(sourceUpdatedAt)) ||
        new Date(sourceUpdatedAt).toISOString().slice(0, 10) !==
          sourceUpdatedAt ||
        sourceUpdatedAt > row.recordedAt.slice(0, 10))
    )
      invalid("Source update date is invalid.")
    return {
      id: key,
      ...vehicle,
      source: source.id,
      url,
      price: row.price,
      priceType: "asking",
      currency: "MYR",
      mileageMin: min,
      mileageMax: max,
      location: text(row.location, "Location", true),
      recordedAt: row.recordedAt,
      sourceUpdatedAt,
      availability: row.availability,
      notes: text(row.notes, "Reference notes", true),
    }
  })
}

function stats(rows) {
  if (!rows.length) return { count: 0, min: null, max: null, median: null }
  const prices = rows.map((row) => row.price).sort((a, b) => a - b)
  const middle = Math.floor(prices.length / 2)
  return {
    count: prices.length,
    min: prices[0],
    max: prices.at(-1),
    median:
      prices.length % 2
        ? prices[middle]
        : (prices[middle - 1] + prices[middle]) / 2,
  }
}

export function compareReferences(records, input, now = Date.now()) {
  const { vehicle, filters } = validateComparison(input, now)
  const matches = records
    .filter((row) => row.brand === vehicle.brand && row.model === vehicle.model)
    .map((row) => {
      const differences = []
      if (row.year !== vehicle.year) differences.push("Different year")
      if (
        vehicle.variant &&
        (!row.variant || variantKey(row) !== variantKey(vehicle))
      )
        differences.push(row.variant ? "Different variant" : "Variant unknown")
      if (vehicle.transmission && row.transmission !== vehicle.transmission)
        differences.push(
          row.transmission ? "Different transmission" : "Transmission unknown",
        )
      if (vehicle.fuel && row.fuel !== vehicle.fuel)
        differences.push(row.fuel ? "Different fuel" : "Fuel unknown")
      const stale = now - Date.parse(row.recordedAt) > REFERENCE_MAX_AGE
      const mileageDistance =
        vehicle.mileage === null || row.mileageMin === null
          ? null
          : Math.max(
              row.mileageMin - vehicle.mileage,
              vehicle.mileage - row.mileageMax,
              0,
            )
      const exclusions = [...differences]
      if (stale) exclusions.push("Reference over 30 days old")
      if (row.availability !== "listed")
        exclusions.push(
          row.availability === "pending"
            ? "Pending sale when recorded"
            : row.availability === "sold"
              ? "Sold when recorded"
              : "Availability unknown",
        )
      return {
        ...row,
        differences,
        stale,
        mileageDistance,
        eligible: exclusions.length === 0,
        exclusions,
      }
    })
    .filter(
      (row) =>
        Math.abs(row.year - vehicle.year) <=
          (filters.includeNearbyYears ? 1 : 0) &&
        (filters.includeOtherVariants ||
          row.differences.every(
            (difference) => difference === "Different year",
          )),
    )
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        a.differences.length - b.differences.length ||
        (a.mileageDistance ?? Infinity) - (b.mileageDistance ?? Infinity) ||
        Date.parse(b.recordedAt) - Date.parse(a.recordedAt),
    )
  const eligible = matches.filter((row) => row.eligible)
  return {
    mode: "dated-references",
    currency: "MYR",
    generatedAt: new Date(now).toISOString(),
    vehicle,
    filters,
    summary: stats(eligible),
    total: matches.length,
    sources: MARKET_SOURCES.map((source) => ({
      id: source.id,
      name: source.name,
      searchUrl: marketSearchUrl(source.id, vehicle),
      ...stats(matches.filter((row) => row.source === source.id)),
      comparableCount: eligible.filter((row) => row.source === source.id)
        .length,
    })),
    listings: matches.slice(0, 60),
    truncated: matches.length > 60,
  }
}

export class MarketComparisonService {
  constructor(repository, { now = Date.now, feed } = {}) {
    this.repository = repository
    this.now = now
    this.feed = feed
  }
  async compare(input) {
    // Reject malformed queries before reading saved observations or the configured feed.
    validateComparison(input, this.now())
    let records
    try {
      records = validateReferenceRecords(
        await this.repository.list(),
        this.now(),
      )
    } catch {
      throw new HttpError(
        503,
        "Saved market references could not be loaded. Check the reference data file.",
      )
    }
    if (!this.feed) return compareReferences(records, input, this.now())

    const { status, observations } = await this.feed()
    const newest = new Map(records.map((row) => [row.id, row]))
    for (const row of observations) {
      const saved = newest.get(row.id)
      if (!saved || row.recordedAt >= saved.recordedAt) newest.set(row.id, row)
    }
    return {
      ...compareReferences([...newest.values()], input, this.now()),
      feedStatus: status,
    }
  }
}
