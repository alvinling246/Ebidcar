import { createPriceEstimator } from "../server/services/priceEstimation.js"
import assert from "node:assert/strict"
import test from "node:test"
import { once } from "node:events"
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { setTimeout as delay } from "node:timers/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import {
  createAccountMailer,
  createPhoneVerifier,
} from "../server/services/accountDelivery.js"
import { readConfig } from "../server/config/env.js"
import { execFile } from "node:child_process"
import { promisify } from "node:util"

const PASSWORD = "correct horse battery staple"
const SHORT_PASSWORD = "T9z-1p!Q"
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
  aiLow: 45000,
  aiHigh: 52000,
  photos: ["d"],
  buyNowEnabled: true,
  buyNowPrice: 48000,
  ...extra,
})

async function fixture(t, seeds = [], options = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "ebidcar-account-test-"))
  let server,
    url,
    time = Date.now(),
    repository,
    accounts
  const start = async () => {
    repository = new LocalMarketplaceRepository({ directory, seeds })
    accounts = new AccountService(repository, { now: () => time })
    server = createEbidcarServer({
      ...options,
      repository,
      now: () => time,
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
    assert.ok(path.basename(target).startsWith("ebidcar-account-test-"))
    await rm(target, { recursive: true, force: true })
  })
  await start()
  const request = async (
    method,
    endpoint,
    body,
    cookie,
    expected = 200,
    headers = {},
  ) => {
    const response = await fetch(url + "/api" + endpoint, {
      method,
      headers: {
        "X-Ebidcar-Request": "1",
        ...(body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      ...(body === undefined
        ? {}
        : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    })
    const result = response.status === 204 ? null : await response.json()
    if (Array.isArray(expected))
      assert.ok(expected.includes(response.status), JSON.stringify(result))
    else assert.equal(response.status, expected, JSON.stringify(result))
    // These authorization scenarios exercise already-approved listings.
    // Complete real admin review rather than bypassing the new lifecycle.
    if (
      ["POST", "PATCH"].includes(method) &&
      /^\/listings(?:\/[^/]+)?$/.test(endpoint) &&
      response.ok &&
      result?.listing?.moderation?.status === "pending"
    ) {
      let admin = (await repository.snapshot()).accounts.find(
        (row) => row.role === "admin",
      )
      if (!admin)
        admin = await accounts.register(
          {
            name: "Listing reviewer",
            email: "listing-reviewer@example.test",
            password: PASSWORD,
            role: "admin",
          },
          { administrator: true },
        )
      const adminCookie = `ebidcar_session=${(await accounts.issue(admin.id)).token}`
      const approved = await request(
        "POST",
        `/admin/listing-reviews/${result.listing.id}`,
        {
          decision: "approved",
          expectedRevision: result.listing.moderation.revision,
          photoDetailsConfirmed: true,
        },
        adminCookie,
      )
      result.listing = approved.result.listing
    }
    return {
      response,
      result,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    }
  }
  let reviewer
  const register = async (name, role = "buyer", password = PASSWORD) => {
    const result = await request(
      "POST",
      "/auth/register",
      { name, email: `${name}@example.test`, password },
      null,
      201,
    )
    if (role === "seller") {
      if (!reviewer) {
        const operator = await accounts.register(
          {
            name: "Reviewer",
            email: "reviewer@example.test",
            role: "admin",
            password: PASSWORD,
          },
          { administrator: true },
        )
        reviewer = `ebidcar_session=${(await accounts.issue(operator.id)).token}`
      }
      const application = await request(
        "POST",
        "/seller-applications",
        {
          name,
          city: "Selangor",
          phone: "+60123456789",
          type: "individual",
          description: "Selling my own car.",
          confirmed: true,
        },
        result.cookie,
        201,
      )
      await request(
        "POST",
        `/seller-applications/${application.result.application.id}/review`,
        { decision: "approved" },
        reviewer,
      )
    }
    const session = await request(
      "GET",
      "/auth/session",
      undefined,
      result.cookie,
    )
    return { ...result, user: session.result.user }
  }
  return {
    request,
    register,
    advance: (ms) => {
      time += ms
    },
    restart: async () => {
      await stop()
      await start()
    },
    get repository() {
      return repository
    },
    get accounts() {
      return accounts
    },
    directory,
    stop,
    get port() {
      return server.httpServer.address().port
    },
  }
}

const outbox = {
  accountEmail: { provider: "outbox", appOrigin: "http://localhost:8443" },
}
function outboxPath(f) {
  return path.join(f.directory, "account-mail-outbox")
}
test("the account email outbox is available only on loopback development origins", () => {
  const env = {
    ACCOUNT_EMAIL_PROVIDER: "outbox",
    ACCOUNT_APP_ORIGIN: "http://localhost:8443",
  }
  assert.equal(readConfig(env).accountEmail.provider, "outbox")
  for (const unsafe of [
    { NODE_ENV: "production" },
    { API_HOST: "0.0.0.0" },
    { ACCOUNT_APP_ORIGIN: "https://example.test" },
  ])
    assert.throws(() => readConfig({ ...env, ...unsafe }), /local development/)
})
async function mailFiles(f) {
  return readdir(outboxPath(f)).catch((error) => {
    if (error.code === "ENOENT") return []
    throw error
  })
}
async function newLink(f, knownFiles, expectedRoute) {
  for (let attempt = 0; attempt < 70; attempt++) {
    const file = (await mailFiles(f)).find(
      (entry) => !knownFiles.includes(entry),
    )
    if (file) {
      const message = await readFile(path.join(outboxPath(f), file), "utf8")
      const link = message.match(/^http:\S+$/m)?.[0]
      if (link) {
        assert.equal(new URL(link).origin, "http://localhost:8443")
        const [route, query] = new URL(link).hash.slice(1).split("?")
        assert.equal(route, expectedRoute)
        return new URLSearchParams(query).get("token")
      }
    }
    await delay(20)
  }
  assert.fail("The simulated email did not arrive.")
}

test("verified email recovery uses one-time links, keeps account lookup private and revokes every session", async (t) => {
  const f = await fixture(t, [], outbox)
  const { cookie, user } = await f.register("recover")
  const other = await f.register("other")
  const original = { email: user.email, password: PASSWORD }
  const newPassword = SHORT_PASSWORD
  const post = (route, body, session, status) =>
    f.request("POST", "/auth" + route, body, session, status)

  for (const email of [user.email, "missing@example.test"]) {
    const result = await post("/password/request", { email }, null, 202)
    assert.deepEqual(result.result, { accepted: true })
  }
  await f.repository.snapshot()
  assert.deepEqual(await mailFiles(f), [])

  await post("/email/request", {}, null, 401)
  await post("/email/request", {}, cookie, 202)
  const token = await newLink(f, [], "/verify-email")
  const stored = (await f.repository.snapshot()).accounts.find(
    ({ id }) => id === user.id,
  )
  assert.match(stored.emailVerification.tokenHash, /^[a-f0-9]{64}$/)
  assert.ok(!JSON.stringify(stored).includes(token))
  const viewer = (await f.request("GET", "/listings", undefined, cookie)).result
    .user
  assert.ok(!Object.hasOwn(viewer, "emailVerification"))
  await post("/email/verify", { token }, other.cookie, 400)
  await post("/password/reset", { token, newPassword }, null, 400)
  await post("/email/verify", { token }, cookie, 204)
  await post("/email/verify", { token }, cookie, 400)
  assert.ok(
    (await f.request("GET", "/auth/session", undefined, cookie)).result.user
      .emailVerifiedAt,
  )
  const second = await post("/login", original, null, 200)

  let oldFiles = await mailFiles(f)
  await post(
    "/password/request",
    { email: user.email.toUpperCase() },
    null,
    202,
  )
  const expired = await newLink(f, oldFiles, "/reset-password")
  f.advance(30 * 60000)
  await post("/password/reset", { token: expired, newPassword }, null, 400)

  oldFiles = await mailFiles(f)
  await post("/password/request", { email: user.email }, null, 202)
  const live = await newLink(f, oldFiles, "/reset-password")
  await f.restart()
  const submissions = await Promise.all(
    [1, 2].map(() =>
      post("/password/reset", { token: live, newPassword }, null, [204, 400]),
    ),
  )
  assert.deepEqual(
    submissions.map(({ response }) => response.status).sort(),
    [204, 400],
  )
  for (const retired of [cookie, second.cookie]) {
    assert.equal(
      (await f.request("GET", "/auth/session", undefined, retired)).result.user,
      null,
    )
  }
  await post("/login", original, null, 401)
  assert.equal(
    (
      await post(
        "/login",
        { email: user.email, password: newPassword },
        null,
        200,
      )
    ).result.user.id,
    user.id,
  )
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, other.cookie)).result
      .user.id,
    other.user.id,
  )
})

