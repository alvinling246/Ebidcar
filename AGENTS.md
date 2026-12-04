# Ebidcar

JavaScript marketplace with React, Vite, Tailwind CSS v4, Node.js, Express, and Socket.IO. Use npm and ES modules. Components use `.jsx`; other application modules use `.js`.

## Development Server

Check for running processes before starting servers. `npm run dev` starts Vite on `$PORT` (default 8443) and the API on `$API_PORT` (default 3001). `npm run dev:client` and `npm run dev:server` run each separately. Vite proxies `/api` and `/socket.io` to Node.js. On PowerShell systems blocking npm.ps1, use `npm.cmd`.

- Preview URL: The user can access the running app through the preview panel
- Hot reload: Changes to source files are reflected immediately

## Project Structure

This is the canonical project structure. Start with task-relevant files below. Only follow imports or inspect other files when required, when a documented path is missing, or when the repository contradicts this guide.

- `src/main.jsx` - React entrypoint; imports `src/index.css` and mounts `src/app/App.jsx`
- `src/app/App.jsx`, `src/app/router.jsx`, `src/app/Layout.jsx` - Application composition, routing and navigation
- `src/pages/`, `src/components/` - Existing screens and reusable UI
- `src/pages/seller/` - Seller dashboard, listing editor and auction management; `src/pages/Seller.jsx` exports the seller screens
- `src/components/PaginatedList.jsx` - Shared numbered pagination for marketplace lists and tables
- `src/context/`, `src/hooks/` - Account-scoped API state, browser presentation and hooks
- `server/services/activity.js`, `shared/chat.js`, `src/pages/Messages.jsx`, `src/pages/AdminMessageReports.jsx` - Private persisted conversations, read positions, reports, favourites and notification capture; see `docs/messaging.md`
- `server/services/listingReviews.js`, `shared/listingReviews.js`, `src/pages/AdminListingReviews.jsx`, `src/components/ListingReviewStatus.jsx` - Private listing submissions, revision-checked admin decisions, seller corrections and retained decision history; see `docs/listing-reviews.md`
- `src/data/`, `src/utils/` - Seed data and helpers
- `src/services/` - Browser HTTP and Socket.IO adapters
- `server/index.js`, `server/createServer.js`, `server/app.js` - Startup, transport, and Express composition
- `server/routes/`, `server/services/`, `server/realtime/`, `server/middleware/` - API, pricing, subscriptions, and errors
- `shared/vehicles.js` - Shared vehicle choices and canonical Malaysian states
- `server/services/localModel.js`, `ml/serve_prediction.py`, `src/components/PriceEstimate.jsx`, `shared/priceEstimates.js` - Bounded local trained-model inference and explicit point/refusal/range presentation; see `docs/price-estimation.md`
- `shared/sampleListings.js`, `shared/photos.js` - Shared sample listing fixtures and photo limits
- `shared/auctions.js`, `server/services/auctions.js` - Auction eligibility, opening/sample bid types, server-clock settlement, serialized bids and purchases
- `src/components/BuyNowSettings.jsx` - Seller opt-in and fixed price controls
- `server/services/sellerApplications.js`, `src/pages/SellerApplication.jsx`, `src/components/SellerAccess.jsx`, `shared/accounts.js` - Normal registration, private seller applications, admin decisions and additive buyer/seller capabilities
- `server/services/accounts.js`, `server/middleware/auth.js`, `scripts/accounts.js`, `src/pages/Auth.jsx`, `src/components/RequireAccount.jsx`, `src/components/AccountSecurity.jsx` - Persistent local accounts, cookie sessions, ownership, operator recovery/legacy assignment; see `docs/accounts.md`
- `src/i18n/`, `src/components/LanguageSelector.jsx` - English/Simplified Chinese/Malay catalogue, React context, saved browser preference and top-bar selector; see `docs/localization.md`
- `src/components/MarketPriceComparison.jsx`, `shared/marketSources.js` - Buyer/seller dated reference panel and source searches
- `server/services/marketComparisons.js`, `server/repositories/marketReferences.js`, `server/data/marketReferences.js` - Match/validate reference observations, independent local overrides and bundled dated records
- `scripts/import-market-references.js`, `docs/market-comparisons.md` - Local observation import and comparison contract
- `server/repositories/`, `server/services/listings.js`, `server/services/photos.js` - Local data repository, listing validation, and uploaded files; see `server/repositories/README.md`
- `src/hooks/useListingDraft.js`, `src/utils/listingDraft.js` - One account-scoped browser-local unfinished listing; event-time autosave, generation guards for late uploads, and conditional clearing after successful publication. Preserve draft data across navigation, keep estimates server-owned, and do not delete uploaded files on discard. See README.md.
- `src/components/PhotoPicker.jsx` - Upload, cover selection, order, and removal controls
- `src/components/primitives.jsx` - Shared card and button styles, kept independent of dialogs and application state
- `ml/` - Offline Python data preparation, grouped evaluation, reports, and experimental predictions; see `ml/README.md`
- `scripts/run-ml.js` - Cross-platform npm entrypoint using the project-local `.venv`
- `tests/` - Node.js pricing, HTTP, configuration, and Socket.IO tests
- `src/index.css` - Global CSS entrypoint and Tailwind CSS v4 import
- `index.html` - HTML shell loading `src/main.jsx`
- `package.json` - Project dependencies and the Vite build, development, preview, and formatting scripts
- `vite.config.js`, `jsconfig.json` - JavaScript configuration and `@` alias for `src`
- `.mise.toml` - Node.js toolchain; npm is bundled with Node.js
- `.env.example` - Optional runtime configuration; keep secrets server-side

