# Marketplace storage

The default repository keeps the demo marketplace in a local JSON file. The MySQL snapshot adapter and [relational trial](../../docs/mysql-migration.md) share the marketplace rules and HTTP interface.

## Storage layout

By default the server uses:

```text
data/local/
  marketplace.json   Accounts, hashed sessions, listings, auctions, orders, restrictions, and photo metadata
  marketplace.v1.backup.json  Original file when migrating schema 1 to schema 2
  photos/            Normalized uploaded WebP files
```

Both paths are excluded from Git. `LOCAL_DATA_DIRECTORY` can select another directory; relative paths resolve from the project root when the server is started there. To create a fresh sample workspace without deleting existing data, point this setting at a new directory and restart the API.

The repository seeds the eight shared sample listings on first use only. An existing JSON file is never reseeded just because a listing was deleted. Malformed or unsupported files cause an error and are not overwritten. Mutations are serialized within one Node.js process and saved through a temporary file followed by an atomic rename. Do not run multiple API processes against the same JSON file.

New listings and uploads belong to an approved seller. Normal accounts apply for seller access; admin review and its audit record commit atomically through the same queue. Buying remains available after approval. Legacy `demo-seller` records stay preserved and require explicit offline assignment. Optional `accounts`, `sessions` and `sellerApplications` collections extend schema 2 without reseeding records. See [accounts](../../docs/accounts.md) for cookie sessions, role checks, recovery, and public projections.

## Repository contract

| Method | Result |
| --- | --- |
| `listListings()` | Listing records including internal `managedBy` |
| `getListing(id)` | Listing or 404 |
| `createListing(listing, user)` | Persisted listing after checking the seller's current access |
| `updateListing(id, patch, user)` | Updated listing |
| `submitListingRevision(id, prepared, user, expectedRevision, now)` | Atomically check ownership/revision/bids/orders, replace validated details and queue review |
| `deleteListing(id, user)` | Removed listing |
| `addPhotos(photos, user)` | Persisted photo metadata after checking the seller's current access |
| `getPhoto(id)` | Photo metadata or 404 |
| `removeUnusedPhoto(id, user)` | Removed metadata; refuses when a listing references the photo |
| `snapshot()` | Complete persisted state after queued writes |
| `mutate(operation)` | Clone, validate/mutate, increment revision and atomically save within the shared write queue |

`ListingService` validates vehicle fields (including engineLitres/state), prices, and gallery references. It recomputes a trusted priceEstimate with the configured provider; browser estimates are ignored. New records have null legacy range fields. Unsupported/outage results are stored without inventing prices, and do not block valid manually priced listings. See [price estimation](../../docs/price-estimation.md). The repository checks referenced photos again inside its serialized mutation to prevent a concurrent unused-photo deletion from leaving a broken reference. It also verifies reserve/asking-price consistency at commit time.

`AuctionService` uses the same queue for bids, Buy Now, expiry, deposit and transaction demos. Eligibility and all price/status/bid checks happen inside the mutation. The stored fixed Buy Now price is authoritative; `expectedPrice` detects stale confirmations. The first `kind: "bid"` closes Buy Now permanently for that round. `opening` and `sample` entries do not count as genuine bids or create winners. Opening entries preserve a display price with a customer bid count of zero. A Buy Now reservation has no fabricated winning bid.

Account suspension and reinstatement increment a version on the account and append a decision to `accountModerationHistory`. The same commit saves the private in-app notification. Restricted marketplace actions check the current suspension in the write queue, including after price estimation or photo processing. Existing purchases use their normal participant and deadline checks.

The deadline worker runs when the API starts listening and every five seconds while it runs. It uses the same serialized repository queue as snapshots and auction actions. Bid, purchase and payment requests still check server time when they run. Catch-up uses the stored auction, payment, and inspection deadlines. Demo deposits keep cars reserved until both parties confirm handover. A missed inspection deadline records a full demo refund when the buyer has made no decision and has no open dispute. Relisted orders are archived in `orderHistory`. Schema 1 receives a write-once original-file backup before migration and existing listings default to Buy Now disabled.

Inspection decisions and evidence references are stored on the order. The associated files are saved under `inspection-evidence/` in the configured local data directory. Evidence downloads are authorized against the order and served as attachments for the buyer and admins. Store that directory together with the marketplace JSON when backing up inspection history.

`PhotoService` receives its storage directory separately from the metadata repository. It never uses the user's original filename as a disk path. It validates actual decoded image content, rejects unsupported/animated inputs, limits input pixel count, rotates according to orientation, strips metadata by re-encoding, and writes images no larger than 1920 × 1440 as WebP. Invalid multi-file batches write nothing; metadata-write failures remove only files created by that batch.

Removing a photo from a gallery updates the listing's references. Unreferenced files are retained until explicitly removed through the unused-photo endpoint, so cancelling an edit does not destroy a previously uploaded image. Unused files from abandoned forms are also retained. A scheduled retention policy can be added later; no automatic age-based deletion is enabled.

The optional `archivedBidCounts` field records totals by Malaysia calendar day. Relisting adds the finished round's customer bids to it in the same write that starts the new round. Admin activity charts combine these totals with customer bids in existing rooms.

## HTTP interface

