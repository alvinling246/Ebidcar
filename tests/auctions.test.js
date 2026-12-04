import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { AccountService } from "../server/services/accounts.js"
import assert from "node:assert/strict"
import test from "node:test"
import { once } from "node:events"
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { io } from "socket.io-client"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { canBuyNow, DEPOSIT_WINDOW } from "../shared/auctions.js"

const PREFIX = "ebidcar-auction-test-"
const input = (extra = {}) => ({
  brand: "Perodua",
  model: "Myvi",
  variant: "1.5 AV",
  year: 2021,
  engineLitres: 1.5,
  state: "Selangor",
  mileage: 38000,
  transmission: "Auto",
  fuel: "Petrol",
  location: "Selangor",
  colour: "White",
  price: 50000,
  startBid: 40000,
  reserve: 45000,
  endsIn: 3 * 86400,
  aiLow: 45000,
  aiHigh: 52000,
  photos: ["d"],
  ...extra,
})

async function fixture(t, legacy) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  let time = Date.now(),
    server,
    url,
    accounts
  if (legacy) await writeFile(path.join(directory, "marketplace.json"), legacy)
  const stop = async () => {
    if (server) await new Promise((resolve) => server.io.close(resolve))
    server = null
  }
  const start = async () => {
    const repository = new LocalMarketplaceRepository({ directory, seeds: [] })
    accounts = new AccountService(repository, { now: () => time })
    server = createEbidcarServer({
      repository,
      now: () => time,
      estimatePrice: createPriceEstimator({ provider: "baseline" }),
    })
    server.httpServer.listen(0, "127.0.0.1")
    await once(server.httpServer, "listening")
    url = `http://127.0.0.1:${server.httpServer.address().port}`
  }
  t.after(async () => {
    await stop()
    const resolved = path.resolve(directory)
    assert.equal(path.dirname(resolved), path.resolve(tmpdir()))
    assert.ok(path.basename(resolved).startsWith(PREFIX))
    await rm(resolved, { recursive: true, force: true })
  })
  await start()
  const identities = new Map()
  async function identity(label = "you", role = "buyer") {
    if (identities.has(label)) return identities.get(label)
    const existing = [...identities.values()].find(
      (row) => row.user.id === label,
    )
    if (existing) return existing
    const user = await accounts.register(
      {
        name: label,
        email: `${label}@example.test`,
        password: "a long test passphrase",
        role,
      },
      { administrator: role === "admin" || role === "seller" },
    )
    const { token } = await accounts.issue(user.id)
    const result = { user, cookie: `ebidcar_session=${token}` }
    identities.set(label, result)
    return result
  }
  await identity("owner", "seller")
  await identity("operator", "admin")
  for (const label of [
    "you",
    "alice",
    "bob",
    "carol",
    "bidder",
    "buyer",
    "low",
    "winner",
  ])
    await identity(label)
  time = Date.now()
  const headers = async (label) => ({
    "Content-Type": "application/json",
    "X-Ebidcar-Request": "1",
    Cookie: (await identity(label)).cookie,
  })
  const request = async (method, endpoint, body, status = 200) => {
    const buyerAction =
      /\/(bids|buy-now)$/.test(endpoint) ||
      ["pay-deposit", "appeal", "shorten-deposit", "respond-offer"].includes(
        body?.action,
      )
    const label =
      method === "GET" || endpoint.startsWith("/admin/")
        ? "operator"
        : buyerAction
          ? (body?.buyer ?? "you")
          : "owner"
    const payload = body ? { ...body } : undefined
    if (payload) delete payload.buyer

    const response = await fetch(url + "/api" + endpoint, {
      method,
      headers: await headers(label),
      ...(body === undefined
        ? {}
        : {
            body: JSON.stringify(payload),
          }),
    })
    const result = response.status === 204 ? null : await response.json()
    assert.equal(response.status, status, JSON.stringify(result))
    // Auction scenarios begin only after the actual admin approval endpoint.
    if (
      ["POST", "PATCH"].includes(method) &&
      /^\/listings(?:\/[^/]+)?$/.test(endpoint) &&
      response.ok &&
      result?.listing?.moderation?.status === "pending"
    ) {
      result.listing = (
        await request("POST", `/admin/listing-reviews/${result.listing.id}`, {
          decision: "approved",
          expectedRevision: result.listing.moderation.revision,
          photoDetailsConfirmed: true,
        })
      ).listing
    }
    return result
  }
  return {
    request,
    headers,
    id: (label) => identities.get(label).user.id,
    directory,
    get url() {
      return url
    },
    advance: (milliseconds) => {
      time += milliseconds
    },
    snapshot: () => request("GET", "/listings"),
    create: async (extra) =>
      (await request("POST", "/listings", input(extra), 201)).listing,
    restart: async () => {
      await stop()
      await start()
    },
  }
}

