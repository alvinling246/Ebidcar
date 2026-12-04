import assert from "node:assert/strict"
import test from "node:test"
import { once } from "node:events"
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { marketReferences } from "../server/data/marketReferences.js"
import { sampleListings } from "../shared/sampleListings.js"
import {
  compareReferences,
  validateReferenceRecords,
  validateComparison,
  MarketComparisonService,
  REFERENCE_MAX_AGE,
} from "../server/services/marketComparisons.js"
import { MarketReferenceRepository } from "../server/repositories/marketReferences.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { importMarketReferences } from "../server/services/marketReferenceImport.js"
import { createEbidcarServer } from "../server/createServer.js"
import { createMarketReferenceFeed } from "../server/services/marketReferenceFeed.js"
import { readConfig } from "../server/config/env.js"

const NOW = Date.parse("2026-11-18T06:00:00.000Z")
const PREFIX = "ebidcar-market-test-"
const query = {
  brand: "Perodua",
  model: "Myvi",
  year: 2021,
  variant: "1.5 AV",
  mileage: 38000,
  transmission: "Auto",
  fuel: "Petrol",
}
const fixture = (id, fields = {}) => ({
  ...marketReferences[0],
  url: `https://www.mudah.my/test-car-${id}.htm`,
  ...fields,
})
const validated = (rows = marketReferences) =>
  validateReferenceRecords(rows, NOW)
async function directoryFor(t) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  t.after(async () => {
    const resolved = path.resolve(directory)
    assert.equal(path.dirname(resolved), path.resolve(tmpdir()))
    assert.ok(path.basename(resolved).startsWith(PREFIX))
    await rm(resolved, { recursive: true, force: true })
  })
  return directory
}

test("dated references compare the same model/specification and preserve all source links/statuses", () => {
  const rows = validated()
  assert.equal(rows.length, 14)
  const result = compareReferences(rows, query, NOW)
  assert.equal(result.mode, "dated-references")
  assert.equal(result.listings.length, 3)
  assert.deepEqual(result.summary, {
    count: 2,
    min: 36700,
    max: 38800,
    median: 37750,
  })
  assert.deepEqual(
    result.sources.map((source) => source.name),
    ["Mudah.my", "Carlist.my", "Carro"],
  )
  const pending = result.listings.find((row) => row.source === "carro")
  assert.equal(pending.availability, "pending")
  assert.equal(pending.eligible, false)
  assert.ok(pending.exclusions.includes("Pending sale when recorded"))
  assert.equal(pending.recordedAt, marketReferences[2].recordedAt)
  for (const row of result.listings) {
    assert.ok(row.url.startsWith("https://"))
    assert.equal(row.brand, query.brand)
    assert.equal(row.model, query.model)
  }
})

test("the configured feed reuses simultaneous checks, keeps newer observations and falls back to saved prices", async () => {
  const env = {
    MARKET_REFERENCE_FEED_URL: "https://feed.example.test/references",
    MARKET_REFERENCE_FEED_API_KEY: "test-feed-key",
  }
  assert.equal(readConfig({}).marketReferenceFeed, undefined)
  assert.throws(
    () =>
      readConfig({
        ...env,
        MARKET_REFERENCE_FEED_URL: "http://feed.example.test",
      }),
    /HTTPS feed URL/,
  )
  let clock = NOW
  let calls = 0
  let feedRows = [
    {
      ...marketReferences[0],
      price: 25000,
      recordedAt: "2026-11-17T05:50:00.000Z",
    },
    {
      ...marketReferences[1],
      price: 40000,
      recordedAt: "2026-11-18T05:55:00.000Z",
    },
  ]
  const now = () => clock
  const feed = createMarketReferenceFeed(readConfig(env).marketReferenceFeed, {
    now,
    fetcher: async (url, options) => {
      calls++
      assert.equal(url, env.MARKET_REFERENCE_FEED_URL)
      assert.equal(options.headers.Authorization, "Bearer test-feed-key")
      assert.equal(options.redirect, "error")
      assert.ok(options.signal instanceof AbortSignal)
      return Response.json({ version: 1, listings: feedRows })
    },
  })
  const service = new MarketComparisonService(
    { list: async () => structuredClone(marketReferences) },
    { now, feed },
  )
  const results = await Promise.all([
    service.compare(query),
    service.compare(query),
  ])
  assert.equal(calls, 1)
  for (const result of results) {
    assert.equal(result.feedStatus, "checked")
    assert.equal(result.summary.median, 38350)
    assert.equal(result.total, 3)
    const updated = result.listings.find((row) => row.source === "carlist")
    assert.equal(updated.recordedAt, feedRows[1].recordedAt)
  }

  clock += 61000
  feedRows = [{ ...marketReferences[0], priceType: "installment" }]
  const fallback = await service.compare(query)
  assert.equal(fallback.feedStatus, "unavailable")
  assert.equal(fallback.summary.median, 37750)
  assert.equal((await service.compare(query)).feedStatus, "unavailable")
  assert.equal(calls, 2)
})

