import { readFile, writeFile } from "node:fs/promises"
import { marketReferences } from "../server/data/marketReferences.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"

const sources = new Map([
  ["mudah.my", "Mudah.my"],
  ["carlist.my", "Carlist.my"],
  ["carro.co", "Carro"],
  ["carsome.my", "CARSOME"],
])

const providers = ["ml", "ml-demo"]
const partitions = ["diagnostic", "holdout"]
const round = (value) => Math.round(value * 100) / 100

function listingIdentity(link) {
  const url = new URL(link)
  const host = url.hostname.replace(/^www\./, "")
  if (
    url.protocol !== "https:" ||
    !sources.has(host) ||
    url.username ||
    url.password
  )
    throw new Error(`Unsupported listing source ${host}.`)
  const listingId = url.pathname.split("/").filter(Boolean).at(-1)
  const id =
    host === "mudah.my" ? listingId?.match(/(\d+)\.htm$/i)?.[1] : listingId
  if (!id || !/^[a-z0-9]+$/i.test(id))
    throw new Error(`Missing stable listing ID for ${host}.`)
  return { key: `${host}:${id.toLowerCase()}`, source: sources.get(host) }
}

function checkObservations(dataset) {
  const { observedOn, observations } = dataset
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(observedOn) ||
    !Number.isFinite(Date.parse(observedOn)) ||
    new Date(observedOn).toISOString().slice(0, 10) !== observedOn
  )
    throw new Error("Enter a valid observation date using YYYY-MM-DD.")
  if (!Array.isArray(observations) || !observations.length)
    throw new Error("Include at least one observation.")

  const knownReferences = new Set(
    marketReferences.map(({ url }) => listingIdentity(url).key),
  )
  const seen = new Set()
  for (const observation of observations) {
    const { url, partition, askingPriceRM, vehicle, mileageRangeKm } =
      observation
    const { key, source } = listingIdentity(url)
    if (seen.has(key) || knownReferences.has(key))
      throw new Error(`Duplicate or bundled marketplace reference ${key}.`)
    seen.add(key)
    if (
      observation.source !== source ||
      !partitions.includes(partition) ||
      !Number.isInteger(askingPriceRM) ||
      askingPriceRM <= 0 ||
      !vehicle?.variant?.trim() ||
      !Number.isInteger(vehicle.mileage)
    )
      throw new Error(
        `Invalid source, partition, price, variant, or mileage for ${key}.`,
      )
    if (mileageRangeKm) {
      const [min, max] = mileageRangeKm
      if (
        mileageRangeKm.length !== 2 ||
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min < 0 ||
        max <= min ||
        vehicle.mileage !== Math.round((min + max) / 2)
      )
        throw new Error(
          `Use the midpoint of the reported mileage band for ${key}.`,
        )
    }
  }
}

function metrics(rows, provider) {
  const results = rows.map(({ estimates }) => estimates[provider])
  const errors = results.flatMap(({ errorRM }) =>
    errorRM === null ? [] : [errorRM],
  )
  const mean = (values) =>
    values.length
      ? round(values.reduce((sum, value) => sum + value, 0) / values.length)
      : null
  return {
    observations: rows.length,
    estimated: errors.length,
    coveragePercent: rows.length
      ? round((100 * errors.length) / rows.length)
      : null,
    maeRM: mean(errors.map(Math.abs)),
    signedBiasRM: mean(errors),
    within10Percent: rows.filter(({ estimates, askingPriceRM }) => {
      const { errorRM } = estimates[provider]
      return errorRM !== null && Math.abs(errorRM) <= askingPriceRM * 0.1
    }).length,
  }
}

async function validatePriceEstimator(dataset) {
  checkObservations(dataset)
  const estimators = providers.map((provider) => [
    provider,
    createPriceEstimator({ provider }),
  ])
  const observations = []
  for (const observation of dataset.observations) {
    const estimates = {}
    for (const [provider, estimate] of estimators) {
      const result = await estimate(observation.vehicle)
      estimates[provider] = {
        ...result,
        errorRM:
          result.estimatedPrice === null
            ? null
            : result.estimatedPrice - observation.askingPriceRM,
      }
    }
    observations.push({ ...observation, estimates })
  }

  const summaries = Object.fromEntries(
    partitions.map((partition) => {
      const rows = observations.filter((row) => row.partition === partition)
      const brands = [
        ...new Set(rows.map(({ vehicle }) => vehicle.brand)),
      ].sort()
      return [
        partition,
        Object.fromEntries(
          providers.map((provider) => [
            provider,
            {
              ...metrics(rows, provider),
              byBrand: Object.fromEntries(
                brands.map((brand) => [
                  brand,
                  metrics(
                    rows.filter(({ vehicle }) => vehicle.brand === brand),
                    provider,
                  ),
                ]),
              ),
            },
          ]),
        ),
      ]
    }),
  )
  return {
    observedOn: dataset.observedOn,
    target: "advertised_asking_price_rm",
    summaries,
    observations,
  }
}

const [, , input, output] = process.argv
if (!input) {
  console.error(
    "Usage: npm run ml:validate -- <observations.json> [report.json]",
  )
  process.exitCode = 1
} else {
  try {
    const dataset = JSON.parse(await readFile(input, "utf8"))
    const report = await validatePriceEstimator(dataset)
    const contents = JSON.stringify(report, null, 2) + "\n"
    if (output) await writeFile(output, contents)
    else process.stdout.write(contents)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