test("Buy Now is opt-in, validates fixed terms, and locks after the first customer bid", async (t) => {
  const f = await fixture(t)
  const plain = await f.create()
  let state = await f.snapshot()
  assert.equal(plain.buyNowEnabled, false)
  assert.equal(state.rooms[plain.id].genuineBidCount, 0)
  assert.equal(state.rooms[plain.id].bidCount, 0)
  assert.equal(state.rooms[plain.id].bids[0].kind, "opening")
  await f.request(
    "POST",
    `/auctions/${plain.id}/buy-now`,
    { expectedPrice: plain.price },
    409,
  )
  await f.request(
    "POST",
    "/listings",
    input({ buyNowEnabled: true, buyNowPrice: 40000 }),
    400,
  )
  await f.request(
    "POST",
    "/listings",
    input({ buyNowEnabled: true, buyNowPrice: 44000 }),
    400,
  )
  await f.request(
    "POST",
    "/listings",
    input({ buyNowEnabled: true, buyNowPrice: 48000.5 }),
    400,
  )
  const car = await f.create({ buyNowEnabled: true, buyNowPrice: 48000 })
  state = await f.snapshot()
  assert.equal(canBuyNow(car, state.rooms[car.id]), true)
  await f.request("PATCH", `/listings/${car.id}`, { buyNowPrice: 49000 })
  await f.request(
    "POST",
    `/auctions/${car.id}/buy-now`,
    { expectedPrice: 48000 },
    409,
  )
  state = await f.request("POST", `/auctions/${car.id}/bids`, {
    buyer: "alice",
    amount: 40000,
  })
  assert.equal(state.rooms[car.id].genuineBidCount, 1)
  assert.equal(state.rooms[car.id].bidCount, 1)
  assert.equal(
    canBuyNow(
      state.listings.find((row) => row.id === car.id),
      state.rooms[car.id],
    ),
    false,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/buy-now`,
    { buyer: "bob", expectedPrice: 49000 },
    409,
  )
  await f.request(
    "PATCH",
    `/listings/${car.id}`,
    { buyNowEnabled: true, buyNowPrice: 55000 },
    409,
  )
  await f.request("PATCH", `/listings/${car.id}`, { reserve: 44000 }, 409)
  await f.request("DELETE", `/listings/${car.id}`, undefined, 409)
  await f.request(
    "POST",
    `/auctions/${car.id}/bids`,
    { buyer: "bob", amount: 40000 },
    409,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/bids`,
    { buyer: "bob", amount: 40099 },
    409,
  )
  state = await f.request("POST", `/auctions/${car.id}/bids`, {
    buyer: "bob",
    amount: 50000,
  })
  assert.equal(state.rooms[car.id].genuineBidCount, 2)
  await f.request("PATCH", `/listings/${car.id}`, { photos: ["a", "d"] }, 409)
  await f.request(
    "POST",
    `/auctions/${car.id}/buy-now`,
    { expectedPrice: 49000 },
    409,
  )
  await f.restart()
  state = await f.snapshot()
  assert.equal(state.rooms[car.id].highBidder, f.id("bob"))
  assert.equal(state.rooms[car.id].genuineBidCount, 2)
  assert.deepEqual(state.listings.find((row) => row.id === car.id).photos, [
    "d",
  ])
})