test("signed-in verification identifies Resend's test recipient restriction without exposing provider details", async (t) => {
  const providerMessage =
    "You can only send testing emails to your own email address (owner@example.test)."
  let message = providerMessage
  const mailer = createAccountMailer(
    {
      provider: "resend",
      appOrigin: "http://localhost:8443",
      from: "onboarding@resend.dev",
      apiKey: "test-sending-key",
    },
    undefined,
    async () =>
      Response.json({ name: "validation_error", message }, { status: 403 }),
  )
  const f = await fixture(t, [], { accountMailer: mailer })
  const { cookie } = await f.register("resend-recipient")
  await f.request("POST", "/auth/email/request", {}, null, 401)
  const restricted = await f.request(
    "POST",
    "/auth/email/request",
    {},
    cookie,
    403,
  )
  assert.deepEqual(restricted.result, {
    error:
      "Resend test mode can only send emails to the address on the Resend account.",
  })
  message = "This key cannot send email."
  const unavailable = await f.request(
    "POST",
    "/auth/email/request",
    {},
    cookie,
    503,
  )
  assert.deepEqual(unavailable.result, {
    error: "Email delivery is unavailable. Try again later.",
  })
})

test("a failed Resend send preserves the last delivered reset link", async (t) => {
  const f = await fixture(t)
  const { user } = await f.register("resend-recovery")
  const appOrigin = "https://ebidcar.example.test"
  const from = "accounts@example.test"
  let now = Date.now()
  let unavailable = false
  const messages = []
  const mailer = createAccountMailer(
    { provider: "resend", appOrigin, from, apiKey: "test-sending-key" },
    f.directory,
    async (url, request) => {
      assert.equal(url, "https://api.resend.com/emails")
      assert.equal(request.method, "POST")
      assert.equal(request.headers.Authorization, "Bearer test-sending-key")
      if (unavailable) throw new Error("Simulated provider outage")
      const message = JSON.parse(request.body)
      assert.deepEqual(message.to, [user.email])
      assert.equal(message.from, from)
      const link = message.text.match(/^https:\S+$/m)?.[0]
      assert.ok(link)
      assert.ok(message.html.includes(`href="${link}"`))
      assert.equal(new URL(link).origin, appOrigin)
      messages.push({
        subject: message.subject,
        tag: message.tags[0].value,
        route: new URL(link).hash.split("?")[0],
        token: new URLSearchParams(link.split("?")[1]).get("token"),
      })
      return Response.json({ id: "test-message-id" })
    },
  )
  const accounts = new AccountService(f.repository, { mailer, now: () => now })
  await accounts.requestEmailVerification(user)
  assert.equal(messages[0].route, "#/verify-email")
  assert.equal(messages[0].tag, "email_verification")
  await accounts.verifyEmail(user, messages[0].token)
  const eligible = (account) =>
    account.id === user.id && account.emailVerifiedAt != null
  await accounts.sendEmailLink("passwordReset", eligible)
  const reset = messages[1]
  assert.equal(reset.subject, "Reset your Ebidcar password")
  assert.equal(reset.route, "#/reset-password")
  assert.equal(reset.tag, "password_reset")
  now += 60_000
  unavailable = true
  await assert.rejects(
    accounts.sendEmailLink("passwordReset", eligible),
    /outage/,
  )
  assert.equal(messages.length, 2)
  const newPassword = "password from the delivered reset email"
  const deliveryDisabled = new AccountService(f.repository, { now: () => now })
  await deliveryDisabled.completePasswordReset({
    token: reset.token,
    newPassword,
  })
  assert.equal(
    (await deliveryDisabled.login({ email: user.email, password: newPassword }))
      .user.id,
    user.id,
  )
})

