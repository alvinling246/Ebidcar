import assert from "node:assert/strict"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { io } from "socket.io-client"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { DEPOSIT_WINDOW, RESTRICTION } from "../shared/auctions.js"

const PREFIX = "ebidcar-deadline-test-"
const vehicle = {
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
  endsIn: 86400,
  photos: ["d"],
  buyNowEnabled: true,
  buyNowPrice: 48000,
}

async function fixture(t, { deadlineIntervalMs = 15 } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  let now = Date.now(),
    repository,
    server,
    url
  const identities = {}
  const start = async () => {
    repository = new LocalMarketplaceRepository({ directory, seeds: [] })
    server = createEbidcarServer({
      repository,
      now: () => now,
      deadlineIntervalMs: deadlineIntervalMs || undefined,
      estimatePrice: createPriceEstimator({ provider: "baseline" }),
    })
    server.httpServer.listen(0, "127.0.0.1")
    await once(server.httpServer, "listening")
    url = `http://127.0.0.1:${server.httpServer.address().port}`
  }
  const stop = async () => {
    if (server) await new Promise((resolve) => server.io.close(resolve))
    server = null
    await repository.snapshot()
  }
  t.after(async () => {
    await stop()
    const target = path.resolve(directory)
    assert.equal(path.dirname(target), path.resolve(tmpdir()))
    assert.ok(path.basename(target).startsWith(PREFIX))
    await rm(target, { recursive: true, force: true })
  })
  await start()
  const accounts = new AccountService(repository, { now: () => now })
  for (const [name, role] of [
    ["seller", "seller"],
    ["buyer", "buyer"],
    ["other", "buyer"],
    ["admin", "admin"],
  ]) {
    const user = await accounts.register(
      {
        name,
        role,
        email: `${name}@example.test`,
        password: "a long test passphrase",
      },
      { administrator: role !== "buyer" },
    )
    identities[name] = {
      user,
      cookie: `ebidcar_session=${(await accounts.issue(user.id)).token}`,
    }
  }
  const request = async (as, method, endpoint, body, expected = 200) => {
    const response = await fetch(`${url}/api${endpoint}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Ebidcar-Request": "1",
        Cookie: identities[as].cookie,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    const result = await response.json()
    assert.equal(response.status, expected, JSON.stringify(result))
    return result
  }
  const create = async ({ approve = true } = {}) => {
    const { listing } = await request(
      "seller",
      "POST",
      "/listings",
      vehicle,
      201,
    )
    if (!approve) return listing
    return (
      await request("admin", "POST", `/admin/listing-reviews/${listing.id}`, {
        decision: "approved",
        expectedRevision: listing.moderation.revision,
        photoDetailsConfirmed: true,
      })
    ).listing
  }
  // Repository reads never settle deadlines. A timeout here catches a worker
  // that only runs in HTTP handlers or depends on connected clients.
  const waitForState = async (condition, description) => {
    const timeout = Date.now() + 5000
    do {
      const state = await repository.snapshot()
      if (condition(state)) return state
      await delay(15)
    } while (Date.now() < timeout)
    assert.fail(`Timed out waiting for ${description}`)
  }
  return {
    create,
    identities,
    request,
    start,
    stop,
    waitForState,
    advanceTo: (timestamp) => {
      now = timestamp
    },
    snapshot: () => repository.snapshot(),
    get url() {
      return url
    },
  }
}

const alerts = (state, car, user, type) =>
  (state.activity?.notifications ?? []).filter(
    (row) =>
      row.carId === car.id && row.userId === user.id && row.type === type,
  )

test("scheduler sends one favourite reminder and expires an automatically awarded auction with no clients", async (t) => {
  const f = await fixture(t)
  const car = await f.create(),
    pending = await f.create({ approve: false })
  const { buyer, seller } = f.identities
  await f.request("buyer", "PUT", `/favourites/${car.id}`, { saved: true })
  await f.request("buyer", "POST", `/auctions/${car.id}/bids`, {
    amount: 46000,
  })

  f.advanceTo(car.endsAt - 9 * 60000)
  const reminded = await f.waitForState(
    (state) => alerts(state, car, buyer.user, "ending").length > 0,
    "the ending-soon alert",
  )
  assert.equal(reminded.auctions[car.id].status, "live")
  await Promise.all([
    f.request("buyer", "GET", "/listings"),
    f.request("seller", "GET", "/listings"),
  ])
  assert.equal(alerts(await f.snapshot(), car, buyer.user, "ending").length, 1)

  f.advanceTo(car.endsAt)
  const awarded = await f.waitForState(
    (state) => state.orders[car.id]?.status === "pending",
    "the winner's reservation",
  )
  const order = awarded.orders[car.id]
  assert.equal(order.buyer, buyer.user.id)
  assert.equal(order.amount, 46000)
  assert.equal(order.createdAt, car.endsAt)
  assert.equal(order.dueAt, car.endsAt + DEPOSIT_WINDOW)
  assert.equal(awarded.auctions[car.id].result, "reserve_met")
  assert.equal(alerts(awarded, car, buyer.user, "ending").length, 1)
  for (const { user } of [buyer, seller])
    assert.equal(alerts(awarded, car, user, "deposit").length, 1)

  f.advanceTo(order.dueAt)
  const expired = await f.waitForState(
    (state) => state.orders[car.id]?.status === "expired",
    "the expired deposit",
  )
  assert.equal(expired.orders[car.id].id, order.id)
  assert.equal(expired.auctions[car.id].result, "deposit_expired")
  assert.deepEqual(expired.restrictions[buyer.user.id], {
    until: order.dueAt + RESTRICTION,
    warnings: 1,
  })
  for (const { user } of [buyer, seller])
    assert.equal(alerts(expired, car, user, "deposit").length, 2)
  assert.equal(expired.auctions[pending.id].status, "pending_review")
  assert.equal(expired.auctions[pending.id].endsAt, null)
})

test("startup catches up across both deadlines, keeps original times and does not replay alerts", async (t) => {
  const f = await fixture(t)
  const car = await f.create()
  const { buyer, seller, other } = f.identities
  await f.request("other", "POST", `/auctions/${car.id}/bids`, {
    amount: 44000,
  })
  await f.request("buyer", "POST", `/auctions/${car.id}/bids`, {
    amount: 45000,
  })
  await f.stop()
  f.advanceTo(car.endsAt + DEPOSIT_WINDOW + 60000)
  await f.start()
  const caughtUp = await f.waitForState(
    (state) => state.orders[car.id]?.status === "expired",
    "startup catch-up",
  )
  const order = caughtUp.orders[car.id]
  assert.equal(order.kind, "won")
  assert.equal(order.buyer, buyer.user.id)
  assert.equal(order.createdAt, car.endsAt)
  assert.equal(order.dueAt, car.endsAt + DEPOSIT_WINDOW)
  assert.equal(caughtUp.restrictions[buyer.user.id].warnings, 1)
  for (const { user } of [buyer, seller]) {
    const list = alerts(caughtUp, car, user, "deposit")
    assert.equal(list.length, 1)
    assert.equal(list[0].at, order.dueAt)
  }
  const losingResult = alerts(caughtUp, car, other.user, "result")
  assert.equal(losingResult.length, 1)
  assert.equal(losingResult[0].at, car.endsAt)
  await f.stop()
  await f.start()
  // Interleave worker ticks and the recovery path used by API snapshots.
  await Promise.all([
    f.request("seller", "GET", "/listings"),
    f.request("buyer", "GET", "/listings"),
  ])
  const restored = await f.snapshot()
  assert.deepEqual(restored.orders[car.id], order)
  assert.deepEqual(restored.restrictions, caughtUp.restrictions)
  assert.deepEqual(
    restored.activity.notifications,
    caughtUp.activity.notifications,
  )
})

test("a server deadline wins a late bid race and broadcasts the reserve-not-met result", async (t) => {
  const f = await fixture(t)
  const car = await f.create(),
    empty = await f.create()
  const { buyer, seller } = f.identities
  await f.request("buyer", "POST", `/auctions/${car.id}/bids`, {
    amount: 41000,
  })
  const socket = io(f.url, { transports: ["websocket"], reconnection: false })
  t.after(() => socket.disconnect())
  const timeout = AbortSignal.timeout(5000)
  await once(socket, "connect", { signal: timeout })
  const changed = once(socket, "marketplace:changed", { signal: timeout })

  f.advanceTo(car.endsAt)
  const [, event] = await Promise.all([
    f.request(
      "buyer",
      "POST",
      `/auctions/${car.id}/bids`,
      { amount: 46000 },
      409,
    ),
    changed,
  ])
  assert.deepEqual(event, [])
  const closed = await f.waitForState(
    (state) => state.auctions[empty.id].ended && state.auctions[car.id].ended,
    "both auctions to close",
  )
  assert.equal(closed.auctions[car.id].result, "reserve_not_met")
  assert.equal(closed.auctions[car.id].genuineBidCount, 1)
  assert.equal(closed.auctions[empty.id].result, "no_customer_bids")
  assert.equal(closed.orders[car.id], undefined)
  assert.equal(closed.orders[empty.id], undefined)
  for (const { user } of [buyer, seller]) {
    const result = alerts(closed, car, user, "result").filter(
      (row) => row.at === car.endsAt,
    )
    assert.equal(result.length, 1)
  }
  assert.equal(
    alerts(closed, empty, seller.user, "result").filter(
      (row) => row.at === empty.endsAt,
    ).length,
    1,
  )
  assert.equal(alerts(closed, empty, buyer.user, "result").length, 0)
})

test("a rejected late bid persists the deadline transition before responding without the worker", async (t) => {
  const f = await fixture(t, { deadlineIntervalMs: 0 })
  const car = await f.create()
  const { buyer } = f.identities
  await f.request("buyer", "POST", `/auctions/${car.id}/bids`, {
    amount: 45000,
  })
  f.advanceTo(car.endsAt)
  assert.equal((await f.snapshot()).auctions[car.id].status, "live")

  await f.request(
    "buyer",
    "POST",
    `/auctions/${car.id}/bids`,
    { amount: 46000 },
    409,
  )
  const settled = await f.snapshot()
  assert.equal(settled.auctions[car.id].genuineBidCount, 1)
  assert.equal(settled.orders[car.id].amount, 45000)
  assert.equal(settled.orders[car.id].createdAt, car.endsAt)
  assert.equal(alerts(settled, car, buyer.user, "deposit").length, 1)
})
