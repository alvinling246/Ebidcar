import assert from "node:assert/strict"
import test from "node:test"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"
import { io } from "socket.io-client"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { initialAuction } from "../shared/auctions.js"

const PREFIX = "ebidcar-review-test-"
const vehicle = (extra = {}) => ({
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
  notes: "Original seller notes",
  ...extra,
})
async function fixture(t, { checkPhotoDetails } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), PREFIX))
  let repository,
    server,
    url,
    now = Date.now()
  const start = async () => {
    repository = new LocalMarketplaceRepository({ directory, seeds: [] })
    server = createEbidcarServer({
      repository,
      now: () => now,
      estimatePrice: createPriceEstimator({ provider: "baseline" }),
      checkPhotoDetails,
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
  const accounts = new AccountService(repository, { now: () => now }),
    identities = {}
  for (const [name, role] of [
    ["owner", "seller"],
    ["buyer", "buyer"],
    ["stranger", "seller"],
    ["admin", "admin"],
    ["admin2", "admin"],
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
    headers = {},
  ) => {
    const response = await fetch(`${url}/api${endpoint}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Ebidcar-Request": "1",
        ...(identities[as] ? { Cookie: identities[as].cookie } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const result = response.status === 204 ? null : await response.json()
    if (Array.isArray(status))
      assert.ok(status.includes(response.status), JSON.stringify(result))
    else assert.equal(response.status, status, JSON.stringify(result))
    return { result, status: response.status }
  }
  const create = async (extra) =>
    (await request("owner", "POST", "/listings", vehicle(extra), 201)).result
      .listing
  const snapshot = async (as) => (await request(as, "GET", "/listings")).result
  const uploadPhoto = async (as) => {
    const buffer = await sharp({
      create: { width: 60, height: 40, channels: 3, background: "black" },
    })
      .png()
      .toBuffer()
    const body = new FormData()
    body.append("photos", new Blob([buffer], { type: "image/png" }), "car.png")
    const response = await fetch(`${url}/api/uploads/photos`, {
      method: "POST",
      headers: {
        Cookie: identities[as].cookie,
        "X-Ebidcar-Request": "1",
      },
      body,
    })
    const payload = await response.json()
    assert.equal(response.status, 201, JSON.stringify(payload))
    return payload.photos[0].url
  }
  const review = async (
    car,
    decision = "approved",
    reason = "",
    as = "admin",
    status = 200,
  ) =>
    request(
      as,
      "POST",
      `/admin/listing-reviews/${car.id}`,
      {
        decision,
        reason,
        expectedRevision: car.moderation.revision,
        ...(decision === "approved" ? { photoDetailsConfirmed: true } : {}),
      },
      status,
    )
  return {
    request,
    create,
    snapshot,
    uploadPhoto,
    review,
    identities,
    advance: (ms) => {
      now += ms
    },
    restart: async () => {
      await stop()
      await start()
    },
    get repository() {
      return repository
    },
    get now() {
      return now
    },
    get url() {
      return url
    },
  }
}

test("new listings are private and cannot bid, buy, message, relist or forge approval before an admin decision", async (t) => {
  const f = await fixture(t),
    car = await f.create({
      status: "live",
      moderation: { status: "approved" },
      endsAt: Date.now() + 1000,
    })
  assert.equal(car.status, "pending_review")
  assert.equal(car.endsAt, null)
  assert.equal(car.moderation.status, "pending")
  for (const as of [undefined, "buyer", "stranger"]) {
    const state = await f.snapshot(as)
    assert.equal(
      state.listings.some((row) => row.id === car.id),
      false,
    )
    assert.equal(state.rooms[car.id], undefined)
    assert.equal(state.listingReviewHistory, undefined)
    await f.request(as, "GET", `/listings/${car.id}`, undefined, 404)
  }
  for (const as of ["owner", "admin"])
    assert.equal((await f.snapshot(as)).rooms[car.id].endsAt, null)
  await f.request(
    "buyer",
    "POST",
    `/auctions/${car.id}/bids`,
    { amount: 45000 },
    409,
  )
  await f.request(
    "buyer",
    "POST",
    `/auctions/${car.id}/buy-now`,
    { expectedPrice: 48000 },
    409,
  )
  await f.request("buyer", "POST", "/conversations", { carId: car.id }, 404)
  await f.request("buyer", "PUT", `/favourites/${car.id}`, { saved: true }, 404)
  for (const action of ["end", "relist"])
    await f.request(
      "owner",
      "POST",
      `/auctions/${car.id}/demo`,
      { action },
      409,
    )
  for (const fields of [
    { status: "live" },
    { endsAt: Date.now() + 86400000 },
    { status: "sold", currentBid: 50000 },
  ])
    await f.request("owner", "PATCH", `/listings/${car.id}`, fields, 400)
  await f.request(null, "GET", "/admin/listing-reviews", undefined, 401)
  await f.request("owner", "GET", "/admin/listing-reviews", undefined, 403)
  await f.review(car, "approved", "", "owner", 403)
  await f.request(
    "admin",
    "POST",
    `/admin/listing-reviews/${car.id}`,
    { decision: "approved", expectedRevision: car.moderation.revision },
    403,
    { "X-Ebidcar-Request": "0" },
  )
  const queue = (await f.request("admin", "GET", "/admin/listing-reviews"))
    .result
  assert.equal(queue.listings.length, 1)
  assert.deepEqual(queue.history, [])
  assert.equal(
    (await f.repository.snapshot()).auctions[car.id].genuineBidCount,
    0,
  )
})

test("photo checks require seller-owned uploads and block known make or colour conflicts at submission", async (t) => {
  const checked = []
  const consistent = { status: "no_mismatch_detected", findings: [] }
  const f = await fixture(t, {
    checkPhotoDetails: async ({ brand, model, colour, photos }) => {
      checked.push({ brand, model, colour, photos })
      if (model !== "Myvi")
        return {
          status: "mismatch",
          findings: [
            {
              photoIndex: 0,
              field: "vehicle",
              observed: "Perodua Myvi",
              evidence: "reference",
            },
          ],
        }
      if (colour !== "Black")
        return {
          status: "mismatch",
          findings: [
            {
              photoIndex: 0,
              field: "colour",
              observed: "Black",
              evidence: "reference",
            },
          ],
        }
      return consistent
    },
  })
  const photo = await f.uploadPhoto("owner")
  const input = {
    brand: "Perodua",
    model: "Myvi",
    colour: "Black",
    photos: [photo],
  }
  await f.request(null, "POST", "/listings/photo-check", input, 401)
  await f.request("buyer", "POST", "/listings/photo-check", input, 403)
  await f.request("stranger", "POST", "/listings/photo-check", input, 403)
  await f.request("owner", "POST", "/listings/photo-check", input, 403, {
    "X-Ebidcar-Request": "0",
  })
  assert.equal(checked.length, 0)
  for (const change of [
    { brand: "Proton", model: "Saga" },
    { colour: "White" },
  ]) {
    const preview = await f.request("owner", "POST", "/listings/photo-check", {
      ...input,
      ...change,
    })
    assert.equal(preview.result.status, "mismatch")
    assert.equal(
      preview.result.findings[0].field,
      change.model ? "vehicle" : "colour",
    )
    const rejected = await f.request(
      "owner",
      "POST",
      "/listings",
      vehicle({ ...input, ...change, moderation: { photoCheck: consistent } }),
      422,
    )
    assert.match(rejected.result.error, /reference photo conflicts/i)
  }
  assert.equal((await f.snapshot("owner")).listings.length, 0)
  const preview = await f.request(
    "owner",
    "POST",
    "/listings/photo-check",
    input,
  )
  assert.deepEqual(preview.result, consistent)
  const listing = await f.create(input)
  assert.equal(listing.status, "pending_review")
  assert.deepEqual(listing.moderation.photoCheck, consistent)
  const revision = listing.moderation.revision
  await f.request(
    "owner",
    "POST",
    `/listings/${listing.id}/resubmit`,
    vehicle({ ...input, colour: "White", expectedRevision: revision }),
    422,
  )
  const [persisted] = (await f.snapshot("owner")).listings
  assert.equal(persisted.colour, "Black")
  assert.equal(persisted.moderation.revision, revision)
})

test("photo findings stay in private review and a fresh approval must attest the reviewed revision", async (t) => {
  const warning = {
    status: "possible_mismatch",
    findings: [
      { photoIndex: 0, field: "colour", observed: "Black", evidence: "vision" },
    ],
  }
  const manual = { status: "manual_review", findings: [] }
  let firstPhoto
  const f = await fixture(t, {
    checkPhotoDetails: async ({ photos }) =>
      photos.includes(firstPhoto) ? warning : manual,
  })
  firstPhoto = await f.uploadPhoto("owner")
  const replacement = await f.uploadPhoto("owner")
  const previous = await f.create({ photos: [firstPhoto] })
  assert.deepEqual(previous.moderation.photoCheck, warning)
  const queue = (await f.request("admin", "GET", "/admin/listing-reviews"))
    .result
  assert.deepEqual(queue.listings[0].moderation.photoCheck, warning)
  assert.equal((await f.snapshot("buyer")).listings.length, 0)
  const approve = (car, fields, status) =>
    f.request(
      "admin",
      "POST",
      `/admin/listing-reviews/${car.id}`,
      {
        decision: "approved",
        expectedRevision: car.moderation.revision,
        ...fields,
      },
      status,
    )
  for (const fields of [
    {},
    { photoDetailsConfirmed: "true" },
    { photoDetailsConfirmed: false },
  ]) {
    const response = await approve(previous, fields, 400)
    assert.match(response.result.error, /Confirm that the photos match/i)
  }
  assert.equal((await f.snapshot("owner")).listings[0].status, "pending_review")
  assert.deepEqual(
    (await f.request("admin", "GET", "/admin/listing-reviews")).result.history,
    [],
  )

  const revised = (
    await f.request("owner", "PATCH", `/listings/${previous.id}`, {
      photos: [replacement],
    })
  ).result.listing
  assert.deepEqual(revised.moderation.photoCheck, manual)
  assert.ok(revised.moderation.revision > previous.moderation.revision)
  await approve(previous, { photoDetailsConfirmed: true }, 409)
  await approve(revised, {}, 400)
  const approved = (await f.review(revised)).result.listing
  assert.equal(approved.status, "live")
  assert.equal(approved.moderation.history.at(-1).photoDetailsConfirmed, true)
  const publicCar = (await f.snapshot("buyer")).listings[0]
  assert.equal(publicCar.id, approved.id)
  assert.equal(publicCar.moderation, undefined)
  assert.equal(publicCar.photoCheck, undefined)
  assert.equal(publicCar.photoDetailsConfirmed, undefined)
})

test("approval atomically starts the full duration using server time and emits a saved seller notification", async (t) => {
  const f = await fixture(t),
    car = await f.create()
  f.advance(2 * 86400000)
  assert.equal((await f.snapshot("owner")).listings[0].status, "pending_review")
  const socket = io(f.url, { transports: ["websocket"], reconnection: false })
  t.after(() => socket.disconnect())
  await once(socket, "connect")
  const changed = once(socket, "marketplace:changed")
  const result = (await f.review(car)).result
  assert.deepEqual(await changed, [])
  assert.equal(result.listing.startedAt, f.now)
  assert.equal(result.listing.endsAt, f.now + 86400000)
  assert.equal(result.snapshot.rooms[car.id].status, "live")
  const publicCar = (await f.snapshot("buyer")).listings[0]
  assert.equal(publicCar.id, car.id)
  assert.equal(publicCar.moderation, undefined)
  assert.equal(publicCar.sellerProfile.verified, false)
  const owner = await f.snapshot("owner")
  assert.equal(
    owner.activity.notifications.filter((row) =>
      row.text.includes("was approved"),
    ).length,
    1,
  )
  assert.equal(
    owner.listings[0].moderation.history[0].reviewedBy.id,
    f.identities.admin.user.id,
  )
  await f.review(car, "approved", "", "admin", 409)
  await f.request("buyer", "POST", `/auctions/${car.id}/bids`, {
    amount: 45000,
  })
  f.advance(86400001)
  assert.equal(
    (await f.snapshot("buyer")).orders[car.id].buyer,
    f.identities.buyer.user.id,
  )
  await f.restart()
  assert.equal(
    (await f.snapshot("owner")).activity.notifications.filter((row) =>
      row.text.includes("was approved"),
    ).length,
    1,
  )
})

test("rejection requires a reason, corrections recompute data, and decision history survives restart and deletion", async (t) => {
  const f = await fixture(t),
    car = await f.create()
  await f.review(car, "rejected", " ", "admin", 400)
  const rejected = (
    await f.review(car, "rejected", "Please add clearer car photos.")
  ).result.listing
  assert.equal(rejected.endsAt, null)
  assert.equal(rejected.status, "rejected")
  await f.request(
    "stranger",
    "POST",
    `/listings/${car.id}/resubmit`,
    vehicle({ expectedRevision: rejected.moderation.revision }),
    403,
  )
  const corrected = (
    await f.request(
      "owner",
      "POST",
      `/listings/${car.id}/resubmit`,
      vehicle({
        variant: "1.5 H",
        notes: "Corrected details",
        photos: ["a", "d"],
        endsIn: 3 * 86400,
        expectedRevision: rejected.moderation.revision,
      }),
    )
  ).result.listing
  assert.equal(corrected.id, car.id)
  assert.equal(corrected.createdAt, car.createdAt)
  assert.equal(corrected.notes, "Corrected details")
  assert.equal(corrected.status, "pending_review")
  await f.review(rejected, "approved", "", "admin", 409)
  const approved = (await f.review(corrected)).result.listing
  assert.equal(approved.endsAt - approved.startedAt, 3 * 86400000)
  await f.restart()
  let own = (await f.snapshot("owner")).listings[0]
  assert.deepEqual(
    own.moderation.history.map((row) => row.decision),
    ["rejected", "approved"],
  )
  assert.equal(
    own.moderation.history[0].reason,
    "Please add clearer car photos.",
  )
  assert.equal(
    (await f.snapshot("owner")).activity.notifications.filter(
      (row) => row.type === "result",
    ).length,
    2,
  )
  await f.request("owner", "DELETE", `/listings/${car.id}`, undefined, 204)
  const audit = (await f.request("admin", "GET", "/admin/listing-reviews"))
    .result
  assert.equal(audit.listings.length, 0)
  assert.equal(audit.history.length, 2)
  assert.deepEqual((await f.snapshot("buyer")).listings, [])
})

test("approved edits return to review, stale admin requests fail and bidding prevents subsequent material edits", async (t) => {
  const f = await fixture(t),
    pending = await f.create(),
    approved = (await f.review(pending)).result.listing
  const revised = (
    await f.request("owner", "PATCH", `/listings/${approved.id}`, {
      price: 51000,
      photos: ["a", "d"],
    })
  ).result.listing
  assert.equal(revised.status, "pending_review")
  assert.equal(revised.endsAt, null)
  assert.equal((await f.snapshot("buyer")).listings.length, 0)
  await f.request(
    "buyer",
    "POST",
    `/auctions/${approved.id}/bids`,
    { amount: 45000 },
    409,
  )
  await f.review(pending, "approved", "", "admin", 409)
  const newest = (
    await f.request("owner", "PATCH", `/listings/${approved.id}`, {
      reserve: 46000,
    })
  ).result.listing
  await f.review(revised, "approved", "", "admin", 409)
  await f.review(newest)
  await f.request("buyer", "POST", `/auctions/${approved.id}/bids`, {
    amount: 46000,
  })
  await f.request(
    "owner",
    "PATCH",
    `/listings/${approved.id}`,
    { photos: ["d"] },
    409,
  )
  const current = (await f.snapshot("owner")).listings[0]
  await f.request(
    "owner",
    "POST",
    `/listings/${approved.id}/resubmit`,
    vehicle({ expectedRevision: current.moderation.revision }),
    409,
  )
  assert.deepEqual((await f.snapshot("buyer")).listings[0].photos, ["a", "d"])
})

test("simultaneous admin decisions and bid/edit races each commit one valid outcome", async (t) => {
  const f = await fixture(t),
    pending = await f.create()
  const decisions = await Promise.all([
    f.review(pending, "approved", "", "admin", [200, 409]),
    f.review(
      pending,
      "rejected",
      "Please improve the photos.",
      "admin2",
      [200, 409],
    ),
  ])
  assert.deepEqual(decisions.map((row) => row.status).sort(), [200, 409])
  assert.equal(
    (await f.request("admin", "GET", "/admin/listing-reviews")).result.history
      .length,
    1,
  )
  let car = (await f.snapshot("owner")).listings[0]
  if (car.status === "rejected") {
    car = (
      await f.request(
        "owner",
        "POST",
        `/listings/${car.id}/resubmit`,
        vehicle({ expectedRevision: car.moderation.revision }),
      )
    ).result.listing
    car = (await f.review(car)).result.listing
  }
  const results = await Promise.all([
    f.request(
      "owner",
      "PATCH",
      `/listings/${car.id}`,
      { price: 52000 },
      [200, 409],
    ),
    f.request(
      "buyer",
      "POST",
      `/auctions/${car.id}/bids`,
      { amount: 45000 },
      [200, 409],
    ),
  ])
  assert.deepEqual(results.map((row) => row.status).sort(), [200, 409])
  const state = await f.snapshot("owner")
  assert.equal(
    state.rooms[car.id].genuineBidCount,
    results[1].status === 200 ? 1 : 0,
  )
  assert.equal(
    state.listings[0].status,
    results[0].status === 200 ? "pending_review" : "live",
  )
})

test("review pauses do not leak unpublished revisions through an existing conversation; legacy auctions keep running", async (t) => {
  const f = await fixture(t),
    car = (await f.review(await f.create())).result.listing
  const id = (
    await f.request("buyer", "POST", "/conversations", { carId: car.id }, 201)
  ).result.threadId
  await f.request("buyer", "POST", `/conversations/${id}/messages`, {
    text: "Hello",
    clientMessageId: "unique-client-request-123",
  })
  await f.request(
    "owner",
    "POST",
    `/listings/${car.id}/resubmit`,
    vehicle({
      notes: "PRIVATE REVISION",
      price: 54000,
      expectedRevision: car.moderation.revision,
    }),
  )
  let state = await f.snapshot("buyer")
  assert.equal(state.listings.length, 0)
  assert.equal(state.activity.threads[id].car.notes, "Original seller notes")
  assert.ok(!JSON.stringify(state).includes("PRIVATE REVISION"))
  await f.request(
    "buyer",
    "POST",
    `/conversations/${id}/messages`,
    { text: "Hello again", clientMessageId: "unique-client-request-456" },
    409,
  )
  await f.repository.mutate((stored) => {
    const legacy = {
      ...car,
      id: "existing-live-listing",
      status: "live",
      endsAt: f.now + 86400000,
    }
    delete legacy.moderation
    stored.listings.push(legacy)
    stored.auctions[legacy.id] = initialAuction(legacy)
  })
  await f.restart()
  state = await f.snapshot("buyer")
  assert.equal(state.listings.length, 1)
  assert.equal(state.listings[0].id, "existing-live-listing")
  assert.equal(state.rooms["existing-live-listing"].status, "live")
})

test("active Buy Now purchases prevent revision and expired orders are archived before resubmission", async (t) => {
  const f = await fixture(t),
    car = (await f.review(await f.create())).result.listing
  await f.request("buyer", "POST", `/auctions/${car.id}/buy-now`, {
    expectedPrice: 48000,
  })
  await f.request(
    "owner",
    "POST",
    `/listings/${car.id}/resubmit`,
    vehicle({ expectedRevision: car.moderation.revision }),
    409,
  )
  await f.request(
    "owner",
    "PATCH",
    `/listings/${car.id}`,
    { photos: ["a", "d"] },
    409,
  )
  f.advance(86400001)
  assert.equal((await f.snapshot("owner")).orders[car.id].status, "expired")
  const pending = (
    await f.request(
      "owner",
      "POST",
      `/listings/${car.id}/resubmit`,
      vehicle({ expectedRevision: car.moderation.revision }),
    )
  ).result.listing
  assert.equal(pending.status, "pending_review")
  const stored = await f.repository.snapshot()
  assert.equal(stored.orders[car.id], undefined)
  assert.equal(stored.orderHistory.at(-1).resolution, "review_resubmitted")
  const approved = (await f.review(pending)).result.listing
  assert.equal(approved.endsAt, f.now + 86400000)
  assert.equal((await f.snapshot("owner")).orders[car.id], undefined)
})
