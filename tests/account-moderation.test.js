import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { DEPOSIT_WINDOW } from "../shared/auctions.js"

const PREFIX = "ebidcar-account-moderation-"
const PASSWORD = "an isolated account test passphrase"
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
const baseline = createPriceEstimator({ provider: "baseline" })

async function fixture(t, estimatePrice = baseline) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  let now = Date.now()
  let server, url, repository
  const start = async () => {
    repository = new LocalMarketplaceRepository({ directory, seeds: [] })
    server = createEbidcarServer({ repository, now: () => now, estimatePrice })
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
    assert.equal(path.dirname(directory), path.resolve(tmpdir()))
    assert.ok(path.basename(directory).startsWith(PREFIX))
    await rm(directory, { recursive: true, force: true })
  })
  await start()
  const accounts = new AccountService(repository, { now: () => now })
  const identities = {}
  for (const [name, role] of [
    ["admin", "admin"],
    ["seller", "seller"],
    ["buyer", "buyer"],
    ["other", "buyer"],
  ]) {
    const user = await accounts.register(
      { name, email: `${name}@example.test`, password: PASSWORD, role },
      { administrator: role !== "buyer" },
    )
    identities[name] = {
      user,
      cookie: `ebidcar_session=${(await accounts.issue(user.id)).token}`,
    }
  }

  const request = async (
    as,
    method,
    endpoint,
    body,
    expected = 200,
    headers,
  ) => {
    const response = await fetch(`${url}/api${endpoint}`, {
      method,
      headers: {
        "X-Ebidcar-Request": "1",
        ...(body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        ...(as ? { Cookie: identities[as].cookie } : {}),
        ...headers,
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    })
    const result = response.status === 204 ? null : await response.json()
    if (Array.isArray(expected))
      assert.ok(
        expected.includes(response.status),
        `${method} ${endpoint}: ${JSON.stringify(result)}`,
      )
    else
      assert.equal(
        response.status,
        expected,
        `${method} ${endpoint}: ${JSON.stringify(result)}`,
      )
    return { result, status: response.status }
  }
  const moderate = (
    name,
    action,
    reason,
    expectedVersion,
    expected = 200,
    as = "admin",
    headers,
  ) =>
    request(
      as,
      "POST",
      `/admin/users/${identities[name].user.id}/status`,
      { action, reason, expectedVersion },
      expected,
      headers,
    )
  const createListing = async (approved = true) => {
    const { listing } = (
      await request("seller", "POST", "/listings", vehicle, 201)
    ).result
    if (!approved) return listing
    return (
      await request("admin", "POST", `/admin/listing-reviews/${listing.id}`, {
        decision: "approved",
        expectedRevision: listing.moderation.revision,
        photoDetailsConfirmed: true,
      })
    ).result.listing
  }
  return {
    request,
    moderate,
    createListing,
    identities,
    advanceTo: (time) => {
      now = time
    },
    restart: async () => {
      await stop()
      await start()
    },
  }
}

test("administrators review actual users and serialize moderation with private durable history", async (t) => {
  const f = await fixture(t)
  const { admin, buyer, seller } = f.identities
  const reason = "Repeatedly disrupted demo bidding."
  await f.request(null, "GET", "/admin/users", undefined, 401)
  await f.request("buyer", "GET", "/admin/users", undefined, 403)
  const before = (await f.request("admin", "GET", "/admin/users")).result
  assert.deepEqual(
    new Set(before.users.map((user) => user.email)),
    new Set(Object.values(f.identities).map(({ user }) => user.email)),
  )
  assert.equal(
    before.users.find(({ id }) => id === seller.user.id).sellerApproved,
    true,
  )
  assert.deepEqual(before.history, [])
  assert.equal(
    before.users.find(({ id }) => id === buyer.user.id).suspension,
    null,
  )
  for (const record of before.users) {
    for (const property of [
      "password",
      "passwordHash",
      "sessions",
      "tokenHash",
    ])
      assert.equal(Object.hasOwn(record, property), false)
  }
  await f.moderate("buyer", "suspend", reason, 0, 403, "seller")
  await f.moderate("buyer", "suspend", reason, 0, 403, "admin", {
    "Sec-Fetch-Site": "cross-site",
  })
  await f.moderate("admin", "suspend", reason, 0, 403)
  await f.moderate("buyer", "delete", reason, 0, 400)
  await f.moderate("buyer", "suspend", "   ", 0, 400)
  await f.moderate("buyer", "suspend", reason, "0", 400)

  const concurrent = await Promise.all([
    f.moderate("buyer", "suspend", reason, 0, [200, 409]),
    f.moderate("buyer", "suspend", reason, 0, [200, 409]),
  ])
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 409])
  const result = concurrent.find(({ status }) => status === 200).result
  const target = result.users.find(({ id }) => id === buyer.user.id)
  assert.equal(target.role, buyer.user.role)
  assert.equal(target.moderationVersion, 1)
  assert.equal(target.suspension.reason, reason)
  assert.ok(Number.isFinite(target.suspension.at))
  assert.equal(result.history.length, 1)
  const [record] = result.history
  assert.equal(record.userId, buyer.user.id)
  assert.equal(record.accountName, buyer.user.name)
  assert.equal(record.action, "suspended")
  assert.equal(record.reason, reason)
  assert.equal(record.at, target.suspension.at)
  assert.deepEqual(record.reviewedBy, {
    id: admin.user.id,
    name: admin.user.name,
  })

  await f.restart()
  const restored = (await f.request("admin", "GET", "/admin/users")).result
  assert.deepEqual(restored, result)
  const session = (await f.request("buyer", "GET", "/auth/session")).result.user
  assert.deepEqual(session.suspension, target.suspension)
  const signedIn = (
    await f.request(null, "POST", "/auth/login", {
      email: buyer.user.email,
      password: PASSWORD,
    })
  ).result.user
  assert.deepEqual(signedIn.suspension, target.suspension)
  const snapshot = (await f.request("buyer", "GET", "/listings")).result
  assert.deepEqual(snapshot.user.suspension, target.suspension)
  assert.equal(snapshot.activity.notifications.length, 1)
  const [notification] = snapshot.activity.notifications
  assert.equal(notification.audience, "account")
  assert.equal(notification.type, "result")
  assert.equal(notification.to, "/account")
  assert.equal(notification.detail, reason)
  for (const viewer of [null, "other"]) {
    const view = (await f.request(viewer, "GET", "/listings")).result
    assert.equal(JSON.stringify(view).includes(reason), false)
    assert.equal(JSON.stringify(view).includes(buyer.user.email), false)
    assert.equal(view.activity.notifications.length, 0)
  }
  await f.moderate("buyer", "reinstate", "", 1, 400)
  await f.moderate("buyer", "reinstate", "Resolved.", 0, 409)
  const reinstated = (await f.moderate("buyer", "reinstate", "Resolved.", 1))
    .result
  assert.equal(reinstated.history.length, 2)
  assert.ok(
    reinstated.history.some(
      (entry) => entry.action === "reinstated" && entry.reason === "Resolved.",
    ),
  )
  assert.equal(
    reinstated.users.find(({ id }) => id === buyer.user.id).moderationVersion,
    2,
  )
  assert.equal(
    (await f.request("buyer", "GET", "/auth/session")).result.user.suspension,
    null,
  )
  assert.equal(
    (
      await f.request("buyer", "GET", "/listings")
    ).result.activity.notifications.filter((row) => row.audience === "account")
      .length,
    2,
  )
})