test("phone verification uses the provider confirmation for the signed-in account and preserves verified contact privacy", async (t) => {
  const serviceSid = "VA" + "a".repeat(32)
  const sid = "VE" + "b".repeat(32)
  const number = "+60123456789"
  let sends = 0
  let checks = 0
  const phoneVerifier = createPhoneVerifier(
    {
      serviceSid,
      keySid: "test-key",
      keySecret: "test-secret",
    },
    async (url, request) => {
      assert.match(url, /^https:\/\/verify\.twilio\.com\//)
      if (url.endsWith("/Verifications")) {
        sends++
        assert.equal(request.body.get("To"), number)
        assert.equal(request.body.get("Channel"), "sms")
        return Response.json({
          to: number,
          sid,
          service_sid: serviceSid,
          status: "pending",
        })
      }
      checks++
      assert.equal(request.body.get("VerificationSid"), sid)
      const code = request.body.get("Code")
      const valid = code === "123456" || code === "999999"
      return Response.json({
        to: code === "999999" ? "+60123456780" : number,
        sid,
        service_sid: serviceSid,
        valid,
        status: valid ? "approved" : "pending",
      })
    },
  )
  const f = await fixture(t, [], { ...outbox, phoneVerifier })
  const { cookie } = await f.register("phone")
  const other = await f.register("other-phone")
  const post = (route, body, session, status) =>
    f.request("POST", "/auth" + route, body, session, status)
  await post("/phone/request", { number: "0123456789" }, cookie, 403)
  await post("/email/request", {}, cookie, 202)
  await post(
    "/email/verify",
    { token: await newLink(f, [], "/verify-email") },
    cookie,
    204,
  )
  await post("/phone/request", { number: "011" }, cookie, 400)
  const started = (
    await post("/phone/request", { number: "012-345 6789" }, cookie, 202)
  ).result
  assert.equal(sends, 1)
  assert.equal(started.number, number)
  assert.ok(!Object.hasOwn(started, "sid"))
  await post("/phone/request", { number }, cookie, 429)
  await post(
    "/phone/verify",
    { id: started.id, code: "123456" },
    other.cookie,
    400,
  )
  assert.equal(checks, 0)
  await f.restart()
  const options = (
    await f.request("GET", "/auth/contact-options", undefined, cookie)
  ).result
  assert.deepEqual(options.pendingPhone, started)
  await post("/phone/verify", { id: started.id, code: "000000" }, cookie, 400)
  await post("/phone/verify", { id: started.id, code: "999999" }, cookie, 400)
  await post("/phone/verify", { id: started.id, code: "123456" }, cookie, 204)
  await post("/phone/verify", { id: started.id, code: "123456" }, cookie, 400)
  assert.equal(checks, 3)
  const mine = (await f.request("GET", "/listings", undefined, cookie)).result
  assert.equal(mine.user.verifiedPhone.number, number)
  assert.ok(!JSON.stringify(mine).includes(sid))
  const theirs = (await f.request("GET", "/listings", undefined, other.cookie))
    .result
  assert.ok(!JSON.stringify(theirs).includes(number))
})

test("operator CLI refuses a running server and creates an admin safely while offline", async (t) => {
  const f = await fixture(t)
  const run = (args) =>
    promisify(execFile)(process.execPath, ["scripts/accounts.js", ...args], {
      env: {
        ...process.env,
        LOCAL_DATA_DIRECTORY: f.directory,
        API_PORT: String(port),
      },
    })
  const port = f.port
  await assert.rejects(
    run(["create", "admin", "admin@example.test", "Project Admin"]),
    (error) => error.stderr.includes("Stop the API server"),
  )
  assert.equal((await f.repository.snapshot()).accounts, undefined)
  await f.stop()
  const created = await run([
    "create",
    "admin",
    "admin@example.test",
    "Project Admin",
  ])
  const password = created.stdout.match(/Temporary password: ([^\s]+)/)?.[1]
  assert.ok(password?.length >= 15)
  await f.restart()
  const login = await f.request("POST", "/auth/login", {
    email: "admin@example.test",
    password,
  })
  assert.equal(login.result.user.role, "admin")
  assert.equal(login.result.user.name, "Project Admin")
})

test("accounts persist, normalize email, hash credentials, rotate and expire cookie sessions", async (t) => {
  const f = await fixture(t)
  for (const patch of [
    { role: "admin" },
    { role: "seller" },
    { password: SHORT_PASSWORD.slice(1) },
    { name: {} },
    { email: "invalid" },
  ])
    await f.request(
      "POST",
      "/auth/register",
      {
        name: "alice",
        email: "alice@example.test",
        password: PASSWORD,
        role: "buyer",
        ...patch,
      },
      null,
      400,
    )
  const alice = await f.register("alice", "buyer", SHORT_PASSWORD)
  assert.match(
    alice.response.headers.get("set-cookie"),
    /HttpOnly; SameSite=Strict; Max-Age=604800/,
  )
  assert.equal("password" in alice.user, false)
  await f.request(
    "POST",
    "/auth/register",
    {
      name: "duplicate",
      email: " Alice@EXAMPLE.test ",
      role: "buyer",
      password: PASSWORD,
    },
    null,
    409,
  )
  const saved = await readFile(f.repository.file, "utf8")
  assert.equal(saved.includes(SHORT_PASSWORD), false)
  assert.equal(saved.includes(alice.cookie.split("=")[1]), false)
  const stored = JSON.parse(saved)
  assert.equal(stored.accounts[0].password.hash.length, 128)
  assert.equal(stored.sessions[0].tokenHash.length, 64)
  const unknown = await f.request(
    "POST",
    "/auth/login",
    { email: "missing@example.test", password: PASSWORD },
    null,
    401,
  )
  const wrong = await f.request(
    "POST",
    "/auth/login",
    { email: alice.user.email, password: "wrong" },
    null,
    401,
  )
  assert.equal(unknown.result.error, wrong.result.error)
  const login = await f.request(
    "POST",
    "/auth/login",
    { email: " ALICE@example.test ", password: SHORT_PASSWORD, role: "admin" },
    alice.cookie,
  )
  assert.equal(login.result.user.role, "buyer")
  assert.notEqual(login.cookie, alice.cookie)
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, alice.cookie)).result
      .user,
    null,
  )
  await f.restart()
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, login.cookie)).result
      .user.id,
    alice.user.id,
  )
  const snapshot = (
    await f.request("GET", "/listings", undefined, login.cookie)
  ).result
  assert.equal("accounts" in snapshot, false)
  assert.equal("sessions" in snapshot, false)
  await f.request("POST", "/auth/logout", {}, login.cookie, 204)
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, login.cookie)).result
      .user,
    null,
  )
  const another = await f.request("POST", "/auth/login", {
    email: alice.user.email,
    password: SHORT_PASSWORD,
  })
  f.advance(7 * 86400000)
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, another.cookie)).result
      .user,
    null,
  )
  await f.request("POST", "/listings", vehicle(), another.cookie, 401)
})

