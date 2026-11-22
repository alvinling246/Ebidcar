import { randomUUID } from "node:crypto"
import Stripe from "stripe"
import { HttpError } from "../utils/HttpError.js"
import { requireRole } from "./accounts.js"
import { recordDepositPayment, recordDepositRefund } from "./inspections.js"

const retryDelay = 30_000
const latePayment = "payment_after_deadline"
const orders = (state) => [
  ...Object.values(state.orders),
  ...state.orderHistory,
]
const findOrder = (state, id, carId) =>
  state.orders[carId]?.id === id
    ? state.orders[carId]
    : state.orderHistory.find((row) => row.id === id && row.carId === carId)

const conflict = (message) => {
  throw new HttpError(409, message)
}

function assertCheckout(session, order) {
  if (
    session.livemode !== false ||
    session.mode !== "payment" ||
    !session.id?.startsWith("cs_test_") ||
    session.client_reference_id !== order.id ||
    session.metadata?.attempt !== order.payment.checkoutKey ||
    session.metadata?.carId !== order.carId ||
    session.currency !== "myr" ||
    session.amount_total !== order.deposit * 100
  )
    throw new HttpError(502, "Stripe returned an unexpected sandbox payment.")
}

function assertRefund(result, order) {
  if (
    result.livemode === true ||
    !result.id?.startsWith("re_") ||
    result.payment_intent !== order.payment.intentId ||
    result.currency !== "myr" ||
    result.amount !== order.deposit * 100
  )
    throw new Error("Unexpected sandbox refund response.")
}

export class StripeSandboxPayments {
  constructor(
    repository,
    { config, now = Date.now, onChange = () => {}, client },
  ) {
    this.repository = repository
    this.config = config
    this.now = now
    this.onChange = onChange
    this.client =
      client ??
      new Stripe(config.secretKey, { timeout: 6000, maxNetworkRetries: 1 })
  }

  async checkout(carId, orderId, user) {
    requireRole(user, "buyer")
    const order = await this.repository.mutate((state) => {
      const current = state.orders[carId]
      const listing = state.listings.find((row) => row.id === carId)
      if (current?.buyer !== user.id)
        throw new HttpError(
          403,
          "Only the reserved buyer can perform this action.",
        )
      if (current.id !== orderId)
        conflict(
          "This reservation changed. Reload the transaction and try again.",
        )
      if (
        !listing ||
        current.status !== "pending" ||
        this.now() >= current.dueAt
      )
        conflict("The reservation is no longer awaiting payment.")
      current.payment ??= {
        checkoutKey: randomUUID(),
        seller: listing.managedBy,
        vehicle: `${listing.year} ${listing.brand} ${listing.model} ${listing.variant}`,
      }
      return current
    })

    const route = `${this.config.appOrigin}/#/auction/${encodeURIComponent(carId)}`
    let session
    try {
      session = order.payment.sessionId
        ? await this.client.checkout.sessions.retrieve(order.payment.sessionId)
        : await this.client.checkout.sessions.create(
            {
              mode: "payment",
              client_reference_id: order.id,
              metadata: { attempt: order.payment.checkoutKey, carId },
              success_url: `${route}?checkout=complete`,
              cancel_url: route,
              line_items: [
                {
                  quantity: 1,
                  price_data: {
                    currency: "myr",
                    unit_amount: order.deposit * 100,
                    product_data: { name: "Ebidcar sandbox deposit" },
                  },
                },
              ],
            },
            { idempotencyKey: `ebidcar-checkout-${order.payment.checkoutKey}` },
          )
    } catch {
      throw new HttpError(
        503,
        "Stripe Sandbox checkout is unavailable. Please try again.",
      )
    }
    assertCheckout(session, order)
    if (session.status !== "open")
      conflict("This checkout has ended. Check the current deposit status.")
    const url = URL.parse(session.url ?? "")
    if (
      !url ||
      url.origin !== "https://checkout.stripe.com" ||
      url.username ||
      url.password
    )
      throw new HttpError(502, "Stripe returned an unexpected checkout URL.")
    await this.repository.mutate((state) => {
      const current = state.orders[carId]
      if (
        current?.id !== order.id ||
        current.status !== "pending" ||
        this.now() >= current.dueAt
      )
        conflict("The reservation is no longer awaiting payment.")
      if (current.payment.sessionId && current.payment.sessionId !== session.id)
        conflict("This checkout has ended. Check the current deposit status.")
      current.payment.sessionId = session.id
    })
    return { url: url.href }
  }