test("suspension stops new marketplace actions and keeps existing transactions and conversation history accessible", async (t) => {
  const f = await fixture(t)
  const reserved = await f.createListing()
  const live = await f.createListing()
  const pending = await f.createListing(false)
  const thread = (
    await f.request(
      "buyer",
      "POST",
      "/conversations",
      { carId: reserved.id },
      201,
    )
  ).result.threadId
  const send = (name, text, status = 200, clientMessageId = randomUUID()) =>
    f.request(
      name,
      "POST",
      `/conversations/${encodeURIComponent(thread)}/messages`,
      { text, clientMessageId },
      status,
    )
  const message = "May I see the service record?"
  const messageId = randomUUID()
  await send("buyer", message, 200, messageId)
  const purchase = (
    await f.request("buyer", "POST", `/auctions/${reserved.id}/buy-now`, {
      expectedPrice: 48000,
    })
  ).result.orders[reserved.id]
  await f.moderate("buyer", "suspend", "Investigating buyer activity.", 0)
  await f.moderate("seller", "suspend", "Investigating seller activity.", 0)

  const replayedMessage = await send("buyer", message, 200, messageId)
  assert.equal(
    replayedMessage.result.snapshot.activity.threads[thread].msgs.filter(
      ({ text }) => text === message,
    ).length,
    1,
  )
  const replayedPurchase = (
    await f.request("buyer", "POST", `/auctions/${reserved.id}/buy-now`, {
      expectedPrice: 48000,
    })
  ).result.orders[reserved.id]
  assert.deepEqual(replayedPurchase, purchase)
  await f.request(
    "admin",
    "POST",
    `/admin/listing-reviews/${pending.id}`,
    {
      decision: "approved",
      expectedRevision: pending.moderation.revision,
      photoDetailsConfirmed: true,
    },
    409,
  )
  await f.request(
    "buyer",
    "POST",
    `/auctions/${live.id}/bids`,
    { amount: 45000 },
    403,
  )
  await f.request(
    "buyer",
    "POST",
    `/auctions/${live.id}/buy-now`,
    { expectedPrice: 48000 },
    403,
  )
  await f.request("buyer", "POST", "/conversations", { carId: live.id }, 403)
  await f.request(
    "buyer",
    "POST",
    "/seller-applications",
    {
      name: "Buyer",
      city: "Kuala Lumpur",
      phone: "+60123456789",
      type: "individual",
      description: "Selling my own vehicle.",
      confirmed: true,
    },
    403,
  )
  await send("buyer", "Follow-up from buyer", 403)
  await send("seller", "Response from seller", 403)
  await f.request("seller", "POST", "/listings", vehicle, 403)
  await f.request(
    "seller",
    "PATCH",
    `/listings/${live.id}`,
    { price: 51500 },
    403,
  )
  await f.request("seller", "DELETE", `/listings/${pending.id}`, undefined, 403)
  await f.request(
    "seller",
    "POST",
    `/listings/${pending.id}/resubmit`,
    { ...vehicle, expectedRevision: pending.moderation.revision },
    403,
  )
  await f.request("seller", "POST", "/uploads/photos", new FormData(), 403)
  assert.equal(
    (await f.request("buyer", "GET", "/listings")).result.activity.threads[
      thread
    ].msgs.at(-1).text,
    "May I see the service record?",
  )
  const read = (await f.request("buyer", "GET", "/listings")).result.orders[
    reserved.id
  ]
  assert.deepEqual(read, purchase)
  const paid = (
    await f.request("buyer", "POST", `/auctions/${reserved.id}/demo`, {
      action: "pay-deposit",
      method: "FPX",
    })
  ).result.orders[reserved.id]
  assert.equal(paid.id, purchase.id)
  assert.equal(paid.status, "paid")
  const progressed = (
    await f.request("seller", "POST", `/auctions/${reserved.id}/demo`, {
      action: "advance",
    })
  ).result.orders[reserved.id]
  assert.equal(progressed.step, paid.step + 1)
  await f.request("buyer", "POST", `/auctions/${reserved.id}/demo`, {
    action: "consent",
    as: "buyer",
    value: true,
  })
  const complete = (
    await f.request("seller", "POST", `/auctions/${reserved.id}/demo`, {
      action: "consent",
      as: "seller",
      value: true,
    })
  ).result.orders[reserved.id]
  assert.equal(complete.buyerConsent, true)
  assert.equal(complete.sellerConsent, true)
  await f.moderate("buyer", "reinstate", "Investigation complete.", 1)
  const resumed = (
    await f.request("buyer", "POST", `/auctions/${live.id}/bids`, {
      amount: 45000,
    })
  ).result
  assert.equal(resumed.rooms[live.id].highBidder, f.identities.buyer.user.id)
})

