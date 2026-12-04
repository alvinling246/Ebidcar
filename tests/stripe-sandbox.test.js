import assert from "node:assert/strict"
import { once } from "node:events"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import Stripe from "stripe"
import { readConfig } from "../server/config/env.js"
import { createEbidcarServer } from "../server/createServer.js"
import { LocalMarketplaceRepository } from "../server/repositories/localMarketplace.js"
import { AccountService } from "../server/services/accounts.js"
import { createPriceEstimator } from "../server/services/priceEstimation.js"
import { INSPECTION_WINDOW } from "../shared/auctions.js"

const secretKey = "sk_test_fixture"
const webhookSecret = "whsec_fixture"
const paymentConfig = {
  provider: "stripe-sandbox",
  secretKey,
  webhookSecret,
  appOrigin: "http://localhost:8443",
}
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
  const prefix = "ebidcar-stripe-test-"
  const directory = await mkdtemp(path.join(tmpdir(), prefix))
  const repository = new LocalMarketplaceRepository({ directory, seeds: [] })
  let clock = Date.now()
  const now = () => clock
  const webhooks = new Stripe(secretKey).webhooks
  const sessions = new Map()
  const checkouts = []
  const refunds = []
  let refundStatus = "pending"
  const stripeClient = {
    webhooks,
    checkout: {
      sessions: {
        create: async (request, options) => {
          checkouts.push({ request, options })
          const id = `cs_test_checkout${sessions.size + 1}`
          const result = {
            id,
            url: `https://checkout.stripe.com/c/pay/${id}`,
            livemode: false,
            mode: "payment",
            status: "open",
            payment_status: "unpaid",
            client_reference_id: request.client_reference_id,
            metadata: request.metadata,
            currency: "myr",
            amount_total: request.line_items[0].price_data.unit_amount,
          }
          sessions.set(id, result)
          return result
        },
        retrieve: async (id) => sessions.get(id),
      },
    },
    refunds: {
      create: async (request, options) => {
        refunds.push({ request, options })
        return {
          id: "re_sandbox",
          currency: "myr",
          status: refundStatus,
          payment_intent: request.payment_intent,
          amount: request.amount,
        }
      },
      retrieve: async (id) => ({
        id,
        currency: "myr",
        status: refundStatus,
        payment_intent: refunds[0].request.payment_intent,
        amount: refunds[0].request.amount,
      }),
    },
  }
  const server = createEbidcarServer({
    repository,
    now,
    paymentConfig,
    stripeClient,
    deadlineIntervalMs: 20,
    estimatePrice: createPriceEstimator({ provider: "baseline" }),
  })
  t.after(async () => {
    await new Promise((resolve) => server.io.close(resolve))
    await repository.snapshot()
    const target = path.resolve(directory)
    assert.equal(path.dirname(target), path.resolve(tmpdir()))
    assert.ok(path.basename(target).startsWith(prefix))
    await rm(target, { recursive: true, force: true })
  })
  server.httpServer.listen(0, "127.0.0.1")
  await once(server.httpServer, "listening")
  const origin = `http://127.0.0.1:${server.httpServer.address().port}/api`
  const accounts = new AccountService(repository, { now })
  const cookies = {}
  for (const [label, role] of [
    ["seller", "seller"],
    ["buyer", "buyer"],
    ["other", "buyer"],
    ["admin", "admin"],
  ]) {
    const account = await accounts.register(
      {
        name: label,
        email: `${label}@example.test`,
        password: "stripe test fixture password",
        role,
      },
      { administrator: role !== "buyer" },
    )
    cookies[label] =
      `ebidcar_session=${(await accounts.issue(account.id)).token}`
  }
  const json = async (who, route, body, expected = 200) => {
    const response = await fetch(origin + route, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        "Content-Type": "application/json",
        "X-Ebidcar-Request": "1",
        ...(cookies[who] ? { Cookie: cookies[who] } : {}),
      },
      signal: AbortSignal.timeout(3000),
    })
    const payload = await response.json()
    assert.equal(
      response.status,
      expected,
      `${route} ${JSON.stringify(payload)}`,
    )
    return payload
  }
  const { listing } = await json("seller", "/listings", vehicle, 201)
  const id = listing.id
  await json("admin", `/admin/listing-reviews/${id}`, {
    decision: "approved",
    expectedRevision: listing.moderation.revision,
    photoDetailsConfirmed: true,
  })
  const route = `/auctions/${id}`
  const { orders } = await json("buyer", `${route}/buy-now`, {
    expectedPrice: 48000,
  })
  const order = orders[id]
  const checkout = (who, body = { orderId: order.id }, expected) =>
    json(who, `${route}/checkout`, body, expected)
  const event = (
    override = {},
    type = "checkout.session.completed",
    eventFields = {},
  ) => ({
    id: "evt_test",
    type,
    livemode: false,
    data: {
      object: {
        ...sessions.values().next().value,
        status: "complete",
        payment_status: "paid",
        payment_intent: "pi_sandbox",
        ...override,
      },
    },
    ...eventFields,
  })
  const send = async (body, expected = 204, signed = true) => {
    const payload = JSON.stringify(body)
    const signature = webhooks.generateTestHeaderString({
      payload: signed ? payload : "{}",
      secret: webhookSecret,
    })
    const response = await fetch(`${origin}/payments/stripe/webhook`, {
      method: "POST",
      body: payload,
      headers: {
        "Content-Type": "application/json",
        "Stripe-Signature": signature,
      },
      signal: AbortSignal.timeout(3000),
    })
    assert.equal(response.status, expected, await response.text())
  }
  const waitFor = async (condition) => {
    for (let attempt = 0; attempt < 80; attempt++) {
      const result = condition(await repository.snapshot())
      if (result) return result
      await delay(20)
    }
    assert.fail("Stripe Sandbox state did not settle")
  }
  return {
    id,
    route,
    order,
    json,
    checkout,
    checkouts,
    refunds,
    event,
    send,
    waitFor,
    now,
    advance: (time) => {
      clock = time
    },
    confirmedRefund: () => {
      refundStatus = "succeeded"
    },
    state: () => repository.snapshot(),
  }
}