## Dependencies

- Runtime: React 19, React DOM 19, Node.js 22.12+, Express 5, Socket.IO
- Styling: Tailwind CSS v4 with the `@tailwindcss/vite` plugin
- Build tooling: Vite 8 and `@vitejs/plugin-react`; npm and `package-lock.json`
- Formatting: oxfmt

## Styling

This project uses **Tailwind CSS v4** through `@tailwindcss/vite` in `vite.config.js`. `src/index.css` imports Tailwind with `@import 'tailwindcss';`. Use Tailwind utilities in JSX and put global CSS or theme customization in `src/index.css`. No Tailwind or PostCSS config is needed.

`src/main.jsx` imports `src/index.css`. Keep CSS imports first, then font rules and defaults.

Tailwind emits utility classes in `@layer utilities`, and CSS outside any cascade layer overrides every layer regardless of specificity. Put global element styles, such as resets and defaults for `body`, headings, `button`, or `input`, inside `@layer base { ... }` so utility classes on those elements still apply. Tailwind's Preflight already applies `box-sizing: border-box`, removes default margins, and sets `font: inherit` on form controls, so do not repeat those rules.

## Feature boundaries and validation

New listings start `pending_review` with no end time. Only an authenticated admin reviewing the expected revision can approve/reject them; rejection needs a reason. Approval starts the full saved duration using server time. Keep pending/rejected data and moderation history out of public listing/room projections and direct reads, and block bids, purchases, messaging and relist bypasses. Material changes to review-managed listings require a new review and must be blocked once customer bids or an active purchase exist. Preserve older published listings without retroactive moderation. Review history is an optional append-only `listingReviewHistory` collection and survives listing deletion. Save review decisions, auction initialization, audit records and notifications atomically. Chat snapshots must not leak unpublished revisions. Seller revision drafts use separate account/listing/revision keys and must not overwrite the account's unfinished new listing.

Listings and photo metadata persist through the API in `data/local/marketplace.json`; uploaded images live in `data/local/photos/`. Both are ignored by Git. `LOCAL_DATA_DIRECTORY` selects another sample workspace. Preserve these developer files; tests must use isolated temporary repositories, never reset the live local data. The repository interface is intended to support a later MySQL adapter, while image storage remains separate.

Bids, reservations, deposit status, restrictions, and transaction progress are server-owned local demo data. HTTP mutations share the repository's serialized write queue; Socket.IO broadcasts snapshot invalidations, with reconnect refresh and polling fallback. Never restore random browser bidding or independently mutate order state in the UI. Buy Now defaults off, requires an explicit fixed price, and closes permanently after the first genuine customer bid. Opening/sample bid records are not customer bids or automatic winners. Reserve/Buy Now terms and active purchases have atomic edit/delete guards. Schema 1 migrates to schema 2 with an original-file backup; preserve local developer data.