| Request | Behavior |
| --- | --- |
| `GET /api/listings` | Listings, managed IDs, rooms, orders, offers, restrictions, revision, server time, and `mode: "local-demo"`. Admin sessions also receive `adminReport`. |
| `GET /api/admin/reports/auctions.csv` | Admin-only report of published auctions, with no account identities |
| `GET /api/listings/:id` | One listing |
| `POST /api/listings` | Create a listing with 1–8 photo references |
| `PATCH /api/listings/:id` | Update asking price, photos/cover order, reserve, end time, or sample sold status |
| `DELETE /api/listings/:id` | Remove the listing |
| `POST /api/auctions/:id/bids` | Positive whole-RM `amount`, session buyer identity; first bid at least starting price, subsequent bids at least RM 100 higher |
| `POST /api/auctions/:id/buy-now` | `expectedPrice`, session buyer identity; reserve only before first customer bid |
| `POST /api/auctions/:id/demo` | `action` and demo fields for ending/relisting, deposit simulation, appeals/offers, consent and transaction progress |
| `POST /api/demo/accounts/:buyer/reset` | Admin-only testing reset of a buyer restriction |
| `POST /api/uploads/photos` | Multipart upload, repeated `photos` field, at most 8 files, 5 MB per input |
| `GET /uploads/photos/:filename` | Serve a known normalized image |
| `DELETE /api/uploads/photos/:id` | Delete an unused uploaded copy; return 409 if still referenced |

The first gallery reference is the cover. References are either known sample image keys or URLs issued by the upload endpoint. Arbitrary external URLs, `blob:` previews, and missing upload references are rejected. Existing sample images still use external Unsplash placeholders; uploaded photographs are stored locally.

## Test with MySQL

1. Create a fresh MySQL 8.4 database such as `ebidcar_test` with an administrator connection. Run [mysql-schema.sql](mysql-schema.sql) inside that database. Give the application user `SELECT`, `INSERT`, and `UPDATE` on `marketplace_state`.
2. Set `MARKETPLACE_STORAGE=mysql` and the server-side `MYSQL_*` settings shown in [.env.example](../../.env.example). Use a separate environment file, API port, and `LOCAL_DATA_DIRECTORY` for the rehearsal. MySQL uses `data/mysql/` for uploads, inspection evidence, and dated reference overrides by default.
3. Build and run the site with the separate environment file. Create its first admin while the test API is stopped.

```powershell
npm.cmd run build
node --env-file=data/mysql-test/.env scripts/accounts.js create admin admin@example.test "Test Admin"
node --env-file=data/mysql-test/.env server/index.js
```

When using the prepared Windows rehearsal, MySQL listens on `127.0.0.1:13306`. The environment file selects `ebidcar_test`, uses `data/mysql-test/files/` for uploads, and serves the built app on `http://127.0.0.2:13001`. The separate loopback address keeps test browser cookies separate from the default app. The test admin was already created and its temporary login is in `data/mysql-test/admin-login.txt`. Start the portable MySQL server with the following command if its port is free and the process is stopped.

```powershell
& .cache/mysql-test/mysql-8.4.13-winx64/bin/mysqld.exe --defaults-file="$PWD/data/mysql-test/my.ini" --console
```

Use separate browser profiles for the buyer, seller, and admin. The test server seeds sample listings if its table is empty. Switching repositories leaves the JSON data in its original directory. Photo and inspection evidence bytes stay on disk, while their metadata is stored with the marketplace records.

MySQL stores the schema-2 snapshot in a single InnoDB row. The adapter locks that row with `SELECT ... FOR UPDATE`, applies the same rules and notification capture as JSON mode, and commits before the server broadcasts an update. This keeps domain writes atomic during the rehearsal. The adapter loads the whole snapshot and serializes writes across the marketplace. Socket.IO notifications are emitted by the API instance that committed the change, so use one API instance for the demo. [InnoDB locking reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)

The [relational migration guide](../../docs/mysql-migration.md) describes the next trial with individual entity and relationship rows. Scaling to multiple API instances also needs shared Socket.IO event distribution. Back up the metadata and its corresponding photo and evidence directories together before moving data.

## Checks

New listings store private `moderation` state. `ListingReviewService` approves/rejects the current pending revision through `mutate`, starts the clock at approval, and appends a persistent `listingReviewHistory` audit record. Reviewer/reason/history fields are projected only for the owning seller and admins. Decision history survives listing deletion. Preserve these optional schema-2 records during a MySQL migration; check [listing review](../../docs/listing-reviews.md).

`npm test` covers real multipart uploads, decoded content, resizing, batch rollback, size/count limits, publishing, cover changes, server restarts, unchanged end times, deletion, referenced-photo protection, concurrent file-store writes, and corrupt-file handling. These tests create isolated temporary data and never reset the developer's local marketplace.

Server-rendered JSX checks also verify gallery controls and a home page with no listings or no live auctions. They compile an isolated temporary bundle without starting a second development server. They do not replace interactive browser verification.

Underlying APIs: [Multer](https://expressjs.com/en/resources/middleware/multer/), [Sharp constructor limits](https://sharp.pixelplumbing.com/api-constructor/), and [Sharp output options](https://sharp.pixelplumbing.com/api-output/).
