import { randomUUID, createHash } from "node:crypto"
import {
  canBuyNow,
  depositFor,
  DEPOSIT_WINDOW,
  GRACE,
  RESTRICTION,
  initialAuction,
  minimumBid,
} from "../../shared/auctions.js"
import { HttpError } from "../utils/HttpError.js"
import { listingView } from "./listings.js"
import {
  publicAccount,
  requireMarketplaceAccess,
  requireRole,
  requireOwner,
} from "./accounts.js"
import { canBuy } from "../../shared/accounts.js"
import { activityView, endingNotifications } from "./activity.js"
import { adminReport, archiveAuctionBids } from "./adminReporting.js"
import {
  inspectionAction,
  orderView,
  recordDepositPayment,
  refundDeposit,
} from "./inspections.js"
import {
  canViewListing,
  isPublishedListing,
} from "../../shared/listingReviews.js"

const conflict = (message) => {
  throw new HttpError(409, message)
}
const alias = (id, user) =>
  !id || user?.role === "admin" || id === user?.id
    ? id
    : `bidder-${createHash("sha256").update(id).digest("hex").slice(0, 12)}`
function purchasingUser(user, input) {
  requireRole(user, "buyer")
  if (input?.buyer !== undefined && input.buyer !== user.id)
    throw new HttpError(
      403,
      "Buyer identity is determined by your signed-in account.",
    )
  return user.id
}

function reserve(state, listing, room, buyer, amount, kind, now) {
  if (
    state.orders[listing.id]?.status === "pending" ||
    state.orders[listing.id]?.status === "paid"
  )
    conflict("This car already has an active purchase.")
  if (state.orders[listing.id])
    state.orderHistory.push(state.orders[listing.id])
  state.orders[listing.id] = {
    id: randomUUID(),
    carId: listing.id,
    buyer,
    kind,
    amount,
    deposit: depositFor(amount),
    createdAt: now,
    dueAt: now + DEPOSIT_WINDOW,
    status: "pending",
    step: 2,
    buyerConsent: false,
    sellerConsent: false,
  }
  listing.status = "reserved"
  room.status = "reserved"
  room.ended = true
  room.highBidder = buyer
  room.saleAmount = amount
  room.result = kind === "buynow" ? "buy_now_reserved" : "reserve_met"
}

function settle(state, listing, room, now) {
  if (room.status === "live" && room.endsAt !== null && now >= room.endsAt) {
    room.ended = true
    const highest = [...room.bids].reverse().find((bid) => bid.kind === "bid")
    if (highest && highest.amount >= room.reserve) {
      reserve(
        state,
        listing,
        room,
        highest.who,
        highest.amount,
        "won",
        room.endsAt,
      )
    } else {
      room.status = highest ? "reserve_not_met" : "ended"
      room.result = highest ? "reserve_not_met" : "no_customer_bids"
      room.highBidder = null
      listing.status = room.status
    }
    room.version++
  }
  const order = state.orders[listing.id]
  if (
    order?.status === "paid" &&
    !order.payment?.refund &&
    order.inspection &&
    order.inspection.acceptedAt == null &&
    order.dispute?.status !== "open" &&
    now >= order.inspection.deadlineAt
  ) {
    refundDeposit(
      listing,
      room,
      order,
      order.inspection.deadlineAt,
      "inspection_timeout",
    )
    room.version++
  }
  if (order?.status === "pending" && now >= order.dueAt) {
    order.status = "expired"
    listing.status = "ended"
    room.status = "ended"
    room.ended = true
    room.result = "deposit_expired"
    const restriction = state.restrictions[order.buyer]
    state.restrictions[order.buyer] = {
      until: Math.max(restriction?.until ?? 0, order.dueAt + RESTRICTION),
      warnings: (restriction?.warnings ?? 0) + 1,
    }
    room.version++
  }
}

export class AuctionService {
  constructor(
    repository,
    {
      now = () => Date.now(),
      onChange = () => {},
      paymentProvider = "demo",
    } = {},
  ) {
    this.repository = repository
    this.now = now
    this.onChange = onChange
    this.paymentProvider = paymentProvider
  }

  async processDeadlines() {
    const changed = await this.repository.mutate((state) => {
      const now = this.now()
      let settled = false
      for (const listing of state.listings) {
        const room = state.auctions[listing.id]
        if (!room || !isPublishedListing(listing)) continue
        const version = room.version
        settle(state, listing, room, now)
        settled ||= version !== room.version
      }
      const count = state.activity?.notifications.length ?? 0
      endingNotifications(state, now)
      return settled || count !== (state.activity?.notifications.length ?? 0)
    })
    if (changed) this.onChange()
  }