test("simultaneous buyers and bid/purchase races have one winner", async (t) => {
  const f = await fixture(t)
  const create = () => f.create({ buyNowEnabled: true, buyNowPrice: 48000 })
  const purchase = async (car, buyer) =>
    fetch(`${f.url}/api/auctions/${car.id}/buy-now`, {
      method: "POST",
      headers: await f.headers(buyer),
      body: JSON.stringify({ expectedPrice: 48000 }),
    })
  const car = await create()
  const results = await Promise.all([
    purchase(car, "alice"),
    purchase(car, "bob"),
  ])
  assert.deepEqual(
    results.map((response) => response.status).sort(),
    [200, 409],
  )
  let state = await f.snapshot()
  const original = state.orders[car.id]
  assert.equal(original.status, "pending")
  assert.equal(state.rooms[car.id].genuineBidCount, 0)
  assert.equal(state.rooms[car.id].bidCount, 0)
  assert.equal(
    state.listings.find((row) => row.id === car.id).status,
    "reserved",
  )
  assert.equal(original.amount, 48000)
  assert.equal(original.deposit, 2400)
  assert.equal(original.dueAt - original.createdAt, DEPOSIT_WINDOW)
  f.advance(1000)
  state = await f.request("POST", `/auctions/${car.id}/buy-now`, {
    buyer: original.buyer,
    expectedPrice: 48000,
  })
  assert.equal(state.orders[car.id].id, original.id)
  assert.equal(state.orders[car.id].dueAt, original.dueAt)
  await f.request(
    "POST",
    `/auctions/${car.id}/bids`,
    { buyer: "carol", amount: 50000 },
    409,
  )
  await f.request("PATCH", `/listings/${car.id}`, { price: 51000 }, 409)
  await f.request("DELETE", `/listings/${car.id}`, undefined, 409)
  await f.request("PATCH", `/listings/${car.id}`, { photos: ["d", "a"] }, 409)
  for (const purchaseFirst of [true, false]) {
    const raced = await create()
    const bid = async () =>
      fetch(`${f.url}/api/auctions/${raced.id}/bids`, {
        method: "POST",
        headers: await f.headers("bidder"),
        body: JSON.stringify({ amount: 45000 }),
      })
    const calls = purchaseFirst
      ? [() => purchase(raced, "buyer"), bid]
      : [bid, () => purchase(raced, "buyer")]
    const responses = await Promise.all(calls.map((call) => call()))
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [200, 409],
    )
    const outcome = await f.snapshot()
    assert.equal(
      Boolean(outcome.orders[raced.id]),
      outcome.rooms[raced.id].genuineBidCount === 0,
    )
  }
  // Exercise both serial outcomes deterministically too.
  const bidFirst = await create()
  await f.request("POST", `/auctions/${bidFirst.id}/bids`, { amount: 45000 })
  await f.request(
    "POST",
    `/auctions/${bidFirst.id}/buy-now`,
    { expectedPrice: 48000 },
    409,
  )
  const buyFirst = await create()
  await f.request("POST", `/auctions/${buyFirst.id}/buy-now`, {
    expectedPrice: 48000,
  })
  await f.request(
    "POST",
    `/auctions/${buyFirst.id}/bids`,
    { amount: 45000 },
    409,
  )
})

test("reservation/deposit state persists, payment is idempotent, expiry needs explicit relisting", async (t) => {
  const f = await fixture(t)
  const car = await f.create({ buyNowEnabled: true, buyNowPrice: 48000 })
  let state = await f.request("POST", `/auctions/${car.id}/buy-now`, {
    buyer: "alice",
    expectedPrice: 48000,
  })
  const orderId = state.orders[car.id].id
  await f.restart()
  assert.equal((await f.snapshot()).orders[car.id].id, orderId)
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "pay-deposit", buyer: "bob", method: "FPX" },
    403,
  )
  state = await f.request("POST", `/auctions/${car.id}/demo`, {
    action: "pay-deposit",
    buyer: "alice",
    method: "FPX",
  })
  assert.equal(state.orders[car.id].status, "paid")
  assert.equal(
    state.listings.find((row) => row.id === car.id).status,
    "reserved",
  )
  const paidAt = state.orders[car.id].paidAt
  f.advance(1000)
  state = await f.request("POST", `/auctions/${car.id}/demo`, {
    action: "pay-deposit",
    buyer: "alice",
    method: "FPX",
  })
  assert.equal(state.orders[car.id].paidAt, paidAt)
  await f.request("POST", `/auctions/${car.id}/demo`, { action: "relist" }, 409)
  const expired = await f.create({ buyNowEnabled: true, buyNowPrice: 48000 })
  state = await f.request("POST", `/auctions/${expired.id}/buy-now`, {
    buyer: "bob",
    expectedPrice: 48000,
  })
  f.advance(DEPOSIT_WINDOW)
  // No ticker or preceding GET is needed to reject a late payment/purchase.
  await f.request(
    "POST",
    `/auctions/${expired.id}/demo`,
    { action: "pay-deposit", buyer: "bob", method: "FPX" },
    409,
  )
  await f.request(
    "POST",
    `/auctions/${expired.id}/buy-now`,
    { buyer: "carol", expectedPrice: 48000 },
    409,
  )
  state = await f.snapshot()
  assert.equal(state.orders[expired.id].status, "expired")
  assert.equal(state.rooms[expired.id].ended, true)
  assert.ok(state.restrictions[f.id("bob")].until > state.serverTime)
  state = await f.request("POST", `/auctions/${expired.id}/demo`, {
    action: "relist",
  })
  assert.equal(state.orders[expired.id], undefined)
  assert.equal(state.rooms[expired.id].genuineBidCount, 0)
  assert.equal(state.rooms[expired.id].bidCount, 0)
  assert.equal(
    canBuyNow(
      state.listings.find((row) => row.id === expired.id),
      state.rooms[expired.id],
      state.serverTime,
    ),
    true,
  )
  await f.request(
    "POST",
    `/auctions/${expired.id}/buy-now`,
    { buyer: "bob", expectedPrice: 48000 },
    409,
  )
  await f.request("POST", `/auctions/${expired.id}/buy-now`, {
    buyer: "carol",
    expectedPrice: 48000,
  })
})