test("Stripe Sandbox uses the saved deposit and signed confirmation, then waits for the refunded amount", async (t) => {
  const f = await fixture(t)
  assert.equal(
    (await f.json("buyer", "/listings")).paymentProvider,
    "stripe-sandbox",
  )
  await f.checkout("other", undefined, 403)
  await f.checkout("seller", undefined, 403)
  await f.checkout("buyer", { orderId: "stale" }, 409)
  await f.json(
    "buyer",
    `${f.route}/demo`,
    { action: "pay-deposit", method: "FPX" },
    409,
  )
  const first = await f.checkout("buyer", { orderId: f.order.id, amount: 1 })
  assert.deepEqual(first, await f.checkout("buyer"))
  assert.equal(f.checkouts.length, 1)
  assert.equal(
    f.checkouts[0].request.line_items[0].price_data.unit_amount,
    f.order.deposit * 100,
  )
  assert.equal(
    Object.hasOwn(f.checkouts[0].request, "payment_method_types"),
    false,
  )
  assert.match(f.checkouts[0].request.success_url, /checkout=complete$/)
  assert.equal((await f.state()).orders[f.id].status, "pending")
  await f.send(f.event(), 400, false)
  await f.send(f.event({}, undefined, { livemode: true }), 400)
  await f.send(f.event({ amount_total: 1 }), 502)
  await f.send(f.event({ payment_status: "unpaid" }))
  assert.equal((await f.state()).orders[f.id].status, "pending")
  await f.send(f.event({}, "checkout.session.async_payment_succeeded"))
  const paid = (await f.state()).orders[f.id]
  assert.equal(paid.status, "paid")
  assert.equal(paid.inspection.deadlineAt, f.now() + INSPECTION_WINDOW)
  await f.send(f.event())
  assert.equal((await f.state()).orders[f.id].paidAt, paid.paidAt)
  const projected = (await f.json("buyer", "/listings")).orders[f.id]
  assert.equal(projected.paymentProvider, "stripe-sandbox")
  assert.equal(projected.payment, undefined)
  await f.json("buyer", `${f.route}/inspection`, {
    action: "cancel",
    orderId: f.order.id,
  })
  const job = await f.waitFor(
    (state) => state.orders[f.id].payment.refund.id && state.orders[f.id],
  )
  assert.equal(job.status, "paid")
  assert.equal(job.refund, undefined)
  await f.json("seller", `${f.route}/demo`, { action: "relist" }, 409)
  await f.json(
    "buyer",
    `${f.route}/inspection`,
    { action: "continue", orderId: f.order.id },
    409,
  )
  f.confirmedRefund()
  f.advance(job.payment.refund.retryAt)
  await f.waitFor((state) => state.orders[f.id].status === "refunded")
  const view = await f.json("buyer", "/listings")
  assert.equal(view.refunds[0].provider, "stripe-sandbox")
  assert.equal(view.refunds[0].amount, f.order.deposit)
  assert.equal(f.refunds.length, 1)
  assert.equal(f.refunds[0].request.amount, f.order.deposit * 100)
  await f.json("seller", `${f.route}/demo`, { action: "relist" })
})

test("late Stripe payments are refunded after relisting without reserving the car again", async (t) => {
  const f = await fixture(t)
  await f.checkout("buyer")
  f.advance(f.order.dueAt + 1)
  await f.json("seller", `${f.route}/demo`, { action: "relist" })
  f.confirmedRefund()
  await f.send(f.event())
  const refunded = await f.waitFor((state) =>
    state.orderHistory.find((order) => order.refund),
  )
  assert.equal(refunded.refund.reason, "payment_after_deadline")
  assert.equal((await f.state()).auctions[f.id].status, "live")
  await f.send(f.event())
  assert.equal(f.refunds.length, 1)
})

test("Stripe Sandbox configuration rejects live and incomplete credentials", () => {
  const env = {
    PAYMENT_PROVIDER: "stripe-sandbox",
    STRIPE_APP_ORIGIN: "http://127.0.0.3:13002",
    STRIPE_SECRET_KEY: secretKey,
    STRIPE_WEBHOOK_SECRET: webhookSecret,
  }
  assert.equal(readConfig({}).payments.provider, "demo")
  assert.equal(readConfig(env).payments.appOrigin, env.STRIPE_APP_ORIGIN)
  assert.throws(
    () => readConfig({ ...env, STRIPE_SECRET_KEY: "sk_live_fixture" }),
    /test STRIPE_SECRET_KEY/,
  )
  assert.throws(
    () => readConfig({ ...env, STRIPE_WEBHOOK_SECRET: "" }),
    /STRIPE_WEBHOOK_SECRET/,
  )
  assert.throws(
    () => readConfig({ ...env, STRIPE_APP_ORIGIN: "http://127.example.com" }),
    /STRIPE_APP_ORIGIN/,
  )
})
