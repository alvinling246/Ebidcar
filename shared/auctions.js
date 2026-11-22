import { isPublishedListing } from "./listingReviews.js"

export const DEPOSIT_WINDOW = 24 * 3600 * 1000
export const INSPECTION_WINDOW = 72 * 3600 * 1000
export const GRACE = 6 * 3600 * 1000
export const RESTRICTION = 7 * 24 * 3600 * 1000
export const MIN_BID_INCREMENT = 100
export const depositFor = (amount) =>
  Math.max(500, Math.round((amount * 0.05) / 100) * 100)

export function canBuyNow(car, room, now = Date.now()) {
  return (
    isPublishedListing(car) &&
    !!room &&
    car.buyNowEnabled === true &&
    typeof car.buyNowPrice === "number" &&
    Number.isFinite(car.buyNowPrice) &&
    car.buyNowPrice > (room.bids.at(-1)?.amount ?? car.startBid) &&
    car.buyNowPrice >= room.reserve &&
    (room.genuineBidCount ?? 0) === 0 &&
    !room.ended &&
    room.endsAt > now &&
    (room.status ?? "live") === "live"
  )
}

export function bidCount(room) {
  return (
    room?.bidCount ??
    room?.bids.filter((bid) => bid.kind !== "opening").length ??
    0
  )
}

export function minimumBid(car, room) {
  const current = room.bids.at(-1)?.amount ?? car.startBid
  return current + (bidCount(room) > 0 ? MIN_BID_INCREMENT : 0)
}

export function initialAuction(car, { sample = false, now = Date.now() } = {}) {
  const sampleCount = sample ? (car.bids ?? 0) : 0
  const price = sampleCount ? car.currentBid : (car.startBid ?? 0)
  const bids = [
    {
      id: `opening-${car.id}`,
      who: "Opening price",
      amount: car.startBid ?? 0,
      at: car.createdAt ?? now,
      kind: "opening",
    },
  ]
  if (sampleCount)
    bids.push({
      id: `sample-${car.id}`,
      who: "Sample bidder",
      amount: price,
      at: car.createdAt ?? now,
      kind: "sample",
    })
  const status = car.status ?? "live"
  return {
    bids,
    bidCount: sampleCount,
    sampleBidCount: sampleCount,
    genuineBidCount: 0,
    highBidder: null,
    endsAt: isPublishedListing(car)
      ? (car.endsAt ?? now + (car.endsIn ?? 0) * 1000)
      : null,
    ended: status !== "live",
    status,
    reserve: car.reserve ?? 0,
    version: 0,
  }
}
