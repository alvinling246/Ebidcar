import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import {
  createLocalModelRunner,
  normalizeModelResult,
} from "../server/services/localModel.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"

const point = {
  status: "experimental",
  estimated_price_rm: 43000,
  currency: "MYR",
  model: "catboost",
  source: "historical_listing_experiment",
  dataset_last_updated: "2024-05-06T06:39:08.580Z",
}
const vehicle = {
  brand: "Honda",
  model: "City",
  year: 2016,
  mileage: 80000,
  engineLitres: 1.5,
  transmission: "Auto",
  state: "Selangor",
}

function fakeSpawn(handle) {
  const calls = []
  const spawnImpl = (executable, args, options) => {
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.stdin = new EventEmitter()
    child.stdin.end = (input) => queueMicrotask(() => handle(child, input))
    child.kill = (signal) => {
      child.killed = signal
      queueMicrotask(() => child.emit("close", null))
      return true
    }
    calls.push({ executable, args, options, child })
    return child
  }
  return { spawnImpl, calls }
}
function respond(child, result) {
  child.stdout.emit("data", Buffer.from(JSON.stringify(result)))
  child.emit("close", 0)
}

test("the bridge uses fixed project paths, JSON stdin, and no shell or user-supplied arguments", async () => {
  let received
  const fake = fakeSpawn((child, input) => {
    received = JSON.parse(input)
    respond(child, point)
  })
  const runner = createLocalModelRunner(fake)
  const input = { ...vehicle, notes: 'literal $(command) `text` "quoted"' }
  const result = await runner(input)
  assert.deepEqual(received, input)
  assert.deepEqual(fake.calls[0].args, ["-m", "ml.serve_prediction"])
  assert.equal(fake.calls[0].options.shell, false)
  assert.equal(fake.calls[0].options.windowsHide, true)
  assert.ok(fake.calls[0].executable.includes(".venv"))
  assert.equal(result.estimatedPrice, 43000)
  assert.equal(result.datasetLastUpdated, "2024-05-06")
  assert.equal("low" in result, false)
  assert.equal("start" in result, false)
})

test("model output validation refuses malformed prices, provenance, statuses, and empty refusals", () => {
  for (const extra of [
    { estimated_price_rm: -1 },
    { estimated_price_rm: "43000" },
    { estimated_price_rm: Infinity },
    { estimated_price_rm: 100000001 },
    { currency: "USD" },
    { source: "baseline" },
    { model: "" },
    { dataset_last_updated: "2024-02-30" },
    { dataset_last_updated: "unknown" },
    { status: "unavailable" },
    { status: "insufficient_data", estimated_price_rm: null, reasons: [] },
  ])
    assert.throws(() => normalizeModelResult({ ...point, ...extra }), {
      status: 503,
    })
  const refusal = normalizeModelResult({
    ...point,
    status: "insufficient_data",
    estimated_price_rm: null,
    reasons: ["No model training records."],
  })
  assert.equal(refusal.estimatedPrice, null)
  assert.deepEqual(refusal.reasons, ["No model training records."])
})

test("the bridge permits synthetic provenance only in demo mode", async () => {
  const demoPoint = { ...point, source: "synthetic_demo" }
  const runner = createLocalModelRunner(
    fakeSpawn((child) => respond(child, demoPoint)),
  )
  await assert.rejects(runner(vehicle), { status: 503 })
  const result = await runner({ ...vehicle, allow_synthetic_demo: true })
  assert.equal(result.source, "synthetic_demo")
  assert.equal(result.estimatedPrice, 43000)
  assert.equal("low" in result, false)
})

test("failed processes, malformed JSON and stderr never expose private process errors", async () => {
  const cases = [
    (child) => {
      child.stderr.emit("data", Buffer.from("private/model/path"))
      child.emit("close", 1)
    },
    (child) => {
      child.stdout.emit("data", Buffer.from("{broken"))
      child.emit("close", 0)
    },
    (child) => child.emit("error", new Error("private/model/path")),
  ]
  for (const handle of cases) {
    const runner = createLocalModelRunner(fakeSpawn(handle))
    await assert.rejects(
      runner(vehicle),
      (error) =>
        error.status === 503 && !error.message.includes("private/model/path"),
    )
  }
})

