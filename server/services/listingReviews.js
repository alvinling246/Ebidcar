import { randomUUID } from "node:crypto"
import { initialAuction } from "../../shared/auctions.js"
import { requireRole } from "./accounts.js"
import { listingView } from "./listings.js"
import { HttpError } from "../utils/HttpError.js"

export function assertReviewEditable(state, listing) {
  const order = state.orders[listing.id]
  if (
    (state.auctions[listing.id]?.genuineBidCount ?? 0) > 0 ||
    order?.status === "pending" ||
    (order?.status === "paid" && !order.sample)
  )
    throw new HttpError(
      409,
      "A listing with customer bids or an active purchase cannot be revised for review.",
    )
}
export function queueListingReview(state, listing, now, photoCheck) {
  assertReviewEditable(state, listing)
  if (state.orders[listing.id]) {
    state.orderHistory.push({
      ...state.orders[listing.id],
      resolution: "review_resubmitted",
    })
    delete state.orders[listing.id]
  }
  delete state.offers[listing.id]
  const revision = (listing.moderation?.revision ?? 0) + 1
  listing.moderation = {
    status: "pending",
    revision,
    submittedAt: now,
    reviewedAt: null,
    reviewedBy: null,
    reason: "",
    ...(photoCheck && { photoCheck }),
  }
  listing.status = "pending_review"
  listing.endsAt = null
  listing.startedAt = null
  listing.currentBid = listing.startBid
  listing.bids = 0
  const version = (state.auctions[listing.id]?.version ?? 0) + 1
  state.auctions[listing.id] = { ...initialAuction(listing, { now }), version }
}
export class ListingReviewService {
  constructor(
    repository,
    { now = () => Date.now(), onChange = () => {} } = {},
  ) {
    this.repository = repository
    this.now = now
    this.onChange = onChange
  }
  async list(user) {
    requireRole(user, "admin")
    const state = await this.repository.snapshot()
    return {
      listings: state.listings
        .filter((car) => car.moderation)
        .map((car) => listingView(car, user, state.listingReviewHistory)),
      history: state.listingReviewHistory ?? [],
    }
  }
  async review(user, id, input) {
    requireRole(user, "admin")
    if (!["approved", "rejected"].includes(input?.decision))
      throw new HttpError(400, "Choose approve or reject.")
    if (
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1
    )
      throw new HttpError(400, "A valid listing revision is required.")
    const reason =
      input.decision === "rejected" && typeof input.reason === "string"
        ? input.reason.trim()
        : ""
    if (input.decision === "rejected" && (!reason || reason.length > 1000))
      throw new HttpError(
        400,
        "Enter a rejection reason of at most 1,000 characters.",
      )
    const listing = await this.repository.mutate((state) => {
      const car = state.listings.find((row) => row.id === id)
      if (!car) throw new HttpError(404, "Listing not found.")
      if (
        car.moderation?.status !== "pending" ||
        car.status !== "pending_review" ||
        car.moderation.revision !== input.expectedRevision
      )
        throw new HttpError(
          409,
          "This listing changed or has already been reviewed. Refresh the queue.",
        )
      assertReviewEditable(state, car)
      if (
        input.decision === "approved" &&
        state.accounts?.some(
          (account) => account.id === car.managedBy && account.suspension,
        )
      )
        throw new HttpError(
          409,
          "Reinstate the seller before approving this listing.",
        )
      const approved = input.decision === "approved"
      if (approved && input.photoDetailsConfirmed !== true)
        throw new HttpError(
          400,
          "Confirm that the photos match the vehicle make, model and colour before approving.",
        )
      const now = this.now(),
        reviewedBy = { id: user.id, name: user.name }
      const photoConfirmation = approved ? { photoDetailsConfirmed: true } : {}
      state.listingReviewHistory ??= []
      state.listingReviewHistory.push({
        id: randomUUID(),
        listingId: id,
        sellerId: car.managedBy,
        revision: car.moderation.revision,
        submittedAt: car.moderation.submittedAt,
        reviewedAt: now,
        reviewedBy,
        decision: input.decision,
        reason,
        ...photoConfirmation,
        vehicle: `${car.year} ${car.brand} ${car.model} ${car.variant}`,
      })
      car.moderation = {
        ...car.moderation,
        status: input.decision,
        revision: car.moderation.revision + 1,
        reviewedAt: now,
        reviewedBy,
        reason,
        ...photoConfirmation,
      }
      car.status = approved ? "live" : "rejected"
      car.startedAt = approved ? now : null
      car.endsAt = approved ? now + car.endsIn * 1000 : null
      car.updatedAt = now
      state.auctions[id] = {
        ...initialAuction(car, { now }),
        version: (state.auctions[id]?.version ?? 0) + 1,
      }
      return listingView(car, user, state.listingReviewHistory)
    })
    this.onChange()
    return listing
  }
}