  async snapshot(user) {
    await this.processDeadlines()
    const state = await this.repository.snapshot()
    const account = user && state.accounts?.find((row) => row.id === user.id)
    if (account) user = publicAccount(account)
    const visible = state.listings.filter((listing) =>
      canViewListing(listing, user),
    )
    const visibleIds = new Set(visible.map((listing) => listing.id))
    const serverTime = this.now()
    return {
      listings: visible.map((listing) =>
        listingView(listing, user, state.listingReviewHistory),
      ),
      managedIds: state.listings
        .filter(
          (row) => user && (row.managedBy === user.id || user.role === "admin"),
        )
        .map((row) => row.id),
      rooms: Object.fromEntries(
        Object.entries(state.auctions)
          .filter(([id]) => visibleIds.has(id))
          .map(([id, room]) => [
            id,
            {
              ...room,
              highBidder: alias(room.highBidder, user),
              bids: room.bids.map((bid) => ({
                ...bid,
                who: alias(bid.who, user),
              })),
            },
          ]),
      ),
      orders: Object.fromEntries(
        Object.entries(state.orders)
          .filter(
            ([id, order]) =>
              user &&
              (order.buyer === user.id ||
                state.listings.find((row) => row.id === id)?.managedBy ===
                  user.id ||
                user.role === "admin"),
          )
          .map(([id, order]) => [id, orderView(order, user)]),
      ),
      refunds: [...Object.values(state.orders), ...state.orderHistory]
        .filter(
          (order) =>
            order.refund &&
            user &&
            (order.buyer === user.id ||
              order.refund.seller === user.id ||
              user.role === "admin"),
        )
        .map(({ id, carId, refund }) => ({ id, carId, ...refund }))
        .sort((a, b) => b.at - a.at),
      offers: Object.fromEntries(
        Object.entries(state.offers).filter(
          ([id, offer]) =>
            user &&
            (offer.to === user.id ||
              state.listings.find((row) => row.id === id)?.managedBy ===
                user.id ||
              user.role === "admin"),
        ),
      ),
      restrictions:
        user?.role === "admin"
          ? state.restrictions
          : user && state.restrictions[user.id]
            ? { [user.id]: state.restrictions[user.id] }
            : {},
      viewerId: user?.id ?? null,
      activity: activityView(state, user),
      ...(user?.role === "admin" && {
        adminReport: adminReport(state, serverTime),
      }),
      user: user ?? null,
      revision: state.revision,
      serverTime,
      mode: "local-demo",
      paymentProvider: this.paymentProvider,
    }
  }

  async change(id, operation, user) {
    await this.mutateAuction(id, operation)
    return this.snapshot(user)
  }

  async mutateAuction(id, operation) {
    let settled
    do {
      settled = await this.repository.mutate((state) => {
        const listing = state.listings.find((row) => row.id === id),
          room = state.auctions[id]
        if (!listing || !room) throw new HttpError(404, "Auction not found.")
        const now = this.now()
        const version = room.version
        settle(state, listing, room, now)
        // Commit a due transition first, so an action cannot roll it back or
        // hide it from notification capture (for example by relisting).
        if (version !== room.version) return true
        operation(state, listing, room, now)
        room.version++
        listing.updatedAt = now
        return false
      })
      this.onChange()
    } while (settled)
  }

  async inspect(id, input, user) {
    requireRole(user)
    await this.mutateAuction(id, (state, listing, room, now) =>
      inspectionAction(listing, room, state.orders[id], input, user, now),
    )
  }

  async inspectionCases(user) {
    requireRole(user, "admin")
    const state = await this.repository.snapshot()
    return [...Object.values(state.orders), ...state.orderHistory]
      .filter((order) => order.dispute)
      .sort((a, b) => b.dispute.openedAt - a.dispute.openedAt)
      .map((order) => {
        const car = state.listings.find((listing) => listing.id === order.carId)
        return {
          id: order.id,
          carId: order.carId,
          vehicle:
            order.refund?.vehicle ??
            [car?.year, car?.brand, car?.model, car?.variant]
              .filter(Boolean)
              .join(" "),
          deposit: order.deposit,
          dispute: order.dispute,
        }
      })
  }

  async inspectionEvidence(orderId, evidenceId, user) {
    requireRole(user)
    const state = await this.repository.snapshot()
    const order = [...Object.values(state.orders), ...state.orderHistory].find(
      (row) => row.id === orderId,
    )
    const entry = order?.dispute?.evidence.find(
      (file) => file.id === evidenceId,
    )
    if (!entry || (order.buyer !== user.id && user.role !== "admin"))
      throw new HttpError(404, "Inspection evidence not found.")
    return entry
  }

  async requireInspectionBuyer(id, user) {
    requireRole(user, "buyer")
    const order = (await this.repository.snapshot()).orders[id]
    if (!order || order.buyer !== user.id)
      throw new HttpError(403, "Your account cannot perform this action.")
  }

