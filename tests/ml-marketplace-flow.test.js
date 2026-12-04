import assert from "node:assert/strict"
import { once } from "node:events"
import { existsSync } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { HttpError } from "../server/utils/HttpError.js"

const PREFIX = "ebidcar-ml-flow-test-"
const PASSWORD = "a long integration test password"
const point = {
  status: "experimental",
  source: "historical_listing_experiment",
  estimatedPrice: 42000,
  currency: "MYR",
  model: "catboost",
  datasetLastUpdated: "2024-05-06",
  reasons: [],
}
const vehicle = (extra = {}) => ({
  brand: "Honda",
  model: "City",
  variant: "1.5 V",
  year: 2016,
  mileage: 80000,
  engineLitres: 1.5,
  state: "Selangor",
  transmission: "Auto",
  fuel: "Petrol",
  location: "Shah Alam, Selangor",
  colour: "White",
  price: 50000,
  startBid: 40000,
  reserve: 45000,
  endsIn: 86400,
  photos: ["d"],
  buyNowEnabled: true,
  buyNowPrice: 48000,
  ...extra,
})

async function fixture(t, estimatePrice) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  let repository, accounts, server, url
  const start = async () => {
    repository = new LocalMarketplaceRepository({ directory, seeds: [] })
    accounts = new AccountService(repository)
    server = createEbidcarServer({ repository, estimatePrice })
    server.httpServer.listen(0, "127.0.0.1")
    await once(server.httpServer, "listening")
    url = `http://127.0.0.1:${server.httpServer.address().port}`
  }
  const stop = async () => {
    if (server) await new Promise((resolve) => server.io.close(resolve))
    server = null
  }
  t.after(async () => {
    await stop()
    const target = path.resolve(directory)
    assert.equal(path.dirname(target), path.resolve(tmpdir()))
    assert.ok(path.basename(target).startsWith(PREFIX))
    await rm(target, { recursive: true, force: true })
  })
  await start()
  const request = async (method, endpoint, body, cookie, status = 200) => {
    const response = await fetch(`${url}/api${endpoint}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Ebidcar-Request": "1",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30000),
    })
    const result = response.status === 204 ? null : await response.json()
    assert.equal(response.status, status, JSON.stringify(result))
    if (method === "POST" && endpoint === "/listings" && response.ok) {
      const admin = (await repository.snapshot()).accounts.find(
        (row) => row.role === "admin",
      )
      const adminCookie = `ebidcar_session=${(await accounts.issue(admin.id)).token}`
      result.listing = (
        await request(
          "POST",
          `/admin/listing-reviews/${result.listing.id}`,
          {
            decision: "approved",
            expectedRevision: result.listing.moderation.revision,
            photoDetailsConfirmed: true,
          },
          adminCookie,
        )
      ).result.listing
    }
    return {
      result,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    }
  }
  const register = async (name) => {
    const result = await request(
      "POST",
      "/auth/register",
      { name, email: `${name}@example.test`, password: PASSWORD },
      undefined,
      201,
    )
    return { cookie: result.cookie, user: result.result.user }
  }
  const approve = async (user) => {
    const application = await request(
      "POST",
      "/seller-applications",
      {
        name: "Test seller profile",
        city: "Shah Alam, Selangor",
        phone: "+60123456789",
        type: "individual",
        description: "I own the car offered in this isolated test.",
        confirmed: true,
      },
      user.cookie,
      201,
    )
    const admin = await accounts.register(
      {
        name: "Test reviewer",
        email: "reviewer@example.test",
        role: "admin",
        password: PASSWORD,
      },
      { administrator: true },
    )
    const cookie = `ebidcar_session=${(await accounts.issue(admin.id)).token}`
    await request(
      "POST",
      `/seller-applications/${application.result.application.id}/review`,
      { decision: "approved" },
      cookie,
    )
    return application.result.application
  }
  return {
    request,
    register,
    approve,
    directory,
    restart: async () => {
      await stop()
      await start()
    },
  }
}

test("registration to approval to listing to bid stores only the server-computed point estimate", async (t) => {
  const calls = []
  const f = await fixture(t, async (input) => {
    calls.push(structuredClone(input))
    return structuredClone(point)
  })
  const seller = await f.register("seller")
  const buyer = await f.register("buyer")
  assert.equal(seller.user.role, "buyer")
  assert.equal(seller.user.sellerApproved, false)
  await f.request("POST", "/listings", vehicle(), seller.cookie, 403)
  assert.equal(calls.length, 0)
  await f.approve(seller)
  const session = (
    await f.request("GET", "/auth/session", undefined, seller.cookie)
  ).result.user
  assert.equal(session.id, seller.user.id)
  assert.equal(session.role, "buyer")
  assert.equal(session.sellerApproved, true)
  const preview = (
    await f.request("POST", "/price-estimates", vehicle(), seller.cookie)
  ).result
  assert.equal(preview.estimatedPrice, point.estimatedPrice)
  const listing = (
    await f.request(
      "POST",
      "/listings",
      vehicle({
        aiLow: 1,
        aiHigh: 2,
        priceEstimate: { ...point, estimatedPrice: 99999999, source: "forged" },
      }),
      seller.cookie,
      201,
    )
  ).result.listing
  assert.equal(
    calls.length,
    2,
    "publishing must compute an estimate rather than trust the browser preview",
  )
  assert.equal(calls[1].engineLitres, 1.5)
  assert.equal(calls[1].state, "Selangor")
  assert.equal(listing.engineLitres, 1.5)
  assert.equal(listing.state, "Selangor")
  assert.equal(listing.aiLow, null)
  assert.equal(listing.aiHigh, null)
  assert.equal(listing.priceEstimate.estimatedPrice, 42000)
  assert.equal(listing.priceEstimate.source, "historical_listing_experiment")
  assert.equal(listing.priceEstimate.status, "experimental")
  assert.equal(listing.priceEstimate.datasetLastUpdated, "2024-05-06")
  assert.equal(listing.price, 50000)
  assert.equal(listing.startBid, 40000)
  assert.equal(listing.reserve, 45000)
  assert.equal(listing.buyNowPrice, 48000)
  await f.restart()
  const persisted = (await f.request("GET", `/listings/${listing.id}`)).result
    .listing
  assert.deepEqual(persisted.priceEstimate, listing.priceEstimate)
  assert.equal(persisted.engineLitres, 1.5)
  assert.equal(persisted.state, "Selangor")
  await f.request(
    "POST",
    `/auctions/${listing.id}/bids`,
    { amount: 45000 },
    seller.cookie,
    403,
  )
  const bid = (
    await f.request(
      "POST",
      `/auctions/${listing.id}/bids`,
      { amount: 45000 },
      buyer.cookie,
    )
  ).result
  assert.equal(bid.rooms[listing.id].highBidder, buyer.user.id)
  assert.equal(bid.rooms[listing.id].genuineBidCount, 1)
  assert.equal(
    bid.listings.find((row) => row.id === listing.id).priceEstimate
      .estimatedPrice,
    42000,
  )
  const saved = JSON.parse(
    await readFile(path.join(f.directory, "marketplace.json"), "utf8"),
  )
  assert.equal(saved.listings[0].priceEstimate.estimatedPrice, 42000)
  assert.equal(saved.listings[0].price, 50000)
})

test("unsupported coverage and model outages preserve manual-price publication without a fabricated range", async (t) => {
  let outage = false
  const f = await fixture(t, async () => {
    if (outage)
      throw new HttpError(
        503,
        "The price estimation service is unavailable. Please try again.",
      )
    return {
      status: "insufficient_data",
      source: "historical_listing_experiment",
      currency: "MYR",
      estimatedPrice: null,
      reasons: ["Year is outside this model's training range (2013–2019)."],
    }
  })
  const seller = await f.register("seller")
  await f.approve(seller)
  const unsupported = (
    await f.request(
      "POST",
      "/listings",
      vehicle({ year: 2021, aiLow: 100, aiHigh: 999999 }),
      seller.cookie,
      201,
    )
  ).result.listing
  assert.equal(unsupported.priceEstimate.status, "insufficient_data")
  assert.equal(unsupported.priceEstimate.estimatedPrice, null)
  assert.equal(unsupported.priceEstimate.reasons.length, 1)
  assert.equal(unsupported.aiLow, null)
  assert.equal(unsupported.aiHigh, null)
  assert.equal(unsupported.price, 50000)
  assert.equal(unsupported.startBid, 40000)
  assert.equal(unsupported.reserve, 45000)
  outage = true
  const unavailable = (
    await f.request("POST", "/listings", vehicle(), seller.cookie, 201)
  ).result.listing
  assert.equal(unavailable.priceEstimate.status, "unavailable")
  assert.equal(unavailable.priceEstimate.estimatedPrice, null)
  assert.notEqual(unavailable.priceEstimate.source, "baseline")
  assert.equal(unavailable.aiLow, null)
  assert.equal(unavailable.aiHigh, null)
  assert.equal("low" in unavailable.priceEstimate, false)
  assert.equal("high" in unavailable.priceEstimate, false)
  assert.equal("start" in unavailable.priceEstimate, false)
  assert.equal(unavailable.price, 50000)
  await f.restart()
  const saved = (await f.request("GET", `/listings/${unavailable.id}`)).result
    .listing
  assert.deepEqual(saved.priceEstimate, unavailable.priceEstimate)
})

test("listing inputs require real engine and state values before invoking inference", async (t) => {
  let calls = 0
  const f = await fixture(t, async () => {
    calls++
    return structuredClone(point)
  })
  const seller = await f.register("seller")
  await f.approve(seller)
  for (const invalid of [
    { engineLitres: undefined },
    { engineLitres: 0 },
    { engineLitres: 10.1 },
    { engineLitres: "1.5" },
    { state: undefined },
    { state: "" },
    { state: "KL" },
    { state: "__proto__" },
  ])
    await f.request("POST", "/listings", vehicle(invalid), seller.cookie, 400)
  assert.equal(calls, 0)
  assert.equal((await f.request("GET", "/listings")).result.listings.length, 0)
})

const root = fileURLToPath(new URL("../", import.meta.url))
const interpreter =
  process.platform === "win32"
    ? path.join(root, ".venv", "Scripts", "python.exe")
    : path.join(root, ".venv", "bin", "python")
const modelAvailable =
  existsSync(interpreter) &&
  existsSync(path.join(root, "ml", "models", "price_model.joblib"))
const demoModelAvailable =
  modelAvailable &&
  existsSync(path.join(root, "ml", "models", "synthetic_price_model.joblib"))
test(
  "the trusted saved model serves a covered HTTP estimate and persists it on a listing",
  {
    timeout: 60000,
    skip: modelAvailable
      ? false
      : "Run the local ML setup and training to exercise the saved-model integration.",
  },
  async (t) => {
    const f = await fixture(t, createPriceEstimator({ provider: "ml" }))
    const seller = await f.register("seller")
    await f.approve(seller)
    const estimate = (
      await f.request("POST", "/price-estimates", vehicle(), seller.cookie)
    ).result
    assert.equal(estimate.status, "experimental")
    assert.equal(estimate.source, "historical_listing_experiment")
    assert.equal(estimate.model, "catboost")
    assert.equal(estimate.datasetLastUpdated, "2024-05-06")
    assert.ok(
      Number.isFinite(estimate.estimatedPrice) && estimate.estimatedPrice > 0,
    )
    assert.equal("low" in estimate, false)
    assert.equal("high" in estimate, false)
    assert.equal("start" in estimate, false)
    const listing = (
      await f.request("POST", "/listings", vehicle(), seller.cookie, 201)
    ).result.listing
    assert.equal(listing.priceEstimate.estimatedPrice, estimate.estimatedPrice)
    assert.equal(listing.priceEstimate.source, estimate.source)
    assert.equal(listing.price, 50000)
    assert.equal(listing.startBid, 40000)
    assert.equal(listing.reserve, 45000)
    await f.restart()
    const persisted = (await f.request("GET", `/listings/${listing.id}`)).result
      .listing
    assert.deepEqual(persisted.priceEstimate, listing.priceEstimate)
  },
)

test(
  "a reviewed Saga listing persists its synthetic fallback and the seller's own prices",
  { timeout: 60000, skip: !demoModelAvailable },
  async (t) => {
    const f = await fixture(t, createPriceEstimator({ provider: "ml-demo" }))
    const seller = await f.register("seller")
    await f.approve(seller)
    const saga = vehicle({
      brand: "Proton",
      model: "Saga",
      variant: "1.3 Premium",
      year: 2020,
      engineLitres: 1.3,
      price: 23000,
      startBid: 19000,
      reserve: 21000,
    })
    const estimate = (
      await f.request("POST", "/price-estimates", saga, seller.cookie)
    ).result
    assert.equal(estimate.source, "synthetic_demo")
    assert.ok(estimate.estimatedPrice > 0)
    const listing = (
      await f.request("POST", "/listings", saga, seller.cookie, 201)
    ).result.listing
    assert.deepEqual(listing.priceEstimate, estimate)
    await f.restart()
    const { listing: saved } = (
      await f.request("GET", `/listings/${listing.id}`)
    ).result
    assert.deepEqual(saved.priceEstimate, estimate)
    assert.deepEqual(
      [saved.price, saved.startBid, saved.reserve],
      [23000, 19000, 21000],
    )
  },
)
