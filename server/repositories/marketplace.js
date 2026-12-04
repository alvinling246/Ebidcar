import path from "node:path"
import { sampleListings } from "../../shared/sampleListings.js"
import { HttpError } from "../utils/HttpError.js"
import { SAMPLE_PHOTO_KEYS } from "../../shared/photos.js"
import { initialAuction, depositFor } from "../../shared/auctions.js"
import { requireMarketplaceAccess, requireOwner } from "../services/accounts.js"
import { captureMarketplaceNotifications } from "../services/activity.js"
import {
  assertReviewEditable,
  queueListingReview,
} from "../services/listingReviews.js"

const SAMPLE_IDS = new Set(sampleListings.map((car) => car.id))
export function upgradeAuctionState(state, { now = Date.now() } = {}) {
  state.auctions ??= {}
  state.orders ??= {}
  state.offers ??= {}
  state.orderHistory ??= []
  state.restrictions ??= {}
  state.revision ??= 0
  for (const car of state.listings) {
    // Previous asking prices never implicitly opt existing sellers into Buy Now.
    car.buyNowEnabled ??= false
    car.buyNowPrice ??= null
    if (!state.auctions[car.id]) {
      state.auctions[car.id] = initialAuction(car, {
        sample: SAMPLE_IDS.has(car.id),
        now,
      })
      car.currentBid = state.auctions[car.id].bids.at(-1).amount
      car.bids = state.auctions[car.id].bidCount
    }
    if (
      car.id === "vios-2019" &&
      car.status === "sold" &&
      !state.orders[car.id]
    ) {
      const createdAt = car.createdAt ?? now
      state.orders[car.id] = {
        id: "sample-vios-order",
        carId: car.id,
        buyer: "kevin.tan",
        kind: "won",
        amount: 52400,
        deposit: depositFor(52400),
        createdAt: createdAt - 2 * 86400000,
        dueAt: createdAt - 86400000,
        status: "paid",
        paidAt: createdAt - 1.6 * 86400000,
        step: 5,
        buyerConsent: false,
        sellerConsent: false,
        sample: true,
      }
    }
  }
  state.version = 2
  return state
}

function guardAuctionEdit(state, listing, patch) {
  const room = state.auctions[listing.id]
  if (!room) return
  const economic = [
    "buyNowEnabled",
    "buyNowPrice",
    "reserve",
    "endsAt",
    "status",
    "currentBid",
  ]
  if (
    (room.status === "reserved" ||
      (state.orders[listing.id]?.status === "paid" &&
        !state.orders[listing.id].sample)) &&
    Object.keys(patch).some((key) => economic.includes(key) || key === "price")
  )
    throw new HttpError(
      409,
      "This car has an active purchase. Its sale terms cannot be changed.",
    )
  if (
    room.genuineBidCount > 0 &&
    ["buyNowEnabled", "buyNowPrice", "reserve", "status", "currentBid"].some(
      (key) => key in patch,
    )
  )
    throw new HttpError(
      409,
      "Buy Now and reserve terms are locked after the first customer bid.",
    )
  if (
    ["buyNowEnabled", "buyNowPrice"].some((key) => key in patch) &&
    (room.ended || room.endsAt <= Date.now())
  )
    throw new HttpError(
      409,
      "Buy Now can only be changed on a live auction before its first customer bid.",
    )
  if ("status" in patch && patch.status === "live" && room.status !== "live")
    throw new HttpError(409, "Use the relist action to start a new auction.")
}

function assertPhotoReferences(state, listing) {
  for (const reference of listing.photos) {
    if (
      !SAMPLE_PHOTO_KEYS.includes(reference) &&
      !state.photos.some((photo) => photo.url === reference)
    ) {
      throw new HttpError(
        400,
        "An uploaded photo no longer exists. Please upload it again.",
      )
    }
  }
}

const MANAGED_SEEDS = new Set([
  "myvi-2021",
  "axia-2023",
  "saga-2018",
  "vios-2019",
])

export function initialMarketplaceState(seeds) {
  const now = Date.now()
  const state = {
    version: 2,
    listings: seeds.map((car) => ({
      ...structuredClone(car),
      reserve:
        car.reserve ??
        (Number.isFinite(car.aiLow) && car.aiLow > 0
          ? Math.round((car.aiLow * 0.97) / 100) * 100
          : car.startBid),
      endsAt: car.id === "vios-2019" ? now - 86400000 : now + car.endsIn * 1000,
      status: car.id === "vios-2019" ? "sold" : "live",
      managedBy: MANAGED_SEEDS.has(car.id) ? "demo-seller" : null,
      createdAt: now,
      updatedAt: now,
    })),
    photos: [],
  }
  return upgradeAuctionState(state)
}

export async function applyMarketplaceMutation(current, operation) {
  const next = structuredClone(current)
  const value = await operation(next)
  captureMarketplaceNotifications(current, next)
  const changed = JSON.stringify(next) !== JSON.stringify(current)
  if (changed) next.revision = (current.revision ?? 0) + 1
  return { next: changed ? next : null, value: structuredClone(value) }
}

function requireListing(listings, id) {
  const listing = listings.find((row) => row.id === id)
  if (!listing) throw new HttpError(404, "Listing not found.")
  return listing
}

// The adapters own persistence and serialization. Business checks run inside mutate.
export class MarketplaceRepository {
  constructor(directory) {
    this.directory = path.resolve(directory)
    this.queue = Promise.resolve()
  }