test("timeouts and output limits kill a process and release its concurrency slot", async () => {
  for (const kind of ["timeout", "stdout", "stderr", "stdin"]) {
    let failing = true
    const fake = fakeSpawn((child) => {
      if (!failing) return respond(child, point)
      if (kind === "stdin") child.stdin.emit("error", new Error("broken pipe"))
      else if (kind !== "timeout") child[kind].emit("data", Buffer.alloc(1000))
    })
    const runner = createLocalModelRunner({
      ...fake,
      timeoutMs: 15,
      maxConcurrent: 1,
      maxOutputBytes: 512,
    })
    await assert.rejects(runner(vehicle), { status: 503 })
    assert.equal(fake.calls[0].child.killed, "SIGKILL")
    failing = false
    assert.equal((await runner(vehicle)).estimatedPrice, 43000)
  }
})

test("concurrent imports are bounded instead of spawning an unbounded worker queue", async () => {
  const fake = fakeSpawn(() => {})
  const runner = createLocalModelRunner({ ...fake, maxConcurrent: 2 })
  const first = runner(vehicle),
    second = runner(vehicle)
  await assert.rejects(runner(vehicle), {
    status: 503,
    message: "The experimental price model is busy. Please try again.",
  })
  assert.equal(fake.calls.length, 2)
  respond(fake.calls[0].child, point)
  respond(fake.calls[1].child, point)
  await Promise.all([first, second])
})

test("UTF-8 coverage reasons survive chunk boundaries", async () => {
  const reason = "Year is outside the training range (2013\u20132019)."
  const fake = fakeSpawn((child) => {
    const bytes = Buffer.from(
      JSON.stringify({
        ...point,
        status: "insufficient_data",
        estimated_price_rm: null,
        reasons: [reason],
      }),
    )
    for (const byte of bytes) child.stdout.emit("data", Buffer.from([byte]))
    child.emit("close", 0)
  })
  assert.deepEqual((await createLocalModelRunner(fake)(vehicle)).reasons, [
    reason,
  ])
})

const root = fileURLToPath(new URL("../", import.meta.url))
const hasLocalModel =
  existsSync(path.join(root, "ml/models/price_model.joblib")) &&
  existsSync(
    path.join(
      root,
      ".venv",
      process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
    ),
  )
const hasDemoModel =
  hasLocalModel &&
  existsSync(path.join(root, "ml/models/synthetic_price_model.joblib"))
test(
  "the trusted trained bundle supplies a point prediction and preserves coverage refusals",
  { skip: !hasLocalModel, timeout: 25000 },
  async () => {
    const estimate = createPriceEstimator()
    const prediction = await estimate(vehicle)
    assert.equal(prediction.status, "experimental")
    assert.equal(prediction.model, "catboost")
    assert.equal(prediction.datasetLastUpdated, "2024-05-06")
    assert.ok(
      Number.isSafeInteger(prediction.estimatedPrice) &&
        prediction.estimatedPrice > 0,
    )
    const unsupported = await estimate({
      ...vehicle,
      brand: "Proton",
      model: "X50",
      year: 2022,
    })
    assert.equal(unsupported.status, "insufficient_data")
    assert.equal(unsupported.estimatedPrice, null)
    assert.ok(unsupported.reasons.length)
    assert.equal("low" in unsupported, false)

    const saga = await estimate({
      ...vehicle,
      brand: "Proton",
      model: "Saga",
      year: 2020,
      mileage: 80000,
      engineLitres: 1.3,
      transmission: "Auto",
      state: "Selangor",
    })
    assert.equal(saga.status, "insufficient_data")
    assert.equal(saga.estimatedPrice, null)
    assert.ok(
      saga.reasons.some((reason) =>
        reason.includes("4 development-training listings"),
      ),
    )
    assert.ok(saga.reasons.some((reason) => reason.includes("2013–2019")))
  },
)

test(
  "the demo provider preserves supported historical predictions and covers a 2020 Saga separately",
  { skip: !hasDemoModel, timeout: 30000 },
  async () => {
    const estimate = createPriceEstimator({ provider: "ml-demo" })
    const historical = await estimate(vehicle)
    assert.equal(historical.source, "historical_listing_experiment")
    const saga = {
      ...vehicle,
      brand: "Proton",
      model: "Saga",
      year: 2020,
      engineLitres: 1.3,
      fuel: "Petrol",
      state: "Sarawak",
    }
    const result = await estimate(saga)
    assert.equal(result.source, "synthetic_demo")
    assert.equal(result.status, "experimental")
    assert.ok(result.estimatedPrice > 0)
    assert.equal("start" in result, false)
    for (const unsupported of [{ fuel: "Hybrid" }, { mileage: 350000 }]) {
      const refused = await estimate({ ...saga, ...unsupported })
      assert.equal(refused.status, "insufficient_data")
      assert.equal(refused.estimatedPrice, null)
    }
  },
)