test("broader year/variant matches are explicitly separate from the comparable median", () => {
  const rows = validated([
    fixture(1, { price: 36000 }),
    fixture(2, { year: 2022, price: 42000 }),
    fixture(3, { variant: "1.3 G", price: 27000 }),
    fixture(4, { transmission: "Manual", price: 18000 }),
    fixture(5, { fuel: "Hybrid", price: 50000 }),
    fixture(6, { model: "Axia", variant: "1.0 AV", price: 20000 }),
    fixture(7, { year: 2019, price: 22000 }),
  ])
  assert.equal(compareReferences(rows, query, NOW).listings.length, 1)
  const result = compareReferences(
    rows,
    { ...query, includeNearbyYears: true, includeOtherVariants: true },
    NOW,
  )
  assert.equal(result.listings.length, 5)
  assert.deepEqual(result.summary, {
    count: 1,
    min: 36000,
    max: 36000,
    median: 36000,
  })
  assert.ok(
    result.listings
      .find((row) => row.variant === "1.3 G")
      .differences.includes("Different variant"),
  )
  assert.ok(
    result.listings
      .find((row) => row.fuel === "Hybrid")
      .differences.includes("Different fuel"),
  )
  assert.ok(
    result.listings
      .find((row) => row.year === 2022)
      .differences.includes("Different year"),
  )
})

test("missing references are empty, and sold/unknown/stale records never enter the summary", () => {
  const rows = validated([
    fixture(1, {
      recordedAt: new Date(NOW - REFERENCE_MAX_AGE - 1).toISOString(),
    }),
    fixture(2, { availability: "sold" }),
    fixture(3, { availability: "unknown" }),
  ])
  const result = compareReferences(rows, query, NOW)
  assert.equal(result.listings.length, 3)
  assert.equal(result.summary.count, 0)
  assert.equal(result.summary.median, null)
  assert.ok(result.listings.every((row) => !row.eligible))
  const empty = compareReferences(rows, { ...query, model: "Bezza" }, NOW)
  assert.equal(empty.listings.length, 0)
  assert.equal(empty.sources.length, 3)
  assert.ok(
    empty.sources.every((source) => source.count === 0 && source.min === null),
  )
})

test("known variant aliases match but engine/trim/fuel differences do not disappear", () => {
  const rows = validated()
  const x50 = compareReferences(
    rows,
    {
      brand: "Proton",
      model: "X50",
      year: 2022,
      variant: "1.5T Flagship",
      transmission: "Auto",
      fuel: "Petrol",
    },
    NOW,
  )
  assert.equal(x50.summary.count, 3)
  const civic = compareReferences(
    rows,
    {
      brand: "Honda",
      model: "Civic",
      year: 2021,
      variant: "1.5 TC Premium",
      transmission: "Auto",
      fuel: "Petrol",
    },
    NOW,
  )
  assert.equal(civic.summary.count, 1)
  const city = compareReferences(
    rows,
    {
      brand: "Honda",
      model: "City",
      year: 2020,
      variant: "1.5 V i-VTEC",
      transmission: "Auto",
      fuel: "Petrol",
    },
    NOW,
  )
  assert.equal(city.summary.count, 1)
  const altis = sampleListings.find((car) => car.model === "Corolla Altis")
  assert.equal(compareReferences(rows, altis, NOW).summary.count, 0)
  const broad = compareReferences(
    rows,
    { ...altis, includeOtherVariants: true },
    NOW,
  )
  assert.ok(broad.listings[0].differences.includes("Different fuel"))
})

