import assert from "node:assert/strict"
import test from "node:test"
import {
  baselineEstimate,
  createPriceEstimator,
  validateVehicle,
} from "../server/services/priceEstimation.js"
import { readConfig } from "../server/config/env.js"
import { VEHICLE_MODELS } from "../shared/vehicles.js"

const vehicle = { brand: "Perodua", model: "Myvi", year: 2021, mileage: 38000 }

test("baseline preserves the prototype formula and uses the supplied reference year", () => {
  const estimate = baselineEstimate(vehicle, 2026)
  assert.deepEqual(estimate, {
    low: 31400,
    high: 34800,
    start: 29100,
    currency: "MYR",
    source: "baseline",
  })
  assert.ok(baselineEstimate(vehicle, 2027).high < estimate.high)
})

test("every selectable model has finite values in the illustrative baseline provider", async () => {
  const estimate = createPriceEstimator({ provider: "baseline" })
  for (const [brand, models] of Object.entries(VEHICLE_MODELS)) {
    for (const model of models) {
      const result = await estimate({ ...vehicle, brand, model })
      assert.ok(
        [result.low, result.high, result.start].every(Number.isFinite),
        model,
      )
      assert.ok(result.low > 0 && result.high >= result.low, model)
    }
  }
})

test("vehicle validation rejects invalid values and brand/model combinations", () => {
  for (const input of [
    null,
    [],
    {},
    { ...vehicle, model: "__proto__" },
    { ...vehicle, brand: "Honda" },
    { ...vehicle, brand: "__proto__" },
    { ...vehicle, year: 2028 },
    { ...vehicle, year: "2021" },
    { ...vehicle, mileage: -1 },
    { ...vehicle, mileage: Infinity },
    { ...vehicle, accidentFree: "yes" },
    { ...vehicle, engineLitres: "1.5" },
    { ...vehicle, engineLitres: 0 },
    { ...vehicle, engineLitres: Infinity },
    { ...vehicle, engineLitres: 10.1 },
    { ...vehicle, state: "Atlantis" },
    { ...vehicle, state: null },
  ]) {
    assert.throws(() => validateVehicle(input, 2026), { status: 400 })
  }
  assert.deepEqual(
    validateVehicle({ ...vehicle, ignoredField: "ignored" }, 2026),
    vehicle,
  )
  assert.deepEqual(
    validateVehicle({ ...vehicle, engineLitres: 1.5, state: "Selangor" }, 2026),
    { ...vehicle, engineLitres: 1.5, state: "Selangor" },
  )
})

test("ML is the default and passes exact supported inputs without inventing range or bid fields", async () => {
  let received
  const result = {
    status: "experimental",
    estimatedPrice: 43000,
    source: "historical_listing_experiment",
    currency: "MYR",
    model: "catboost",
    datasetLastUpdated: "2024-05-06",
    reasons: [],
  }
  const estimate = createPriceEstimator({
    predictLocal: async (input) => {
      received = input
      return result
    },
  })
  assert.deepEqual(
    await estimate({
      ...vehicle,
      transmission: "Auto",
      state: "Selangor",
      engineLitres: 1.5,
      condition: "Excellent",
      variant: "1.5 AV",
    }),
    result,
  )
  assert.deepEqual(received, {
    brand: "Perodua",
    model: "Myvi",
    year: 2021,
    mileage: 38000,
    engine_litres: 1.5,
    transmission: "Automatic",
    state: "Selangor",
  })
  for (const field of ["low", "high", "start"])
    assert.equal(field in result, false)
})

test("the demo fallback is only enabled by server configuration", async () => {
  const input = {
    ...vehicle,
    engineLitres: 1.5,
    state: "Selangor",
    fuel: "Petrol",
    transmission: "Auto",
    allow_synthetic_demo: true,
  }
  const historical = await createPriceEstimator({
    predictLocal: async (value) => value,
  })(input)
  assert.equal(historical.allow_synthetic_demo, undefined)
  const demo = await createPriceEstimator({
    provider: readConfig({ PRICE_ESTIMATION_PROVIDER: "ml-demo" }).pricing
      .provider,
    predictLocal: async (value) => value,
  })(input)
  assert.equal(demo.allow_synthetic_demo, true)
  assert.equal(demo.fuel, "Petrol")
})

test("missing model inputs return insufficient data and never fall back to a formula", async () => {
  let calls = 0
  const estimate = createPriceEstimator({
    predictLocal: async () => {
      calls++
      throw new Error("must not run")
    },
  })
  const result = await estimate(vehicle)
  assert.equal(result.status, "insufficient_data")
  assert.equal(result.estimatedPrice, null)
  assert.equal(result.source, "historical_listing_experiment")
  assert.ok(result.reasons.some((reason) => reason.includes("engine size")))
  assert.ok(result.reasons.some((reason) => reason.includes("state")))
  assert.equal(calls, 0)
  await assert.rejects(estimate({ ...vehicle, transmission: "CVT" }), {
    status: 400,
  })
  for (const transmission of ["__proto__", "constructor", "toString"])
    await assert.rejects(estimate({ ...vehicle, transmission }), {
      status: 400,
    })
})

test("external pricing posts vehicle data and keeps the API key on the server", async () => {
  let request
  const estimatePrice = createPriceEstimator({
    provider: "api",
    apiUrl: "https://pricing.example/estimate",
    apiKey: "test-secret",
    fetchImpl: async (url, options) => {
      request = { url, options }
      return Response.json({
        low: 31000,
        high: 35000,
        start: 29000,
        currency: "MYR",
      })
    },
  })
  assert.deepEqual(await estimatePrice(vehicle), {
    low: 31000,
    high: 35000,
    start: 29000,
    currency: "MYR",
    source: "api",
  })
  assert.equal(request.url, "https://pricing.example/estimate")
  assert.equal(request.options.headers.Authorization, "Bearer test-secret")
  assert.deepEqual(JSON.parse(request.options.body), vehicle)
})

test("external pricing failures and malformed results become safe service errors", async () => {
  for (const fetchImpl of [
    async () => {
      throw new Error("private provider error")
    },
    async () => new Response("", { status: 500 }),
    async () => Response.json({ low: 40000, high: 30000, start: 25000 }),
    async () => Response.json({ low: "30000", high: 35000, start: 25000 }),
    async () =>
      Response.json({ low: 30000, high: 35000, start: 25000, currency: "USD" }),
  ]) {
    const estimatePrice = createPriceEstimator({ provider: "api", fetchImpl })
    await assert.rejects(estimatePrice(vehicle), {
      status: 503,
      message: "The price estimation service is unavailable. Please try again.",
    })
  }
})

test("server configuration validates port and pricing provider", () => {
  assert.equal(readConfig({}).port, 3001)
  assert.equal(readConfig({}).pricing.provider, "ml")
  assert.equal(
    readConfig({ PRICE_ESTIMATION_PROVIDER: "baseline" }).pricing.provider,
    "baseline",
  )
  assert.throws(() => readConfig({ API_PORT: "bad" }))
  assert.throws(() => readConfig({ PRICE_ESTIMATION_PROVIDER: "unknown" }))
  assert.throws(() => readConfig({ PRICE_ESTIMATION_PROVIDER: "api" }))
  assert.throws(() =>
    readConfig({
      PRICE_ESTIMATION_PROVIDER: "api",
      PRICE_ESTIMATION_API_URL: "file:///model",
    }),
  )
})
