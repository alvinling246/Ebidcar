import { randomUUID } from "node:crypto"
import { requireMarketplaceAccess, requireRole } from "./accounts.js"
import { HttpError } from "../utils/HttpError.js"
import { checkMessage, REPORT_REASONS } from "../../shared/chat.js"
import { listingView } from "./listings.js"
import { isPublishedListing } from "../../shared/listingReviews.js"

export function activityState(state) {
  state.activity ??= {
    threads: {},
    favourites: {},
    notifications: [],
    chatRestrictions: {},
    reports: [],
    messageRates: {},
  }
  return state.activity
}
export function notifyAccount(state, userId, key, fields) {
  if (!state.accounts?.some((row) => row.id === userId)) return
  const activity = activityState(state)
  if (
    activity.notifications.some(
      (row) => row.userId === userId && row.key === key,
    )
  )
    return
  activity.notifications.push({
    id: randomUUID(),
    userId,
    key,
    read: false,
    ...fields,
  })
}

function notifyAuctionResult(state, car, room, oldRoom, order, oldOrder) {
  if (oldRoom.status !== "live" || !room.ended) return

  const noSale = ["no_customer_bids", "reserve_not_met"].includes(room.result)
  const winner =
    order?.kind === "won" &&
    !order.sample &&
    order.id !== oldOrder?.id &&
    ["reserve_met", "deposit_expired"].includes(room.result)
      ? order.buyer
      : null
  if (!noSale && !winner) return

  const name = `${car.brand} ${car.model}`
  const key = `auction-result:${car.id}:${room.version}`
  const result = { type: "result", carId: car.id, at: room.endsAt }
  const noSaleText =
    room.result === "no_customer_bids"
      ? `The auction for ${name} ended without any customer bids.`
      : `The auction for ${name} ended below the reserve price.`
  if (noSale)
    notifyAccount(state, car.managedBy, key, {
      ...result,
      audience: "seller",
      text: noSaleText,
      to: `/seller/manage/${car.id}`,
    })

  const bidders = new Set(
    room.bids.filter((bid) => bid.kind === "bid").map((bid) => bid.who),
  )
  for (const bidder of bidders) {
    if (bidder === winner) continue
    notifyAccount(state, bidder, key, {
      ...result,
      audience: "buyer",
      text: noSale ? noSaleText : `Another bidder won the auction for ${name}.`,
      to: `/auction/${car.id}`,
    })
  }
}