  mutate(operation) {
    const result = this.queue.then(() => this.commit(operation))
    this.queue = result.catch(() => {})
    return result
  }

  async listListings() {
    return (await this.snapshot()).listings
  }
  async getListing(id) {
    return requireListing(await this.listListings(), id)
  }
  createListing(listing, user) {
    return this.mutate((state) => {
      if (user) requireMarketplaceAccess(user, state)
      assertPhotoReferences(state, listing)
      if (state.listings.some((row) => row.id === listing.id))
        throw new HttpError(409, "Listing ID already exists.")
      state.listings.unshift(listing)
      state.auctions[listing.id] = initialAuction(listing)
      return listing
    })
  }
  updateListing(id, patch, user, photoReview) {
    return this.mutate((state) => {
      const listing = requireListing(state.listings, id)
      if (user) {
        requireOwner(listing, user)
        requireMarketplaceAccess(user, state)
      }
      // The assessment was prepared outside the serialized write queue.
      if (photoReview && photoReview.revision !== listing.moderation?.revision)
        throw new HttpError(
          409,
          "This listing changed. Reload it before submitting your changes.",
        )
      const changesReview =
        !!listing.moderation &&
        ["price", "photos", "reserve", "buyNowEnabled", "buyNowPrice"].some(
          (key) =>
            key in patch &&
            JSON.stringify(patch[key]) !== JSON.stringify(listing[key]),
        )
      if (changesReview) assertReviewEditable(state, listing)
      if (!listing.moderation || listing.moderation.status === "approved")
        guardAuctionEdit(state, listing, patch)
      Object.assign(listing, patch, { updatedAt: Date.now() })
      assertPhotoReferences(state, listing)
      if (listing.reserve > listing.price)
        throw new HttpError(
          400,
          "Reserve price cannot exceed the asking price.",
        )
      if (
        (state.auctions[id]?.genuineBidCount ?? 0) === 0 &&
        listing.buyNowEnabled &&
        (!Number.isFinite(listing.buyNowPrice) ||
          listing.buyNowPrice <=
            (state.auctions[id]?.bids.at(-1).amount ?? listing.startBid) ||
          listing.buyNowPrice < listing.reserve)
      )
        throw new HttpError(
          400,
          "Buy Now price must exceed the current price and meet the reserve.",
        )
      const room = state.auctions[id]
      if (changesReview) {
        const photoCheck =
          "photos" in patch
            ? photoReview?.photoCheck
            : listing.moderation.photoCheck
        queueListingReview(state, listing, Date.now(), photoCheck)
        return listing
      }
      if (room) {
        if ("reserve" in patch) room.reserve = listing.reserve
        if ("endsAt" in patch) room.endsAt = listing.endsAt
        if ("status" in patch) {
          room.status = listing.status
          room.ended = listing.status !== "live"
        }
        room.version++
      }
      return listing
    })
  }
  submitListingRevision(id, prepared, user, expectedRevision, now) {
    return this.mutate((state) => {
      const listing = requireListing(state.listings, id)
      requireOwner(listing, user)
      requireMarketplaceAccess(user, state)
      if (
        !listing.moderation ||
        !Number.isSafeInteger(expectedRevision) ||
        listing.moderation.revision !== expectedRevision
      )
        throw new HttpError(
          409,
          "This listing changed. Reload it before submitting your changes.",
        )
      assertReviewEditable(state, listing)
      const original = {
        id: listing.id,
        createdAt: listing.createdAt,
        managedBy: listing.managedBy,
        seller: listing.seller,
        moderation: listing.moderation,
      }
      Object.assign(listing, prepared, original, { updatedAt: now })
      assertPhotoReferences(state, listing)
      queueListingReview(state, listing, now, prepared.moderation?.photoCheck)
      return listing
    })
  }
  deleteListing(id, user) {
    return this.mutate((state) => {
      const listing = requireListing(state.listings, id)
      if (user) {
        requireOwner(listing, user)
        requireMarketplaceAccess(user, state)
      }
      if (
        state.auctions[id]?.genuineBidCount > 0 ||
        state.orders[id]?.status === "pending" ||
        (state.orders[id]?.status === "paid" && !state.orders[id].sample)
      )
        throw new HttpError(
          409,
          "A listing with customer bids or an active purchase cannot be deleted.",
        )
      if (state.orders[id]?.refund || state.orders[id]?.payment)
        state.orderHistory.push(state.orders[id])
      state.listings = state.listings.filter((row) => row.id !== id)
      delete state.auctions[id]
      delete state.orders[id]
      delete state.offers[id]
      return listing
    })
  }
  addPhotos(photos, user) {
    return this.mutate((state) => {
      if (user) requireMarketplaceAccess(user, state)
      state.photos.push(...photos)
      return photos
    })
  }
  async getPhoto(id) {
    const photo = (await this.snapshot()).photos.find((row) => row.id === id)
    if (!photo) throw new HttpError(404, "Photo not found.")
    return photo
  }
  removeUnusedPhoto(id, user) {
    return this.mutate((state) => {
      if (user) requireMarketplaceAccess(user, state)
      const photo = state.photos.find((row) => row.id === id)
      if (!photo) throw new HttpError(404, "Photo not found.")
      if (user && user.role !== "admin" && photo.ownerId !== user.id)
        throw new HttpError(403, "Only the photo owner can delete it.")
      if (state.listings.some((row) => row.photos.includes(photo.url))) {
        throw new HttpError(409, "This photo is still used by a listing.")
      }
      state.photos = state.photos.filter((row) => row.id !== id)
      return photo
    })
  }
}