test("suspension preserves accepted bids and allows declining, but not accepting, a new offer", async (t) => {
  const f = await fixture(t)
  const car = await f.createListing()
  for (const [name, amount] of [
    ["buyer", 45000],
    ["other", 46000],
  ])
    await f.request(name, "POST", `/auctions/${car.id}/bids`, { amount })
  await f.moderate("other", "suspend", "Reviewing account activity.", 0)
  f.advanceTo(car.endsAt)
  const awarded = (await f.request("other", "GET", "/listings")).result.orders[
    car.id
  ]
  assert.equal(awarded.buyer, f.identities.other.user.id)
  assert.equal(awarded.amount, 46000)
  f.advanceTo(car.endsAt + DEPOSIT_WINDOW)
  await f.request("seller", "POST", `/auctions/${car.id}/demo`, {
    action: "offer-next",
  })
  await f.moderate("buyer", "suspend", "Reviewing account activity.", 0)
  await f.request(
    "buyer",
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "respond-offer", accept: true },
    403,
  )
  const declined = (
    await f.request("buyer", "POST", `/auctions/${car.id}/demo`, {
      action: "respond-offer",
      accept: false,
    })
  ).result
  assert.equal(declined.offers[car.id].status, "declined")
  assert.equal(
    (await f.request("seller", "GET", "/listings")).result.orders[car.id].id,
    awarded.id,
  )
})

test("a listing request already in progress cannot commit after its seller is suspended", async (t) => {
  const started = Promise.withResolvers()
  const release = Promise.withResolvers()
  const f = await fixture(t, async (input) => {
    started.resolve()
    await release.promise
    return baseline(input)
  })
  const listing = f.request("seller", "POST", "/listings", vehicle, 403)
  try {
    await Promise.race([
      started.promise,
      listing.then(() =>
        assert.fail("Pricing must start before the suspension"),
      ),
    ])
    await f.moderate("seller", "suspend", "Reviewing seller activity.", 0)
  } finally {
    release.resolve()
  }
  await listing
  const seller = (await f.request("seller", "GET", "/listings")).result
  assert.deepEqual(seller.listings, [])
})