// Captured inside the same serialized write as its business event. No browser
// needs to be connected and no pre-existing history is replayed on installation.
export function captureMarketplaceNotifications(before, after) {
  for (const decision of (after.accountModerationHistory ?? []).slice(
    before.accountModerationHistory?.length ?? 0,
  )) {
    notifyAccount(after, decision.userId, `account-status:${decision.id}`, {
      audience: "account",
      type: "result",
      at: decision.at,
      text:
        decision.action === "suspended"
          ? "Your account was suspended."
          : "Your account was reinstated.",
      detail: decision.reason,
      to: "/account",
    })
  }
  const money = (value) => `RM ${value.toLocaleString("en-MY")}`
  for (const car of after.listings) {
    const room = after.auctions[car.id],
      oldRoom = before.auctions?.[car.id]
    if (!oldRoom || !room) continue
    const name = `${car.brand} ${car.model}`
    const seller = car.managedBy
    if (
      before.listings.find((row) => row.id === car.id)?.moderation?.status ===
        "pending" &&
      ["approved", "rejected"].includes(car.moderation?.status)
    )
      notifyAccount(
        after,
        seller,
        `listing-review:${car.id}:${car.moderation.revision}`,
        {
          audience: "seller",
          type: "result",
          carId: car.id,
          at: car.moderation.reviewedAt,
          text:
            car.moderation.status === "approved"
              ? `Your listing for ${name} was approved. The auction is live.`
              : `Your listing for ${name} was rejected. View the reason and resubmit.`,
          to: `/seller/manage/${car.id}`,
        },
      )
    const oldIds = new Set(oldRoom.bids.map((bid) => bid.id))
    let previousBidder = oldRoom.highBidder
    for (const bid of room.bids.filter(
      (row) => row.kind === "bid" && !oldIds.has(row.id),
    )) {
      notifyAccount(after, seller, `bid:${bid.id}`, {
        audience: "seller",
        type: "new_bid",
        carId: car.id,
        at: bid.at,
        text: `New customer bid of ${money(bid.amount)} on your ${name}`,
        to: `/seller/manage/${car.id}`,
      })
      if (previousBidder && previousBidder !== bid.who)
        notifyAccount(after, previousBidder, `outbid:${bid.id}`, {
          audience: "buyer",
          type: "outbid",
          carId: car.id,
          at: bid.at,
          text: `You've been outbid on ${name}`,
          to: `/auction/${car.id}`,
        })
      previousBidder = bid.who
    }
    const order = after.orders[car.id],
      oldOrder = before.orders?.[car.id]
    notifyAuctionResult(after, car, room, oldRoom, order, oldOrder)
    if (order && !order.sample) {
      const appointment = order.inspection?.appointment
      const previousAppointment = oldOrder?.inspection?.appointment
      if (appointment && appointment.version !== previousAppointment?.version) {
        const text = appointment.proposal
          ? `An inspection appointment was proposed for ${name}.`
          : previousAppointment?.confirmed
            ? `The inspection appointment for ${name} was rescheduled.`
            : `The inspection appointment for ${name} was confirmed.`
        for (const [userId, audience] of [
          [seller, "seller"],
          [order.buyer, "buyer"],
        ])
          notifyAccount(
            after,
            userId,
            `inspection-appointment:${order.id}:${appointment.version}`,
            {
              audience,
              type: "result",
              carId: car.id,
              at: car.updatedAt,
              text,
              to: `/transaction/${car.id}`,
            },
          )
      }
      const newRefund = order.refund && !oldOrder?.refund
      const openedDispute =
        order.dispute?.status === "open" && !oldOrder?.dispute
      const dismissedDispute =
        order.dispute?.status === "dismissed" &&
        oldOrder?.dispute?.status === "open"
      const completed = order.step >= 7 && oldOrder?.step < 7
      const progressEvent = newRefund
        ? {
            key: "refund",
            at: order.refund.at,
            text: `A full demo deposit refund was recorded for ${name}.`,
            to: `/transaction/${car.id}?refund=${order.id}`,
          }
        : openedDispute
          ? {
              key: "dispute",
              at: order.dispute.openedAt,
              text: `The transaction for ${name} is paused for inspection review.`,
            }
          : dismissedDispute
            ? {
                key: "dispute-dismissed",
                at: order.dispute.resolvedAt,
                text: `Inspection review for ${name} is complete. The transaction can continue.`,
              }
            : completed
              ? {
                  key: "handover",
                  at: car.updatedAt,
                  text: `Both parties confirmed handover for ${name}.`,
                }
              : null
      if (progressEvent) {
        for (const [userId, audience] of [
          [seller, "seller"],
          [order.buyer, "buyer"],
        ])
          notifyAccount(after, userId, `${progressEvent.key}:${order.id}`, {
            audience,
            type: newRefund ? "deposit" : "result",
            carId: car.id,
            at: progressEvent.at,
            text: progressEvent.text,
            to: progressEvent.to ?? `/transaction/${car.id}`,
          })
      }
      if (
        order.status === "pending" &&
        (order.id !== oldOrder?.id || oldOrder?.status !== "pending")
      ) {
        notifyAccount(
          after,
          order.buyer,
          `reserved:${order.id}:${order.dueAt}`,
          {
            audience: "buyer",
            type: "deposit",
            carId: car.id,
            at: order.createdAt,
            text: `${
              order.kind === "buynow" ? "Car reserved" : "Auction won"
            }: pay the ${money(order.deposit)} deposit within 24 hours`,
            to: `/auction/${car.id}`,
          },
        )
        notifyAccount(after, seller, `reserved:${order.id}:${order.dueAt}`, {
          audience: "seller",
          type: "deposit",
          carId: car.id,
          at: order.createdAt,
          text: `${name} is reserved — deposit pending`,
          to: `/seller/manage/${car.id}`,
        })
      }
      if (
        order.status === "expired" &&
        (order.id !== oldOrder?.id || oldOrder?.status !== "expired")
      ) {
        notifyAccount(
          after,
          order.buyer,
          `expired:${order.id}:${order.dueAt}`,
          {
            audience: "buyer",
            type: "deposit",
            carId: car.id,
            at: order.dueAt,
            text: `Your reservation for ${name} expired because the deposit was not paid`,
            to: `/auction/${car.id}`,
          },
        )
        notifyAccount(after, seller, `expired:${order.id}:${order.dueAt}`, {
          audience: "seller",
          type: "deposit",
          carId: car.id,
          at: order.dueAt,
          text: `Deposit deadline expired for ${name}`,
          to: `/seller/manage/${car.id}`,
        })
      }
      if (
        order.status === "paid" &&
        (order.id !== oldOrder?.id || oldOrder?.status !== "paid")
      ) {
        for (const [userId, audience] of [
          [seller, "seller"],
          [order.buyer, "buyer"],
        ])
          notifyAccount(after, userId, `paid:${order.id}`, {
            audience,
            type: "deposit",
            carId: car.id,
            at: order.paidAt,
            text: `Demo deposit paid for ${name}`,
            to: `/transaction/${car.id}`,
          })
      }
    }
    const offer = after.offers?.[car.id],
      oldOffer = before.offers?.[car.id]
    if (
      offer?.status === "sent" &&
      JSON.stringify(offer) !== JSON.stringify(oldOffer)
    )
      notifyAccount(
        after,
        offer.to,
        `offer:${car.id}:${order?.id}:${offer.to}`,
        {
          audience: "buyer",
          type: "result",
          carId: car.id,
          at: car.updatedAt,
          text: `The seller offered you ${name}`,
          to: `/auction/${car.id}`,
        },
      )
  }
  for (const application of after.sellerApplications ?? []) {
    const old = before.sellerApplications?.find(
      (row) => row.id === application.id,
    )
    if (old?.status === "pending" && application.status !== "pending")
      notifyAccount(
        after,
        application.userId,
        `seller-review:${application.id}`,
        {
          audience: "buyer",
          type: "result",
          at: application.reviewedAt,
          text:
            application.status === "approved"
              ? "Your seller profile was approved."
              : "Your seller application was rejected. View the reason and resubmit.",
          to: "/seller/apply",
        },
      )
  }
}

