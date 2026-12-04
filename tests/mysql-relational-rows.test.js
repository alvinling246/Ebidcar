import assert from "node:assert/strict"
import test from "node:test"
import {
  relationalData,
  relationalState,
} from "../server/repositories/mysqlRelationalRows.js"

const timestamp = 1700000000000
const photoId = "00000000-0000-4000-8000-000000000001"

function marketplace() {
  const photo = {
    id: photoId,
    filename: `${photoId}.webp`,
    url: `/uploads/photos/${photoId}.webp`,
    width: 1920,
    height: 1080,
    bytes: 2048,
    mime: "image/webp",
    createdAt: timestamp,
  }
  const listing = {
    id: "kept-car",
    brand: "Perodua",
    model: "Myvi",
    year: 2021,
    managedBy: "demo-seller",
    price: 49000,
    startBid: 40000,
    status: "reserved",
    photos: [photo.url, "d"],
    moderation: {
      status: "approved",
      revision: 2,
      photoDetailsConfirmed: true,
      photoCheck: {
        status: "possible_mismatch",
        findings: [
          {
            photoIndex: 0,
            field: "colour",
            observed: "Black",
            evidence: "vision",
          },
        ],
      },
    },
  }
  const activeOrder = {
    id: "active-order",
    carId: listing.id,
    buyer: "registered-buyer",
    kind: "won",
    status: "pending",
    amount: 45000,
    deposit: 2300,
    dueAt: timestamp + 86400000,
    step: 2,
  }
  const archivedOrder = {
    ...activeOrder,
    id: "archived-order",
    carId: "removed-car",
    buyer: "legacy-buyer",
    status: "refunded",
    refund: {
      at: timestamp,
      amount: 2300,
      reason: "inspection_problem",
      seller: "demo-seller",
      vehicle: "2021 Perodua Myvi",
    },
    dispute: {
      status: "upheld",
      evidence: [{ id: "00000000-0000-4000-8000-000000000002", type: "pdf" }],
    },
  }
  return {
    version: 2,
    revision: 21,
    archivedBidCounts: { "2023-11-14": 3 },
    listings: [listing],
    photos: [photo],
    accounts: [
      {
        id: "registered-buyer",
        email: "buyer@example.test",
        name: "Example buyer",
        role: "buyer",
        password: { salt: "1".repeat(32), hash: "a".repeat(128) },
        createdAt: timestamp,
      },
    ],
    auctions: {
      [listing.id]: {
        version: 5,
        status: "reserved",
        endsAt: timestamp,
        reserve: 42000,
        ended: true,
        bids: [
          {
            id: "opening-kept-car",
            kind: "opening",
            who: "Opening price",
            amount: 40000,
            at: timestamp - 1,
          },
          {
            id: "bid-kept-car",
            kind: "bid",
            who: "registered-buyer",
            amount: 45000,
            at: timestamp,
          },
        ],
      },
    },
    orders: { [listing.id]: activeOrder },
    orderHistory: [archivedOrder],
    restrictions: {},
    offers: {},
    sessions: [
      {
        userId: "registered-buyer",
        tokenHash: "b".repeat(64),
        expiresAt: timestamp + 3600000,
      },
    ],
    listingReviewHistory: [
      {
        id: "recorded-review",
        listingId: listing.id,
        photoDetailsConfirmed: true,
      },
    ],
  }
}

test("relational rows preserve ordered photos and bids, legacy references, and private order history", () => {
  const state = marketplace()
  const original = structuredClone(state)
  const normalized = relationalData(state)
  const { manifest, tables } = normalized
  assert.equal(manifest.state_version, 2)
  assert.equal(manifest.revision, state.revision)
  assert.deepEqual(
    tables.listings[0].payload.moderation,
    state.listings[0].moderation,
  )
  assert.equal(
    manifest.extras.fields.listingReviewHistory[0].photoDetailsConfirmed,
    true,
  )
  assert.deepEqual(tables.listing_photos, [
    {
      listing_id: state.listings[0].id,
      position: 0,
      photo_id: photoId,
      photo_ref: state.photos[0].url,
    },
    {
      listing_id: state.listings[0].id,
      position: 1,
      photo_id: null,
      photo_ref: "d",
    },
  ])
  assert.deepEqual(
    tables.bids.map(({ listing_id, position, id, payload }) => [
      listing_id,
      position,
      id,
      payload.kind,
    ]),
    [
      [state.listings[0].id, 0, "opening-kept-car", "opening"],
      [state.listings[0].id, 1, "bid-kept-car", "bid"],
    ],
  )
  assert.equal(tables.accounts.length, 1)
  const archived = tables.orders.find((order) => order.archived === 1)
  assert.equal(archived.listing_id, "removed-car")
  assert.equal(archived.payload.buyer, "legacy-buyer")
  const active = tables.orders.find((order) => order.archived === 0)
  assert.equal(active.listing_id, state.listings[0].id)
  const returnedRows = Object.fromEntries(
    Object.entries(tables).map(([name, rows]) => [name, rows.toReversed()]),
  )
  assert.deepEqual(
    relationalState({ manifest, tables: returnedRows }),
    original,
  )
  assert.deepEqual(state, original)
})

test("a listing with an unavailable uploaded photo cannot be converted to relational rows", () => {
  const state = marketplace()
  state.photos.length = 0
  assert.throws(() => relationalData(state), /photo|gallery/i)
})

test("relational reassembly rejects a gallery reference that disagrees with its uploaded photo", () => {
  const normalized = relationalData(marketplace())
  normalized.tables.listing_photos[0].photo_ref = "/uploads/photos/unknown.webp"
  assert.throws(() => relationalState(normalized), /photo|gallery/i)
})

test("relational rows preserve a schema-2 snapshot without optional collections", () => {
  const state = {
    version: 2,
    listings: [],
    photos: [],
    auctions: {},
    orders: {},
    orderHistory: [],
    restrictions: {},
    offers: {},
  }
  assert.deepEqual(relationalState(relationalData(state)), state)
})
