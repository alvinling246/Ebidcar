import { SAMPLE_PHOTO_KEYS } from "../../shared/photos.js"

export const relationalKeys = {
  accounts: ["id"],
  listings: ["id"],
  photos: ["id"],
  listing_photos: ["listing_id", "position"],
  auctions: ["listing_id"],
  bids: ["listing_id", "id"],
  orders: ["archived", "id"],
}

function entityRows(records) {
  return records.map(({ id, ...payload }, position) => ({
    id,
    position,
    payload,
  }))
}

function requireId(value) {
  if (typeof value !== "string" || !value || value.length > 191)
    throw new Error("A marketplace record has an invalid identifier.")
  return value
}

function orderRows(orders, archived) {
  return orders.map(([listingId, order], position) => {
    const { id, carId, ...payload } = order
    if (carId !== listingId)
      throw new Error("An order has a mismatched listing reference.")
    return { id, listing_id: requireId(listingId), archived, position, payload }
  })
}

export function relationalData(state) {
  const {
    version,
    revision,
    accounts,
    listings,
    photos,
    auctions,
    orders,
    orderHistory,
    ...fields
  } = state
  if (
    version !== 2 ||
    (revision !== undefined &&
      (!Number.isSafeInteger(revision) || revision < 0))
  )
    throw new Error("Unsupported marketplace version or revision.")

  const photoIds = new Map(photos.map(({ id, url }) => [url, id]))
  if (photoIds.size !== photos.length)
    throw new Error("More than one photo has the same storage reference.")
  const listingPhotos = []
  const listingRows = listings.map(
    ({ id, photos: gallery, ...payload }, position) => {
      for (const [photoPosition, photoRef] of gallery.entries()) {
        const photoId = photoIds.get(photoRef)
        if (photoId === undefined && !SAMPLE_PHOTO_KEYS.includes(photoRef))
          throw new Error(
            "A listing has a photo reference that cannot be imported.",
          )
        listingPhotos.push({
          listing_id: id,
          position: photoPosition,
          photo_id: photoId ?? null,
          photo_ref: photoRef,
        })
      }
      return { id, position, payload }
    },
  )

  const bids = []
  const auctionRows = Object.entries(auctions).map(
    ([listingId, { bids: entries, ...payload }], position) => {
      for (const [bidPosition, { id, ...bid }] of entries.entries()) {
        bids.push({
          listing_id: listingId,
          position: bidPosition,
          id,
          payload: bid,
        })
      }
      return { listing_id: listingId, position, payload }
    },
  )

  const tables = {
    accounts: entityRows(accounts ?? []),
    listings: listingRows,
    photos: entityRows(photos),
    listing_photos: listingPhotos,
    auctions: auctionRows,
    bids,
    orders: [
      ...orderRows(Object.entries(orders), 0),
      ...orderRows(
        orderHistory.map((order) => [order.carId, order]),
        1,
      ),
    ],
  }
  for (const [table, keys] of Object.entries(relationalKeys)) {
    const ids = new Set()
    for (const row of tables[table]) {
      const key = JSON.stringify(
        keys.map((column) =>
          column === "position" || column === "archived"
            ? row[column]
            : requireId(row[column]),
        ),
      )
      if (ids.has(key)) throw new Error(`Duplicate record key in ${table}.`)
      ids.add(key)
    }
  }
  return {
    manifest: {
      state_version: version,
      revision: revision ?? 0,
      extras: {
        fields,
        hasAccounts: accounts !== undefined,
        hasRevision: revision !== undefined,
      },
    },
    tables,
  }
}

function groupByListing(rows) {
  const grouped = new Map()
  for (const row of rows) {
    if (!grouped.has(row.listing_id)) grouped.set(row.listing_id, [])
    grouped.get(row.listing_id).push(row)
  }
  return grouped
}

const byPosition = (a, b) => a.position - b.position

export function relationalState({ manifest, tables }) {
  const { fields, hasAccounts, hasRevision } = manifest.extras
  const photos = tables.photos
    .toSorted(byPosition)
    .map(({ id, payload }) => ({ id, ...payload }))
  const photoUrls = new Map(photos.map(({ id, url }) => [id, url]))
  const galleries = groupByListing(tables.listing_photos)
  const bidHistory = groupByListing(tables.bids)
  const listings = tables.listings
    .toSorted(byPosition)
    .map(({ id, payload }) => ({
      id,
      ...payload,
      photos: (galleries.get(id) ?? [])
        .toSorted(byPosition)
        .map(({ photo_id, photo_ref }) => {
          if (
            photo_id === null
              ? !SAMPLE_PHOTO_KEYS.includes(photo_ref)
              : photoUrls.get(photo_id) !== photo_ref
          )
            throw new Error(
              "An imported gallery has an inconsistent photo reference.",
            )
          return photo_ref
        }),
    }))
  const auctions = Object.fromEntries(
    tables.auctions.toSorted(byPosition).map(({ listing_id, payload }) => [
      listing_id,
      {
        ...payload,
        bids: (bidHistory.get(listing_id) ?? [])
          .toSorted(byPosition)
          .map(({ id, payload }) => ({ id, ...payload })),
      },
    ]),
  )
  const orders = []
  const orderHistory = []
  for (const { id, listing_id, archived, payload } of tables.orders.toSorted(
    byPosition,
  )) {
    const order = { id, carId: listing_id, ...payload }
    if (archived) orderHistory.push(order)
    else orders.push([listing_id, order])
  }
  const state = {
    ...fields,
    version: manifest.state_version,
    listings,
    photos,
    auctions,
    orders: Object.fromEntries(orders),
    orderHistory,
  }
  if (hasAccounts)
    state.accounts = tables.accounts
      .toSorted(byPosition)
      .map(({ id, payload }) => ({ id, ...payload }))
  if (hasRevision) state.revision = manifest.revision
  return state
}
