import assert from "node:assert/strict"
import test from "node:test"
import { once } from "node:events"
import { randomUUID } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { io } from "socket.io-client"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { DEPOSIT_WINDOW } from "../shared/auctions.js"

const PREFIX = "ebidcar-activity-test-"
async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  let server,
    repository,
    url,
    now = Date.now()
  const start = async () => {
    repository = new LocalMarketplaceRepository({ directory, seeds: [] })
    server = createEbidcarServer({
      repository,
      now: () => now,
      estimatePrice: createPriceEstimator({ provider: "baseline" }),
    })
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
  const accounts = new AccountService(repository, { now: () => now })
  const identities = {}
  for (const [name, role] of [
    ["owner", "seller"],
    ["buyer", "buyer"],
    ["other", "buyer"],
    ["admin", "admin"],
  ]) {
    const user = await accounts.register(
      {
        name,
        email: `${name}@example.test`,
        password: "correct horse battery staple",
        role,
      },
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
    status = 200,
    extraHeaders,
  ) => {
    const response = await fetch(`${url}/api${endpoint}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Ebidcar-Request": "1",
        ...(identities[as] ? { Cookie: identities[as].cookie } : {}),
        ...extraHeaders,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const result = response.status === 204 ? null : await response.json()
    assert.equal(response.status, status, JSON.stringify(result))
    return result
  }
  let car = (
    await request(
      "owner",
      "POST",
      "/listings",
      {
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
      },
      201,
    )
  ).listing
  car = (
    await request("admin", "POST", `/admin/listing-reviews/${car.id}`, {
      decision: "approved",
      expectedRevision: car.moderation.revision,
      photoDetailsConfirmed: true,
    })
  ).listing
  const snapshot = (as) => request(as, "GET", "/listings")
  const open = async (as = "buyer") =>
    (await request(as, "POST", "/conversations", { carId: car.id }, 201))
      .threadId
  const send = (
    as,
    id,
    text,
    clientMessageId = randomUUID(),
    extra = {},
    status = 200,
  ) =>
    request(
      as,
      "POST",
      `/conversations/${encodeURIComponent(id)}/messages`,
      { text, clientMessageId, ...extra },
      status,
    )
  return {
    request,
    car,
    open,
    send,
    snapshot,
    identities,
    advance: (ms) => {
      now += ms
    },
    restart: async () => {
      await stop()
      await start()
    },
    get url() {
      return url
    },
    get repository() {
      return repository
    },
  }
}

test("private chat reaches another session, deduplicates retries, and survives restart with exact unread positions", async (t) => {
  const f = await fixture(t),
    id = await f.open()
  const socket = io(f.url, { transports: ["websocket"], reconnection: false })
  t.after(() => socket.disconnect())
  await once(socket, "connect")
  const changed = once(socket, "marketplace:changed")
  const requestId = randomUUID()
  const sent = await f.send(
    "buyer",
    id,
    "Is the service history complete?",
    requestId,
    { as: "seller", buyer: f.identities.other.user.id },
  )
  assert.equal(sent.result.ok, true)
  assert.equal(sent.snapshot.activity.threads[id].msgs.at(-1).from, "buyer")
  assert.deepEqual(await changed, []) // No private message content on the public invalidation.
  await f.send("buyer", id, "Is the service history complete?", requestId)
  await f.send("buyer", id, "Different text", requestId, {}, 409)
  let seller = await f.snapshot("owner")
  assert.equal(seller.activity.threads[id].msgs.length, 2)
  assert.equal(seller.activity.threads[id].unread.seller, 1)
  assert.equal(
    seller.activity.notifications.filter((row) => row.type === "message")
      .length,
    1,
  )
  const oldSequence = seller.activity.threads[id].msgs.at(-1).sequence
  await f.send("buyer", id, "Can I arrange an inspection?") // Same timestamp, different sequence.
  await f.request("owner", "POST", `/conversations/${id}/read`, {
    through: oldSequence,
  })
  seller = await f.snapshot("owner")
  assert.equal(seller.activity.threads[id].unread.seller, 1)
  assert.equal(
    seller.activity.notifications.filter(
      (row) => row.type === "message" && !row.read,
    ).length,
    1,
  )
  assert.deepEqual((await f.snapshot("other")).activity.threads, {})
  assert.deepEqual((await f.snapshot()).activity.threads, {})
  assert.deepEqual((await f.snapshot("admin")).activity.threads, {})
  await f.send("other", id, "Intrusion", randomUUID(), {}, 404)
  await f.request(
    "other",
    "POST",
    `/conversations/${id}/read`,
    { through: 2 },
    404,
  )
  await f.request("owner", "POST", "/conversations", { carId: f.car.id }, 403)
  await f.request(null, "POST", "/conversations", { carId: f.car.id }, 401)
  await f.request(
    "buyer",
    "POST",
    `/conversations/${id}/read`,
    { through: 999 },
    400,
  )
  await f.send("buyer", id, "x".repeat(2001), randomUUID(), {}, 400)
  await f.send("buyer", id, "Hi", "invalid", {}, 400)
  await f.send("owner", id, "Yes, all services are recorded.")
  const buyer = await f.snapshot("buyer")
  assert.equal(buyer.activity.threads[id].unread.buyer, 1)
  assert.ok(!JSON.stringify(buyer.activity).includes("clientMessageId"))
  assert.ok(!JSON.stringify(buyer.activity).includes("senderId"))
  await f.restart()
  assert.deepEqual((await f.snapshot("buyer")).activity, buyer.activity)
  await f.send("buyer", id, "Is the service history complete?", requestId)
  assert.equal((await f.snapshot("buyer")).activity.threads[id].msgs.length, 4)
})

test("contact restrictions and message rate limits are server-owned; paid progress and both consents unlock contacts", async (t) => {
  const f = await fixture(t),
    id = await f.open()
  for (const text of [
    "Call +60 12-345 6789",
    "me@example.com",
    "https://example.com",
  ]) {
    const result = await f.send("buyer", id, text)
    assert.equal(result.result.ok, false)
    assert.equal(result.snapshot.activity.threads[id].msgs.length, 1)
  }
  await f.restart()
  assert.equal(
    (await f.snapshot("buyer")).activity.chatRestriction.until > 0,
    true,
  )
  assert.equal((await f.send("buyer", id, "Hello")).result.kind, "locked")
  f.advance(45001)
  assert.equal((await f.send("buyer", id, "Hello")).result.ok, true)
  await f.request("buyer", "POST", `/auctions/${f.car.id}/buy-now`, {
    expectedPrice: 48000,
  })
  await f.request("buyer", "POST", `/auctions/${f.car.id}/demo`, {
    action: "pay-deposit",
    method: "FPX",
  })
  for (const as of ["buyer", "owner"])
    assert.equal(
      (await f.snapshot(as)).activity.notifications.filter((row) =>
        row.text.startsWith("Demo deposit paid"),
      ).length,
      1,
    )
  await f.request("buyer", "POST", `/auctions/${f.car.id}/demo`, {
    action: "pay-deposit",
    method: "FPX",
  })
  assert.equal(
    (await f.snapshot("owner")).activity.notifications.filter((row) =>
      row.text.startsWith("Demo deposit paid"),
    ).length,
    1,
  )
  assert.equal((await f.send("buyer", id, "me@example.com")).result.ok, false)
  await f.request("owner", "POST", `/auctions/${f.car.id}/demo`, {
    action: "advance",
  })
  await f.request("owner", "POST", `/auctions/${f.car.id}/demo`, {
    action: "consent",
    as: "seller",
    value: true,
  })
  await f.request("buyer", "POST", `/auctions/${f.car.id}/demo`, {
    action: "consent",
    as: "buyer",
    value: true,
  })
  assert.equal((await f.send("buyer", id, "me@example.com")).result.ok, true)
  assert.equal((await f.send("owner", id, "whatsapp me")).result.ok, true)
  f.advance(60001)
  for (let i = 0; i < 30; i++) await f.send("buyer", id, `Question ${i}`)
  await f.send("buyer", id, "Another question", randomUUID(), {}, 429)
  f.advance(60001)
  assert.equal((await f.send("buyer", id, "One more question")).result.ok, true)
})

test("reports persist, conceal the reporter from the other party, and reach an admin review queue", async (t) => {
  const f = await fixture(t),
    id = await f.open()
  await f.send("owner", id, "The service records are available.")
  const message = (await f.snapshot("buyer")).activity.threads[id].msgs.at(-1)
  const endpoint = `/conversations/${id}/messages/${message.id}/report`
  await f.request("other", "POST", endpoint, { reason: "Spam or scam" }, 404)
  await f.request("buyer", "POST", endpoint, { reason: "Invalid" }, 400)
  await f.request("owner", "POST", endpoint, { reason: "Spam or scam" }, 404)
  await f.request("buyer", "POST", endpoint, { reason: "Spam or scam" })
  await f.request("buyer", "POST", endpoint, { reason: "Spam or scam" })
  assert.equal(
    (await f.snapshot("buyer")).activity.threads[id].msgs.at(-1).reported,
    "Spam or scam",
  )
  assert.equal(
    (await f.snapshot("owner")).activity.threads[id].msgs.at(-1).reported,
    undefined,
  )
  await f.request("buyer", "GET", "/admin/message-reports", undefined, 403)
  await f.request(null, "GET", "/admin/message-reports", undefined, 401)
  const reports = (await f.request("admin", "GET", "/admin/message-reports"))
    .reports
  assert.equal(reports.length, 1)
  assert.equal(reports[0].message, message.text)
  assert.equal(reports[0].msgs, undefined)
  await f.request(
    "buyer",
    "POST",
    `/admin/message-reports/${reports[0].id}`,
    { status: "resolved" },
    403,
  )
  await f.request(
    "admin",
    "POST",
    `/admin/message-reports/${reports[0].id}`,
    { status: "invalid" },
    400,
  )
  await f.request("admin", "POST", `/admin/message-reports/${reports[0].id}`, {
    status: "resolved",
  })
  await f.request(
    "admin",
    "POST",
    `/admin/message-reports/${reports[0].id}`,
    { status: "dismissed" },
    409,
  )
  await f.restart()
  const reviewed = (await f.request("admin", "GET", "/admin/message-reports"))
    .reports[0]
  assert.equal(reviewed.status, "resolved")
  assert.equal(reviewed.reviewedBy, f.identities.admin.user.id)
})

test("favourites and bid, ending, reservation, expiry and demo-payment notifications persist for offline accounts", async (t) => {
  const f = await fixture(t),
    carId = f.car.id
  await f.request("buyer", "PUT", `/favourites/${carId}`, { saved: true })
  await f.request("buyer", "PUT", `/favourites/${carId}`, { saved: true })
  assert.deepEqual((await f.snapshot("buyer")).activity.favourites, [carId])
  assert.deepEqual((await f.snapshot("other")).activity.favourites, [])
  await f.request(
    "buyer",
    "PUT",
    `/favourites/${carId}`,
    { saved: "true" },
    400,
  )
  await f.request(null, "PUT", `/favourites/${carId}`, { saved: true }, 401)
  await f.request("buyer", "POST", `/auctions/${carId}/bids`, { amount: 45000 })
  await f.request("other", "POST", `/auctions/${carId}/bids`, { amount: 46000 })
  let buyer = await f.snapshot("buyer")
  assert.equal(
    buyer.activity.notifications.filter((row) => row.type === "outbid").length,
    1,
  )
  assert.equal(
    (await f.snapshot("owner")).activity.notifications.filter(
      (row) => row.type === "new_bid",
    ).length,
    2,
  )
  f.advance(86400000 - 9 * 60000)
  buyer = await f.snapshot("buyer")
  assert.equal(
    buyer.activity.notifications.filter((row) => row.type === "ending").length,
    1,
  )
  const notification = buyer.activity.notifications.find(
    (row) => row.type === "outbid",
  )
  await f.request(
    "other",
    "POST",
    `/notifications/${notification.id}/read`,
    {},
    404,
  )
  await f.request("buyer", "POST", `/notifications/${notification.id}/read`, {})
  f.advance(10 * 60000)
  const winner = await f.snapshot("other")
  assert.ok(
    winner.activity.notifications.some((row) =>
      row.text.startsWith("Auction won:"),
    ),
  )
  f.advance(DEPOSIT_WINDOW + 1)
  assert.ok(
    (await f.snapshot("other")).activity.notifications.some((row) =>
      row.text.includes("expired because"),
    ),
  )
  await f.request("owner", "POST", `/auctions/${carId}/demo`, {
    action: "offer-next",
  })
  assert.equal(
    (await f.snapshot("buyer")).activity.notifications.filter((row) =>
      row.text.startsWith("The seller offered you"),
    ).length,
    1,
  )
  await f.restart()
  buyer = await f.snapshot("buyer")
  assert.equal(
    buyer.activity.notifications.find((row) => row.id === notification.id).read,
    true,
  )
  assert.equal(
    buyer.activity.notifications.filter((row) => row.type === "ending").length,
    1,
  )
  await f.request("buyer", "POST", "/notifications/all/read", {
    audience: "buyer",
  })
  assert.ok(
    (await f.snapshot("buyer")).activity.notifications.every((row) => row.read),
  )
  assert.ok(
    (await f.snapshot("owner")).activity.notifications.some((row) => !row.read),
  )
  await f.request("buyer", "PUT", `/favourites/${carId}`, { saved: false })
  assert.deepEqual((await f.snapshot("buyer")).activity.favourites, [])
})

test("chat history survives listing deletion without leaking conversations or allowing new replies", async (t) => {
  const f = await fixture(t),
    id = await f.open()
  await f.send("buyer", id, "Any flood history?")
  await f.request("owner", "DELETE", `/listings/${f.car.id}`, undefined, 204)
  const snapshot = await f.snapshot("owner")
  assert.equal(snapshot.activity.threads[id].car.id, f.car.id)
  assert.equal(
    snapshot.activity.threads[id].msgs.at(-1).text,
    "Any flood history?",
  )
  await f.send("buyer", id, "Can we meet?", randomUUID(), {}, 409)
  assert.deepEqual((await f.snapshot("other")).activity.threads, {})
})

test("concurrent sends allocate unique sequences and a retried request creates one message and alert", async (t) => {
  const f = await fixture(t),
    id = await f.open(),
    requestId = randomUUID()
  await Promise.all([
    f.send("buyer", id, "Hello", requestId),
    f.send("buyer", id, "Hello", requestId),
    f.send("owner", id, "Welcome"),
  ])
  const state = await f.snapshot("buyer")
  assert.deepEqual(
    state.activity.threads[id].msgs.map((row) => row.sequence),
    [0, 1, 2],
  )
  assert.equal(
    (await f.snapshot("owner")).activity.notifications.filter(
      (row) => row.type === "message",
    ).length,
    1,
  )
  assert.equal(state.activity.notifications.length, 1)
})

test("seller application decisions notify only the applicant, persist and do not duplicate on refresh", async (t) => {
  const f = await fixture(t)
  const input = {
    name: "New Seller",
    city: "Selangor",
    phone: "+60123456789",
    type: "individual",
    description: "Selling my own car.",
    confirmed: true,
  }
  let application = (
    await f.request("other", "POST", "/seller-applications", input, 201)
  ).application
  await f.request(
    "admin",
    "POST",
    `/seller-applications/${application.id}/review`,
    { decision: "rejected", reason: "Please provide more details." },
  )
  assert.equal(
    (await f.snapshot("other")).activity.notifications[0].text,
    "Your seller application was rejected. View the reason and resubmit.",
  )
  application = (
    await f.request("other", "POST", "/seller-applications", input, 201)
  ).application
  await f.request(
    "admin",
    "POST",
    `/seller-applications/${application.id}/review`,
    { decision: "approved" },
  )
  await f.restart()
  const state = await f.snapshot("other")
  assert.equal(state.user.sellerApproved, true)
  assert.equal(state.activity.notifications.length, 2)
  assert.ok(
    state.activity.notifications.some(
      (row) => row.text === "Your seller profile was approved.",
    ),
  )
  assert.deepEqual((await f.snapshot("buyer")).activity.notifications, [])
  assert.deepEqual(
    (await f.snapshot("other")).activity.notifications,
    state.activity.notifications,
  )
})
