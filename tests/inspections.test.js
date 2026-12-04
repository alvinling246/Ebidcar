import assert from "node:assert/strict"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { INSPECTION_WINDOW } from "../shared/auctions.js"

const PREFIX = "ebidcar-inspection-test-"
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
async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  let now = Date.now(),
    server,
    repository,
    base
  const start = async () => {
    repository = new LocalMarketplaceRepository({ directory, seeds: [] })
    server = createEbidcarServer({
      repository,
      now: () => now,
      deadlineIntervalMs: 20,
      estimatePrice: createPriceEstimator({ provider: "baseline" }),
    })
    server.httpServer.listen(0, "127.0.0.1")
    await once(server.httpServer, "listening")
    base = `http://127.0.0.1:${server.httpServer.address().port}/api`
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
  const cookies = {}
  for (const [label, role] of [
    ["owner", "seller"],
    ["buyer", "buyer"],
    ["other", "buyer"],
    ["admin", "admin"],
  ]) {
    const account = await accounts.register(
      {
        name: label,
        role,
        email: `${label}@example.test`,
        password: "inspection test password",
      },
      { administrator: role !== "buyer" },
    )
    cookies[label] =
      `ebidcar_session=${(await accounts.issue(account.id)).token}`
  }
  const request = (
    role,
    endpoint,
    body,
    method = body === undefined ? "GET" : "POST",
  ) =>
    fetch(base + endpoint, {
      method,
      body:
        body instanceof FormData
          ? body
          : body === undefined
            ? undefined
            : JSON.stringify(body),
      headers: {
        ...(cookies[role] ? { Cookie: cookies[role] } : {}),
        "X-Ebidcar-Request": "1",
        ...(body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
      },
      signal: AbortSignal.timeout(5000),
    })
  const json = async (role, endpoint, body, expected = 200, method) => {
    const response = await request(role, endpoint, body, method)
    const payload = await response.json()
    assert.equal(response.status, expected, JSON.stringify(payload))
    return payload
  }
  const { listing } = await json("owner", "/listings", vehicle, 201)
  const carId = listing.id
  await json("admin", `/admin/listing-reviews/${carId}`, {
    decision: "approved",
    expectedRevision: listing.moderation.revision,
    photoDetailsConfirmed: true,
  })
  const demo = (role, action, fields = {}, expected) =>
    json(role, `/auctions/${carId}/demo`, { action, ...fields }, expected)
  const buy = await json("buyer", `/auctions/${carId}/buy-now`, {
    expectedPrice: 48000,
  })
  const orderId = buy.orders[carId].id
  const paid = await demo("buyer", "pay-deposit", {
    method: "Demo card",
    orderId,
  })
  const action = (role, value, expected, id = orderId) =>
    json(
      role,
      `/auctions/${carId}/inspection`,
      { action: value, orderId: id, as: "seller" },
      expected,
    )
  const review = (role, decision, expected, id = orderId) =>
    json(
      role,
      `/admin/inspection-disputes/${carId}`,
      { decision, orderId: id, reason: "Checked the inspection evidence." },
      expected,
    )
  const report = (
    role,
    expected,
    {
      attached = true,
      type = "application/pdf",
      content = "%PDF-1.7\nInspection example\n%%EOF",
    } = {},
  ) => {
    const form = new FormData()
    form.append("orderId", orderId)
    form.append("description", "The workshop found undisclosed flood damage.")
    if (attached)
      form.append(
        "evidence",
        new Blob([content], { type }),
        "workshop-report.pdf",
      )
    return json(role, `/auctions/${carId}/inspection/report`, form, expected)
  }
  return {
    carId,
    orderId,
    paid,
    json,
    request,
    demo,
    action,
    review,
    report,
    snapshot: () => repository.snapshot(),
    restart: async (time) => {
      await stop()
      now = time
      await start()
    },
    advanceTo: (time) => {
      now = time
    },
  }
}

test("inspection appointments require the other participant's agreement and persist across rescheduling and restart", async (t) => {
  const f = await fixture(t)
  const { carId, orderId } = f
  const { paidAt } = f.paid.orders[carId]
  const endpoint = `/auctions/${carId}/inspection`
  const propose = (role, expectedVersion, hours, location, status = 200) =>
    f.json(
      role,
      endpoint,
      {
        action: "propose-appointment",
        orderId,
        expectedVersion,
        startsAt: paidAt + hours * 3600000,
        location,
        as: "admin",
      },
      status,
    )
  const accept = (role, expectedVersion, status = 200) =>
    f.json(
      role,
      endpoint,
      { action: "accept-appointment", orderId, expectedVersion },
      status,
    )
  const appointment = (data) => data.orders[carId].inspection.appointment
  await propose("other", 0, 3, "Unauthorized location", 403)
  await propose("admin", 0, 3, "Unauthorized location", 403)
  await propose("buyer", 0, 3, " ", 400)
  await propose("buyer", 0, 3, "https://example.test", 400)
  const proposed = appointment(await propose("buyer", 0, 3, "  Workshop A  "))
  assert.equal(proposed.proposal.proposedBy, "buyer")
  assert.equal(proposed.proposal.location, "Workshop A")
  assert.equal(proposed.confirmed, null)
  await accept("buyer", 1, 403)
  await accept("other", 1, 403)
  const countered = appointment(await propose("owner", 1, 4, "Workshop B"))
  assert.equal(countered.proposal.proposedBy, "seller")
  await accept("buyer", 1, 409)
  const agreed = appointment(await accept("buyer", 2))
  assert.equal(agreed.confirmed.startsAt, paidAt + 4 * 3600000)
  assert.equal(agreed.confirmed.location, "Workshop B")
  assert.equal(agreed.proposal, null)
  const replacement = appointment(await propose("buyer", 3, 5, "Workshop C"))
  assert.deepEqual(replacement.confirmed, agreed.confirmed)
  assert.equal(replacement.proposal.location, "Workshop C")
  const changed = appointment(await accept("owner", 4))
  assert.equal(changed.confirmed.location, "Workshop C")
  await accept("owner", 4, 409)

  await f.restart(paidAt + 1)
  for (const role of ["buyer", "owner"]) {
    const snapshot = await f.json(role, "/listings")
    assert.deepEqual(appointment(snapshot), changed)
    const alerts = snapshot.activity.notifications.filter((row) =>
      /inspection appointment/i.test(row.text),
    )
    assert.equal(alerts.length, 5)
    assert.ok(alerts.some((row) => row.text.includes("was rescheduled")))
    assert.ok(
      alerts.every(
        (row) =>
          row.to === `/transaction/${carId}` && !row.text.includes("Workshop"),
      ),
    )
  }
  for (const role of [null, "other"]) {
    const snapshot = await f.json(role, "/listings")
    assert.equal(snapshot.orders[carId], undefined)
    assert.ok(!JSON.stringify(snapshot).includes("Workshop C"))
  }
  await f.action("buyer", "continue")
  await propose("owner", 5, 7, "Workshop D", 409)
})

test("appointment times are bounded by the inspection window and stale concurrent proposals cannot overwrite it", async (t) => {
  const f = await fixture(t)
  const { carId, orderId } = f
  const { paidAt, inspection } = f.paid.orders[carId]
  const endpoint = `/auctions/${carId}/inspection`
  const slot = (startsAt) => ({
    action: "propose-appointment",
    orderId,
    expectedVersion: 0,
    startsAt,
    location: "Inspection centre",
  })
  await f.json("owner", endpoint, slot(paidAt), 400)
  await f.json("owner", endpoint, slot(inspection.deadlineAt), 400)
  const startsAt = paidAt + 3600000
  const proposals = await Promise.all([
    f.request("buyer", endpoint, slot(startsAt)),
    f.request("owner", endpoint, slot(startsAt)),
  ])
  assert.deepEqual(
    proposals.map((response) => response.status).sort(),
    [200, 409],
  )
  const acceptedBy = proposals[0].ok ? "owner" : "buyer"
  const accept = { action: "accept-appointment", orderId, expectedVersion: 1 }
  await f.report("buyer")
  await f.json(acceptedBy, endpoint, accept, 409)
  f.advanceTo(startsAt)
  await f.review("admin", "dismissed")
  await f.json(acceptedBy, endpoint, accept, 400)
  f.advanceTo(inspection.deadlineAt + 3600000)
  const final = await f.json("buyer", "/listings")
  assert.equal(final.orders[carId].refund.reason, "inspection_timeout")
  assert.equal(final.orders[carId].inspection.appointment.confirmed, null)
  await f.json(
    "buyer",
    endpoint,
    { ...slot(startsAt), expectedVersion: 1 },
    409,
  )
})

test("change-of-mind cancellation leaves a private demo refund and releases the car for immediate relisting", async (t) => {
  const f = await fixture(t)
  const { carId, orderId } = f
  const paid = f.paid.orders[carId]
  assert.equal(paid.inspection.deadlineAt - paid.paidAt, INSPECTION_WINDOW)
  assert.equal(f.paid.rooms[carId].status, "reserved")
  await f.action("other", "cancel", 403)
  await f.action("owner", "cancel", 403)
  await f.action("buyer", "cancel", 409, "stale-reservation")
  const cancelled = await f.action("buyer", "cancel")
  assert.equal(cancelled.orders[carId].status, "refunded")
  assert.equal(cancelled.refunds[0].amount, paid.deposit)
  assert.deepEqual(cancelled.restrictions, {})
  await f.action("buyer", "cancel", 409)
  for (const role of ["buyer", "owner"]) {
    const state = await f.json(role, "/listings")
    assert.equal(
      state.activity.notifications.filter((row) =>
        row.to.endsWith(`refund=${orderId}`),
      ).length,
      1,
    )
  }
  const publicState = await f.json("other", "/listings")
  assert.deepEqual(publicState.refunds, [])
  assert.deepEqual(publicState.orders, {})
  assert.equal(publicState.rooms[carId].result, "deposit_refunded")
  const relisted = await f.demo("owner", "relist")
  assert.equal(relisted.rooms[carId].status, "live")
  assert.equal(relisted.orders[carId], undefined)
  assert.equal(relisted.refunds[0].id, orderId)
  await f.restart(paid.paidAt)
  assert.equal((await f.json("buyer", "/listings")).refunds[0].id, orderId)
})

test("unanswered inspection deadlines record one refund after restart without a browser request", async (t) => {
  const f = await fixture(t)
  const { deadlineAt } = f.paid.orders[f.carId].inspection
  await f.restart(deadlineAt + 1)
  const limit = Date.now() + 5000
  let state
  do {
    state = await f.snapshot()
    if (state.orders[f.carId]?.refund) break
    await delay(20)
  } while (Date.now() < limit)
  const refund = state.orders[f.carId].refund
  assert.equal(refund.reason, "inspection_timeout")
  assert.equal(refund.at, deadlineAt)
  await f.action("buyer", "continue", 409)
  assert.equal((await f.json("buyer", "/listings")).refunds.length, 1)
})

test("an inspection dispute pauses expiry, restricts access to evidence, and records an upheld demo refund", async (t) => {
  const f = await fixture(t)
  await f.report("owner", 403)
  await f.report("buyer", 400, { attached: false })
  await f.report("buyer", 415, { type: "application/pdf", content: "fake PDF" })
  const opened = await f.report("buyer")
  const dispute = opened.orders[f.carId].dispute
  assert.equal(dispute.status, "open")
  const evidencePath = `/inspection-evidence/${f.orderId}/${dispute.evidence[0].id}`
  for (const role of ["owner", "other"]) {
    assert.equal((await f.request(role, evidencePath)).status, 404)
    await f.json(role, "/admin/inspection-disputes", undefined, 403)
  }
  const sellerView = await f.json("owner", "/listings")
  assert.equal(sellerView.orders[f.carId].dispute.description, undefined)
  assert.equal(sellerView.orders[f.carId].dispute.evidence, undefined)
  for (const role of ["admin", "buyer"]) {
    const download = await f.request(role, evidencePath)
    assert.equal(download.status, 200)
    assert.match(download.headers.get("content-disposition"), /^attachment/)
    assert.match(await download.text(), /^%PDF/)
  }
  await f.restart(f.paid.orders[f.carId].inspection.deadlineAt + 1)
  await f.demo("owner", "relist", {}, 409)
  await f.action("buyer", "continue", 409)
  await f.action("buyer", "cancel", 409)
  await f.review("buyer", "upheld", 403)
  await f.review("admin", "upheld")
  await f.review("admin", "upheld", 409)
  const buyer = await f.json("buyer", "/listings")
  assert.equal(buyer.orders[f.carId].status, "refunded")
  assert.equal(buyer.refunds[0].reason, "inspection_problem")
  await f.demo("owner", "relist")
  assert.equal((await f.request("admin", evidencePath)).status, 200)
  assert.equal(
    (await f.json("admin", "/admin/inspection-disputes")).cases[0].dispute
      .status,
    "upheld",
  )
})

test("a dismissal resumes the inspection clock and only both participants together complete handover", async (t) => {
  const f = await fixture(t)
  const paid = f.paid.orders[f.carId]
  await f.demo("owner", "advance")
  await f.demo("owner", "advance", {}, 409)
  await f.action("owner", "confirm", 409)
  await f.report("buyer")
  f.advanceTo(paid.paidAt + 3600000)
  await f.review("admin", "dismissed")
  const resumed = (await f.json("buyer", "/listings")).orders[f.carId]
  assert.equal(
    resumed.inspection.deadlineAt,
    paid.inspection.deadlineAt + 3600000,
  )
  assert.equal(resumed.status, "paid")
  const continued = await f.action("buyer", "continue")
  assert.equal(continued.orders[f.carId].step, 6)
  await f.action("buyer", "cancel", 409)
  await f.action("other", "confirm", 403)
  const seller = await f.action("owner", "confirm")
  assert.equal(seller.orders[f.carId].step, 6)
  await f.action("owner", "confirm")
  const buyer = await f.action("buyer", "confirm")
  assert.equal(buyer.orders[f.carId].step, 7)
  assert.equal(buyer.rooms[f.carId].status, "sold")
  assert.deepEqual(buyer.refunds, [])
})