test("auction deadlines use the server clock and only reserve for customer bids meeting the reserve", async (t) => {
  const f = await fixture(t)
  const empty = await f.create()
  const low = await f.create()
  const won = await f.create({ buyNowEnabled: true, buyNowPrice: 48000 })
  await f.request("POST", `/auctions/${low.id}/bids`, {
    buyer: "low",
    amount: 41000,
  })
  await f.request("POST", `/auctions/${won.id}/bids`, {
    buyer: "winner",
    amount: 45000,
  })
  f.advance(3 * 86400000 + 1)
  await f.request("POST", `/auctions/${won.id}/bids`, { amount: 46000 }, 409)
  const state = await f.snapshot()
  assert.equal(state.rooms[empty.id].result, "no_customer_bids")
  assert.equal(state.orders[empty.id], undefined)
  assert.equal(state.rooms[low.id].result, "reserve_not_met")
  assert.equal(state.orders[low.id], undefined)
  assert.equal(state.orders[won.id].buyer, f.id("winner"))
  assert.equal(state.orders[won.id].amount, 45000)
  assert.equal(state.orders[won.id].createdAt, state.rooms[won.id].endsAt)
  assert.equal(
    state.orders[won.id].dueAt,
    state.rooms[won.id].endsAt + DEPOSIT_WINDOW,
  )
})

test("marketplace events reach multiple clients; reconnect and HTTP recover persisted state", async (t) => {
  const f = await fixture(t)
  const clients = [1, 2].map(() =>
    io(f.url, { autoConnect: false, transports: ["websocket"] }),
  )
  t.after(() => clients.forEach((client) => client.disconnect()))
  const event = (client, name) =>
    once(client, name, { signal: AbortSignal.timeout(3000) })
  for (const client of clients) {
    const ready = event(client, "connect")
    client.connect()
    await ready
  }
  const changed = clients.map((client) => event(client, "marketplace:changed"))
  const car = await f.create({ buyNowEnabled: true, buyNowPrice: 48000 })
  await Promise.all(changed)
  clients[1].disconnect()
  const bidChanged = event(clients[0], "marketplace:changed")
  await f.request("POST", `/auctions/${car.id}/bids`, {
    buyer: "alice",
    amount: 45000,
  })
  await bidChanged
  const connected = event(clients[1], "connect")
  clients[1].connect()
  await connected
  const state = await f.snapshot()
  assert.equal(state.rooms[car.id].highBidder, f.id("alice"))
  assert.equal(state.rooms[car.id].genuineBidCount, 1)
  assert.equal(canBuyNow(state.listings[0], state.rooms[car.id]), false)
  assert.equal(state.adminReport.totals.bidsToday, 1)
  assert.equal(state.adminReport.auctions[0].bidCount, 1)
})