test("listing and photo ownership and buyer identity are enforced through HTTP", async (t) => {
  const f = await fixture(t)
  const owner = await f.register("owner", "seller"),
    stranger = await f.register("stranger", "seller"),
    buyer = await f.register("buyer")
  await f.request("POST", "/listings", vehicle(), null, 401)
  await f.request("POST", "/listings", vehicle(), buyer.cookie, 403)
  const car = (
    await f.request(
      "POST",
      "/listings",
      vehicle({ managedBy: stranger.user.id, seller: stranger.user.id }),
      owner.cookie,
      201,
    )
  ).result.listing
  assert.equal(car.seller, owner.user.id)
  assert.equal(car.sellerProfile.name, "owner")
  assert.equal(car.sellerProfile.verified, false)
  await f.request(
    "PATCH",
    `/listings/${car.id}`,
    { price: 51000 },
    stranger.cookie,
    403,
  )
  await f.request(
    "DELETE",
    `/listings/${car.id}`,
    undefined,
    stranger.cookie,
    403,
  )
  await f.request(
    "PATCH",
    `/listings/${car.id}`,
    { price: 51000 },
    owner.cookie,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/bids`,
    { amount: 45000 },
    owner.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/bids`,
    { amount: 45000, buyer: owner.user.id },
    buyer.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/buy-now`,
    { expectedPrice: 48000, buyer: owner.user.id },
    buyer.cookie,
    403,
  )
  // Even if a future account-role change is introduced, owner IDs cannot self-bid/buy.
  const own = (
    await f.request("POST", "/listings", vehicle(), owner.cookie, 201)
  ).result.listing
  await f.repository.mutate((state) => {
    const listing = state.listings.find((row) => row.id === own.id)
    listing.managedBy = listing.seller = buyer.user.id
  })
  await f.request(
    "POST",
    `/auctions/${own.id}/bids`,
    { amount: 45000 },
    buyer.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${own.id}/buy-now`,
    { expectedPrice: 48000 },
    buyer.cookie,
    403,
  )
  const png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "white" },
  })
    .png()
    .toBuffer()
  const body = new FormData()
  body.append("photos", new Blob([png], { type: "image/png" }), "car.png")
  const photo = (
    await f.request("POST", "/uploads/photos", body, owner.cookie, 201)
  ).result.photos[0]
  await f.request(
    "DELETE",
    `/uploads/photos/${photo.id}`,
    undefined,
    stranger.cookie,
    403,
  )
  await f.request(
    "POST",
    "/listings",
    vehicle({ photos: [photo.url] }),
    stranger.cookie,
    403,
  )
  await f.request("POST", "/uploads/photos", body, buyer.cookie, 403)
  await f.request(
    "DELETE",
    `/uploads/photos/${photo.id}`,
    undefined,
    owner.cookie,
    204,
  )
})