export function endingNotifications(state, now) {
  for (const car of state.listings) {
    const room = state.auctions[car.id]
    if (
      !room ||
      room.status !== "live" ||
      room.ended ||
      !isPublishedListing(car) ||
      room.endsAt <= now ||
      room.endsAt > now + 10 * 60000
    )
      continue
    for (const [userId, ids] of Object.entries(
      state.activity?.favourites ?? {},
    ))
      if (ids.includes(car.id))
        notifyAccount(state, userId, `ending:${car.id}:${room.endsAt}`, {
          audience: "buyer",
          type: "ending",
          carId: car.id,
          at: now,
          text: `${car.brand} ${car.model} ends in under 10 minutes`,
          to: `/auction/${car.id}`,
        })
  }
}

function side(thread, user) {
  requireRole(user, "buyer")
  if (thread?.buyer === user.id) return "buyer"
  if (thread?.sellerId === user.id) return "seller"
  throw new HttpError(404, "Conversation not found.")
}
export function activityView(state, user) {
  const empty = {
    threads: {},
    favourites: [],
    notifications: [],
    chatRestriction: { strikes: 0, until: 0 },
  }
  if (!user || user.role === "admin" || !state.activity) return empty
  const activity = state.activity
  return {
    threads: Object.fromEntries(
      Object.values(activity.threads)
        .filter((thread) => [thread.buyer, thread.sellerId].includes(user.id))
        .map((thread) => {
          const as = thread.buyer === user.id ? "buyer" : "seller"
          const msgs = thread.msgs.map(
            ({ senderId, clientMessageId, ...message }) => ({
              ...message,
              reported: activity.reports.find(
                (report) =>
                  report.messageId === message.id &&
                  report.reporterId === user.id,
              )?.reason,
            }),
          )
          const unread = msgs.filter(
            (message) =>
              message.from !== as &&
              message.from !== "system" &&
              message.sequence > (thread.readThrough[as] ?? 0),
          ).length
          return [
            thread.id,
            {
              id: thread.id,
              carId: thread.carId,
              buyer: thread.buyer,
              sellerId: thread.sellerId,
              car: listingView(
                state.listings.find(
                  (car) => car.id === thread.carId && isPublishedListing(car),
                ) ?? thread.car,
              ),
              msgs,
              unread: {
                buyer: as === "buyer" ? unread : 0,
                seller: as === "seller" ? unread : 0,
              },
            },
          ]
        }),
    ),
    favourites: (activity.favourites[user.id] ?? []).filter((id) =>
      state.listings.some((car) => car.id === id && isPublishedListing(car)),
    ),
    notifications: activity.notifications
      .filter((row) => row.userId === user.id)
      .map(({ userId, key, ...row }) => row)
      .sort((a, b) => b.at - a.at),
    chatRestriction:
      activity.chatRestrictions[user.id] ?? empty.chatRestriction,
  }
}