Accounts use salted scrypt hashes and opaque HttpOnly cookie sessions stored through the local repository. HTTP derives identities from the session; never trust buyer, seller, owner or admin IDs supplied by clients. Enforce role and ownership checks for listings, uploads, purchases, offers and consent, including inside serialized mutations. Public snapshots must exclude account/session records and scope orders/offers/restrictions to participants. Unsafe authenticated requests require the custom same-origin header. Public registration creates only normal buyer accounts. Seller access requires an authenticated admin decision on a saved application. Approval adds `sellerApproved` without changing the normal account role or buying privileges. Keep profile approval separate from phone/identity/vehicle verification. Application contact data is private to applicants and admins; reject with a reason and preserve prior decisions on resubmission. Existing legacy seller accounts keep their access. Use shared capability checks for authorization; the browser buyer/seller workspace is presentation state, never authority. Registration cannot create admins. Preserve legacy listings and buyer IDs; only the offline operator command can assign `demo-seller` listings to an existing seller. See `docs/accounts.md`. Chat, favourites, notifications and message reports persist per account in optional schema-2 `activity` state. Check participants and session-derived identities on every mutation; capture alerts in the same serialized write as business events. Never expose private chat payloads in global Socket.IO broadcasts. Keep stable message request IDs, monotonic read positions and original user text. The deadline worker checks saved-car reminders, auction closes, and deposit expiry at startup and every five seconds. Use the same serialized repository queue as HTTP actions, keep the original deadlines on catch-up, and broadcast changes after commit. Payment-provider interactions remain demonstrations; email/phone verification and email recovery are not connected. Deadlines are enforced against server time on snapshots and mutation requests, including when no browser timer is running. Real payments require provider confirmation; the current payment endpoint is explicitly a demo. Pricing defaults to the local trained ML provider. Explicit baseline/API providers remain available and labelled. New listings require engineLitres/state and save a server-recomputed priceEstimate; never trust browser predictions or invent low/high/start values from a point. Unsupported data and model outages permit manual-price publication with an honest missing estimate. Preserve old listing ranges as labelled legacy data. See README.md before extending these flows.

The application remains JavaScript. ML research and local inference use isolated Python dependencies in `.venv`; do not edit shared runtime dependencies. Keep `resale_car.csv` unchanged. Reproduce prepared data and evaluation using `npm run ml:train`; test with `npm run ml:test`. Fit learned preprocessing only within training folds, keep candidate vehicle groups disjoint across partitions, and select models without using final test metrics. The local ML provider is an experimental historical asking-price estimator. Preserve existing coverage checks, raw data, model-selection splits and evaluation artifacts. Do not label a point estimate as current market value or confidence interval. Seller asking/starting/reserve prices remain explicit and never autofill from predictions. Missing estimates must not fall back to legacy ranges or formula values labelled as ML.

Keep API credentials out of browser code and `VITE_*` variables. Validate inputs and provider responses on the server. Run `npm test`, `npm run build`, and `npm run format:check` for relevant changes. Format with `npm run format`. `npm start` serves the built frontend and API on `API_PORT`.

External asking-price comparisons use dated observations from stored records and an optional authorized feed configured on the server. Never generate marketplace prices, use the ML dataset as marketplace references, or freshen capture timestamps on restart. Keep original links, statuses, fee notes and dates. Only recent listed records matching specified year/variant/transmission/fuel enter the comparable median; broader matches and sold/pending/old references stay separate. Keep missing records empty. Import validated updates with `npm run market:import -- file.json`; custom references live in `data/local/market-references.json` or the configured data directory and must be preserved. Do not scrape websites or overwrite seller prices as part of comparison reads. See `docs/market-comparisons.md`.

Localize buyer/seller presentation through `useI18n()` and `src/i18n/messages.js`, supplying both Chinese and Malay translations and preserving numbered interpolation placeholders. Keep option values, API fields, IDs and business rules canonical. Do not translate seller-authored notes, user chat text, vehicle identities or source reference notes. Language preference is browser-local and independent of marketplace storage. See `docs/localization.md`.