  bid(id, input, user) {
    const who = purchasingUser(user, input)
    if (
      !Number.isSafeInteger(input?.amount) ||
      input.amount <= 0 ||
      input.amount > 100000000
    )
      throw new HttpError(400, "Bid must be a positive whole-RM amount.")
    return this.change(
      id,
      (state, listing, room, now) => {
        requireMarketplaceAccess(user, state)
        if (listing.managedBy === who || listing.seller === who)
          throw new HttpError(403, "You cannot bid on your own listing.")
        if (!isPublishedListing(listing))
          conflict("This listing is awaiting admin approval.")
        if (room.status !== "live" || room.ended || now >= room.endsAt)
          conflict("This auction is no longer accepting bids.")
        if ((state.restrictions[who]?.until ?? 0) > now)
          conflict("Bidding is temporarily restricted on this demo account.")
        const minimum = minimumBid(listing, room)
        if (input.amount < minimum)
          conflict(
            `Bid must be at least RM ${minimum.toLocaleString("en-MY")}.`,
          )
        room.bids.push({
          id: randomUUID(),
          who,
          amount: input.amount,
          at: now,
          kind: "bid",
        })
        room.genuineBidCount++
        room.bidCount++
        room.highBidder = who
        listing.currentBid = input.amount
        listing.bids = room.bidCount
      },
      user,
    )
  }

  buyNow(id, input, user) {
    const who = purchasingUser(user, input)
    return this.change(
      id,
      (state, listing, room, now) => {
        if (listing.managedBy === who || listing.seller === who)
          throw new HttpError(403, "You cannot buy your own listing.")
        const existing = state.orders[id]
        // A network retry by the same buyer never creates a second order/deadline.
        if (
          existing?.kind === "buynow" &&
          existing.buyer === who &&
          ["pending", "paid"].includes(existing.status)
        )
          return
        requireMarketplaceAccess(user, state)
        if ((state.restrictions[who]?.until ?? 0) > now)
          conflict("Buying is temporarily restricted on this demo account.")
        if (!canBuyNow(listing, room, now))
          conflict(
            room.genuineBidCount > 0
              ? "Buy Now closed when the first customer bid was received."
              : "Buy Now is not available for this listing.",
          )
        if (input?.expectedPrice !== listing.buyNowPrice)
          conflict(
            "The Buy Now price changed. Review the current price before confirming.",
          )
        reserve(state, listing, room, who, listing.buyNowPrice, "buynow", now)
        room.endsAt = Math.min(room.endsAt, now)
        listing.endsAt = room.endsAt
      },
      user,
    )
  }

