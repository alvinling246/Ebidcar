import { isPublishedListing } from "../../shared/listingReviews.js"

const malaysiaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kuala_Lumpur",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})
const dayLength = 86400000

export function archiveAuctionBids(state, bids) {
  for (const bid of bids) {
    if (bid.kind !== "bid" || !Number.isFinite(bid.at)) continue
    const date = malaysiaDate.format(bid.at)
    const history = (state.archivedBidCounts ??= {})
    history[date] = (history[date] ?? 0) + 1
  }
}

export function adminReport(state, now) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = malaysiaDate.format(now - (6 - index) * dayLength)
    return { date, bids: state.archivedBidCounts?.[date] ?? 0, users: 0 }
  })
  const byDate = new Map(days.map((day) => [day.date, day]))
  const windowStart = Date.parse(days[0].date + "T00:00:00+08:00")

  function countAt(at, measure) {
    if (!Number.isFinite(at) || at < windowStart || at > now) return
    byDate.get(malaysiaDate.format(at))[measure]++
  }

  const accounts = state.accounts ?? []
  for (const account of accounts) countAt(account.createdAt, "users")

  const auctions = []
  for (const listing of state.listings) {
    const room = state.auctions[listing.id]
    if (!room || !isPublishedListing(listing)) continue
    const bids = room.bids.filter((bid) => bid.kind === "bid")
    for (const bid of bids) countAt(bid.at, "bids")
    auctions.push({
      id: listing.id,
      year: listing.year,
      brand: listing.brand,
      model: listing.model,
      variant: listing.variant ?? "",
      coverPhoto: listing.photos?.[0] ?? null,
      askingPrice: listing.price,
      bidPrice: bids.at(-1)?.amount ?? listing.startBid,
      bidCount: bids.length,
      status: room.status,
      endsAt: room.endsAt,
    })
  }

  const today = days.at(-1)
  return {
    date: today.date,
    days,
    auctions,
    totals: {
      users: accounts.length,
      activeAuctions: auctions.filter((auction) => auction.status === "live")
        .length,
      bidsToday: today.bids,
    },
    queues: {
      moderation: state.listings.filter(
        (listing) => listing.status === "pending_review",
      ).length,
      sellerApplications: (state.sellerApplications ?? []).filter(
        (application) => application.status === "pending",
      ).length,
      messageReports: (state.activity?.reports ?? []).filter(
        (report) => report.status === "open",
      ).length,
      inspectionDisputes: [
        ...Object.values(state.orders),
        ...state.orderHistory,
      ].filter((order) => order.dispute?.status === "open").length,
    },
  }
}

function csvCell(value) {
  if (typeof value !== "string") return value ?? ""
  const safe =
    /^[\t\r\n]/.test(value) || /^[=+\-@]/.test(value.trimStart())
      ? "'" + value
      : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function auctionReportCsv(report) {
  const header =
    "Listing ID,Year,Make,Model,Variant,Asking price (MYR),Highest customer bid or opening price (MYR),Customer bids,Status,Ends at (UTC)"
  const rows = report.auctions.map(
    ({
      id,
      year,
      brand,
      model,
      variant,
      askingPrice,
      bidPrice,
      bidCount,
      status,
      endsAt,
    }) =>
      [
        id,
        year,
        brand,
        model,
        variant,
        askingPrice,
        bidPrice,
        bidCount,
        status,
        Number.isFinite(endsAt) ? new Date(endsAt).toISOString() : "",
      ]
        .map(csvCell)
        .join(","),
  )
  return "\uFEFF" + [header, ...rows].join("\r\n") + "\r\n"
}