test("admin reports count customer bids at Malaysia midnight and preserve totals on relist", async (t) => {
  const f = await fixture(
    t,
    JSON.stringify({
      version: 1,
      listings: [
        {
          ...input(),
          id: "myvi-2021",
          status: "live",
          bids: 20,
          currentBid: 44000,
          endsAt: Date.now() + 2 * 86400000,
        },
      ],
      photos: [],
    }),
  )
  const csv = "/api/admin/reports/auctions.csv"
  const { serverTime, adminReport: initial } = await f.snapshot()
  const midnight = Date.parse(initial.date + "T00:00:00+08:00") + 86400000
  f.advance(midnight - serverTime - 1)
  assert.equal(initial.totals.users, 10)
  assert.equal(
    initial.days.reduce((total, day) => total + day.users, 0),
    10,
  )
  assert.equal(initial.totals.bidsToday, 0)
  assert.equal(initial.auctions[0].bidCount, 0)
  assert.equal(initial.auctions[0].bidPrice, 40000)

  const pending = await fetch(f.url + "/api/listings", {
    method: "POST",
    headers: await f.headers("owner"),
    body: JSON.stringify(input({ variant: "Pending private variant" })),
  })
  assert.equal(pending.status, 201)
  const car = await f.create({ variant: '=Sport, "AV"' })
  await f.request("POST", `/auctions/${car.id}/bids`, { amount: 40100 })
  const before = (await f.snapshot()).adminReport
  assert.equal(before.totals.bidsToday, 1)
  assert.equal(before.totals.activeAuctions, 2)
  assert.equal(before.queues.moderation, 1)
  assert.equal(before.auctions.length, 2)

  const exported = await fetch(f.url + csv, {
    headers: await f.headers("operator"),
  })
  assert.equal(exported.status, 200)
  assert.match(exported.headers.get("content-type"), /^text\/csv\b/)
  assert.equal(
    exported.headers.get("content-disposition").replaceAll('"', ""),
    `attachment; filename=ebidcar-auctions-${initial.date}.csv`,
  )
  const records = await exported.text()
  assert.match(records, /"myvi-2021",.*50000,40000,0,"live"/)
  assert.ok(
    records.includes(
      `"${car.id}",2021,"Perodua","Myvi","'=Sport, ""AV""",50000,40100,1,"live"`,
    ),
  )
  assert.ok(!records.includes(f.id("you")))
  assert.ok(!records.includes("Pending private variant"))

  for (const [headers, expected] of [
    [{}, 401],
    [await f.headers("you"), 403],
    [await f.headers("owner"), 403],
  ]) {
    assert.equal((await fetch(f.url + csv, { headers })).status, expected)
    const response = await fetch(f.url + "/api/listings", { headers })
    assert.ok(!Object.hasOwn(await response.json(), "adminReport"))
  }

  f.advance(1)
  const afterMidnight = (await f.snapshot()).adminReport
  assert.equal(afterMidnight.days.at(-2).date, initial.date)
  assert.equal(afterMidnight.days.at(-2).bids, 1)
  assert.equal(afterMidnight.totals.bidsToday, 0)
  await f.request("POST", `/auctions/${car.id}/demo`, { action: "end" })
  await f.request("POST", `/auctions/${car.id}/demo`, { action: "relist" })
  await f.restart()
  const relisted = (await f.snapshot()).adminReport
  assert.equal(relisted.auctions.find((row) => row.id === car.id).bidCount, 0)
  assert.equal(relisted.days.at(-2).bids, 1)
  assert.equal(relisted.totals.bidsToday, 0)
})

test("version-one migration preserves listings/photos, backs up the original, and disables implicit Buy Now", async (t) => {
  const legacy = JSON.stringify({
    version: 1,
    listings: [
      {
        ...input(),
        id: "existing-seller-car",
        managedBy: "demo-seller",
        status: "live",
        bids: 1,
        currentBid: 40000,
        endsAt: Date.now() + 86400000,
      },
    ],
    photos: [{ id: "photo-metadata", url: "/uploads/photos/saved.webp" }],
  })
  const f = await fixture(t, legacy)
  const state = await f.snapshot()
  assert.equal(state.listings.length, 1)
  assert.equal(state.listings[0].buyNowEnabled, false)
  assert.deepEqual(state.listings[0].photos, ["d"])
  assert.equal(state.rooms["existing-seller-car"].genuineBidCount, 0)
  assert.equal(state.rooms["existing-seller-car"].bidCount, 0)
  assert.equal(
    await readFile(
      path.join(f.directory, "marketplace.v1.backup.json"),
      "utf8",
    ),
    legacy,
  )
  const saved = JSON.parse(
    await readFile(path.join(f.directory, "marketplace.json"), "utf8"),
  )
  assert.equal(saved.version, 2)
  assert.equal(saved.photos[0].id, "photo-metadata")
  await f.restart()
  assert.equal((await f.snapshot()).listings[0].buyNowEnabled, false)
})