test("comparison queries and imported prices/links/dates are validated", () => {
  for (const extra of [
    { brand: "Proton" },
    { year: "2021" },
    { year: 1979 },
    { mileage: -1 },
    { mileage: "38000" },
    { includeNearbyYears: "true" },
  ])
    assert.throws(() => validateComparison({ ...query, ...extra }, NOW), {
      status: 400,
    })
  for (const extra of [
    { price: 0 },
    { price: "36000" },
    { price: Infinity },
    { currency: "SGD" },
    { priceType: "monthly" },
    { source: "other" },
    { url: "javascript:alert(1)" },
    { url: "https://www.mudah.my.evil.test/car-123.htm" },
    { url: "https://www.mudah.my@evil.test/car-123.htm" },
    { url: "https://www.mudah.my/malaysia/used-cars-for-sale" },
    { recordedAt: new Date(NOW + 3600000).toISOString() },
    { recordedAt: "2026-02-30T00:00:00.000Z" },
    { mileageMin: 50000, mileageMax: 40000 },
    { availability: "available-today" },
  ])
    assert.throws(() => validated([fixture(1, extra)]), { status: 400 })
  assert.throws(
    () =>
      validated([
        fixture(1),
        fixture(1, {
          url: "https://mudah.my/changed-title-1.htm?tracking=123#image",
        }),
      ]),
    { status: 400 },
  )
  assert.equal(
    validated([
      fixture(1, { url: "https://mudah.my/test-car-1.htm?tracking=123#image" }),
    ])[0].url,
    "https://www.mudah.my/test-car-1.htm",
  )
})

test("bounded responses keep complete summary counts and closest mileage sorting", () => {
  const rows = validated(
    Array.from({ length: 65 }, (_, index) =>
      fixture(100 + index, {
        price: 30000 + index * 100,
        mileageMin: 38000 + index * 1000,
        mileageMax: 38000 + index * 1000,
      }),
    ),
  )
  const result = compareReferences(rows, query, NOW)
  assert.equal(result.listings.length, 60)
  assert.equal(result.total, 65)
  assert.equal(result.summary.count, 65)
  assert.equal(result.summary.median, 33200)
  assert.equal(result.truncated, true)
  assert.equal(result.listings[0].mileageDistance, 0)
})

test("local reference imports merge observations, preserve timestamps and survive restart", async (t) => {
  const directory = await directoryFor(t)
  const repository = new MarketReferenceRepository({ directory })
  const updated = {
    ...marketReferences[0],
    price: 36500,
    recordedAt: new Date(NOW).toISOString(),
  }
  const result = await importMarketReferences(repository, [updated], NOW)
  assert.deepEqual(result, { imported: 1, total: 14 })
  const restarted = new MarketReferenceRepository({ directory })
  const service = new MarketComparisonService(restarted, { now: () => NOW })
  const comparison = await service.compare(query)
  assert.equal(
    comparison.listings.find((row) => row.source === "mudah").price,
    36500,
  )
  assert.equal(
    comparison.listings.find((row) => row.source === "mudah").recordedAt,
    updated.recordedAt,
  )
  const originalFile = await readFile(repository.file, "utf8")
  await assert.rejects(
    importMarketReferences(repository, [{ ...updated, price: -10 }], NOW),
    { status: 400 },
  )
  await assert.rejects(
    importMarketReferences(repository, [marketReferences[0]], NOW),
    /older/,
  )
  assert.equal(await readFile(repository.file, "utf8"), originalFile)
  await writeFile(repository.file, "{broken")
  await assert.rejects(service.compare(query), { status: 503 })
  assert.equal(await readFile(repository.file, "utf8"), "{broken")
})

test("import CLI handles paths with spaces and stores dated observations without touching auctions", async (t) => {
  const directory = await directoryFor(t)
  const file = path.join(directory, "reference input with spaces.json")
  await writeFile(file, JSON.stringify([fixture(99123)]))
  const command = await promisify(execFile)(
    process.execPath,
    ["scripts/import-market-references.js", file],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: { ...process.env, LOCAL_DATA_DIRECTORY: directory },
    },
  )
  assert.match(
    command.stdout,
    /Imported 1 observations; 15 reference listings saved/,
  )
  const repository = new MarketReferenceRepository({ directory })
  const rows = await repository.list()
  assert.equal(rows.length, 15)
  assert.equal(
    rows.find((row) => row.id === "mudah:99123").recordedAt,
    marketReferences[0].recordedAt,
  )
})

test("HTTP comparison works before publishing and leaves listing prices untouched", async (t) => {
  const directory = await directoryFor(t)
  const repository = new LocalMarketplaceRepository({ directory, seeds: [] })
  await repository.snapshot()
  const before = await readFile(repository.file, "utf8")
  const server = createEbidcarServer({ repository, now: () => NOW })
  server.httpServer.listen(0, "127.0.0.1")
  await once(server.httpServer, "listening")
  t.after(() => new Promise((resolve) => server.io.close(resolve)))
  const url = `http://127.0.0.1:${server.httpServer.address().port}/api/market-comparisons`
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query),
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get("Cache-Control"), "no-store")
  assert.equal((await response.json()).summary.median, 37750)
  assert.equal(await readFile(repository.file, "utf8"), before)
  const invalid = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...query, year: "2021" }),
  })
  assert.equal(invalid.status, 400)
})