  demoAction(id, input, user) {
    requireRole(user)
    const who = user.id
    if (input?.buyer !== undefined && input.buyer !== who)
      throw new HttpError(
        403,
        "Buyer identity is determined by your signed-in account.",
      )
    const action = input?.action
    const actions = [
      "end",
      "shorten-deposit",
      "pay-deposit",
      "appeal",
      "relist",
      "offer-next",
      "respond-offer",
      "advance",
      "consent",
    ]
    if (!actions.includes(action))
      throw new HttpError(400, "Unknown demo auction action.")
    return this.change(
      id,
      (state, listing, room, now) => {
        const order = state.orders[id]
        if (["end", "relist", "offer-next", "advance"].includes(action))
          requireOwner(listing, user)
        if (["end", "relist", "offer-next"].includes(action))
          requireMarketplaceAccess(user, state)
        if (
          ["pay-deposit", "appeal", "shorten-deposit"].includes(action) &&
          (!canBuy(user) || order?.buyer !== who)
        )
          throw new HttpError(
            403,
            "Only the reserved buyer can perform this action.",
          )
        if (
          action === "respond-offer" &&
          (!canBuy(user) || state.offers[id]?.to !== who)
        )
          throw new HttpError(
            403,
            "Only the invited buyer can respond to this offer.",
          )
        if (action === "consent") {
          if (input.as === "seller") requireOwner(listing, user)
          else if (
            input.as !== "buyer" ||
            !canBuy(user) ||
            order?.buyer !== who
          )
            throw new HttpError(403, "You can only change your own consent.")
          if (user.role === "admin")
            throw new HttpError(
              403,
              "Only the buyer and seller can give consent.",
            )
        }
        if (!isPublishedListing(listing))
          conflict("This listing is awaiting admin approval.")
        if (action === "end") {
          if (room.status !== "live")
            conflict("Only a live auction can be ended.")
          listing.endsAt = room.endsAt = now
          settle(state, listing, room, now)
          return
        }
        if (action === "relist") {
          if (
            room.status === "live" ||
            order?.status === "pending" ||
            order?.status === "paid"
          )
            conflict(
              "Resolve the current auction or purchase before relisting.",
            )
          if (order)
            state.orderHistory.push({ ...order, resolution: "relisted" })
          delete state.orders[id]
          delete state.offers[id]
          listing.currentBid = listing.startBid
          listing.bids = 0
          listing.endsAt =
            now + (listing.moderation ? listing.endsIn * 1000 : 3 * 86400000)
          listing.status = "live"
          const version = room.version
          archiveAuctionBids(state, room.bids)
          delete room.saleAmount
          delete room.result
          Object.assign(room, initialAuction(listing, { now }), { version })
          return
        }
        if (!order) conflict("There is no purchase for this auction.")
        if (
          (this.paymentProvider === "stripe-sandbox" || order.payment) &&
          ["pay-deposit", "shorten-deposit", "appeal"].includes(action)
        )
          conflict("Use Stripe Sandbox checkout for this deposit.")
        if (action === "shorten-deposit") {
          if (order.status !== "pending")
            conflict("Only a pending deposit can be shortened.")
          order.dueAt = now + 8000
          return
        }
        if (action === "pay-deposit") {
          if (order.buyer !== who)
            throw new HttpError(
              403,
              "Only the reserved demo buyer can pay this deposit.",
            )
          if (input.orderId !== undefined && input.orderId !== order.id)
            conflict(
              "This reservation changed. Reload the transaction and try again.",
            )
          if (order.status === "paid") return
          if (order.status !== "pending" || now >= order.dueAt)
            conflict("The reservation has expired.")
          if (input.simulateFail === true) {
            if (!order.payError) order.dueAt += GRACE
            order.payError = true
            return
          }
          if (
            typeof input.method !== "string" ||
            !input.method.trim() ||
            input.method.length > 100
          )
            throw new HttpError(400, "Choose a demo payment method.")
          recordDepositPayment(listing, room, order, now, input.method)
          return
        }
        if (action === "appeal") {
          if (
            order.buyer !== who ||
            order.status !== "expired" ||
            order.techAppeal ||
            state.offers[id]
          )
            conflict(
              "This reservation is not eligible for a demo technical appeal.",
            )
          Object.assign(order, {
            status: "pending",
            techAppeal: true,
            payError: false,
            dueAt: now + 12 * 3600000,
          })
          listing.status = room.status = "reserved"
          const restriction = state.restrictions[who]
          if (restriction) {
            restriction.until = 0
            restriction.warnings = Math.max(0, restriction.warnings - 1)
          }
          return
        }
        if (action === "offer-next") {
          if (order.status !== "expired")
            conflict(
              "Only an expired purchase can be offered to another bidder.",
            )
          const next = [...room.bids]
            .reverse()
            .find(
              (bid) =>
                bid.kind === "bid" &&
                bid.who !== order.buyer &&
                !state.accounts?.some(
                  (account) => account.id === bid.who && account.suspension,
                ) &&
                (state.restrictions[bid.who]?.until ?? 0) <= now &&
                bid.amount >= room.reserve,
            )
          if (!next) conflict("No other customer bid meets the reserve.")
          state.offers[id] = {
            to: next.who,
            amount: next.amount,
            status: "sent",
          }
          order.resolution = "offered"
          return
        }
        if (action === "respond-offer") {
          const offer = state.offers[id]
          if (
            !offer ||
            offer.status !== "sent" ||
            typeof input.accept !== "boolean"
          )
            conflict("There is no pending offer.")
          offer.status = input.accept ? "accepted" : "declined"
          if (input.accept) {
            requireMarketplaceAccess(user, state)
            if ((state.restrictions[who]?.until ?? 0) > now)
              conflict("Buying is temporarily restricted on this demo account.")
            reserve(state, listing, room, offer.to, offer.amount, "won", now)
          }
          return
        }
        if (order.status !== "paid")
          conflict("Pay the demo deposit before advancing the transaction.")
        if (action === "advance") {
          if (order.payment?.refund)
            conflict("A sandbox refund has already been requested.")
          if (order.dispute?.status === "open")
            conflict("This transaction is paused for inspection review.")
          if (order.sample) order.step = Math.min(7, order.step + 1)
          else if (order.step === 4) order.step++
          else
            conflict(
              "The buyer must accept the inspection and both parties must confirm handover.",
            )
          return
        }
        if (
          !["buyer", "seller"].includes(input.as) ||
          typeof input.value !== "boolean"
        )
          throw new HttpError(400, "Choose a valid consent action.")
        order[input.as === "buyer" ? "buyerConsent" : "sellerConsent"] =
          input.value
      },
      user,
    )
  }

  async resetDemoBuyer(value, user) {
    requireRole(user, "admin")
    const who = value
    await this.repository.mutate((state) => {
      delete state.restrictions[who]
    })
    this.onChange()
    return this.snapshot(user)
  }
}