export class ActivityService {
  constructor(
    repository,
    { now = () => Date.now(), onChange = () => {} } = {},
  ) {
    this.repository = repository
    this.now = now
    this.onChange = onChange
  }
  async change(operation) {
    const result = await this.repository.mutate(operation)
    this.onChange()
    return result
  }
  open(user, carId) {
    requireRole(user, "buyer")
    return this.change((state) => {
      requireMarketplaceAccess(user, state)
      const car = state.listings.find((row) => row.id === carId)
      if (!car || !isPublishedListing(car))
        throw new HttpError(404, "Listing not found.")
      if (car.managedBy === user.id)
        throw new HttpError(
          403,
          "You cannot start a buyer conversation on your own listing.",
        )
      if (!state.accounts?.some((account) => account.id === car.managedBy))
        throw new HttpError(409, "Messaging is unavailable for this seller.")
      const activity = activityState(state),
        id = `${car.id}:${user.id}`
      if (
        activity.threads[id] &&
        activity.threads[id].sellerId !== car.managedBy
      )
        throw new HttpError(
          409,
          "This listing is no longer available for messaging.",
        )
      activity.threads[id] ??= {
        id,
        carId: car.id,
        car: listingView(car),
        buyer: user.id,
        sellerId: car.managedBy,
        readThrough: { buyer: 0, seller: 0 },
        msgs: [
          {
            id: randomUUID(),
            from: "system",
            text: "Conversation started",
            at: this.now(),
            sequence: 0,
          },
        ],
      }
      return { threadId: id }
    })
  }
  send(user, id, input) {
    requireRole(user, "buyer")
    if (
      typeof input?.text !== "string" ||
      !input.text.trim() ||
      input.text.length > 2000
    )
      throw new HttpError(400, "Write a message of at most 2,000 characters.")
    if (
      typeof input.clientMessageId !== "string" ||
      !/^[a-zA-Z0-9_-]{16,80}$/.test(input.clientMessageId)
    )
      throw new HttpError(400, "A valid message request ID is required.")
    const text = input.text.trim()
    return this.change((state) => {
      const activity = activityState(state),
        thread = activity.threads[id],
        as = side(thread, user),
        now = this.now()
      const car = state.listings.find((row) => row.id === thread.carId)
      if (!car || !isPublishedListing(car) || car.managedBy !== thread.sellerId)
        throw new HttpError(
          409,
          "This listing is no longer available for messaging.",
        )
      const duplicate = thread.msgs.find(
        (message) =>
          message.senderId === user.id &&
          message.clientMessageId === input.clientMessageId,
      )
      if (duplicate) {
        if (duplicate.text !== text)
          throw new HttpError(
            409,
            "This message request ID has already been used.",
          )
        return { ok: true, flagged: duplicate.flag }
      }
      requireMarketplaceAccess(user, state)
      const restriction = (activity.chatRestrictions[user.id] ??= {
        strikes: 0,
        until: 0,
      })
      if (restriction.until > now)
        return {
          ok: false,
          kind: "locked",
          label: "a temporary chat restriction",
          locked: true,
        }
      const rate = (activity.messageRates[user.id] ??= { since: now, count: 0 })
      if (now - rate.since >= 60000) {
        rate.since = now
        rate.count = 0
      }
      if (rate.count >= 30)
        throw new HttpError(429, "Too many messages. Please wait a minute.")
      rate.count++
      const order = state.orders[thread.carId]
      const unlocked =
        order?.buyer === thread.buyer &&
        order.status === "paid" &&
        order.step >= 4 &&
        order.buyerConsent &&
        order.sellerConsent
      const check = checkMessage(text, unlocked)
      if (check.level === "block") {
        restriction.strikes++
        if (restriction.strikes >= 3) {
          restriction.strikes = 0
          restriction.until = now + 45000
        }
        return {
          ok: false,
          kind: check.kind,
          label: check.label,
          locked: restriction.until > now,
        }
      }
      const message = {
        id: randomUUID(),
        clientMessageId: input.clientMessageId,
        senderId: user.id,
        from: as,
        text,
        at: now,
        sequence: thread.msgs.at(-1).sequence + 1,
        ...(check.level === "flag" ? { flag: check.label } : {}),
      }
      thread.msgs.push(message)
      thread.readThrough[as] = message.sequence
      const other = as === "buyer" ? thread.sellerId : thread.buyer
      notifyAccount(state, other, `message:${message.id}`, {
        audience: as === "buyer" ? "seller" : "buyer",
        type: "message",
        carId: car.id,
        at: now,
        sequence: message.sequence,
        text: `New message about ${car.brand} ${car.model}`,
        to: `/messages/${thread.id}`,
      })
      return { ok: true, flagged: message.flag }
    })
  }
  read(user, id, through) {
    return this.change((state) => {
      const activity = activityState(state),
        thread = activity.threads[id],
        as = side(thread, user)
      if (
        !Number.isInteger(through) ||
        through < 0 ||
        through > thread.msgs.at(-1).sequence
      )
        throw new HttpError(400, "Invalid read position.")
      thread.readThrough[as] = Math.max(thread.readThrough[as], through)
      for (const row of activity.notifications)
        if (
          row.userId === user.id &&
          row.to === `/messages/${id}` &&
          row.sequence <= through
        )
          row.read = true
    })
  }
  favourite(user, carId, value) {
    requireRole(user, "buyer")
    if (typeof value !== "boolean")
      throw new HttpError(400, "Choose whether to save this car.")
    return this.change((state) => {
      if (
        value &&
        !state.listings.some(
          (car) => car.id === carId && isPublishedListing(car),
        )
      )
        throw new HttpError(404, "Listing not found.")
      const activity = activityState(state),
        ids = new Set(activity.favourites[user.id] ?? [])
      if (value) ids.add(carId)
      else ids.delete(carId)
      activity.favourites[user.id] = [...ids]
    })
  }
  readNotifications(user, id, audience) {
    requireRole(user, "buyer")
    return this.change((state) => {
      const activity = activityState(state)
      if (
        id !== "all" &&
        !activity.notifications.some(
          (row) => row.id === id && row.userId === user.id,
        )
      )
        throw new HttpError(404, "Notification not found.")
      for (const row of activity.notifications)
        if (
          row.userId === user.id &&
          (id === "all" || row.id === id) &&
          (id !== "all" ||
            !audience ||
            row.audience === audience ||
            row.audience === "account")
        )
          row.read = true
    })
  }
  report(user, id, messageId, reason) {
    if (!REPORT_REASONS.includes(reason))
      throw new HttpError(400, "Choose a report reason.")
    return this.change((state) => {
      const activity = activityState(state),
        thread = activity.threads[id],
        as = side(thread, user)
      const message = thread.msgs.find(
        (row) =>
          row.id === messageId && row.from !== as && row.from !== "system",
      )
      if (!message) throw new HttpError(404, "Message not found.")
      if (
        !activity.reports.some(
          (row) => row.messageId === messageId && row.reporterId === user.id,
        )
      )
        activity.reports.push({
          id: randomUUID(),
          threadId: id,
          messageId,
          reporterId: user.id,
          reason,
          at: this.now(),
          status: "open",
        })
    })
  }
  async reports(user) {
    requireRole(user, "admin")
    const state = await this.repository.snapshot()
    return (state.activity?.reports ?? []).map((report) => {
      const thread = state.activity.threads[report.threadId]
      return {
        ...report,
        message: thread.msgs.find((message) => message.id === report.messageId)
          ?.text,
        carId: thread.carId,
      }
    })
  }
  reviewReport(user, id, status) {
    requireRole(user, "admin")
    if (!["resolved", "dismissed"].includes(status))
      throw new HttpError(400, "Choose a valid report status.")
    return this.change((state) => {
      const report = activityState(state).reports.find((row) => row.id === id)
      if (!report) throw new HttpError(404, "Report not found.")
      if (report.status !== "open")
        throw new HttpError(409, "This report has already been reviewed.")
      report.status = status
      report.reviewedBy = user.id
      report.reviewedAt = this.now()
    })
  }
}