test("purchases, consent, offers and restrictions are private to their participants", async (t) => {
  const f = await fixture(t)
  const owner = await f.register("owner", "seller"),
    otherSeller = await f.register("other", "seller"),
    alice = await f.register("alice"),
    bob = await f.register("bob")
  const car = (
    await f.request("POST", "/listings", vehicle(), owner.cookie, 201)
  ).result.listing
  await f.request(
    "POST",
    `/auctions/${car.id}/buy-now`,
    { expectedPrice: 48000 },
    alice.cookie,
  )
  for (const cookie of [undefined, bob.cookie, otherSeller.cookie]) {
    const snapshot = (await f.request("GET", "/listings", undefined, cookie))
      .result
    assert.deepEqual(snapshot.orders, {})
    assert.deepEqual(snapshot.restrictions, {})
    assert.equal(snapshot.rooms[car.id].highBidder.startsWith("bidder-"), true)
    assert.equal(JSON.stringify(snapshot).includes(alice.user.email), false)
  }
  const ownerView = (
    await f.request("GET", "/listings", undefined, owner.cookie)
  ).result
  assert.equal(ownerView.orders[car.id].buyer, alice.user.id)
  assert.deepEqual(ownerView.managedIds, [car.id])
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "pay-deposit", method: "FPX" },
    bob.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "pay-deposit", method: "FPX" },
    owner.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "pay-deposit", method: "FPX" },
    alice.cookie,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "consent", as: "seller", value: true },
    alice.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "consent", as: "buyer", value: true },
    owner.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "advance" },
    alice.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${car.id}/demo`,
    { action: "consent", as: "buyer", value: true },
    alice.cookie,
  )
  const consent = (
    await f.request(
      "POST",
      `/auctions/${car.id}/demo`,
      { action: "consent", as: "seller", value: true },
      owner.cookie,
    )
  ).result.orders[car.id]
  assert.equal(consent.buyerConsent && consent.sellerConsent, true)
  const auction = (
    await f.request("POST", "/listings", vehicle(), owner.cookie, 201)
  ).result.listing
  await f.request(
    "POST",
    `/auctions/${auction.id}/bids`,
    { amount: 45000 },
    bob.cookie,
  )
  await f.request(
    "POST",
    `/auctions/${auction.id}/bids`,
    { amount: 46000 },
    alice.cookie,
  )
  await f.request(
    "POST",
    `/auctions/${auction.id}/demo`,
    { action: "end" },
    otherSeller.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${auction.id}/demo`,
    { action: "end" },
    owner.cookie,
  )
  f.advance(86400000 + 1)
  await f.request(
    "POST",
    `/auctions/${auction.id}/demo`,
    { action: "offer-next" },
    owner.cookie,
  )
  await f.request(
    "POST",
    `/auctions/${auction.id}/demo`,
    { action: "respond-offer", accept: true },
    owner.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${auction.id}/demo`,
    { action: "respond-offer", accept: true },
    alice.cookie,
    403,
  )
  await f.repository.mutate((state) => {
    state.restrictions[bob.user.id] = {
      until: Date.now() + 7 * 86400000,
      warnings: 1,
    }
  })
  await f.request(
    "POST",
    `/auctions/${auction.id}/demo`,
    { action: "respond-offer", accept: true },
    bob.cookie,
    409,
  )
  assert.equal(
    (await f.repository.snapshot()).offers[auction.id].status,
    "sent",
  )
  await f.repository.mutate((state) => {
    delete state.restrictions[bob.user.id]
  })
  const accepted = (
    await f.request(
      "POST",
      `/auctions/${auction.id}/demo`,
      { action: "respond-offer", accept: true },
      bob.cookie,
    )
  ).result
  assert.equal(accepted.orders[auction.id].buyer, bob.user.id)
  assert.equal(accepted.orders[auction.id].amount, 45000)
  await f.request(
    "POST",
    `/demo/accounts/${alice.user.id}/reset`,
    {},
    alice.cookie,
    403,
  )
  const admin = await f.accounts.register(
    {
      role: "admin",
      email: "admin@example.test",
      name: "Admin",
      password: PASSWORD,
    },
    { administrator: true },
  )
  const adminCookie = `ebidcar_session=${(await f.accounts.issue(admin.id)).token}`
  await f.request(
    "POST",
    `/demo/accounts/${alice.user.id}/reset`,
    {},
    adminCookie,
  )
})

test("password change and operator recovery revoke every session; legacy ownership is explicit", async (t) => {
  const legacy = {
    ...vehicle(),
    id: "legacy",
    managedBy: "demo-seller",
    seller: "s1",
    endsAt: Date.now() + 86400000,
    status: "live",
    currentBid: 40000,
  }
  const f = await fixture(t, [legacy])
  const seller = await f.register("seller", "seller")
  const original = (await f.repository.snapshot()).listings[0]
  assert.equal(original.managedBy, null) // New custom seeds are never automatically owned.
  await f.repository.mutate((state) => {
    state.listings[0].managedBy = "demo-seller"
  })
  assert.deepEqual(
    (await f.request("GET", "/listings", undefined, seller.cookie)).result
      .managedIds,
    [],
  )
  await f.request("DELETE", "/listings/legacy", undefined, seller.cookie, 403)
  assert.equal(await f.accounts.claimLegacy(seller.user.email), 1)
  assert.equal(await f.accounts.claimLegacy(seller.user.email), 0)
  const claimed = (await f.repository.snapshot()).listings[0]
  assert.deepEqual(claimed.photos, original.photos)
  assert.equal(claimed.price, original.price)
  assert.equal(claimed.managedBy, seller.user.id)
  const second = await f.request("POST", "/auth/login", {
    email: seller.user.email,
    password: PASSWORD,
  })
  await f.request(
    "POST",
    "/auth/password",
    { currentPassword: "bad", newPassword: "a different secure password" },
    seller.cookie,
    400,
  )
  await f.request(
    "POST",
    "/auth/password",
    { currentPassword: PASSWORD, newPassword: SHORT_PASSWORD },
    seller.cookie,
    204,
  )
  for (const cookie of [seller.cookie, second.cookie])
    assert.equal(
      (await f.request("GET", "/auth/session", undefined, cookie)).result.user,
      null,
    )
  await f.request(
    "POST",
    "/auth/login",
    { email: seller.user.email, password: PASSWORD },
    null,
    401,
  )
  const next = await f.request("POST", "/auth/login", {
    email: seller.user.email,
    password: SHORT_PASSWORD,
  })
  await f.accounts.resetPassword(
    seller.user.email,
    "operator recovery passphrase",
  )
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, next.cookie)).result
      .user,
    null,
  )
  await f.request("POST", "/auth/login", {
    email: seller.user.email,
    password: "operator recovery passphrase",
  })
})

test("cross-site mutations are rejected and authentication attempts are rate limited", async (t) => {
  const f = await fixture(t)
  const input = {
    name: "alice",
    email: "alice@example.test",
    password: PASSWORD,
    role: "buyer",
  }
  await f.request("POST", "/auth/register", input, null, 403, {
    "X-Ebidcar-Request": "",
  })
  await f.request("POST", "/auth/register", input, null, 403, {
    "Sec-Fetch-Site": "cross-site",
  })
  assert.equal((await f.repository.snapshot()).accounts, undefined)
  // Invalid input avoids password hashing while exercising the actual HTTP limit.
  for (let i = 0; i < 30; i++)
    await f.request("POST", "/auth/register", {}, null, 400)
  const limited = await f.request("POST", "/auth/register", {}, null, 429)
  assert.ok(Number(limited.response.headers.get("retry-after")) > 0)
})

const sellerDetails = (extra = {}) => ({
  name: "My Seller Profile",
  city: "Shah Alam, Selangor",
  phone: "+60129876543",
  type: "individual",
  description: "Private application: selling a car I own.",
  confirmed: true,
  ...extra,
})
async function applicationAdmin(f) {
  const user = await f.accounts.register(
    {
      name: "Application Admin",
      email: "application-admin@example.test",
      role: "admin",
      password: PASSWORD,
    },
    { administrator: true },
  )
  return {
    user,
    cookie: `ebidcar_session=${(await f.accounts.issue(user.id)).token}`,
  }
}

test("normal registration, private seller application and admin approval add selling access without losing buying", async (t) => {
  const f = await fixture(t)
  const normal = await f.request(
    "POST",
    "/auth/register",
    {
      name: "Normal User",
      email: "normal@example.test",
      password: PASSWORD,
      sellerApproved: true,
      sellerProfile: { approvedAt: Date.now() },
    },
    null,
    201,
  )
  const id = normal.result.user.id
  assert.equal(normal.result.user.role, "buyer")
  assert.equal(normal.result.user.sellerApproved, false)
  assert.equal(normal.result.user.sellerProfile, null)
  const other = await f.register("other")
  const admin = await applicationAdmin(f)
  await f.request("POST", "/listings", vehicle(), normal.cookie, 403)
  await f.request("POST", "/seller-applications", sellerDetails(), null, 401)
  await f.request("GET", "/seller-applications", undefined, null, 401)
  await f.request("GET", "/seller-applications", undefined, normal.cookie, 403)
  const submissions = await Promise.all(
    [1, 2].map(() =>
      f.request(
        "POST",
        "/seller-applications",
        sellerDetails({
          userId: other.user.id,
          status: "approved",
          reviewedBy: id,
        }),
        normal.cookie,
        [201, 409],
      ),
    ),
  )
  assert.deepEqual(
    submissions.map((row) => row.response.status).sort(),
    [201, 409],
  )
  const pending = submissions.find((row) => row.response.status === 201).result
    .application
  assert.equal(pending.status, "pending")
  assert.equal(pending.userId, id)
  assert.equal(pending.reviewedBy, null)
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, normal.cookie)).result
      .user.sellerApproved,
    false,
  )
  await f.request("POST", "/listings", vehicle(), normal.cookie, 403)
  assert.equal(
    (await f.request("GET", "/seller-applications/me", undefined, other.cookie))
      .result.application,
    null,
  )
  assert.equal(
    (
      await f.request(
        "GET",
        "/seller-applications/me",
        undefined,
        normal.cookie,
      )
    ).result.application.id,
    pending.id,
  )
  await f.request(
    "POST",
    `/seller-applications/${pending.id}/review`,
    { decision: "approved" },
    normal.cookie,
    403,
  )
  const queue = (
    await f.request("GET", "/seller-applications", undefined, admin.cookie)
  ).result.applications
  assert.equal(queue.length, 1)
  assert.equal(queue[0].phone, sellerDetails().phone)
  assert.equal(queue[0].applicant.email, "normal@example.test")
  // Pending applicants retain normal buying privileges; this also covers legacy sellers.
  const legacy = await f.accounts.register(
    {
      name: "Legacy Seller",
      email: "legacy@example.test",
      role: "seller",
      password: PASSWORD,
    },
    { administrator: true },
  )
  const legacyCookie = `ebidcar_session=${(await f.accounts.issue(legacy.id)).token}`
  const pendingBidCar = (
    await f.request("POST", "/listings", vehicle(), legacyCookie, 201)
  ).result.listing
  const pendingBuyCar = (
    await f.request("POST", "/listings", vehicle(), legacyCookie, 201)
  ).result.listing
  await f.request(
    "POST",
    `/auctions/${pendingBidCar.id}/bids`,
    { amount: 45000 },
    normal.cookie,
  )
  const pendingPurchase = (
    await f.request(
      "POST",
      `/auctions/${pendingBuyCar.id}/buy-now`,
      { expectedPrice: 48000 },
      normal.cookie,
    )
  ).result
  assert.equal(pendingPurchase.orders[pendingBuyCar.id].buyer, id)
  const publicBefore = (await f.request("GET", "/listings")).result
  assert.equal("sellerApplications" in publicBefore, false)
  assert.equal(
    JSON.stringify(publicBefore).includes(sellerDetails().phone),
    false,
  )
  await f.request(
    "POST",
    `/seller-applications/${pending.id}/review`,
    { decision: "approved", reviewedBy: other.user.id },
    admin.cookie,
  )
  const approved = (
    await f.request("GET", "/auth/session", undefined, normal.cookie)
  ).result.user
  assert.equal(approved.id, id)
  assert.equal(approved.role, "buyer")
  assert.equal(approved.sellerApproved, true)
  assert.equal(approved.sellerProfile.name, sellerDetails().name)
  assert.equal("phone" in approved.sellerProfile, false)
  await f.restart()
  const ownCar = (
    await f.request("POST", "/listings", vehicle(), normal.cookie, 201)
  ).result.listing
  assert.equal(ownCar.seller, id)
  assert.equal(ownCar.sellerProfile.name, sellerDetails().name)
  assert.equal(ownCar.sellerProfile.approved, true)
  assert.equal(ownCar.sellerProfile.verified, false)
  await f.request(
    "POST",
    `/auctions/${ownCar.id}/bids`,
    { amount: 45000 },
    normal.cookie,
    403,
  )
  await f.request(
    "POST",
    `/auctions/${ownCar.id}/buy-now`,
    { expectedPrice: 48000 },
    normal.cookie,
    403,
  )
  const seller = await f.register("another-seller", "seller")
  const biddingCar = (
    await f.request("POST", "/listings", vehicle(), seller.cookie, 201)
  ).result.listing
  const buyingCar = (
    await f.request("POST", "/listings", vehicle(), seller.cookie, 201)
  ).result.listing
  const bid = (
    await f.request(
      "POST",
      `/auctions/${biddingCar.id}/bids`,
      { amount: 45000 },
      normal.cookie,
    )
  ).result
  assert.equal(bid.rooms[biddingCar.id].highBidder, id)
  const purchase = (
    await f.request(
      "POST",
      `/auctions/${buyingCar.id}/buy-now`,
      { expectedPrice: 48000 },
      normal.cookie,
    )
  ).result
  assert.equal(purchase.orders[buyingCar.id].buyer, id)
  await f.request(
    "POST",
    "/seller-applications",
    sellerDetails(),
    normal.cookie,
    409,
  )
  const approvedApplication = (
    await f.request("GET", "/seller-applications/me", undefined, normal.cookie)
  ).result.application
  assert.equal(approvedApplication.reviewedBy.id, admin.user.id)
  const publicAfter = JSON.stringify(
    (await f.request("GET", "/listings")).result,
  )
  assert.equal(publicAfter.includes(sellerDetails().phone), false)
  assert.equal(publicAfter.includes(sellerDetails().description), false)
})

test("seller rejection requires a reason, supports resubmission and rejects stale admin decisions", async (t) => {
  const f = await fixture(t)
  const normal = await f.register("applicant")
  const admin = await applicationAdmin(f)
  for (const patch of [
    { name: "" },
    { city: "" },
    { phone: "+6512345678" },
    { type: "admin" },
    { description: "" },
    { confirmed: false },
  ])
    await f.request(
      "POST",
      "/seller-applications",
      sellerDetails(patch),
      normal.cookie,
      400,
    )
  const first = (
    await f.request(
      "POST",
      "/seller-applications",
      sellerDetails(),
      normal.cookie,
      201,
    )
  ).result.application
  await f.request(
    "POST",
    `/seller-applications/${first.id}/review`,
    { decision: "rejected", reason: " " },
    admin.cookie,
    400,
  )
  await f.request(
    "POST",
    `/seller-applications/${first.id}/review`,
    { decision: "pending" },
    admin.cookie,
    400,
  )
  await f.request(
    "POST",
    `/seller-applications/${first.id}/review`,
    { decision: "rejected", reason: "Please correct your contact location." },
    admin.cookie,
  )
  await f.request("POST", "/listings", vehicle(), normal.cookie, 403)
  const rejected = (
    await f.request("GET", "/seller-applications/me", undefined, normal.cookie)
  ).result.application
  assert.equal(rejected.status, "rejected")
  assert.equal(rejected.reason, "Please correct your contact location.")
  await f.restart()
  const second = (
    await f.request(
      "POST",
      "/seller-applications",
      sellerDetails({ name: "Updated seller", city: "Kuala Lumpur" }),
      normal.cookie,
      201,
    )
  ).result.application
  assert.notEqual(second.id, first.id)
  assert.equal(second.status, "pending")
  await f.request(
    "POST",
    `/seller-applications/${first.id}/review`,
    { decision: "approved" },
    admin.cookie,
    409,
  )
  assert.equal(
    (await f.request("GET", "/auth/session", undefined, normal.cookie)).result
      .user.sellerApproved,
    false,
  )
  await f.request(
    "POST",
    `/seller-applications/${second.id}/review`,
    { decision: "approved" },
    admin.cookie,
  )
  const queue = (
    await f.request("GET", "/seller-applications", undefined, admin.cookie)
  ).result.applications
  assert.deepEqual(
    queue.map((row) => row.status),
    ["approved", "rejected"],
  )
  assert.equal(queue[1].reason, rejected.reason)
  assert.equal(
    (
      await f.request(
        "GET",
        "/seller-applications/me",
        undefined,
        normal.cookie,
      )
    ).result.application.id,
    second.id,
  )
})

test("simultaneous application reviews commit one decision and matching account permissions", async (t) => {
  const f = await fixture(t)
  const normal = await f.register("applicant")
  const admin = await applicationAdmin(f)
  const application = (
    await f.request(
      "POST",
      "/seller-applications",
      sellerDetails(),
      normal.cookie,
      201,
    )
  ).result.application
  const results = await Promise.all(
    ["approved", "rejected"].map((decision) =>
      f.request(
        "POST",
        `/seller-applications/${application.id}/review`,
        { decision, reason: "Please update your profile." },
        admin.cookie,
        [200, 409],
      ),
    ),
  )
  assert.deepEqual(results.map((row) => row.response.status).sort(), [200, 409])
  await f.restart()
  const stored = (
    await f.request("GET", "/seller-applications/me", undefined, normal.cookie)
  ).result.application
  const session = (
    await f.request("GET", "/auth/session", undefined, normal.cookie)
  ).result.user
  assert.equal(session.sellerApproved, stored.status === "approved")
  assert.equal(session.role, "buyer")
  assert.equal(stored.reviewedBy.id, admin.user.id)
})