  async webhook(body, signature) {
    let event
    try {
      event = this.client.webhooks.constructEvent(
        body,
        signature,
        this.config.webhookSecret,
      )
    } catch {
      throw new HttpError(
        400,
        "Stripe webhook signature could not be verified.",
      )
    }
    if (event.livemode !== false)
      throw new HttpError(400, "Only Stripe Sandbox events are accepted.")
    if (
      event.type !== "checkout.session.completed" &&
      event.type !== "checkout.session.async_payment_succeeded"
    )
      return
    const session = event.data.object
    if (session.payment_status !== "paid") return
    const carId = session.metadata?.carId
    const changed = await this.repository.mutate((state) => {
      const order = findOrder(state, session.client_reference_id, carId)
      if (
        !order?.payment ||
        order.payment.checkoutKey !== session.metadata?.attempt
      )
        return false
      assertCheckout(session, order)
      if (
        session.status !== "complete" ||
        !session.payment_intent?.startsWith("pi_") ||
        (order.payment.sessionId && order.payment.sessionId !== session.id)
      )
        throw new HttpError(
          400,
          "Stripe confirmed an unexpected checkout session.",
        )
      if (order.payment.intentId) return false
      order.payment.intentId = session.payment_intent
      order.payment.sessionId = session.id
      const now = this.now()
      const listing = state.listings.find((row) => row.id === carId)
      const room = state.auctions[carId]
      if (
        state.orders[carId] === order &&
        listing &&
        room?.status === "reserved" &&
        order.status === "pending" &&
        now < order.dueAt
      ) {
        recordDepositPayment(listing, room, order, now, "Stripe Sandbox")
        room.version++
        listing.updatedAt = now
      } else {
        order.payment.refund = { reason: latePayment, retryAt: now }
      }
      return true
    })
    if (changed) this.onChange()
  }

  async processRefunds() {
    const state = await this.repository.snapshot()
    const now = this.now()
    const ready = orders(state)
      .filter((order) => {
        const pending = order.payment?.refund
        return (
          pending &&
          !order.refund &&
          pending.status !== "failed" &&
          pending.retryAt <= now
        )
      })
      .slice(0, 5)
    for (const order of ready) await this.refund(order)
  }

  async refund(order) {
    const { refund, intentId, checkoutKey } = order.payment
    let result
    try {
      result = refund.id
        ? await this.client.refunds.retrieve(refund.id)
        : await this.client.refunds.create(
            { payment_intent: intentId, amount: order.deposit * 100 },
            { idempotencyKey: `ebidcar-refund-${checkoutKey}` },
          )
      assertRefund(result, order)
    } catch {
      result = null
    }

    const changed = await this.repository.mutate((state) => {
      const current = findOrder(state, order.id, order.carId)
      if (current?.payment?.checkoutKey !== checkoutKey || current.refund)
        return false
      const pending = current.payment.refund
      const now = this.now()
      pending.retryAt = now + retryDelay
      if (!result) return false
      pending.id = result.id
      if (result.status === "failed" || result.status === "canceled") {
        const wasFailed = pending.status === "failed"
        pending.status = "failed"
        return !wasFailed
      }
      if (result.status !== "succeeded") return false
      const listing = state.listings.find((row) => row.id === current.carId)
      const room = state.auctions[current.carId]
      recordDepositRefund(listing, room, current, now, pending.reason)
      if (pending.reason !== latePayment) {
        room.version++
        listing.updatedAt = now
      }
      return true
    })
    if (changed) this.onChange()
  }
}
